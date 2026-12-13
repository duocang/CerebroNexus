# The `expression` step (spec 6.3, 6.6): the matrix of one assay and layer,
# written as an expression fragment. The matrix is read from the source in one
# pass (in memory, or in pieces of cells when it is too large), and the same
# pass counts the group statistics of the columns the step is given as its
# input (`eng_expression_input()`: the default grouping columns of the source,
# so the result is a function of the key). Grouping columns the recipe has
# besides those get their statistics from the `groupstats` step (E-10), which
# reads these blocks and not the source.

# The layer to read when the recipe does not name one: the processed values
# first (Seurat `data`, SCE `logcounts`, AnnData `X`), then the raw counts, then
# whatever the assay has first.
eng_default_layer <- function(entry) {
  have <- entry$logical %||% entry$layers
  want <- c("data", "logcounts", "X", "counts")
  hit <- intersect(want, have)
  if (length(hit)) hit[[1L]] else have[[1L]]
}

# The assay and layer the step reads, from the recipe or else the source's
# own default.
eng_expression_choice <- function(dataset, src) {
  layers <- src$layers()
  assay <- dataset$expression$assay %||% layers$default_assay
  if (is.null(assay) || is.null(layers$assays[[assay]])) {
    eng_abort(
      sprintf(
        "the source has no assay %s; it has %s",
        deparse(assay),
        paste(names(layers$assays), collapse = ", ")
      ),
      class = "eng_bad_source"
    )
  }
  layer <- dataset$expression$layer %||%
    eng_default_layer(layers$assays[[assay]])
  list(assay = assay, layer = layer)
}

# The fragment of an expression matrix: the cells, the grouping columns with
# their group statistics, and the blocks, in `fragment/` of the step's
# directory.
eng_run_expression <- function(ctx) {
  dataset <- ctx$dataset
  src <- eng_source_open(dataset$source)
  on.exit(src$release(), add = TRUE)
  choice <- eng_expression_choice(dataset, src)
  cells <- src$cell_names()
  groups <- names(ctx$input)
  w <- cnxWriter(
    file.path(ctx$dir, "fragment"),
    cells,
    fragment = TRUE,
    overwrite = TRUE
  )
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)
  if (length(groups)) {
    meta <- src$meta()
    missing <- setdiff(groups, names(meta))
    if (length(missing)) {
      eng_abort(
        sprintf(
          "the grouping column %s is not in the source",
          paste(missing, collapse = ", ")
        ),
        class = "eng_bad_recipe"
      )
    }
    for (g in groups) {
      w$add_meta(g, meta[[g]], group = TRUE)
    }
  }
  matrix <- src$expression(choice$assay, choice$layer)
  layer <- attr(matrix, "layer") %||% choice$layer
  # every block that is read reports and looks for a cancel request
  if (!inherits(matrix, "cnx_cell_source")) {
    matrix <- cnx_source_from_matrix(matrix, cells)
  }
  matrix <- eng_watch_source(
    matrix,
    list(progress = ctx$progress, check = ctx$check)
  )
  w$write_expression(
    matrix,
    name = choice$assay,
    assay = choice$assay,
    layer = layer
  )
  w$finalize()
  ok <- TRUE
  invisible(NULL)
}
