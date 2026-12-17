## SpatialData (.zarr) --------------------------------------------------------------
##
## A SpatialData store keeps its cell-by-gene table as an AnnData Zarr group
## under tables/<name>, and the spatial side next to it: shapes (spots or cell
## outlines, as parquet), points, images and the transformations that place each
## in a coordinate system. The table is read with the AnnData reader; this file
## adds the coordinates (from obsm["spatial"], or from the shapes the table
## annotates) and the tissue pictures that sit in a section's coordinate system.

#' 3x3 affine matrix of a list of NGFF coordinate transformations, acting on
#' (x, y, 1), for the transformations that matter here (identity, scale,
#' translation, a 2-D affine, and sequences of those). NULL for anything else.
#' @param transformations The `coordinateTransformations` list.
#' @param axes Axis names of the element, in the order the transformation uses.
#' @keywords internal
#' @noRd
.sdAffine <- function(transformations, axes) {
  result <- diag(3)
  if (!length(transformations)) {
    return(result)
  }
  position <- function(name) match(name, axes)
  for (transformation in transformations) {
    type <- as.character(transformation$type)
    step <- diag(3)
    if (identical(type, "identity")) {
      next
    } else if (identical(type, "scale")) {
      scale <- as.numeric(unlist(transformation$scale))
      sx <- scale[position("x")]
      sy <- scale[position("y")]
      step[1L, 1L] <- sx
      step[2L, 2L] <- sy
    } else if (identical(type, "translation")) {
      shift <- as.numeric(unlist(transformation$translation))
      step[1L, 3L] <- shift[position("x")]
      step[2L, 3L] <- shift[position("y")]
    } else if (identical(type, "affine")) {
      # The rows follow the output axes. Columns follow the input axes,
      # with the translation in the last column.
      axis_names <- function(side) {
        vapply(side$axes, function(a) if (is.list(a)) a$name else a, "")
      }
      from <- axis_names(transformation$input)
      to <- axis_names(transformation$output)
      xy <- c("x", "y")
      rows <- lapply(transformation$affine, function(row) as.numeric(unlist(row)))
      if (!all(xy %in% from) || !all(xy %in% to) ||
          length(rows) != length(to) || any(lengths(rows) != length(from) + 1L)) {
        return(NULL)
      }
      step[1:2, ] <- do.call(rbind, rows)[match(xy, to), c(match(xy, from), length(from) + 1L)]
      if (!all(is.finite(step))) return(NULL)
    } else if (identical(type, "sequence")) {
      inner <- .sdAffine(transformation$transformations, axes)
      if (is.null(inner)) {
        return(NULL)
      }
      step <- inner
    } else {
      return(NULL)
    }
    if (anyNA(step)) {
      return(NULL)
    }
    ## transformations in a list apply in order: the next one acts after this one
    result <- step %*% result
  }
  result
}

#' The coordinate systems an element is placed in, each with its own affine
#'
#' An element lists one transformation per coordinate system it is in (a
#' spatialdata-io Visium picture is in the section's system and in a "downscaled"
#' one); each entry leads to its own system and is not applied after the others.
#' @return Named list: system -> 3x3 affine matrix.
#' @keywords internal
#' @noRd
.sdSystems <- function(transformations, axes) {
  result <- list()
  for (entry in transformations) {
    system <- as.character(entry$output$name %||% "")
    affine <- .sdAffine(list(entry), axes)
    if (nzchar(system) && !is.null(affine)) {
      result[[system]] <- affine
    }
  }
  result
}

