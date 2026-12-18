# Native Preact table output for statistics pages: a lightweight Shiny custom
# output binding (`.cnx-table-output`) rendered by `NativeTable` in `srcts/`.

vapp_dt_output <- function(id) {
  htmltools::tags$div(
    id = id,
    class = "cnx-table-output",
    style = "width:100%;height:auto;"
  )
}

vapp_render_table <- function(expr, env = parent.frame(), quoted = FALSE) {
  func <- shiny::exprToFunction(expr, env, quoted)
  shiny::createRenderFunction(
    func,
    transform = function(value, session, name, ...) {
      value
    },
    outputFunc = vapp_dt_output
  )
}

vapp_table_column_type <- function(x) {
  if (is.factor(x)) {
    return("factor")
  }
  if (is.logical(x)) {
    return("logical")
  }
  if (is.numeric(x)) {
    return("numeric")
  }
  "character"
}

vapp_table_column_values <- function(x) {
  if (is.factor(x)) {
    x <- as.character(x)
  }
  if (is.logical(x) || is.numeric(x) || is.character(x)) {
    return(I(unname(x)))
  }
  I(unname(as.character(x)))
}

vapp_table_payload <- function(
  table,
  headers = NULL,
  formats = NULL,
  highlight = FALSE,
  colors = character(),
  hide = character(),
  filter = TRUE,
  page_length = 20L,
  page_lengths = c(20L, 50L, 100L),
  downloads = NULL,
  preserve_page = FALSE,
  empty_text = "No data available in table"
) {
  table <- as.data.frame(table, stringsAsFactors = FALSE, check.names = FALSE)
  cols <- if (is.null(headers)) {
    as.character(names(table))
  } else {
    as.character(headers)
  }
  types <- vapply(
    table,
    vapp_table_column_type,
    character(1L),
    USE.NAMES = FALSE
  )
  data <- lapply(unname(table), vapp_table_column_values)
  dl <- if (is.null(downloads) || !length(downloads)) {
    NULL
  } else {
    as.list(downloads)
  }
  color_map <- if (length(colors) > 0L && !is.null(names(colors))) {
    as.list(colors)
  } else {
    NULL
  }
  list(
    columns = as.list(cols),
    types = as.list(types),
    choices = if (isTRUE(filter) && any(types == "factor")) {
      lapply(unname(table), function(x) as.list(levels(x)))
    },
    data = data,
    formats = formats,
    highlight = isTRUE(highlight),
    colors = color_map,
    hide = as.list(as.character(hide)),
    filter = isTRUE(filter),
    pageLength = as.integer(page_length),
    pageLengths = as.list(as.integer(page_lengths)),
    downloads = dl,
    preservePage = isTRUE(preserve_page),
    emptyText = as.character(empty_text)
  )
}
