# Run from the checkout with CNX_SD_ROOT containing the scverse sandbox extracts.
pkgload::load_all(".", quiet = TRUE)
root <- Sys.getenv("CNX_SD_ROOT")
stopifnot(dir.exists(root))
check_images <- function(sce) {
  refs <- S4Vectors::metadata(sce)$cerebro_spatial_images
  stopifnot(length(refs) > 0)
  seen <- 0L
  for (section in refs) for (ref in section) {
    if (basename(dirname(ref$path)) != "images") next
    seen <- seen + 1L
    image <- img_zarr_open(ref$path)
    bytes <- img_zarr_read_tile(image, 1, 1, 0, 0)
    stopifnot(length(bytes) > 0)
    print(c(basename(ref$path), image$width, image$height, length(bytes)))
  }
  stopifnot(seen > 0)
  refs
}
sce <- readSpatialDataAsSCE(file.path(Sys.getenv("CNX_SD_ROOT"), "visium_hd_4.0.1_io/data.zarr"), table = "cell_segmentations", spatial_images = "reference")
stopifnot(ncol(sce) == 84031)
refs <- check_images(sce)[[1]]
stopifnot(length(refs) == 2)
for (ref in refs) {
  img <- img_zarr_open(ref$path)
  map <- matrix(unlist(ref$registration), 2)
  extent <- map %*% c(img$width, img$height, 1)
  print(extent)
  stopifnot(all(map[, 3] == 0), all(abs(extent - c(21318, 19513)) < 8))
}
counts <- c(merfish = 2389, mibitof = 3309, mouse_liver = 3375, spacem_helanih3t3 = 14425)
for (sample in names(counts)) {
  path <- file.path(root, sample, "data.zarr")
  sce <- readSpatialDataAsSCE(path, spatial_images = "reference")
  xy <- SingleCellExperiment::reducedDim(sce, "spatial")
  stopifnot(ncol(sce) == counts[[sample]], all(is.finite(xy)))
  refs <- check_images(sce)
  cat(sample, ncol(sce), "\n")
  if (sample == "spacem_helanih3t3") {
    for (region in c("Slide2.B2.0.cells", "Slide2.H3.0.cells")) {
      cells <- readSpatialDataAsSCE(path, regions = region)
      loc <- SingleCellExperiment::reducedDim(cells, "spatial")
      stopifnot(ncol(cells) == sum(sce$region == region), all(is.finite(loc)))
      write.csv(loc, file.path(root, paste0(region, ".csv")))
    }
  }
}