#' Centre of one geometry in WKB (point, polygon or multipolygon; the area-
#' weighted centroid of polygons).
#' @keywords internal
#' @noRd
.sdWkbCentre <- function(wkb) {
  position <- 1L
  read_int <- function(endian) {
    value <- readBin(
      wkb[position:(position + 3L)],
      "integer",
      size = 4L,
      endian = endian
    )
    position <<- position + 4L
    value
  }
  read_doubles <- function(n, endian) {
    value <- readBin(
      wkb[position:(position + 8L * n - 1L)],
      "double",
      n = n,
      size = 8L,
      endian = endian
    )
    position <<- position + 8L * n
    value
  }
  read_geometry <- function() {
    endian <- if (wkb[[position]] == 1L) "little" else "big"
    position <<- position + 1L
    type <- read_int(endian) %% 1000L
    if (type == 1L) {
      xy <- read_doubles(2L, endian)
      return(list(list(area = 0, x = xy[[1L]], y = xy[[2L]])))
    }
    if (type == 3L) {
      rings <- read_int(endian)
      pieces <- list()
      for (ring in seq_len(rings)) {
        n <- read_int(endian)
        coordinates <- matrix(
          read_doubles(2L * n, endian),
          ncol = 2L,
          byrow = TRUE
        )
        if (ring > 1L) {
          next
        }
        x <- coordinates[, 1L]
        y <- coordinates[, 2L]
        j <- c(seq_len(n)[-1L], 1L)
        cross <- x * y[j] - x[j] * y
        area <- sum(cross) / 2
        pieces[[1L]] <- if (abs(area) > 0) {
          list(
            area = abs(area),
            x = sum((x + x[j]) * cross) / (6 * area),
            y = sum((y + y[j]) * cross) / (6 * area)
          )
        } else {
          list(area = 1e-12, x = mean(x), y = mean(y))
        }
      }
      return(pieces)
    }
    if (type %in% c(4L, 5L, 6L, 7L)) {
      count <- read_int(endian)
      return(do.call(c, lapply(seq_len(count), function(i) read_geometry())))
    }
    stop("Unsupported WKB geometry type ", type, ".", call. = FALSE)
  }
  pieces <- read_geometry()
  weights <- vapply(pieces, function(p) p$area, numeric(1))
  if (sum(weights) <= 0) {
    weights <- rep(1, length(pieces))
  }
  c(
    x = sum(vapply(pieces, function(p) p$x, numeric(1)) * weights) /
      sum(weights),
    y = sum(vapply(pieces, function(p) p$y, numeric(1)) * weights) /
      sum(weights)
  )
}

#' The x and y of every geometry when all of them are little-endian 2-d WKB
#' points (21 bytes: byte order, type 1, two doubles), read in one pass; NULL
#' for anything else (polygons and the like go through .sdWkbCentre()).
#' @keywords internal
#' @noRd
.sdPointCentres <- function(geometry) {
  if (!length(geometry) || !all(lengths(geometry) == 21L)) {
    return(NULL)
  }
  bytes <- matrix(unlist(geometry, use.names = FALSE), nrow = 21L)
  header <- c(1L, 1L, 0L, 0L, 0L)
  if (!all(bytes[1:5, , drop = FALSE] == as.raw(header))) {
    return(NULL)
  }
  rbind(
    readBin(
      as.vector(bytes[6:13, ]),
      "double",
      n = ncol(bytes),
      endian = "little"
    ),
    readBin(
      as.vector(bytes[14:21, ]),
      "double",
      n = ncol(bytes),
      endian = "little"
    )
  )
}

#' Coordinates of a shapes element: a data frame of x, y and the element's index
#' column (when it has one).
#' @keywords internal
#' @noRd
.sdShapeCentres <- function(directory) {
  file <- file.path(directory, "shapes.parquet")
  if (!file.exists(file)) {
    stop("Shapes element without shapes.parquet: ", directory, call. = FALSE)
  }
  if (!requireNamespace("arrow", quietly = TRUE)) {
    stop(
      "The 'arrow' package is needed to read the shapes of a SpatialData store.",
      call. = FALSE
    )
  }
  table <- as.data.frame(arrow::read_parquet(file))
  centres <- .sdPointCentres(table$geometry)
  if (is.null(centres)) {
    centres <- vapply(table$geometry, .sdWkbCentre, numeric(2))
  }
  result <- data.frame(x = centres[1L, ], y = centres[2L, ])
  extra <- setdiff(names(table), c("geometry", "radius"))
  for (name in extra) {
    result[[name]] <- table[[name]]
  }
  result
}

