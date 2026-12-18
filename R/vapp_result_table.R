# The result tables as native Preact table payloads:
# paging, filter row, column visibility, number formats and highlighting.
# What decides how a column is formatted is in `vapp_result_compute.R`.

VAPP_RESULT_PAGE_LENGTHS <- c(20L, 50L, 100L)

# Bound the initial Shiny payload for wide or long result tables.
vapp_result_remote <- function(table) {
  as.double(nrow(table)) * ncol(table) >= 100000
}

vapp_result_table_rows <- function(table, query) {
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
      hit <- hit | matches(col, search)
    }
    rows <- rows[hit]
  }
  for (filter in query$filters) {
    i <- filter$column
    text <- filter$text
    if (
      length(i) == 1L &&
        is.numeric(i) &&
        is.finite(i) &&
        i == floor(i) &&
        i >= 1L &&
        i <= ncol(table) &&
        is.character(text) &&
        length(text) == 1L &&
        nzchar(trimws(text))
    ) {
      rows <- rows[matches(table[[i]][rows], text)]
    }
  }
  i <- query$sort$column
  if (
    length(i) == 1L &&
      is.numeric(i) &&
      is.finite(i) &&
      i == floor(i) &&
      i >= 1L &&
      i <= ncol(table)
  ) {
    col <- table[[i]][rows]
    if (is.factor(col)) {
      col <- as.character(col)
    }
    rows <- rows[order(
      col,
      decreasing = isTRUE(query$sort$desc),
      na.last = TRUE
    )]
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

vapp_result_datatable <- function(
  table,
  format = TRUE,
  highlight = TRUE,
  hide = character(),
  colors = character(),
  filter = TRUE,
  hide_long = TRUE,
  downloads = NULL,
  query = NULL
) {
  table <- as.data.frame(table, stringsAsFactors = FALSE, check.names = FALSE)
  if (!nrow(table)) {
    return(vapp_result_empty_table(table))
  }
  table <- vapp_result_finite(table)
  remote <- vapp_result_remote(table)
  rows <- if (remote) vapp_result_table_rows(table, query)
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
    formats = if (length(formats)) formats,
    highlight = isTRUE(highlight),
    colors = colors,
    hide = hidden,
    filter = isTRUE(filter),
    page_length = VAPP_RESULT_PAGE_LENGTHS[[1L]],
    page_lengths = VAPP_RESULT_PAGE_LENGTHS,
    downloads = downloads
  )
  payload$remote <- page
  payload$scales <- if (length(scales)) scales
  payload$bars <- as.list(columns[unique(c(kinds$p_value, kinds$percent))])
  payload
}
