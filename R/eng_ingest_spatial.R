# The sections of a source as the writer's `add_section()` calls them.

# Why a section cannot be used, or `NULL` when it can (spec 6.6, BI-P02): the
# reason is a short code the problem list words, the detail a short text. A
# section is looked at as it will be written: only the points that are cells of
# the data set count.
eng_ingest_section_flaw <- function(s, cells) {
  xy <- s$xy
  if (!length(s$cells)) {
    return(list(reason = "empty_section", detail = "it has no points"))
  }
  if (
    is.null(xy) ||
      !(is.matrix(xy) || is.data.frame(xy)) ||
      ncol(xy) < 2L ||
      nrow(xy) != length(s$cells)
  ) {
    return(list(
      reason = "missing_coordinates",
      detail = "it has no two coordinates for each point"
    ))
  }
  rows <- match(as.character(s$cells), cells)
  keep <- which(!is.na(rows))
  if (!length(keep)) {
    return(list(
      reason = "no_canonical_barcode_overlap",
      detail = "none of its points is a cell of the data set"
    ))
  }
  if (anyDuplicated(rows[keep])) {
    return(list(
      reason = "duplicate_barcodes",
      detail = "a cell has more than one point"
    ))
  }
  m <- suppressWarnings(as.matrix(xy)[keep, 1:2, drop = FALSE])
  if (!is.numeric(m) || !all(is.finite(m))) {
    return(list(
      reason = "non_finite_coordinates",
      detail = "a coordinate is not a finite number"
    ))
  }
  NULL
}

# Writes every section the source has. A section's cells are matched to the
# data set's cells by name; one the data set does not have is dropped, and the
# rows the writer wants are in rising order. A section that cannot be used is
# not written: `flag(section, reason, detail)` says why (the problem list
# shows it as `BI-P02`). Returns the sections written, each with the name of
# the embedding its coordinates came from (`embedding`).
eng_ingest_spatial <- function(
  w,
  src,
  cells,
  note,
  spatial = NULL,
  flag = function(section, reason, detail) NULL
) {
  sections <- src$spatial(spatial$split_by, spatial$reductions)
  written <- list()
  for (s in sections) {
    flaw <- eng_ingest_section_flaw(s, cells)
    if (!is.null(flaw)) {
      flag(s$name, flaw$reason, flaw$detail)
      note(sprintf(
        "section %s: %s (%s); left out",
        s$name,
        flaw$detail,
        flaw$reason
      ))
      next
    }
    rows <- match(as.character(s$cells), cells)
    keep <- which(!is.na(rows))
    if (length(keep) < length(rows)) {
      note(sprintf(
        "section %s: %d of %d points are not cells of the data set; left out",
        s$name,
        length(rows) - length(keep),
        length(rows)
      ))
    }
    rows <- rows[keep]
    xy <- as.matrix(s$xy)[keep, , drop = FALSE]
    storage.mode(xy) <- "double"
    ord <- order(rows)
    args <- list(
      name = s$name,
      rows = rows[ord],
      xy = unname(xy[ord, , drop = FALSE]),
      y_axis = s$y_axis %||% "down",
      images = unname(s$images %||% list())
    )
    for (what in c("boundaries", "molecules")) {
      if (!is.null(s[[what]])) {
        args[[what]] <- eng_ingest_section_part(s[[what]], cells, what)
      }
    }
    do.call(w$add_section, args)
    s$embedding <- eng_ingest_embedding_of(s$from)
    written[[length(written) + 1L]] <- s
  }
  written
}

# `boundaries` and `molecules` already are what the writer takes.
eng_ingest_section_part <- function(x, cells, what) {
  x
}

# The embedding a section's coordinates were taken from: the source says so in
# `from` ("reducedDim.spatial,frame=pixels_y_negated").
eng_ingest_embedding_of <- function(from) {
  if (is.null(from) || !nzchar(from)) {
    return(NULL)
  }
  hit <- regmatches(from, regexec("^reducedDim\\.([^,]+)", from))[[1L]]
  if (length(hit) == 2L) hit[[2L]] else NULL
}