#' @keywords internal
#' @noRd
.sdTables <- function(path) {
  tables <- file.path(path, "tables")
  if (!dir.exists(tables)) {
    return(character())
  }
  entries <- list.dirs(tables, recursive = FALSE, full.names = FALSE)
  entries[
    file.exists(file.path(tables, entries, "zarr.json")) |
      file.exists(file.path(tables, entries, ".zgroup"))
  ]
}

#' Pictures that sit in a section's coordinate system, as the payload the
#' converters embed: library -> label -> list(histology_image,
#' histology_image_bounds, image_label). Bounds are in the section's shape
#' coordinates, which is the space of the cell coordinates.
#' @keywords internal
#' @noRd
.sdImages <- function(
  path,
  regions,
  shape_meta,
  shape_region,
  which = "auto",
  verbose = FALSE,
  references = TRUE
) {
  images_dir <- file.path(path, "images")
  if (isFALSE(which) || !dir.exists(images_dir)) {
    return(list())
  }
  png_available <- requireNamespace("png", quietly = TRUE)
  result <- list()
  for (name in list.dirs(images_dir, recursive = FALSE, full.names = FALSE)) {
    directory <- file.path(images_dir, name)
    node <- tryCatch(.zarrNode(directory), error = function(e) NULL)
    ome <- node$attributes$ome %||% node$attributes
    scale <- ome$multiscales[[1L]]
    if (is.null(scale)) {
      next
    }
    axes <- vapply(scale$axes, function(a) as.character(a$name), character(1))
    ## the coordinate system the picture shares with the shapes of one region
    systems <- .sdSystems(scale$coordinateTransformations, axes)
    usable <- names(systems)[names(systems) %in% names(shape_region)]
    usable <- usable[!is.na(shape_region[usable])]
    if (!length(usable)) {
      next
    }
    target <- usable[[1L]]
    region <- shape_region[[target]]
    if (!region %in% regions) {
      next
    }
    level <- scale$datasets[[1L]]
    level_path <- file.path(directory, as.character(level$path))
    array_node <- tryCatch(.zarrNode(level_path), error = function(e) NULL)
    shape <- as.numeric(unlist(array_node$meta$shape))
    if (length(shape) != length(axes) || !all(c("x", "y") %in% axes)) next
    embed <- png_available && length(shape) == 3L && "c" %in% axes &&
      shape[[match("c", axes)]] == 3L && prod(shape) <= 3 * 1.6e7
    if (identical(which, "reference") || !embed) {
      if (!references) next
      transform <- .sdAffine(level$coordinateTransformations, axes)
      if (is.null(transform)) next
      map <- solve(shape_meta[[target]]) %*% systems[[target]] %*% transform
      result[[region]][[name]] <- list(
        path = normalizePath(directory, winslash = "/"),
        registration = as.list(as.numeric(map[1:2, ]))
      )
      next
    }
    pixels <- .zarrReadArray(level_path, array_node)
    ## dim (x, y, c) -> (y, x, c), the picture as rows then columns
    order <- match(c("y", "x", "c"), rev(axes))
    pixels <- aperm(pixels, order)
    storage.mode(pixels) <- "double"
    top <- suppressWarnings(max(pixels, na.rm = TRUE))
    if (is.finite(top) && top > 1) {
      pixels <- pixels / 255
    }
    pixels[pixels < 0] <- 0
    pixels[pixels > 1] <- 1
    height <- dim(pixels)[[1L]]
    width <- dim(pixels)[[2L]]

    to_system <- .sdAffine(level$coordinateTransformations, axes)
    placed <- systems[[target]]
    shape_to_system <- shape_meta[[target]]
    if (is.null(to_system) || is.null(placed) || is.null(shape_to_system)) {
      next
    }
    corners <- rbind(c(0, 0, 1), c(width, height, 1))
    mapped <- t(solve(shape_to_system) %*% placed %*% to_system %*% t(corners))
    bounds <- c(
      xmin = min(mapped[, 1L]),
      xmax = max(mapped[, 1L]),
      ymin = min(mapped[, 2L]),
      ymax = max(mapped[, 2L])
    )
    label <- if (grepl("hires", name, ignore.case = TRUE)) {
      "hires"
    } else if (grepl("lowres", name, ignore.case = TRUE)) {
      "lowres"
    } else {
      name
    }
    result[[region]][[label]] <- list(
      histology_image = .h5adImageDataUri(pixels),
      histology_image_bounds = bounds,
      image_label = label
    )
    if (verbose) {
      message("[INFO] Picture `", name, "` placed for `", region, "`.")
    }
  }
  if (identical(which, "reference")) return(result)
  if (identical(which, "auto")) {
    result <- lapply(result, function(libraries) {
      linked <- vapply(libraries, function(image) !is.null(image$path), logical(1))
      refs <- libraries[linked]
      libraries <- libraries[!linked]
      if (!length(libraries)) return(refs)
      c(refs, libraries[intersect(
        c("hires", "lowres", names(libraries)),
        names(libraries)
      )[1L]])
    })
  } else if (is.character(which)) {
    result <- lapply(result, function(libraries) {
      libraries[intersect(which, names(libraries))]
    })
    result <- Filter(length, result)
  }
  result
}

