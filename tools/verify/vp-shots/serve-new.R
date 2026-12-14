# Starts the new Viewer of a checkout on an app folder (config.json inside):
#   Rscript serve-new.R <checkout> <config.json> <port>
args <- commandArgs(TRUE)
suppressMessages(pkgload::load_all(args[[1L]], quiet = TRUE))
# the worker processes of the long computations load the same source tree
options(
  cerebro.viewer_task_init = eval(
    bquote(function() pkgload::load_all(.(args[[1L]]), quiet = TRUE)),
    globalenv()
  )
)
shiny::runApp(vapp_app(args[[2L]]), host = "127.0.0.1", port = as.integer(args[[3L]]), launch.browser = FALSE)
