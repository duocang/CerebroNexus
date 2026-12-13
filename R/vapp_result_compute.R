# The parts of the result pages (Marker genes, Enriched pathways, Most
# expressed genes) that need no Shiny (spec 7.3): which stored tables a data
# set has, what a stored table is as a page shows it, and how its columns are
# told apart for formatting. The functions that read a column class or a column
# name pattern are the old page's own (`findColumnsInteger()`,
# `findColumnsMatching()`, `replaceInfiniteValues()`, `cerebroFilterResultRows()`),
# moved here with their behaviour.

VAPP_RESULT_DEFAULTS <- list(show_all = FALSE, format = TRUE, highlight = TRUE)

# A character value longer than this hides its column until it is asked for.
VAPP_RESULT_LONG_TEXT <- 200L

VAPP_P_VALUE_PATTERN <- paste0(
  "pval|p_val|p-val|p.val|padj|p_adj|p-adj|p.adj|adjp|adj_p|adj-p|adj.p|",
  "FDR|qval|q_val|q-val|q.val"
)
VAPP_PERCENT_PATTERN <- "pct|percent|%"
VAPP_LOGFC_PATTERN <- "logFC|log-FC|log_FC|log.FC"

# The stored tables of one `kind` as a data frame: `id`, `method` (`NA` for a
# kind that has none), `group`, `status`, `n_rows`; in the order of the
# manifest.
vapp_result_index <- function(dataset, kind) {
  tabs <- Filter(
    function(t) identical(t[["kind"]], kind),
    dataset$manifest[["tables"]]
  )
  field <- function(t, name) {
    v <- t[["key"]][[name]]
    if (is.null(v)) NA_character_ else as.character(v)[[1L]]
  }
  data.frame(
    id = vapply(tabs, function(t) as.character(t[["id"]]), ""),
    method = vapply(tabs, field, "", name = "method"),
    group = vapply(tabs, field, "", name = "group"),
    status = vapply(tabs, function(t) t[["status"]] %||% "ok", ""),
    n_rows = vapply(
      tabs,
      function(t) as.integer(t[["n_rows"]] %||% NA_integer_),
      0L
    ),
    stringsAsFactors = FALSE
  )
}

# The methods that have a table, in the order of the manifest.
vapp_result_methods <- function(dataset, kind) {
  index <- vapp_result_index(dataset, kind)
  unique(index$method[!is.na(index$method)])
}

# The grouping variables a method has a table for.
vapp_result_groups <- function(dataset, kind, method) {
  index <- vapp_result_index(dataset, kind)
  unique(index$group[!is.na(index$method) & index$method == method])
}

# What the data set stored for (`method`, `group`): the table, the status
# (text) when it holds no table, or `NULL` when there is nothing stored.
vapp_result_stored <- function(dataset, kind, method, group) {
  index <- vapp_result_index(dataset, kind)
  hit <- which(
    !is.na(index$method) & index$method == method & index$group == group
  )
  if (!length(hit)) {
    return(NULL)
  }
  status <- index$status[[hit[[1L]]]]
  if (!identical(status, "ok")) {
    return(status)
  }
  dataset$table(kind, list(method = method, group = group))
}

# Whether the first column of a table holds the levels of the grouping
# variable (the writer calls it `group`; a table made elsewhere may carry the
# variable's name). Only then can the table be cut into subgroups.
vapp_result_grouped <- function(table, group) {
  is.data.frame(table) &&
    ncol(table) >= 1L &&
    names(table)[[1L]] %in% c("group", group)
}

# The levels in the first column, in the order they are stored.
vapp_result_subgroups <- function(table) {
  x <- table[[1L]]
  if (is.factor(x)) levels(droplevels(x)) else unique(as.character(x))
}

# A table that is made one subgroup at a time (`levels` says which there are,
# `build(subgroup)` makes the rows of one, or of all when it is `NULL`): for a
# table too big to be made whole when one subgroup is wanted.
vapp_lazy_table <- function(levels, build) {
  structure(list(levels = levels, build = build), class = "vapp_lazy_table")
}

