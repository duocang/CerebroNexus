# The sections of a source as the writer's `add_section()` calls them.

# Writes every section the source has. A section's cells are matched to the
# data set's cells by name; one the data set does not have is dropped, and the
# rows the writer wants are in rising order. Returns the sections written, each
# with the name of the embedding its coordinates came from (`embedding`).
eng_ingest_spatial <- function(w, src, cells, note, spatial = NULL) {
  sections <- src$spatial(spatial$split_by, spatial$reductions)
  written <- list()
  for (s in sections) {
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
    if (!length(keep)) {
      note(sprintf("section %s has no cell of the data set; left out", s$name))
      next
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
