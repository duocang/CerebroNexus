# From the current repository, serve a test stack in a disposable 8.8.0 copy.
# Input: old checkout, port, path to V1 TIFF, loopback URL or "time".
args <- commandArgs(TRUE)
stopifnot(length(args)==3L)
old <- normalizePath(args[1],mustWork=TRUE)
stopifnot(read.dcf(file.path(old,"DESCRIPTION"))[1,"Version"]=="8.8.0")
input <- args[3]
if (startsWith(input,"http://127.0.0.1:")) {
  options(cerebro.remote_image_hosts="127.0.0.1")
  image <- input
} else {
  image <- if (input=="time") "extdata/times.ome.tif" else "extdata/v1.ome.tif"
  out <- file.path(old,"inst",image)
  stopifnot(!file.exists(out))
  if (input=="time") {
    source("tests/testthat/helper-img-tiff.R")
    xml <- gsub("0.5","400",tiff_test_stack_xml(1L,1L,4L),fixed=TRUE)
    write_test_tiff(out,tiff_test_planes(40L,30L,4L),ome=xml)
  } else {
    stopifnot(file.copy(input,out))
  }
}
pkgload::load_all(old,quiet=TRUE)
opts <- list(spatial_images=list("Mouse brain (Xenium)"=list(fov=list(Morphology=list(path=image)))))
f <- launchCerebro
b <- as.list(body(f))
idx <- which(vapply(b,function(x)grepl("^Cerebro.options <-",deparse(x)[1]),logical(1)))
stopifnot(length(idx)==1)
body(f) <- as.call(append(b,list(substitute(Cerebro.options <- c(Cerebro.options,opts),list(opts=opts))),after=idx))
file <- file.path(old,"inst/extdata/examples/demo_spatial_xenium.crb")
app <- f(mode="closed",crb_file_to_load=c("Mouse brain (Xenium)"=file))
shiny::runApp(app,host="127.0.0.1",port=as.integer(args[2]),launch.browser=FALSE)
