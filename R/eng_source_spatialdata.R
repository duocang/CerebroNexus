# The SpatialData adapter (spec 6.8): the cell-by-gene table of a SpatialData
# store (a `.zarr` directory, or a `.zip` of one) with the coordinates of its
# cells and the tissue pictures that sit in each section's coordinate system.
# `readSpatialDataAsSCE()` reads them (natively, no Python); the SCE adapter
# serves the result. For 2D segmentation masks in a directory, the table's
# instance key selects a label, and regions in the same frame share a section.
# Other stores keep the original region-based sections.

eng_spatialdata_adapter <- function(path, regions = NULL, spatial_images = "auto") {
  sce <- readSpatialDataAsSCE(path, spatial_images = spatial_images, regions = regions)
  adapter <- eng_sce_adapter(sce)
  adapter$kind <- "spatialdata"
  adapter
}

# Read one label chunk at a time. A label can straddle chunk boundaries.
# Accumulate sums and counts before taking means, keyed by table instance id.
eng_sd_mask_centres <- function(directory, ids) {
  node <- .zarrNode(directory)
  meta <- node$meta
  shape <- as.integer(unlist(meta$shape))
  block <- as.integer(unlist(meta$chunks %||% meta$chunk_grid$configuration$chunk_shape))
  if (length(shape) != 2L || length(block) != 2L || any(block <= 0) ||
      identical(meta$order, "F") || length(meta$filters) ||
      any(vapply(meta$codecs, function(x) identical(x$name, "transpose"), logical(1)))) {
    eng_abort("Expected a row-major two-dimensional label array", class = "eng_bad_source")
  }
  dtype <- .zarrDtype(node)
  fill <- .zarrFill(dtype, meta$fill_value)
  shards <- Filter(function(x) identical(x$name, "sharding_indexed"), meta$codecs)
  keys <- unique(as.character(ids))
  totals <- matrix(0, length(keys), 3L)
  for (row in seq_len(ceiling(shape[1] / block[1])) - 1L) {
    for (col in seq_len(ceiling(shape[2] / block[2])) - 1L) {
      file <- file.path(directory, img_zarr_chunk_file(node, c(row, col)))
      if (!file.exists(file)) next
      bytes <- readBin(file, "raw", n = file.size(file))
      values <- if (length(shards)) {
        .zarrDecodeShard(bytes, shards[[1]]$configuration, dtype, block, fill)
      } else {
        .zarrDecodeChunk(bytes, node, dtype, block)
      }
      at <- which(is.finite(values) & values > 0)
      x <- col * block[2] + (at - 1L) %% block[2]
      y <- row * block[1] + (at - 1L) %/% block[2]
      index <- match(as.character(values[at]), keys)
      ok <- !is.na(index) & x < shape[2] & y < shape[1]
      if (!any(ok)) next
      sums <- rowsum(cbind(x[ok], y[ok], 1), index[ok], reorder = FALSE)
      i <- as.integer(rownames(sums))
      totals[i, ] <- totals[i, , drop = FALSE] + sums
    }
  }
  totals[totals[, 3] == 0, 3] <- NA_real_
  out <- totals[, 1:2, drop = FALSE] / totals[, 3]
  out[match(as.character(ids), keys), , drop = FALSE]
}

