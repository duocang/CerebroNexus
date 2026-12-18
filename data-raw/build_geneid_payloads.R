# Run from the repository root after changing either bundled reference.
# Keep the original TSVs usable by every reader. Only the immutable, escaped
# columns are prepared here. Widget options and dependencies stay dynamic.
source("R/vapp_geneid_compute.R")
source("R/vapp_geneid_server.R")
for (name in VAPP_GENEID_FILES) {
  path <- file.path("inst", "extdata", name)
  table <- utils::read.table(
    path, sep = "\t", header = TRUE, quote = "", comment.char = "",
    stringsAsFactors = FALSE
  )
  widget <- vapp_geneid_datatable(table)
  columns <- widget$preRenderHook(widget)$x$data
  payload <- jsonlite::toJSON(columns, dataframe = "columns", na = "null")
  saveRDS(
    list(source = unname(tools::md5sum(path)), data = payload),
    paste0(path, ".dt.rds"), version = 3
  )
}