#' A zip archive, by its first bytes, for a store zipped under another name.
#' @keywords internal
#' @noRd
.sdIsZip <- function(path) {
  head <- tryCatch(readBin(path, "raw", n = 4L), error = function(e) raw())
  length(head) == 4L &&
    (identical(head, as.raw(c(0x50, 0x4b, 0x03, 0x04))) ||
      identical(head, as.raw(c(0x50, 0x4b, 0x05, 0x06))))
}

#' Unpack a .zip holding a SpatialData store into a temporary directory.
#' @return list(directory = the temporary directory, store = the .zarr inside).
#' @keywords internal
#' @noRd
.sdUnzip <- function(zip) {
  entries <- utils::unzip(zip, list = TRUE)$Name
  if (
    !length(entries) || any(grepl("(^|/)\\.\\.(/|$)|^/|^[A-Za-z]:", entries))
  ) {
    stop("`", zip, "` is not a safe zip of a SpatialData store.", call. = FALSE)
  }
  directory <- tempfile("spatialdata-")
  dir.create(directory)
  utils::unzip(zip, exdir = directory)
  markers <- list.files(
    directory,
    pattern = "^zarr\\.json$|^\\.zgroup$",
    recursive = TRUE,
    all.files = TRUE
  )
  roots <- unique(dirname(markers[
    basename(markers) %in% c("zarr.json", ".zgroup")
  ]))
  stores <- roots[vapply(
    roots,
    function(r) dir.exists(file.path(directory, r, "tables")),
    logical(1)
  )]
  if (!length(stores)) {
    unlink(directory, recursive = TRUE, force = TRUE)
    stop(
      "`",
      zip,
      "` holds no SpatialData store (no tables/ group).",
      call. = FALSE
    )
  }
  store <- stores[order(nchar(stores))][[1L]]
  list(
    directory = directory,
    store = normalizePath(file.path(directory, store), winslash = "/")
  )
}

