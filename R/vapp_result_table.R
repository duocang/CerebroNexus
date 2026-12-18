# The result tables as native Preact table payloads:
# paging, filter row, column visibility, number formats and highlighting.
# What decides how a column is formatted is in `vapp_result_compute.R`.

VAPP_RESULT_PAGE_LENGTHS <- c(20L, 50L, 100L)

# Bound the initial Shiny payload for wide or long result tables.
vapp_result_remote <- function(table) {
  as.double(nrow(table)) * ncol(table) >= 100000
}

vapp_result_table_rows <- function(table, query, cache = NULL) {
  key <- query[c("search", "filters", "sort")]
  if (
    !is.null(cache) &&
      identical(cache$row_table, table) &&
      identical(cache$row_query, key)
  ) {
    return(cache$rows)
  }
  rows <- vapp_result_find_rows(table, key)
  if (!is.null(cache)) {
    cache$row_table <- table
    cache$row_query <- key
    cache$rows <- rows
  }
  rows
}

# DT sorted raw numeric values and xtfrm() keys for everything else.
vapp_result_sort_key <- function(column) {
  if (is.numeric(column)) column else xtfrm(column)
}

vapp_result_find_rows <- function(table, query) {
  rows <- seq_len(nrow(table))
  if (is.null(query)) {
    return(rows)
  }
  matches <- function(x, text) {
    grepl(tolower(trimws(text)), tolower(as.character(x)), fixed = TRUE)
  }
  search <- query$search
  if (is.character(search) && length(search) == 1L && nzchar(trimws(search))) {
    hit <- rep(FALSE, length(rows))
    for (col in table) {
      pending <- which(!hit)
      if (!length(pending)) {
        break
      }
      hit[pending] <- matches(col[pending], search)
    }
    rows <- rows[hit]
  }
  for (filter in query$filters) {
    i <- filter$column
    if (
      length(i) != 1L ||
        !is.numeric(i) ||
        !is.finite(i) ||
        i != floor(i) ||
        i < 1L ||
        i > ncol(table)
    ) {
      next
    }
    col <- table[[i]][rows]
    text <- filter$text
    if (is.character(text) && length(text) == 1L && nzchar(trimws(text))) {
      rows <- rows[matches(col, text)]
    }
    values <- unlist(filter$values, use.names = FALSE)
    if (length(values)) {
      rows <- rows[as.character(col) %in% values]
    }
    if (is.numeric(col)) {
      if (
        is.numeric(filter$min) &&
          length(filter$min) == 1L &&
          is.finite(filter$min)
      ) {
        rows <- rows[!is.na(col) & col >= filter$min]
        col <- table[[i]][rows]
      }
      if (
        is.numeric(filter$max) &&
          length(filter$max) == 1L &&
          is.finite(filter$max)
      ) {
        rows <- rows[!is.na(col) & col <= filter$max]
      }
    }
  }
  sorts <- query$sort
  if (!is.null(sorts$column)) {
    sorts <- list(sorts)
  }
  keys <- lapply(sorts, function(sort) {
    i <- sort$column
    if (
      length(i) != 1L ||
        !is.numeric(i) ||
        !is.finite(i) ||
        i != floor(i) ||
        i < 1L ||
        i > ncol(table)
    ) {
      return(NULL)
    }
    key <- vapp_result_sort_key(table[[i]][rows])
    if (isTRUE(sort$desc)) -key else key
  })
  keys <- Filter(Negate(is.null), keys)
  if (length(keys)) {
    rows <- rows[do.call(order, keys)]
  }
  rows
}

vapp_result_empty_table <- function(table) {
  vapp_table_payload(
    table[0, , drop = FALSE],
    filter = FALSE,
    page_length = VAPP_RESULT_PAGE_LENGTHS[[1L]],
    page_lengths = VAPP_RESULT_PAGE_LENGTHS
  )
}

