# The result tables as native Preact table payloads (zero DT dependency):
# paging, filter row, column visibility, number formats and highlighting.
# What decides how a column is formatted is in `vapp_result_compute.R`.

VAPP_RESULT_PAGE_LENGTHS <- c(20L, 50L, 100L)

VAPP_RESULT_ACCENT <- "#f97316"
VAPP_RESULT_SIGNAL <- "#2f6fd6"
VAPP_RESULT_UP <- "#4c9a6b"
VAPP_RESULT_DOWN <- "#c05b5b"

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
  downloads = NULL
) {
  table <- as.data.frame(table, stringsAsFactors = FALSE, check.names = FALSE)
  if (!nrow(table)) {
    return(vapp_result_empty_table(table))
  }
  hidden <- unique(c(
    intersect(hide, names(table)),
    if (isTRUE(hide_long)) vapp_result_long_columns(table) else character()
  ))
  formats <- NULL
  if (isTRUE(format)) {
    kinds <- vapp_result_column_kinds(table)
    fmt_map <- list()
    for (col in kinds$integer) fmt_map[[col]] <- "integer"
    for (col in kinds$p_value) fmt_map[[col]] <- "p_value"
    for (col in kinds$log_fc) fmt_map[[col]] <- "log_fc"
    for (col in kinds$percent) fmt_map[[col]] <- "percent"
    for (col in kinds$plain) fmt_map[[col]] <- "plain"
    if (length(fmt_map) > 0L) formats <- fmt_map
  }
  vapp_table_payload(
    table,
    formats = formats,
    highlight = isTRUE(highlight),
    colors = colors,
    hide = hidden,
    filter = isTRUE(filter),
    page_length = VAPP_RESULT_PAGE_LENGTHS[[1L]],
    page_lengths = VAPP_RESULT_PAGE_LENGTHS,
    downloads = downloads
  )
}
