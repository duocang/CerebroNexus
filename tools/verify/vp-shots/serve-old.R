# Starts the old Viewer (the frozen baseline checkout, read only) on one CRB file:
#   Rscript serve-old.R <checkout> <port> <crb> <label>
args <- commandArgs(TRUE)
suppressMessages(pkgload::load_all(args[[1L]], quiet = TRUE))
files <- stats::setNames(normalizePath(args[[3L]], winslash = "/"), args[[4L]])
welcome <- Sys.getenv("VP_WELCOME")
app <- launchCerebro(mode = "closed", crb_file_to_load = files,
  welcome_message = if (nzchar(welcome)) welcome else NULL)
shiny::runApp(app, host = "127.0.0.1", port = as.integer(args[[2L]]), launch.browser = FALSE)
