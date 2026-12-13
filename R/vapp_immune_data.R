# What the immune repertoire page reads from a data set (ST-07): the per-sample
# tables, stacked once per data set and kept for the life of the process
# (spec 7.1, process level by fingerprint), and the questions the page's
# controls ask of the manifest.

VAPP_IMMUNE_KEEP <- 2L

# The stacked rows of the data set's immune repertoire tables, with the
# receptor (TCR or BCR) of every row and the row of its cell. NULL when the
# data set has no repertoire table.
vapp_immune_rows <- function(ds) {
  fingerprint <- ds$fingerprint
  held <- vapp_immune_store$rows[[fingerprint]]
  if (!is.null(held)) {
    return(held)
  }
  x <- vapp_immune_read(ds)
  if (!is.null(x)) {
    kept <- utils::tail(names(vapp_immune_store$rows), VAPP_IMMUNE_KEEP - 1L)
    vapp_immune_store$rows <- c(
      vapp_immune_store$rows[kept],
      stats::setNames(list(x), fingerprint)
    )
  }
  x
}

# the stacked rows of the last data sets the process read
vapp_immune_store <- new.env(parent = emptyenv())
vapp_immune_store$rows <- list()

vapp_immune_read <- function(ds) {
  entries <- Filter(
    function(t) identical(t[["kind"]], "immune_repertoire"),
    ds$manifest[["tables"]]
  )
  if (!length(entries)) {
    return(NULL)
  }
  pieces <- lapply(entries, function(t) {
    frame <- ds$table("immune_repertoire", t[["key"]])
    vapp_immune_piece(frame, t[["key"]][["sample"]])
  })
  x <- do.call(rbind, pieces)
  x$cell <- vapp_immune_cell_rows(ds, x$barcode)
  x$barcode <- NULL
  x$receptor <- cnx_immune_receptor(x)
  x
}

# One sample's table with the columns the page uses, whatever it was given.
vapp_immune_piece <- function(frame, sample) {
  pick <- function(name) {
    if (name %in% names(frame)) {
      as.character(frame[[name]])
    } else {
      rep(NA_character_, nrow(frame))
    }
  }
  data.frame(
    sample = rep(as.character(sample), nrow(frame)),
    barcode = pick("barcode"),
    CTgene = pick("CTgene"),
    CTnt = pick("CTnt"),
    CTaa = pick("CTaa"),
    CTstrict = pick("CTstrict"),
    stringsAsFactors = FALSE
  )
}

# The 0-based row of each barcode in the data set (NA: not a cell of it).
vapp_immune_cell_rows <- function(ds, barcodes) {
  match(barcodes, ds$cell_names()) - 1L
}

# What the controls of the page offer for a data set: the receptors it has,
# their chains, the samples, and the grouping columns.
vapp_immune_info <- function(ds) {
  im <- ds$manifest[["immune"]]
  receptors <- lapply(im[["receptors"]], function(r) {
    list(receptor = r[["receptor"]], chains = unlist(r[["chains"]]))
  })
  names(receptors) <- vapply(receptors, function(r) r$receptor, "")
  list(
    available = !is.null(im) && length(receptors) > 0L,
    samples = unlist(im[["samples"]]),
    receptors = receptors,
    groups = ds$manifest[["groups"]][["columns"]] %||% character(),
    columns = vapp_immune_columns(ds)
  )
}

# The categorical columns the page can group by: the author's grouping columns
# first, then the rest (a column with one level or one per cell tells nothing).
vapp_immune_columns <- function(ds) {
  metas <- ds$manifest[["meta"]]
  cat_cols <- Filter(function(m) identical(m[["kind"]], "categorical"), metas)
  levels_n <- vapply(cat_cols, function(m) length(m[["levels"]]), 1L)
  names_of <- vapply(cat_cols, function(m) m[["name"]], "")
  names_of[levels_n > 1L & levels_n <= max(2L, ds$n_cells %/% 2L)]
}

# The value of the grouping column of each row; NULL for no grouping.
vapp_immune_group_values <- function(ds, x, column) {
  if (is.null(column) || !nzchar(column)) {
    return(NULL)
  }
  if (identical(column, "sample")) {
    return(x$sample)
  }
  vapp_immune_row_values(x, ds$meta(column))
}