#' Read a SpatialData store as a SingleCellExperiment
#'
#' @description
#' Reads the cell-by-gene table of a SpatialData \code{.zarr} store natively
#' (no Python), with the spatial coordinates of its cells and the tissue
#' pictures that sit in each section's coordinate system, so the result goes to
#' \code{\link{convertSCEToCerebro}} like any other SingleCellExperiment.
#'
#' @details
#' The table is an AnnData and is read as described in
#' \code{\link{readH5adAsSCE}}. Coordinates come from \code{obsm["spatial"]}
#' when the table has them (Visium); otherwise from the shapes element the table
#' annotates (MERFISH, Xenium and other cell-based technologies: the centre of
#' each shape, matched by the table's instance key). Coordinates are in the
#' units of the shapes element. The section of a cell is the table's region
#' column, copied to \code{colData$library_id}.
#'
#' Pictures with three channels are attached to the section whose coordinate
#' system they are placed in, as \code{metadata(sce)$spatial_images}, with their
#' extent worked out from the transformations. An element lists the coordinate
#' systems it is in, each with its own transformation (a spatialdata-io Visium
#' picture is in the section's system and in a "downscaled" one); a picture
#' is matched to its shapes through a system they share. Rows count downwards in
#' a picture's pixels, so when every section has its picture the spots and the
#' pictures are put in the Viewer's upright frame, \code{(x, -y)}, and
#' \code{metadata(sce)$spatial_coordinate_frame} says so. Points, labels, other
#' shapes and single-channel images are not read.
#'
#' Zarr v2 and v3 stores are read (including sharded arrays) with zstd, gzip,
#' Blosc (lz4, zstd or zlib) or no compression; any other codec stops with its
#' name. Blosc chunks are decoded in R, lz4 (the numcodecs default) at about
#' 4 MB/s of output: re-save a large store with zstd, or use an \code{.h5ad}
#' file.
#'
#' @param path A SpatialData \code{.zarr} directory, or a \code{.zip} of one (as the
#'   SpatialData sample datasets are distributed).
#' @param table Name of the table under \code{tables/}; by default \code{"table"}
#'   or the only one.
#' @param spatial_images \code{"auto"} (hires where there is one, otherwise
#'   lowres), a vector of image labels, or \code{FALSE} for none.
#'   Use \code{"reference"} with an unpacked directory to keep paths and
#'   registration matrices in \code{metadata(sce)$cerebro_spatial_images}.
#' @param regions Optional vector of region names. By default all are read.
#' @param verbose Print what was read.
#' @return A SingleCellExperiment.
#' @seealso \code{\link{convertSpatialDataToCerebro}}, \code{\link{readH5adAsSCE}}
#' @examplesIf nzchar(system.file(package = "SingleCellExperiment")) && nzchar(system.file(package = "arrow"))
#' \donttest{
#' ## A small SpatialData store (50 spots), zipped
#' sce <- readSpatialDataAsSCE(
#'   system.file("extdata/examples/small_spatialdata.zip", package = "CerebroNexus")
#' )
#' sce
#' }
#' @export
readSpatialDataAsSCE <- function(
  path,
  table = NULL,
  spatial_images = "auto",
  verbose = FALSE,
  regions = NULL
) {
  requested <- regions
  reference <- identical(spatial_images, "reference")
  archive <- FALSE
  if (
    is.character(path) &&
      length(path) == 1L &&
      file.exists(path) &&
      !dir.exists(path) &&
      (identical(tolower(tools::file_ext(path)), "zip") || .sdIsZip(path))
  ) {
    archive <- TRUE
    if (reference) stop("Unzip the store before referencing images.", call. = FALSE)
    unpacked <- .sdUnzip(path)
    on.exit(
      unlink(unpacked$directory, recursive = TRUE, force = TRUE),
      add = TRUE
    )
    path <- unpacked$store
  }
  if (!.zarrIsStore(path)) {
    stop("`path` must be a SpatialData .zarr directory.", call. = FALSE)
  }
  tables <- .sdTables(path)
  if (!length(tables)) {
    stop(
      "`",
      path,
      "` has no tables/ group; is it a SpatialData store?",
      call. = FALSE
    )
  }
  if (is.null(table)) {
    table <- if ("table" %in% tables) {
      "table"
    } else if (length(tables) == 1L) {
      tables
    } else {
      NULL
    }
    if (is.null(table)) {
      stop(
        "The store has several tables (",
        paste(tables, collapse = ", "),
        "); choose one with `table =`.",
        call. = FALSE
      )
    }
  }
  if (!table %in% tables) {
    stop(
      "Table `",
      table,
      "` not found; the store has: ",
      paste(tables, collapse = ", "),
      call. = FALSE
    )
  }
  root <- paste0("tables/", table)
  sce <- readH5adAsSCE(path, .root = root, verbose = verbose)
  ctx <- .zarrContext(path, root)
  attrs <- .zarrAttrs(ctx, "")
  spatial_attrs <- attrs$spatialdata_attrs %||% list()
  region_key <- attrs$region_key %||% spatial_attrs$region_key
  instance_key <- attrs$instance_key %||% spatial_attrs$instance_key
  regions <- as.character(unlist(attrs$region %||% spatial_attrs$region))
  cell_data <- SummarizedExperiment::colData(sce)

  cell_region <- if (
    !is.null(region_key) && region_key %in% colnames(cell_data)
  ) {
    as.character(cell_data[[region_key]])
  } else {
    rep(if (length(regions)) regions[[1L]] else NA_character_, ncol(sce))
  }
  if (!length(regions)) {
    regions <- unique(cell_region)
  }

  if (!is.null(requested)) {
    keep <- cell_region %in% requested
    if (!any(keep)) eng_abort("No cells in the requested regions", class = "eng_bad_source")
    cell_region <- cell_region[keep]
    sce <- sce[, keep]
    cell_data <- SummarizedExperiment::colData(sce)
    regions <- intersect(regions, requested)
  }
  ## shapes elements of the regions: where they sit in their coordinate system
  shape_meta <- list()
  shape_region <- character()
  for (region in regions) {
    directory <- file.path(path, "shapes", region)
    node <- tryCatch(.zarrNode(directory), error = function(e) NULL)
    if (is.null(node)) {
      next
    }
    axes <- as.character(unlist(node$attributes$axes %||% c("x", "y")))
    systems <- .sdSystems(node$attributes$coordinateTransformations, axes)
    for (system in names(systems)) {
      ## a system several regions share ("global") places no picture
      shape_region[[system]] <- if (
        system %in%
          names(shape_region) &&
          !identical(shape_region[[system]], region)
      ) {
        NA_character_
      } else {
        region
      }
      shape_meta[[system]] <- systems[[system]]
    }
  }

  ## coordinates
  coordinates <- if (
    "spatial" %in% SingleCellExperiment::reducedDimNames(sce)
  ) {
    SingleCellExperiment::reducedDim(sce, "spatial")
  } else {
    NULL
  }
  if (is.null(coordinates)) {
    matrix_xy <- matrix(NA_real_, nrow = ncol(sce), ncol = 2L)
    for (region in unique(cell_region[!is.na(cell_region)])) {
      directory <- file.path(path, "shapes", region)
      if (!dir.exists(directory)) {
        next
      }
      centres <- .sdShapeCentres(directory)
      rows <- which(cell_region == region)
      key <- if (
        !is.null(instance_key) && instance_key %in% colnames(cell_data)
      ) {
        cell_data[[instance_key]][rows]
      } else {
        seq_along(rows) - 1L
      }
      index <- if (!is.null(instance_key) && instance_key %in% names(centres)) {
        match(as.character(key), as.character(centres[[instance_key]]))
      } else {
        match(as.integer(key), seq_len(nrow(centres)) - 1L)
      }
      matrix_xy[rows, ] <- as.matrix(centres[index, c("x", "y")])
    }
    if (all(is.na(matrix_xy))) {
      coordinates <- NULL
    } else {
      dimnames(matrix_xy) <- list(colnames(sce), c("x", "y"))
      coordinates <- matrix_xy
    }
  }
  if (
    !is.null(requested) || reference || length(unique(cell_region[!is.na(cell_region)])) > 1L ||
      length(regions) > 1L
  ) {
    SummarizedExperiment::colData(sce)$library_id <- cell_region
  }
  images <- .sdImages(
    path,
    regions,
    shape_meta,
    shape_region,
    spatial_images,
    verbose,
    references = !archive
  )
  if (length(images)) {
    linked <- function(image) !is.null(image$path)
    refs <- Filter(length, lapply(images, function(group) Filter(linked, group)))
    if (length(refs)) sce@metadata$cerebro_spatial_images <- refs
    images <- Filter(length, lapply(images, function(group) Filter(Negate(linked), group)))
  }
  ## Pictures and spots share the store's pixel frame, rows counting downwards.
  ## When every section has its picture, put both in the Viewer's upright frame
  ## (y = -row), as the other Visium readers do.
  if (
    length(images) && is.null(sce@metadata$cerebro_spatial_images) &&
      !is.null(coordinates) &&
      all(unique(cell_region[!is.na(cell_region)]) %in% names(images))
  ) {
    coordinates <- .spatialPixelFlipY(coordinates)
    images <- lapply(images, lapply, function(image) {
      bounds <- image$histology_image_bounds
      image$histology_image_bounds <- c(
        xmin = bounds[["xmin"]],
        xmax = bounds[["xmax"]],
        ymin = -bounds[["ymax"]],
        ymax = -bounds[["ymin"]]
      )
      image
    })
    sce@metadata$spatial_coordinate_frame <- .spatialPixelFrame()
  }
  if (!is.null(coordinates)) {
    SingleCellExperiment::reducedDim(sce, "spatial") <- coordinates
  }
  if (length(images)) {
    sce@metadata$spatial_images <- images
  }
  sce <- eng_sd_labels(sce, path, spatial_images = if (archive) FALSE else spatial_images, table = table)
  if (!"spatial" %in% SingleCellExperiment::reducedDimNames(sce)) {
    message("[INFO] No spatial coordinates found for the cells of `", table, "`.")
  }
  sce
}

