# Compare full-resolution tiles with the independent tifffile conversion.
pkgload::load_all(".", quiet = TRUE)
source("tests/testthat/helper-img-tiff.R")
root <- Sys.getenv("CNX_SD_ROOT")
check <- function() {
  q <- open_tiff(file.path(root, "LuCa.qptiff"))
  ome <- open_tiff(file.path(root, "LuCa.ome.tif"))
  # LuCa stores its last reduction as strips, excluded by img_qpi_levels.
  stopifnot(q$format == "qptiff", length(q$channels) == 5, length(q$levels) == 5, length(ome$levels) == 6)
  print(vapply(q$channels, `[[`, character(1), "name"))
  for (im in list(q, ome)) {
    stopifnot(im$width == 24960, im$height == 34560, im$dtype == "u8",
              im$levels[[1]]$tile_w == 512, im$levels[[1]]$tile_h == 512)
  }
  values <- function(im, c, x, y) {
    b <- tile_bytes(im, c, 1, x, y)
    v <- img_tiff_tile_values(b, im$levels[[1]], im$dtype, im$byte_order)
    stopifnot(length(v) == 512^2)
    matrix(v, 512)[seq_len(min(512, im$width - x*512)), seq_len(min(512, im$height - y*512))]
  }
  for (c in 1:5) for (p in list(c(0,0), c(12,17), c(24,33), c(36,51), c(48,67))) {
    a <- values(q, c, p[1], p[2])
    b <- values(ome, c, p[1], p[2])
    stopifnot(identical(a,b))
    cat(c, p, range(a), "\n")
  }
}
check()