# The subgroups a stored result can be cut into; `NULL` when it is a status, a
# table without a grouping column, or nothing.
vapp_result_levels <- function(x, group) {
  if (inherits(x, "vapp_lazy_table")) {
    return(x$levels)
  }
  if (vapp_result_grouped(x, group)) vapp_result_subgroups(x) else NULL
}

# The rows to show: one subgroup, or all of them when `subgroup` is `NULL`. A
# status, or nothing, stays as it is.
vapp_result_rows <- function(x, group, subgroup) {
  if (inherits(x, "vapp_lazy_table")) {
    return(x$build(subgroup))
  }
  if (!is.data.frame(x)) {
    return(x)
  }
  vapp_result_filter(x, FALSE, vapp_result_grouped(x, group), subgroup)
}

# The rows of one subgroup, or all of them (`cerebroFilterResultRows()`).
vapp_result_filter <- function(table, show_all, grouped, subgroup) {
  if (isTRUE(show_all) || !isTRUE(grouped) || is.null(subgroup)) {
    return(table)
  }
  table[as.character(table[[1L]]) == subgroup, , drop = FALSE]
}

# The first of a list of choices, or `NULL` when there is none.
vapp_first_choice <- function(x) {
  if (length(x)) x[[1L]] else NULL
}

# A table whose first column is called `group` shows the grouping variable's
# name as that column's header.
vapp_result_name_first <- function(table, group) {
  if (is.data.frame(table) && identical(names(table)[[1L]], "group")) {
    if (!group %in% names(table)) {
      names(table)[[1L]] <- group
    }
  }
  table
}

# The value of a control when it is one of the choices, else the first choice
# (`NULL` when there is none).
vapp_pick <- function(value, choices) {
  if (length(value) == 1L && !is.na(value) && value %in% choices) {
    value
  } else {
    vapp_first_choice(unname(choices))
  }
}

# Infinite values in a numeric column become +-999, so that the column is sorted
# as numbers (`replaceInfiniteValues()`).
vapp_result_finite <- function(table) {
  for (i in which(vapply(table, is.numeric, NA))) {
    x <- table[[i]]
    infinite <- is.infinite(x)
    if (any(infinite)) {
      x[infinite] <- sign(x[infinite]) * 999
      table[[i]] <- x
    }
  }
  table
}

# Numeric columns that hold whole numbers only (`findColumnsInteger()`).
vapp_columns_integer <- function(table, candidates) {
  candidates <- unname(candidates)
  candidates[vapply(
    candidates,
    function(i) {
      x <- table[[i]]
      !anyNA(x) &&
        is.numeric(x) &&
        (is.integer(x) ||
          isTRUE(all.equal(x, as.integer(x), check.attributes = FALSE)))
    },
    NA
  )]
}

# Columns whose name matches `pattern` and whose values lie in the range
# (`findColumnsMatching()`).
vapp_columns_matching <- function(table, pattern, lower = -Inf, upper = Inf) {
  hit <- unname(which(grepl(pattern, names(table), ignore.case = TRUE)))
  hit[vapply(
    hit,
    function(i) {
      x <- table[[i]]
      is.numeric(x) && !anyNA(x) && all(x >= lower & x <= upper)
    },
    NA
  )]
}

# How the columns of a result table are formatted (TBL-007, TBL-008): the
# indices of the columns of each kind, from the names and the values.
vapp_result_kinds <- function(table) {
  numeric <- unname(which(vapply(table, is.numeric, NA)))
  integer <- vapp_columns_integer(table, numeric)
  percent <- vapp_columns_matching(table, VAPP_PERCENT_PATTERN, 0, 100)
  p_value <- vapp_columns_matching(table, VAPP_P_VALUE_PATTERN, 0, 1)
  log_fc <- vapp_columns_matching(table, VAPP_LOGFC_PATTERN)
  numeric <- setdiff(numeric, p_value)
  list(
    character = unname(which(vapply(table, is.character, NA))),
    factor = unname(which(vapply(table, is.factor, NA))),
    logical = unname(which(vapply(table, is.logical, NA))),
    numeric = numeric,
    integer = integer,
    percent = percent,
    p_value = p_value,
    log_fc = log_fc,
    # numbers that are none of the above: written with 3 significant digits
    plain = setdiff(numeric, c(integer, percent, p_value, log_fc))
  )
}