#' Convert a SpatialData store to a CNX data set
#'
#' @description
#' One-step route from a SpatialData store (a `.zarr` directory or a `.zip` of
#' one) to a `.cnx` data set. Like [exportFromSCE()] it is a short entry of the
#' build engine: the engine reads the store (the cell-by-gene table, its
#' regions as sections, and the pictures of the store), without Python.
#'
#' @param path A SpatialData `.zarr` directory or `.zip` file.
#' @param file The path of the data set: a directory whose name ends in
#'   `.cnx`.
#' @param assay Which matrix of the table to read; `"X"` by default.
#' @inheritParams convertH5adToCerebro
#' @inheritParams readSpatialDataAsSCE
#'
#' @return The path of the data set, invisibly.
#'
#' @seealso [readSpatialDataAsSCE()], [convertH5adToCerebro()]
#'
#' @md
#' @export
convertSpatialDataToCerebro <- function(
  path,
  file,
  assay = "X",
  experiment_name = NULL,
  organism = NULL,
  groups = NULL,
  main_group = NULL,
  cell_cycle = NULL,
  nUMI = NULL,
  nGene = NULL,
  add_all_meta_data = TRUE,
  projections = NULL,
  verbose = TRUE,
  regions = NULL,
  spatial_images = "auto",
  table = NULL
) {
  source <- eng_export_input(path, "path", "SpatialData")
  if (!is.null(regions) || !is.null(table) || !identical(spatial_images, "auto")) {
    source <- readSpatialDataAsSCE(
      source, table = table, spatial_images = spatial_images, regions = regions
    )
  }
  eng_export_build(
    source,
    file = file,
    experiment_name = experiment_name,
    organism = eng_export_organism(organism),
    groups = groups,
    main_group = main_group,
    cell_cycle = cell_cycle,
    nUMI = nUMI,
    nGene = nGene,
    add_all_meta_data = add_all_meta_data,
    layer = eng_export_text(assay, "assay"),
    projections = projections,
    verbose = verbose,
    lenient = TRUE
  )
}
