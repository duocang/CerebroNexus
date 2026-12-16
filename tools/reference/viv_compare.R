# Rscript tools/reference/viv_compare.R /path/to/8.8.0
# Run from the new package root. Both readers use exactly the same bytes.
legacy <- commandArgs(TRUE)[[1]]
pkgload::load_all(quiet = TRUE)
source("tests/testthat/helper-img-tiff.R")
old <- new.env()
for (file in c("ome_tiff_core.R", "func_spatial_helpers.R")) {
  sys.source(file.path(legacy, "inst/viewer/spatial", file), old)
}
sys.source(file.path(legacy, "R/spatial_image_manifest.R"), old)
local({
  dir <- withr::local_tempdir()
  path <- file.path(dir, "mosaic_DAPI.ome.tif")
  write_test_tiff(
    path, tiff_test_planes(40L, 30L, 3L), compression = "deflate",
    names = c("DAPI", "CD3", "CD20"), colors = c("65535", "16711935", "-16776961")
  )
  info <- old$.omeTiffInfo(path)
  reader <- old$.omeTiffTileReader(info)
  now <- open_tiff(path)
  count <- 0L
  for (channel in 1:3) for (level in 1:3) {
    for (tx in seq_len(ceiling(info$levels[[level]]$width / 16)) - 1L) {
      for (ty in seq_len(ceiling(info$levels[[level]]$height / 16)) - 1L) {
        q <- list(channel = channel, level = level, tx = tx, ty = ty)
        bytes <- reader$read(list(q))[[1L]]
        stopifnot(length(bytes) > 0, identical(tile_bytes(now, channel, level, tx, ty), bytes))
        count <- count + 1L
      }
    }
  }
  stopifnot(count == 27L)
  channels <- readOmeTiffInfo(path)$channels
  for (i in 1:3) {
    stopifnot(identical(info$channels[[i]]$name, channels$name[i]))
    stopifnot(identical(info$channels[[i]]$color, channels$color[i]))
  }
  vertices <- data.frame(
    cell_barcode = rep(c("a", "b"), each = 3), part = "1",
    x = c(1, 4, 3, 5, 6, 9), y = c(2, 1, 8, 4, 8, 6)
  )
  before <- old$spatial_cell_boundaries(vertices, c("a", "b"))
  names(vertices)[1] <- "cell"
  output <- file.path(dir, "shape.cnx")
  w <- cnxWriter(output, c("a", "b"))
  w$add_section("s", rows = 1:2, xy = cbind(1:2, 1:2), boundaries = vertices)
  w$finalize()
  resource <- cnx_read_json(file.path(output, "manifest.json"))$spatial$sections[[1]]$boundaries$res
  after <- cnx_read_packed(file.path(output, resource$path), resource$parts, resource$codec)
  stopifnot(identical(as.numeric(after$xy), as.vector(rbind(before$x, before$y))))
  map <- matrix(c(2, 0, 0, 0, 2, 0, 4, 6, 1), 3)
  csv <- file.path(dir, "micron_to_mosaic_pixel_transform.csv")
  write.table(map, csv, row.names = FALSE, col.names = FALSE)
  before <- solve(old$.spatialImageAlignment(map, "reference"))
  after <- eng_image_registration(eng_platform_registration(path, NULL))
  stopifnot(isTRUE(all.equal(as.vector(before[1:2, ]), after)))
  cat(count, "tiles, 3 channel names and colours, 6 vertices and affine agree\n")
})
