# Usage from the source root: Rscript tools/perf/viv/serve-current.R PORT A.cnx [B.cnx [C.cnx]]
# All paths must name local test inputs. The optional third input is tiny.cnx.
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 2:4)
root <- normalizePath(".")
paths <- normalizePath(args[-1], mustWork = TRUE)
datasets <- lapply(seq_along(paths), function(i) {
  hash <- tools::md5sum(file.path(paths[i], "manifest.json"))
  stopifnot(!is.na(hash))
  list(id = letters[i], name = letters[i], path = paths[i],
       fingerprint = paste0("cnx1-", unname(hash)))
})
config <- list(config = 1L, package_version = "9.0.0", cnx_version = 1L,
  name = "test", datasets = datasets, initial_dataset = "a",
  initial_page = "projection", welcome = NULL, host = "127.0.0.1",
  port = NULL, upload_ui = FALSE, max_upload_mb = NULL, login = FALSE)
if (identical(Sys.getenv("CNX_TEST_LOOPBACK"), "1")) {
  config$remote_image_hosts <- list("127.0.0.1")
}
setwd(tempdir())
jsonlite::write_json(config, "config.json", auto_unbox = TRUE, null = "null")
Sys.setenv(CNX_TASK_WORKERS = "0", CNX_HEARTBEAT = "1")
status <- system2(file.path(R.home("bin"), "Rscript"), c(
  shQuote(file.path(root, "tests/e2e/projection/serve.R")),
  shQuote(root), "config.json", as.integer(args[1])
))
quit(status = status)
