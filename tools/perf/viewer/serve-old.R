# Starts the old Viewer (the frozen baseline checkout) on CRB files:
#   Rscript serve-old.R <checkout> <port> <crb> [<other crb>]
args <- commandArgs(TRUE)
suppressMessages(pkgload::load_all(args[[1L]], quiet = TRUE))
# the Viewer opens the last file of the list first, so the data set to measure goes last
files <- c("Main dataset" = normalizePath(args[[3L]], winslash = "/"))
if (length(args) >= 4L) {
  files <- c("Other dataset" = normalizePath(args[[4L]], winslash = "/"), files)
}
app <- launchCerebro(mode = "closed", crb_file_to_load = files)
shiny::runApp(app, host = "127.0.0.1", port = as.integer(args[[2L]]), launch.browser = FALSE)
