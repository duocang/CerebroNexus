## Bundle-safe coordinate and barcode-column recognition, and the
## coordinate-frame transform, shared by the Seurat exporter, the Builder and
## exported Apps. The runtime copies in inst/viewer/core/ are the single source;
## load both into one environment (the transform uses the contract's aliases)
## once per R process.
.spatialCoordinateContract <- local({
  contract <- NULL
  function() {
    if (is.null(contract)) {
      ## Cache only after both files have been sourced: a failed load must not
      ## leave a partial environment behind for later calls.
      loaded <- new.env(parent = baseenv())
      for (file in c(
        "spatial_coordinate_contract.R",
        "spatial_coordinate_transform.R"
      )) {
        sys.source(.cerebroPackageResource("viewer", "core", file), loaded)
      }
      contract <<- loaded
    }
    contract
  }
})

.spx_find_coordinate_columns <- function(...) {
  .spatialCoordinateContract()$.spx_find_coordinate_columns(...)
}

.spx_find_barcode_column <- function(...) {
  .spatialCoordinateContract()$.spx_find_barcode_column(...)
}

.spx_coordinate_transform_spec_normalize <- function(...) {
  .spatialCoordinateContract()$.spx_coordinate_transform_spec_normalize(...)
}

.spx_coordinate_transform_normalize <- function(...) {
  .spatialCoordinateContract()$.spx_coordinate_transform_normalize(...)
}

.spx_apply_coordinate_transform <- function(...) {
  .spatialCoordinateContract()$.spx_apply_coordinate_transform(...)
}

.spx_coordinate_transform_fingerprint <- function(...) {
  .spatialCoordinateContract()$.spx_coordinate_transform_fingerprint(...)
}
