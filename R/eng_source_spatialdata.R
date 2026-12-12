# The SpatialData adapter (spec 6.8): the cell-by-gene table of a SpatialData
# store (a `.zarr` directory, or a `.zip` of one) with the coordinates of its
# cells and the tissue pictures that sit in each section's coordinate system.
# `readSpatialDataAsSCE()` reads them (natively, no Python); the SCE adapter
# serves the result. The section of a cell is the table's region column, which
# lands in `library_id`, so `spatial()` gives one section per region without a
# `split_by`.

eng_spatialdata_adapter <- function(path) {
  sce <- readSpatialDataAsSCE(path, spatial_images = "auto")
  adapter <- eng_sce_adapter(sce)
  adapter$kind <- "spatialdata"
  adapter
}
