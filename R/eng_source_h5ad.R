# The h5ad and h5mu adapter (spec 6.8, decision 19). The file is read the way
# the Builder always read large files, by `readH5adAsSCE(.metadata_only =
# TRUE)`: cell data, gene data, embeddings, spatial coordinates and pictures,
# trajectories and receptor data, but no matrix. The SCE adapter serves those.
# The matrix is read when `expression()` asks for it, and never turned into a
# Seurat object (that was the old route: `convertSCEToSeurat()` on the whole
# matrix).
#
# * `layers()`: one assay for the expression modality ("main" for an h5ad file,
#   the modality's name for an h5mu file) with the layers `X` and `layers/*`,
#   and one assay for each other modality of an h5mu file.
# * `expression(assay, layer, as)`: a matrix that fits in memory comes back as
#   a `dgCMatrix`; a larger CSR matrix (cells in the rows, which is how
#   scanpy writes it) as a streaming source that reads blocks of cells. `as`
#   chooses: "auto" by the number of stored values
#   (`options(cerebro.eng_stream_nnz = 2^26)`), "memory" or "stream". A CSC or
#   dense matrix is always read whole.
#
# This is the only engine file that may use the HDF5 packages (the rules
# check).

eng_h5_adapter <- function(path, container) {
  .h5adRequire()
  sce <- readH5adAsSCE(
    path,
    .metadata_only = TRUE,
    .deferred_facts = FALSE,
    spatial_images = FALSE
  )
  inner <- eng_sce_adapter(sce)
  modality <- sce@metadata$.h5ad_modality
  root <- if (!is.null(modality)) paste0("mod/", modality)
  main <- if (is.null(modality)) "main" else modality
  cells <- colnames(sce)
  genes <- rownames(sce)
  ctx <- .h5adContext(path, root = root)
  misc <- inner$misc
  inner$misc <- function() {
    out <- misc()
    out$cerebro_spatial_images <- eng_h5_platform_refs(ctx)
    out
  }

  layers_of <- function(ctx, assays, n_cells, n_genes) {
    info <- lapply(assays, function(layer) {
      at <- if (identical(layer, "X")) "X" else paste0("layers/", layer)
      encoding <- .h5adEncoding(ctx, at)
      stored <- if (encoding %in% c("csr_matrix", "csc_matrix")) {
        major <- if (identical(encoding, "csr_matrix")) n_cells else n_genes
        as.numeric(.h5adRead(
          ctx,
          paste0(at, "/indptr"),
          start = major + 1,
          count = 1,
          bit64conversion = "double"
        ))
      } else {
        as.numeric(n_cells) * as.numeric(n_genes)
      }
      list(path = at, encoding = encoding, stored = stored)
    })
    stats::setNames(info, assays)
  }
  deferred <- sce@metadata[[".cerebro_deferred_h5ad"]]
  main_layers <- layers_of(ctx, deferred$assays, length(cells), length(genes))
  others <- eng_h5_other_modalities(path, modality)

  # The tissue pictures are the slow part of a spatial file (each is decoded
  # and encoded again); they are read when the sections are asked for.
  with_pictures <- NULL
  inner$spatial <- function(split_by = NULL, reductions = NULL) {
    if (is.null(with_pictures)) {
      object <- sce
      images <- .h5adReadSpatialImages(ctx, "auto", FALSE)
      if (length(images)) {
        object@metadata$spatial_images <- images
      }
      with_pictures <<- eng_sce_adapter(object)
    }
    with_pictures$spatial(split_by, reductions)
  }
  inner$kind <- container
  inner$layers <- function() {
    one <- function(names, features, stored = NULL) {
      list(
        class = container,
        layers = names,
        logical = names,
        features = as.integer(features),
        stored = stored
      )
    }
    # `stored`: how many values each matrix keeps (the non-zero ones of a sparse
    # matrix); the build sizes its memory by it
    assays <- list(one(
      names(main_layers),
      length(genes),
      lapply(main_layers, function(info) info$stored)
    ))
    names(assays) <- main
    for (name in names(others)) {
      assays[[name]] <- one(others[[name]]$layers, others[[name]]$n_genes)
    }
    list(default_assay = main, assays = assays)
  }
  inner$expression <- function(
    assay,
    layer,
    as = c("auto", "memory", "stream")
  ) {
    as <- match.arg(as)
    if (!identical(assay, main)) {
      return(eng_h5_other_expression(path, others, cells, assay, layer))
    }
    info <- main_layers[[layer]]
    if (is.null(info)) {
      eng_abort(
        sprintf(
          "the file has no matrix %s; it has %s",
          deparse(layer),
          paste(names(main_layers), collapse = ", ")
        ),
        class = "eng_bad_source"
      )
    }
    limit <- getOption("cerebro.eng_stream_nnz", 2^26)
    stream <- switch(
      as,
      stream = TRUE,
      memory = FALSE,
      info$stored > limit
    )
    if (stream) {
      if (!identical(info$encoding, "csr_matrix")) {
        eng_abort(
          sprintf(
            "%s is stored %s, and only a CSR matrix (cells in the rows) can be streamed",
            info$path,
            info$encoding
          ),
          class = "eng_unsupported_source"
        )
      }
      return(eng_h5_stream(ctx, info$path, length(cells), genes))
    }
    data <- .h5adReadMatrix(ctx, info$path, length(cells), length(genes))
    dimnames(data) <- list(genes, cells)
    data <- eng_as_dgc(data)
    attr(data, "layer") <- layer
    data
  }
  inner
}

