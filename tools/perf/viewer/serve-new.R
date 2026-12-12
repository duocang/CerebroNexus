# Starts the new Viewer on an app folder (config.json inside):
#   Rscript serve-new.R <checkout> <config.json> <port>
args <- commandArgs(TRUE)
suppressMessages(pkgload::load_all(args[[1L]], quiet = TRUE))
shiny::runApp(vapp_app(args[[2L]]), host = "127.0.0.1", port = as.integer(args[[3L]]), launch.browser = FALSE)