# Bind table instances by their declared label number. Row order is not
# meaningful in a segmentation table. Each system has one coordinate frame.
eng_sd_labels <- function(sce, path, regions = NULL, spatial_images = "auto", table = NULL) {
  tables <- .sdTables(path)
  if (!length(tables) || !dir.exists(file.path(path, "labels"))) return(sce)
  if (is.null(table)) table <- if ("table" %in% tables) "table" else tables[[1L]]
  attrs <- .zarrNode(file.path(path, "tables", table))$attributes
  spec <- attrs$spatialdata_attrs
  key <- attrs$instance_key %||% spec$instance_key
  by <- attrs$region_key %||% spec$region_key
  data <- SummarizedExperiment::colData(sce)
  if (is.null(key) || !key %in% names(data)) return(sce)
  group <- if (!is.null(by) && by %in% names(data)) {
    as.character(data[[by]])
  } else {
    one <- unlist(attrs$region %||% spec$region)
    if (length(one) != 1L) return(sce)
    rep(as.character(one), ncol(sce))
  }
  if (!is.null(regions)) {
    keep <- group %in% regions
    if (!any(keep)) eng_abort("No cells in the requested regions", class = "eng_bad_source")
    sce <- sce[, keep]
    data <- data[keep, , drop = FALSE]
    group <- group[keep]
  }
  available <- list.dirs(file.path(path, "labels"), recursive = FALSE, full.names = FALSE)
  chosen <- intersect(unique(group), available)
  if (!length(chosen)) return(sce)
  xy <- SingleCellExperiment::reducedDims(sce)[["spatial"]] %||% matrix(NA_real_, ncol(sce), 2)
  # A mask can list a private frame before the one used by the tissue
  # picture. Resolve frames independently of which channels are displayed.
  pictures <- list()
  images <- list.dirs(file.path(path, "images"), full.names = FALSE, recursive = FALSE)
  for (name in images) {
    directory <- file.path(path, "images", name)
    attrs <- .zarrNode(directory)$attributes
    scale <- (attrs$ome %||% attrs)$multiscales[[1L]]
    if (is.null(scale)) next
    axes <- vapply(scale$axes, function(a) if (is.list(a)) a$name else a, "")
    systems <- .sdSystems(scale$coordinateTransformations, axes)
    transform <- .sdAffine(scale$datasets[[1]]$coordinateTransformations, axes)
    if (!is.null(transform)) {
      pictures[[name]] <- list(path = directory, systems = systems, transform = transform)
    }
  }
  frames <- unique(unlist(lapply(pictures, function(pic) names(pic$systems))))
  section <- group
  refs <- sce@metadata$cerebro_spatial_images %||% list()
  for (region in chosen) {
    directory <- file.path(path, "labels", region)
    attrs <- .zarrNode(directory)$attributes
    scale <- (attrs$ome %||% attrs)$multiscales[[1L]]
    if (is.null(scale)) next
    axes <- vapply(scale$axes, function(a) if (is.list(a)) a$name else a, "")
    if (!identical(axes, c("y", "x"))) next
    level <- scale$datasets[[1L]]
    if (!level$path %in% list.dirs(directory, full.names = FALSE, recursive = FALSE)) next
    systems <- .sdSystems(scale$coordinateTransformations, axes)
    candidates <- intersect(names(systems), frames)
    target <- if (length(systems)) c(candidates, names(systems))[[1L]] else region
    transform <- .sdAffine(level$coordinateTransformations, axes)
    if (is.null(transform)) next
    if (length(systems)) transform <- systems[[target]] %*% transform
    rows <- which(group == region)
    centres <- eng_sd_mask_centres(file.path(directory, level$path), data[[key]][rows])
    mapped <- t(transform %*% t(cbind(centres, 1)))
    xy[rows, ] <- cbind(mapped[, 1], -mapped[, 2])
    section[rows] <- target
    if (!isFALSE(spatial_images) &&
        any(c("auto", "reference", region) %in% spatial_images)) {
      refs[[target]][[region]] <- list(path = directory, registration = as.list(as.numeric(transform[1:2, ])))
    }
  }
  if (all(is.na(xy))) return(sce)
  for (name in names(pictures)) {
    if (isFALSE(spatial_images) || !any(c("reference", "auto", name) %in% spatial_images)) next
    pic <- pictures[[name]]
    for (target in intersect(names(pic$systems), unique(section))) {
      map <- pic$systems[[target]] %*% pic$transform
      refs[[target]][[name]] <- list(path = pic$path, registration = as.list(as.numeric(map[1:2, ])))
    }
  }
  dimnames(xy) <- list(colnames(sce), c("x", "y"))
  SingleCellExperiment::reducedDim(sce, "spatial") <- xy
  SummarizedExperiment::colData(sce)$library_id <- section
  if (length(refs)) sce@metadata$cerebro_spatial_images <- refs
  sce
}