# A CSR matrix of an HDF5 file as a source of blocks of cells.
eng_h5_stream <- function(ctx, path, n_cells, genes) {
  source <- .h5adStreamSource(
    ctx$file,
    path,
    n_cells,
    length(genes),
    prefix = ctx$prefix
  )
  n_genes <- length(genes)
  read <- function(from, to) eng_h5_stream_block(source, from, to)
  out <- cnx_cell_source(
    n_cells = n_cells,
    n_genes = n_genes,
    read = read,
    nnz = source$nnz,
    genes = genes
  )
  out$csr <- source
  out$csr_helpers <- list(
    read_block = eng_h5_stream_block,
    .h5adStreamReadBlock = .h5adStreamReadBlock
  )
  out
}

eng_h5_stream_block <- function(source, from, to) {
  n_genes <- source$n_vars
  block <- .h5adStreamReadBlock(source, from - 1, to)
  n <- to - from + 1
  built <- tryCatch(
    methods::new(
      "dgCMatrix",
      i = block$gene,
      p = block$p,
      x = block$value,
      Dim = c(n_genes, as.integer(n))
    ),
    error = function(e) NULL
  )
  if (is.null(built)) {
    built <- Matrix::sparseMatrix(
      i = block$gene + 1L,
      j = rep.int(seq_len(n), diff(block$p)),
      x = block$value,
      dims = c(n_genes, as.integer(n))
    )
  }
  built
}

# The other modalities of an h5mu file (not the expression one, not the
# receptor one): name -> layers, number of features, where they are.
eng_h5_other_modalities <- function(path, main) {
  ctx <- .h5adContext(path)
  if (!.h5adHas(ctx, "mod")) {
    return(list())
  }
  names <- setdiff(.h5adChildren(ctx, "mod"), main)
  names <- names[tolower(names) != "airr"]
  out <- lapply(names, function(m) {
    sub <- .h5adContext(path, root = paste0("mod/", m))
    layers <- c(
      if (.h5adHas(sub, "X")) "X",
      if (.h5adHas(sub, "layers")) .h5adChildren(sub, "layers")
    )
    var <- .h5adReadDataFrame(sub, "var")
    list(root = paste0("mod/", m), layers = layers, n_genes = length(var$index))
  })
  stats::setNames(out, names)
}

# Another modality read whole, onto the cells of the expression modality (a
# cell the modality lacks has zeros). Its features are named
# `<modality>:<feature>`.
eng_h5_other_expression <- function(path, others, cells, assay, layer) {
  entry <- others[[assay]]
  if (is.null(entry)) {
    eng_abort(
      sprintf(
        "the file has no modality %s; it has %s",
        deparse(assay),
        paste(names(others), collapse = ", ")
      ),
      class = "eng_bad_source"
    )
  }
  ctx <- .h5adContext(path, root = entry$root)
  if (!layer %in% entry$layers) {
    eng_abort(
      sprintf(
        "the modality %s has no matrix %s; it has %s",
        deparse(assay),
        deparse(layer),
        paste(entry$layers, collapse = ", ")
      ),
      class = "eng_bad_source"
    )
  }
  obs <- .h5adReadDataFrame(ctx, "obs")$index
  var <- .h5adReadDataFrame(ctx, "var")$index
  at <- if (identical(layer, "X")) "X" else paste0("layers/", layer)
  data <- .h5adReadMatrix(ctx, at, length(obs), length(var))
  rownames(data) <- paste0(assay, ":", make.unique(var))
  colnames(data) <- obs
  if (!identical(obs, cells)) {
    where <- match(obs, cells)
    if (anyNA(where)) {
      eng_abort(
        sprintf(
          "the modality %s has cells the expression modality lacks",
          deparse(assay)
        ),
        class = "eng_bad_source"
      )
    }
    triplet <- methods::as(data, "TsparseMatrix")
    data <- Matrix::sparseMatrix(
      i = triplet@i + 1L,
      j = where[triplet@j + 1L],
      x = triplet@x,
      dims = c(nrow(data), length(cells)),
      dimnames = list(rownames(data), cells)
    )
  }
  data <- eng_as_dgc(data)
  attr(data, "layer") <- layer
  data
}
