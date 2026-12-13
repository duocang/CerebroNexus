# Starts the Builder for the end-to-end tests:
#   Rscript serve.R <package root> <port> <access key> [<setup file>]
# The package is loaded from its source (pkgload), or from the library in the
# environment variable CNX_E2E_LIB when that is set (the installed package: what
# a user gets). The setup file is R code, run inside the package namespace,
# that sees `root` (the package root), `scratch`, `access_key` and `port` and returns the app (see
# harness.mjs); without it the Builder starts empty.
args <- commandArgs(TRUE)
lib <- Sys.getenv("CNX_E2E_LIB", unset = "")
if (nzchar(lib)) {
  .libPaths(c(lib, .libPaths()))
  loadNamespace("CerebroNexus")
} else {
  pkgload::load_all(args[[1]], quiet = TRUE)
}
port <- as.integer(args[[2]])
ns <- asNamespace("CerebroNexus")
setup <- new.env(parent = ns)
setup$root <- args[[1]]
setup$access_key <- args[[3]]
setup$port <- port
setup$scratch <- ns$bapp_scratch_create()
app <- if (length(args) >= 4L) {
  eval(parse(args[[4]]), setup)
} else {
  ns$bapp_app_object(
    setup$access_key,
    setup$scratch,
    host = "127.0.0.1",
    port = port
  )
}
shiny::runApp(app, host = "127.0.0.1", port = port, launch.browser = FALSE)