# The percent columns on a 0-100 scale are put on 0-1, which is what a
# percentage format expects.
vapp_result_scale_percent <- function(table, columns) {
  for (i in columns) {
    x <- table[[i]]
    if (is.numeric(x) && any(x > 1, na.rm = TRUE)) {
      table[[i]] <- x / 100
    }
  }
  table
}

# The character columns that hold a value longer than the limit.
vapp_result_long_columns <- function(table) {
  unname(which(vapply(
    table,
    function(x) {
      is.character(x) &&
        length(x) > 0L &&
        any(nchar(x, allowNA = TRUE) > VAPP_RESULT_LONG_TEXT, na.rm = TRUE)
    },
    NA
  )))
}

# The colours of the levels of a grouping variable: what the browser shows now
# (`palette`, a colour per level in the order of the levels), else the colours
# the data set carries; a named vector, empty when there are none.
vapp_result_level_colors <- function(dataset, group, palette = NULL) {
  metas <- dataset$manifest[["meta"]]
  at <- match(group, vapply(metas, function(m) m[["name"]], ""))
  if (is.na(at) || !identical(metas[[at]][["kind"]], "categorical")) {
    return(character())
  }
  levels <- as.character(unlist(metas[[at]][["levels"]], use.names = FALSE))
  chosen <- as.character(unlist(palette[[group]], use.names = FALSE))
  given <- vapply(
    metas[[at]][["colors"]] %||% list(),
    function(x) if (is.null(x)) NA_character_ else as.character(x),
    ""
  )
  colors <- if (length(chosen) == length(levels)) {
    chosen
  } else if (length(given) == length(levels)) {
    given
  } else {
    return(character())
  }
  names(colors) <- levels
  colors[!is.na(colors) & nzchar(colors)]
}

# A file name made from the parts: characters a file name may not have, and
# runs of them, become one underscore.
vapp_result_file_stem <- function(...) {
  gsub("[^[:alnum:]._-]+", "_", paste(c(...), collapse = "_"))
}

# A result table's source, for the kinds stored by method and grouping variable
# (Marker genes, Enriched pathways). `messages` and `statuses` are the texts the
# page shows when there is no table; `hide` gives the columns hidden at first.
vapp_result_stored_source <- function(
  kind,
  prefix,
  title,
  info,
  messages,
  statuses = list(),
  hide = function(table) character()
) {
  list(
    kind = kind,
    title = title,
    info = info,
    labels = c(first = "Method", second = "Grouping variable"),
    messages = messages,
    statuses = statuses,
    first = function(ds) vapp_result_methods(ds, kind),
    second = function(ds, a) vapp_result_groups(ds, kind, a),
    # the stored table, the status it holds instead, or `NULL`
    read = function(ds, a, b) vapp_result_stored(ds, kind, a, b),
    group_of = function(a, b) b,
    note = function(ds, a, b) "",
    format_allowed = function(ds, a, b) TRUE,
    rename = function(table, a, b) table,
    hide = hide,
    stem = function(a, b) vapp_result_file_stem(prefix, "by", a, b)
  )
}

# The part of every result page's Info text that explains the table options.
vapp_result_options_info <- function() {
  paste0(
    "<h4>Options</h4>",
    "<b>Show results for all subgroups (no pre-filtering)</b><br>",
    "When on, the subgroup selector goes away and the table holds all ",
    "subgroups; a subgroup can still be picked with the column filter, which ",
    "also takes several at once. The column filter is more flexible but can be ",
    "slow on a very large table, which is why the table can be cut beforehand. ",
    "This only works when the first column holds the levels of a grouping ",
    "variable; otherwise the whole table is shown.<br>",
    "<b>Automatically format numbers</b><br>",
    "Columns are formatted by what they seem to hold: whole numbers, ",
    "percentages, p-values and log-fold changes each get their own format. ",
    "The detection is not perfect; switch it off if it gets in the way. It does ",
    "not work on columns with missing values.<br>",
    "<b>Highlight values with colors</b><br>",
    "Known columns get colors and bars that make the values easier to read. ",
    "The first column takes the colors of the grouping variable. It does not ",
    "work on columns with missing values.<br>",
    "<em>Columns can be reordered by dragging their header.</em>"
  )
}
