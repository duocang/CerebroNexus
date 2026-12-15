# The SingleCellExperiment adapter (spec 6.8): what an SCE or a
# SpatialExperiment holds, in the shapes `eng_source()` documents.
#
# * The main experiment is one assay ("main", or the experiment's own name);
#   every alternative experiment (CITE-seq antibodies, spike-ins, ...) is one
#   more assay, and its features are named `<experiment>:<feature>` so they
#   cannot be taken for features of the main experiment.
# * Coordinates: a SpatialExperiment's `spatialCoords()`, or the reduced
#   dimension called "spatial". Several sections are told apart by a column of
#   the cell data (`split_by`; `library_id` / `sample_id` of a SpatialExperiment
#   by default). Tissue pictures come from `imgData()` or from
#   `metadata(sce)$spatial_images` (what the h5ad reader leaves there).

eng_sce_adapter <- function(object) {
  for (pkg in c("SingleCellExperiment", "SummarizedExperiment")) {
    if (!requireNamespace(pkg, quietly = TRUE)) {
      eng_abort(
        sprintf("the %s package is needed", pkg),
        class = "eng_missing_package"
      )
    }
  }
  cells <- colnames(object)
  if (is.null(cells)) {
    eng_abort("the object has no cell names", class = "eng_bad_source")
  }
  main <- SingleCellExperiment::mainExpName(object)
  if (is.null(main) || !nzchar(main)) {
    main <- "main"
  }
  pictures <- NULL

  list(
    kind = "sce",
    cell_names = function() cells,
    meta = function() {
      m <- as.data.frame(
        SummarizedExperiment::colData(object),
        optional = TRUE,
        stringsAsFactors = FALSE
      )
      rownames(m) <- NULL
      m
    },
    embeddings = function() {
      out <- lapply(SingleCellExperiment::reducedDims(object), function(m) {
        m <- as.matrix(m)
        if (is.null(rownames(m))) {
          rownames(m) <- cells
        }
        m
      })
      as.list(out)
    },
    layers = function() eng_sce_layers(object, main),
    expression = function(assay, layer, ...) {
      eng_sce_expression(object, cells, main, assay, layer)
    },
    spatial = function(split_by = NULL, reductions = NULL) {
      if (is.null(pictures)) {
        pictures <<- tempfile("eng-pictures-")
        dir.create(pictures)
      }
      eng_sce_spatial(object, cells, split_by, pictures, reductions)
    },
    misc = function() as.list(object@metadata)
  )
}

eng_sce_layers <- function(object, main) {
  one <- function(x, class) {
    names <- SummarizedExperiment::assayNames(x)
    list(
      class = class,
      layers = names,
      logical = names,
      features = as.integer(nrow(x))
    )
  }
  assays <- list(one(object, class(object)[[1L]]))
  names(assays) <- main
  for (name in SingleCellExperiment::altExpNames(object)) {
    assays[[name]] <- one(SingleCellExperiment::altExp(object, name), "altExp")
  }
  list(default_assay = main, assays = assays)
}

eng_sce_expression <- function(object, cells, main, assay, layer) {
  alt <- !identical(assay, main)
  source <- if (alt) {
    if (!assay %in% SingleCellExperiment::altExpNames(object)) {
      eng_abort(
        sprintf(
          "the object has no experiment %s; it has %s",
          deparse(assay),
          paste(
            c(main, SingleCellExperiment::altExpNames(object)),
            collapse = ", "
          )
        ),
        class = "eng_bad_source"
      )
    }
    SingleCellExperiment::altExp(object, assay)
  } else {
    object
  }
  have <- SummarizedExperiment::assayNames(source)
  if (!layer %in% have) {
    eng_abort(
      sprintf(
        "the experiment %s has no assay %s; it has %s",
        deparse(assay),
        deparse(layer),
        paste(have, collapse = ", ")
      ),
      class = "eng_bad_source"
    )
  }
  data <- SummarizedExperiment::assay(source, layer)
  if (alt) {
    rownames(data) <- paste0(assay, ":", rownames(source))
  }
  data <- .validate_expression_cells(
    expression_data = data,
    object_cells = cells,
    assay = assay,
    requested_layer = layer,
    resolved_layer = layer
  )
  data <- eng_as_dgc(data)
  attr(data, "layer") <- layer
  data
}

