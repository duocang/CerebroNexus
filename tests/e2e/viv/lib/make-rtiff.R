# Writes the data set the R tile route is tried on (VIV-13j): one section with one tiled OME-TIFF, 1536 x 1024, 4 channels
# of 16-bit samples in 256-pixel tiles and 3 levels, whose samples are `tiff_test_planes` ((7 x + 13 y + 1000 c) mod 65536).
#   Rscript make-rtiff.R <package root> <folder>
args <- commandArgs(TRUE)
root <- normalizePath(args[[1]], winslash = "/")
out <- normalizePath(args[[2]], winslash = "/")
stopifnot(file.exists(file.path(root, "DESCRIPTION")))
suppressMessages(pkgload::load_all(root, quiet = TRUE))
for (f in c("helper-cnx.R", "helper-img-tiff.R", "helper-vapp-tile.R")) {
  source(file.path(root, "tests", "testthat", f), local = TRUE)
}
size <- as.integer(strsplit(Sys.getenv("CNX_VIV_RTIFF_SIZE", "1536,1024"), ",")[[1]])
tif <- file.path(out, "rtiff.ome.tif")
write_test_tiff(
  tif,
  tiff_test_planes(size[[1]], size[[2]], 4L),
  levels = 3L,
  tile = 256L,
  names = c("DAPI", "CD3", "CD8", "PANCK")
)
path <- file.path(out, "rtiff.cnx")
w <- cnxWriter(path, cnx_test_cells(20L))
w$dataset("rtiff")
w$add_section(
  "s",
  rows = seq_len(20L),
  xy = if ("spatial" %in% args) {
    cbind(seq(0, size[[1]], length.out = 20), seq(0, size[[2]], length.out = 20))
  } else cbind(seq_len(20L), seq_len(20L)),
  images = list(list(file = tif, label = "rtiff"))
)
w$finalize()
cat("wrote", path, "\n")
