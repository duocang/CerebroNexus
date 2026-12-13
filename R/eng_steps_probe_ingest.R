# The `probe` and `ingest` steps (spec 6.6): what runs when the executor
# reaches them. The source comes from the recipe; the result goes in the
# step's directory.

#' Open the source a recipe names
#'
#' Checks first that the file is the one the recipe saw (its identity), so a
#' changed file is never read as if it were the old one.
#' @param source A recipe's `d.source`.
#' @param check_format Whether the format the recipe names must be what the
#'   source holds. `probe` does not check: it is the step that finds out.
#' @noRd
eng_source_open <- function(source, check_format = TRUE) {
  if (identical(source$kind, "object")) {
    return(eng_source(eng_object_get(source$id)))
  }
  if (identical(source$kind, "example")) {
    path <- eng_example_path(source$id)
  } else {
    path <- source$path
    changed <- eng_identity_changed(path, source$identity)
    if (length(changed)) {
      eng_abort(
        sprintf(
          "the source %s changed since it was added (%s)",
          path,
          paste(changed, collapse = ", ")
        ),
        class = "eng_source_changed",
        path = path,
        changed = changed
      )
    }
  }
  format <- source$format
  if (!is.null(format) && !is.character(format)) {
    format <- NULL
  }
  if (!check_format) {
    format <- NULL
  }
  eng_source(path, format = format)
}

# The examples shipped with the package, by id (the file name without
# extension).
eng_example_path <- function(id) {
  dir <- system.file("extdata", "examples", package = "CerebroNexus")
  hit <- list.files(dir, pattern = paste0("^", id, "\\."), full.names = TRUE)
  if (!length(hit)) {
    eng_abort(
      sprintf("there is no example %s", id),
      class = "eng_missing_file"
    )
  }
  hit[[1L]]
}

# What the source is, without reading a matrix: the format, the sizes, the
# assays and layers, the metadata columns and the embeddings.
eng_run_probe <- function(ctx) {
  src <- eng_source_open(ctx$dataset$source, check_format = FALSE)
  on.exit(src$release(), add = TRUE)
  meta <- src$meta()
  embeddings <- src$embeddings()
  info <- list(
    format = src$format(),
    kind = src$kind(),
    n_cells = length(src$cell_names()),
    layers = src$layers(),
    meta = lapply(meta, function(x) class(x)[[1L]]),
    embeddings = lapply(embeddings, function(x) as.integer(ncol(x)))
  )
  writeBin(
    charToRaw(enc2utf8(paste0(cnx_to_json(info), "\n"))),
    file.path(ctx$dir, "probe.json")
  )
  invisible(info)
}

# The staging fragment, in `fragment/` of the step's directory; what was left
# out and why in `ingest.json`.
eng_run_ingest <- function(ctx) {
  src <- eng_source_open(ctx$dataset$source)
  on.exit(src$release(), add = TRUE)
  out <- eng_ingest(
    src,
    file.path(ctx$dir, "fragment"),
    hooks = list(progress = ctx$progress, check = ctx$check),
    spatial = ctx$dataset$spatial,
    hla = ctx$dataset$content$hla
  )
  writeBin(
    charToRaw(enc2utf8(paste0(
      cnx_to_json(list(left_out = I(out$notes))),
      "\n"
    ))),
    file.path(ctx$dir, "ingest.json")
  )
  invisible(out)
}
