# Run against a private copy of 99f005820, with the prepared demo on the same
# volume. Keep the four files under extdata as required by the frozen viewer.
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 3:4)
old <- normalizePath(args[1], mustWork = TRUE)
x <- normalizePath(args[2], mustWork = TRUE)
stopifnot(read.dcf(file.path(old, "DESCRIPTION"))[1, "Version"] == "8.8.0")
dest <- file.path(old, "inst/extdata/examples/spatial/x5klocal")
if (!dir.exists(dest)) dir.create(dest, recursive = TRUE)
images <- list.files(file.path(x, "images"), pattern = "[.]ome[.]tif$", full.names = TRUE)
stopifnot(length(images) == 4L)
for (image in images) {
  path <- file.path(dest, basename(image))
  if (!file.exists(path)) stopifnot(file.link(image, path))
  stopifnot(file.size(image) == file.size(path))
}
pkgload::load_all(old, quiet = TRUE)
xenium5k_image <- "extdata/examples/spatial/x5klocal/morphology_focus_0000.ome.tif"
# Use the shipped app's channels and orientation. launchCerebro alone
# supplies the cell data but omits inst/app.R's demo image settings.
cfg <- readLines(file.path(old, "inst/app.R"))
Cerebro.options <- list()
eval(parse(text = cfg[282:307]))
stopifnot(length(Cerebro.options$spatial_images) == 1L)
f <- launchCerebro
b <- as.list(body(f))
idx <- which(vapply(b, function(x) grepl("^Cerebro.options <-", deparse(x)[1]), logical(1)))
stopifnot(length(idx) == 1L)
setup <- substitute(Cerebro.options <- c(Cerebro.options, opts), list(opts = Cerebro.options))
body(f) <- as.call(append(b, list(setup), after = idx))
file <- Sys.glob(file.path(x, "xenium5k/prepared/*.crb"))
if (length(args) == 4L) {
  # The separate large-examples data set starts with a small embedded bitmap.
  file <- normalizePath(args[4], mustWork = TRUE)
}
stopifnot(length(file) == 1L)
app <- f(mode = "closed", crb_file_to_load = c("Mouse brain 5K (Xenium Prime)" = file))
shiny::runApp(app, host = "127.0.0.1", port = as.integer(args[3]), launch.browser = FALSE)
