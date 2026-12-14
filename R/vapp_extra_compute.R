# Extra material (ST-13): what the page offers and shows of the tables and the
# ggplot figures an author put into the data set. No Shiny here. A table is
# stored as `extra_table` with the name the author gave it, a figure as
# `extra_plot`; a table that came from a workbook has the name
# "<workbook> · <sheet>" and is listed under its workbook.

# a table of the data set's workbook is called "<workbook> · <sheet>"
VAPP_EXTRA_SEPARATOR <- " \u00b7 "
# the group of the tables whose name has no workbook in it
VAPP_EXTRA_OWN_GROUP <- "Tables"
# a table of this many cells or more has no filter row (EXM-005)
VAPP_EXTRA_FILTER_CELLS <- 2e6
VAPP_EXTRA_KEEP <- 8L

# The tables and figures of a data set: one row each, `kind`
# (extra_table, extra_plot), `name`, `n_rows`. The ones that were stored
# without an error only.
vapp_extra_entries <- function(manifest) {
  entries <- Filter(
    function(t) {
      t[["kind"]] %in%
        c("extra_table", "extra_plot") &&
        identical(t[["status"]], "ok")
    },
    manifest[["tables"]]
  )
  data.frame(
    kind = vapply(entries, function(t) t[["kind"]], ""),
    name = vapply(entries, function(t) t[["key"]][["name"]] %||% "", ""),
    n_rows = vapply(entries, function(t) as.integer(t[["n_rows"]] %||% 0L), 1L),
    stringsAsFactors = FALSE
  )
}

# The kinds of material the data set has, "tables" first (EXM-002).
vapp_extra_categories <- function(entries) {
  as.character(c(
    if (any(entries$kind == "extra_table")) "tables",
    if (any(entries$kind == "extra_plot")) "plots"
  ))
}

# The tables that have rows, by workbook: `name` (as stored), `group` (the
# workbook, or "Tables" for a table that came on its own) and `label` (the
# sheet). Tables without a row are not offered.
vapp_extra_groups <- function(entries) {
  tables <- entries[entries$kind == "extra_table" & entries$n_rows > 0L, ]
  has <- grepl(VAPP_EXTRA_SEPARATOR, tables$name, fixed = TRUE)
  cut <- regexpr(VAPP_EXTRA_SEPARATOR, tables$name, fixed = TRUE)
  sep <- nchar(VAPP_EXTRA_SEPARATOR)
  workbooks <- substr(tables$name, 1L, cut - 1L)
  own <- VAPP_EXTRA_OWN_GROUP
  if (own %in% workbooks[has]) {
    base <- paste0(own, " (embedded)")
    own <- base
    suffix <- 2L
    while (own %in% workbooks[has]) {
      own <- paste(base, suffix)
      suffix <- suffix + 1L
    }
  }
  data.frame(
    name = tables$name,
    group = ifelse(has, workbooks, own),
    label = ifelse(
      has,
      substr(tables$name, cut + sep, .Machine$integer.max),
      tables$name
    ),
    stringsAsFactors = FALSE
  )
}

# The first group the choices name when `file` is not one of them.
vapp_extra_pick_group <- function(groups, file) {
  files <- unique(groups$group)
  if (length(file) == 1L && !is.na(file) && file %in% files) {
    file
  } else if (length(files)) {
    files[[1L]]
  }
}

# The table of the page is drawn with a row of filters unless it has this many
# cells (EXM-005).
vapp_extra_filter <- function(n_row, n_col) {
  n_row * n_col < VAPP_EXTRA_FILTER_CELLS
}

# The text of a cell or a column name that a spreadsheet would run as a formula
# (it starts, after any blanks, with = + - or @) gets a single quote in front,
# so a downloaded CSV or Excel file does not run it (EXM-007).
vapp_extra_safe_text <- function(x) {
  x <- as.character(x)
  risky <- !is.na(x) & grepl("^\\s*[=+@-]", x)
  x[risky] <- paste0("'", x[risky])
  x
}

vapp_extra_neutralize <- function(table) {
  table <- as.data.frame(table, stringsAsFactors = FALSE, check.names = FALSE)
  for (i in seq_along(table)) {
    if (is.character(table[[i]]) || is.factor(table[[i]])) {
      table[[i]] <- vapp_extra_safe_text(table[[i]])
    }
  }
  names(table) <- vapp_extra_safe_text(names(table))
  table
}

# The tool bar of an interactive figure, the old page's: the drag mode is the
# lasso, and the buttons are select, lasso, pan, zoom in, zoom out, reset and
# the picture.
vapp_extra_toolbar <- function(figure) {
  plotly::config(
    plotly::layout(figure, dragmode = "lasso"),
    displayModeBar = TRUE,
    displaylogo = FALSE,
    modeBarButtons = list(list(
      "select2d",
      "lasso2d",
      "pan2d",
      "zoomIn2d",
      "zoomOut2d",
      "resetScale2d",
      "toImage"
    ))
  )
}

# The name of the downloaded file (EXM-004).
vapp_extra_stem <- function(group, label) {
  paste0(
    "extra_material_tables_",
    gsub("[^[:alnum:]_-]+", "_", paste(group, label, sep = "_"))
  )
}

# What was read of the material of the data sets this process opened, by
# fingerprint and name; a table is read when somebody chooses it and kept for
# the next time (EXM-006).
vapp_extra_store <- new.env(parent = emptyenv())
vapp_extra_store$items <- list()

# The stored object `kind` of the data set called `name`, read once: a table
# (data frame) or a figure. A table that cannot be read is an error that says
# which one.
vapp_extra_read <- function(ds, kind, name) {
  key <- paste(ds$fingerprint, kind, name, sep = "\r")
  held <- vapp_extra_store$items[[key]]
  if (!is.null(held)) {
    return(held)
  }
  x <- tryCatch(
    ds$table(kind, list(name = name)),
    error = function(e) {
      vapp_abort(
        sprintf("Cannot read %s %s", sub("^extra_", "", kind), name),
        class = "vapp_bad_extra"
      )
    }
  )
  kept <- utils::tail(names(vapp_extra_store$items), VAPP_EXTRA_KEEP - 1L)
  vapp_extra_store$items <- c(
    vapp_extra_store$items[kept],
    stats::setNames(list(x), key)
  )
  x
}
