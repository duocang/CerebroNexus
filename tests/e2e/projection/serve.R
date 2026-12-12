# Starts the Viewer on an app folder for the end-to-end tests:
#   Rscript serve.R <package root> <config.json> <port>
args <- commandArgs(TRUE)
pkgload::load_all(args[[1]], quiet = TRUE)
shiny::runApp(
  vapp_app(args[[2]]),
  host = "127.0.0.1",
  port = as.integer(args[[3]]),
  launch.browser = FALSE
)
