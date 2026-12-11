# The Seurat adapter (spec 6.8): what a Seurat object holds, in the shapes
# `eng_source()` documents. Fields are fetched with the functions of
# `R/seurat_utils.R` and `R/visium_objects.R` that already know the layouts of
# Seurat 5 (split layers, Visium slices, FOVs); nothing is written anywhere
# except the tissue pictures, which go to a temporary directory for the writer
# to take.

eng_seurat_adapter <- function(object) {
  if (!requireNamespace("SeuratObject", quietly = TRUE)) {
    eng_abort(
      "the SeuratObject package is needed",
      class = "eng_missing_package"
    )
  }
  cells <- as.character(SeuratObject::Cells(object))
  pictures <- NULL

  list(
    kind = "seurat",
    cell_names = function() cells,
    meta = function() {
      m <- as.data.frame(object@meta.data, stringsAsFactors = FALSE)
      if (!identical(rownames(m), cells)) {
        if (!setequal(rownames(m), cells) || anyDuplicated(rownames(m))) {
          eng_abort(
            "the cell metadata does not describe the cells of the object",
            class = "eng_bad_source"
          )
        }
        m <- m[cells, , drop = FALSE]
      }
      rownames(m) <- NULL
      m
    },
    embeddings = function() {
      out <- lapply(names(object@reductions), function(nm) {
        object@reductions[[nm]]@cell.embeddings
      })
      stats::setNames(out, names(object@reductions))
    },
    layers = function() eng_seurat_layers(object),
    expression = function(assay, layer) {
      eng_seurat_expression(object, cells, assay, layer)
    },
    spatial = function() {
      if (is.null(pictures)) {
        pictures <<- tempfile("eng-pictures-")
        dir.create(pictures)
      }
      eng_seurat_spatial(object, cells, pictures)
    },
    misc = function() as.list(object@misc)
  )
}

eng_seurat_layers <- function(object) {
  assays <- names(object@assays)
  info <- lapply(assays, function(a) {
    assay <- object[[a]]
    layers <- as.character(SeuratObject::Layers(assay))
    # a layer split by sample, counts.1 and counts.2, joins to counts
    root <- sub("\\.[^.]+$", "", layers)
    part <- layers != root & as.integer(table(root)[root]) > 1L
    list(
      class = class(assay)[[1L]],
      layers = layers,
      logical = sort(unique(c(layers[!part], root[part])), method = "radix"),
      features = as.integer(nrow(assay))
    )
  })
  list(
    default_assay = SeuratObject::DefaultAssay(object),
    assays = stats::setNames(info, assays)
  )
}

eng_seurat_expression <- function(object, cells, assay, layer) {
  resolved <- .getExpressionMatrix(
    seurat = object,
    assay = assay,
    slot = layer,
    join_samples = TRUE,
    layer_argument = "slot",
    return_resolution = TRUE
  )
  data <- .validate_expression_cells(
    expression_data = resolved$data,
    object_cells = cells,
    assay = assay,
    requested_layer = resolved$requested,
    resolved_layer = resolved$resolved
  )
  if (!inherits(data, "dgCMatrix")) {
    data <- methods::as(data, "CsparseMatrix")
  }
  attr(data, "layer") <- resolved$resolved
  data
}

# Sections: the coordinates of every spatial reduction and image, with the
# pictures, boundaries and molecules an image brings. A Visium slice has its
# spots as (column, row) pixels, rows counting downwards (`y_axis = "down"`);
# a FOV and a reduction have y up.
eng_seurat_spatial <- function(object, cells, pictures) {
  images <- tryCatch(
    as.character(SeuratObject::Images(object)),
    error = function(e) character()
  )
  reductions <- tryCatch(
    as.character(SeuratObject::Reductions(object)),
    error = function(e) character()
  )
  reductions <- Filter(
    function(name) {
      dims <- tryCatch(
        dim(SeuratObject::Embeddings(object[[name]])),
        error = function(e) NULL
      )
      tolower(name) == "spatial" &&
        !name %in% images &&
        length(dims) == 2L &&
        dims[[2L]] >= 2L
    },
    reductions
  )
  # a one-row stand-in for the matrix: the helpers only look at its cells
  stand_in <- Matrix::sparseMatrix(
    i = integer(),
    j = integer(),
    x = numeric(),
    dims = c(1L, length(cells)),
    dimnames = list("x", cells)
  )
  sections <- list()
  for (name in reductions) {
    emb <- SeuratObject::Embeddings(object[[name]])
    sections[[name]] <- list(
      name = name,
      cells = rownames(emb),
      xy = unname(emb[, 1:2, drop = FALSE]),
      y_axis = "up",
      images = list(),
      boundaries = NULL,
      molecules = NULL,
      from = paste0("reduction.", name)
    )
  }
  for (name in images) {
    got <- .getSpatialData(
      object,
      image = name,
      layer = "data",
      expression_data = stand_in,
      expression_layer = "data"
    )
    coords <- got$coordinates
    visium <- .isSeuratVisiumImage(object[[name]])
    boundaries <- .getSpatialBoundaries(object, name, rownames(coords))
    if (!is.null(boundaries)) {
      names(boundaries)[names(boundaries) == "cell_barcode"] <- "cell"
    }
    sections[[name]] <- list(
      name = name,
      cells = as.character(coords[[".cell"]]),
      xy = cbind(as.numeric(coords$x), as.numeric(coords$y)),
      y_axis = if (visium) "down" else "up",
      images = if (visium) {
        eng_seurat_picture(object[[name]], coords, pictures, name)
      } else {
        list()
      },
      boundaries = boundaries,
      molecules = .getSpatialMolecules(object, name),
      from = paste(unique(coords[[".coordinate_source"]]), collapse = ",")
    )
  }
  unname(sections)
}

# The tissue picture of a Visium slice as a PNG on disk and the affine that
# puts its pixels over the spots.
eng_seurat_picture <- function(image, coords, dir, name) {
  pixels <- methods::slot(image, "image")
  if (
    !is.array(pixels) || length(dim(pixels)) != 3L || dim(pixels)[[3L]] < 3L
  ) {
    return(list())
  }
  picked <- .visiumPickScale(
    methods::slot(image, "scale.factors"),
    width = dim(pixels)[[2L]],
    height = dim(pixels)[[1L]],
    xy = cbind(coords$x, coords$y)
  )
  if (is.null(picked)) {
    return(list())
  }
  file <- file.path(dir, paste0(make.names(name), "-", picked$label, ".png"))
  png::writePNG(pmin(pmax(pixels[,, 1:3, drop = FALSE], 0), 1), file)
  list(list(
    file = file,
    label = picked$label,
    affine = c(1 / picked$scale, 0, 0, 1 / picked$scale, 0, 0)
  ))
}