# Sections, see the file header.
eng_sce_spatial <- function(
  object,
  cells,
  split_by,
  pictures,
  reductions = NULL
) {
  meta <- SummarizedExperiment::colData(object)
  if (!is.null(split_by) && !split_by %in% names(meta)) {
    eng_abort(
      sprintf("`split_by` must be a column of the cell data: %s", split_by),
      class = "eng_bad_source"
    )
  }
  is_spe <- inherits(object, "SpatialExperiment") &&
    requireNamespace("SpatialExperiment", quietly = TRUE)
  from <- list()
  if (is_spe) {
    xy <- SpatialExperiment::spatialCoords(object)
    if (is.matrix(xy) && ncol(xy) >= 2L) {
      from[["spatial"]] <- list(
        xy = unname(xy[, 1:2, drop = FALSE]) + 0,
        sample = as.character(meta[["sample_id"]]),
        source = "spatialCoords"
      )
    }
  }
  dims <- SingleCellExperiment::reducedDims(object)
  for (name in names(dims)) {
    # the reductions the caller named, else one called "spatial" when the
    # object has no spatial coordinates of its own
    named <- if (is.null(reductions)) {
      tolower(name) == "spatial" && is.null(from[["spatial"]])
    } else {
      name %in% reductions
    }
    if (named) {
      m <- as.matrix(dims[[name]])
      if (ncol(m) >= 2L) {
        from[[name]] <- list(
          xy = unname(m[, 1:2, drop = FALSE]) + 0,
          sample = NULL,
          source = paste0("reducedDim.", name)
        )
      }
    }
  }
  library <- object@metadata$spatial_images
  frame <- object@metadata$spatial_coordinate_frame
  out <- list()
  for (name in names(from)) {
    f <- from[[name]]
    by <- if (!is.null(split_by)) {
      as.character(meta[[split_by]])
    } else if (!is.null(f$sample) && length(unique(f$sample)) > 1L) {
      f$sample
    } else if ("library_id" %in% names(meta) && length(library) != 1L) {
      as.character(meta[["library_id"]])
    } else {
      NULL
    }
    parts <- if (is.null(by)) {
      list(seq_along(cells))
    } else {
      levels <- unique(by[!is.na(by)])
      nums <- suppressWarnings(as.numeric(levels))
      levels <- if (!anyNA(nums)) {
        levels[order(nums)]
      } else {
        sort(levels, method = "radix")
      }
      stats::setNames(lapply(levels, function(l) which(by == l)), levels)
    }
    for (i in seq_along(parts)) {
      rows <- parts[[i]]
      section <- if (is.null(by)) name else names(parts)[[i]]
      one <- list(
        name = section,
        cells = cells[rows],
        xy = f$xy[rows, , drop = FALSE],
        y_axis = "up",
        images = list(),
        boundaries = NULL,
        molecules = NULL,
        from = f$source
      )
      if (is_spe) {
        sample <- if (is.null(f$sample)) NULL else unique(f$sample[rows])
        one$images <- eng_spe_picture(object, sample, pictures, section)
        if (length(one$images)) {
          # Visium: pixels with rows counting downwards
          one$y_axis <- "down"
        }
      } else if (!is.null(library)) {
        lib <- if (section %in% names(library)) {
          library[[section]]
        } else if (length(library) == 1L && is.null(by)) {
          library[[1L]]
        }
        one$images <- eng_metadata_pictures(lib, pictures, section)
        if (length(one$images) && !is.null(frame)) {
          one$from <- paste0(one$from, ",frame=", frame)
        }
      }
      out[[length(out) + 1L]] <- one
    }
  }
  out
}

# The picture of a Visium sample of a SpatialExperiment (the sharper one) as a
# PNG on disk with the affine that puts its pixels over the spots.
eng_spe_picture <- function(object, sample, dir, name) {
  info <- SpatialExperiment::imgData(object)
  if (is.null(sample) || length(sample) != 1L || !nrow(info)) {
    return(list())
  }
  rows <- which(as.character(info$sample_id) == sample)
  if (!length(rows)) {
    return(list())
  }
  labels <- as.character(info$image_id[rows])
  pick <- rows[[match(
    TRUE,
    labels == "hires",
    nomatch = match(TRUE, labels == "lowres", nomatch = 1L)
  )]]
  scale <- info$scaleFactor[[pick]]
  raster <- SpatialExperiment::imgRaster(info$data[[pick]])
  if (is.null(raster) || !is.finite(scale) || scale <= 0) {
    return(list())
  }
  file <- file.path(
    dir,
    paste0(make.names(name), "-", as.character(info$image_id[[pick]]), ".png")
  )
  colors <- grDevices::col2rgb(as.vector(as.matrix(raster))) / 255
  png::writePNG(
    array(
      c(colors["red", ], colors["green", ], colors["blue", ]),
      dim = c(nrow(raster), ncol(raster), 3L)
    ),
    file
  )
  list(list(
    file = file,
    label = as.character(info$image_id[[pick]]),
    affine = c(1 / scale, 0, 0, 1 / scale, 0, 0)
  ))
}

# Pictures the h5ad reader left in `metadata(sce)$spatial_images`: per
# library, `list(<label> = list(histology_image = <PNG data URI>,
# histology_image_bounds = c(xmin, xmax, ymin, ymax), image_label))`. The
# bounds are in the frame of the stored coordinates (y up).
eng_metadata_pictures <- function(library, dir, name) {
  out <- list()
  for (entry in library) {
    uri <- entry[["histology_image"]]
    bounds <- unname(entry$histology_image_bounds)
    if (!is.character(uri) || length(bounds) != 4L) {
      next
    }
    raw <- jsonlite::base64_dec(sub("^data:[^,]*,", "", uri))
    size <- eng_png_size(raw)
    if (is.null(size)) {
      next
    }
    label <- entry$image_label %||% paste0("image", length(out) + 1L)
    file <- file.path(
      dir,
      paste0(make.names(name), "-", make.names(label), ".png")
    )
    writeBin(raw, file)
    out[[length(out) + 1L]] <- list(
      file = file,
      label = label,
      affine = c(
        (bounds[[2L]] - bounds[[1L]]) / size[[1L]],
        0,
        0,
        (bounds[[4L]] - bounds[[3L]]) / size[[2L]],
        bounds[[1L]],
        -bounds[[4L]]
      )
    )
  }
  out
}

# Width and height of a PNG from its header; NULL when it is not one.
eng_png_size <- function(raw) {
  if (
    length(raw) < 24L ||
      !identical(
        raw[1:8],
        as.raw(c(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
      )
  ) {
    return(NULL)
  }
  be <- function(b) sum(as.numeric(as.integer(b)) * 256^(3:0))
  c(be(raw[17:20]), be(raw[21:24]))
}