vapp_result_presentation <- function(
  table,
  format,
  highlight,
  hide,
  hide_long
) {
  kinds <- vapp_result_kinds(table)
  columns <- names(table)
  hidden <- unique(c(
    intersect(hide, columns),
    if (isTRUE(hide_long)) {
      columns[vapp_result_long_columns(table)]
    } else {
      character()
    }
  ))
  formats <- list()
  if (isTRUE(format)) {
    for (kind in c("integer", "p_value", "log_fc", "percent", "plain")) {
      for (col in columns[kinds[[kind]]]) {
        formats[[col]] <- kind
      }
    }
    table <- vapp_result_scale_percent(table, kinds$percent)
  }
  scales <- list()
  if (isTRUE(highlight)) {
    for (col in columns[unique(c(kinds$integer, kinds$log_fc, kinds$plain))]) {
      bounds <- range(table[[col]], finite = TRUE)
      if (all(is.finite(bounds)) && bounds[1L] != bounds[2L]) {
        scales[[col]] <- as.list(bounds)
      }
    }
    for (col in columns[kinds$p_value]) {
      scales[[col]] <- list(1, 0)
    }
    for (col in columns[kinds$percent]) {
      bounds <- if (!isTRUE(format) && any(table[[col]] > 1, na.rm = TRUE)) {
        100
      } else {
        1
      }
      scales[[col]] <- list(0, bounds)
    }
  }
  list(
    table = table,
    formats = if (length(formats)) formats,
    hide = hidden,
    scales = if (length(scales)) scales,
    bars = as.list(columns[unique(c(kinds$p_value, kinds$percent))])
  )
}

vapp_result_datatable <- function(
  table,
  format = TRUE,
  highlight = TRUE,
  hide = character(),
  colors = character(),
  filter = TRUE,
  hide_long = TRUE,
  downloads = NULL,
  query = NULL,
  cache = NULL
) {
  table <- as.data.frame(table, stringsAsFactors = FALSE, check.names = FALSE)
  if (!nrow(table)) {
    return(vapp_result_empty_table(table))
  }
  remote <- vapp_result_remote(table)
  if (!remote && !is.null(cache)) {
    rm(list = ls(cache, all.names = TRUE), envir = cache)
  }
  finite <- table
  if (remote && !is.null(cache)) {
    if (!identical(cache$source, table)) {
      rm(list = ls(cache, all.names = TRUE), envir = cache)
      cache$source <- table
      cache$finite <- vapp_result_finite(table)
    }
    finite <- cache$finite
  } else {
    finite <- vapp_result_finite(table)
  }
  settings <- list(format, highlight, hide, hide_long)
  if (remote && !is.null(cache)) {
    if (!identical(cache$settings, settings)) {
      cache$presentation <- vapp_result_presentation(
        finite,
        format,
        highlight,
        hide,
        hide_long
      )
      cache$settings <- settings
    }
    presentation <- cache$presentation
  } else {
    presentation <- vapp_result_presentation(
      finite,
      format,
      highlight,
      hide,
      hide_long
    )
  }
  table <- presentation$table
  rows <- if (remote) vapp_result_table_rows(table, query, cache)
  page <- NULL
  if (remote) {
    size <- query$size
    if (length(size) != 1L || !size %in% VAPP_RESULT_PAGE_LENGTHS) {
      size <- VAPP_RESULT_PAGE_LENGTHS[[1L]]
    }
    wanted <- query$page
    if (length(wanted) != 1L || !is.numeric(wanted) || !is.finite(wanted)) {
      wanted <- 0L
    }
    at <- max(0, min(floor(wanted), ceiling(length(rows) / size) - 1L))
    offset <- at * size
    page <- list(
      total = length(rows),
      unfiltered = nrow(table),
      offset = offset
    )
    take <- seq_len(min(size, length(rows) - offset)) + offset
    table <- table[rows[take], , drop = FALSE]
  }
  payload <- vapp_table_payload(
    table,
    formats = presentation$formats,
    highlight = isTRUE(highlight),
    colors = colors,
    hide = presentation$hide,
    filter = isTRUE(filter),
    page_length = VAPP_RESULT_PAGE_LENGTHS[[1L]],
    page_lengths = VAPP_RESULT_PAGE_LENGTHS,
    downloads = downloads
  )
  if (!remote && any(!vapply(table, is.integer, logical(1L)))) {
    # Shiny's JSON number formatting can collapse distinct doubles. Integer
    # ranks retain their order and ties without sending another copy of a column.
    payload$sortKeys <- lapply(unname(table), function(column) {
      if (!is.integer(column)) {
        I(rank(
          vapp_result_sort_key(column),
          ties.method = "min",
          na.last = "keep"
        ))
      }
    })
  }
  payload$remote <- page
  payload$scales <- presentation$scales
  payload$bars <- presentation$bars
  payload
}
