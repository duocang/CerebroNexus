# The sections of a source as the writer's `add_section()` calls them.

# Scale section coordinates before writing the fragment. The pivot is the
# centre of the retained cells' bounding box, also for multipart polygons.
eng_scale_section <- function(args, factor) {
  if (is.null(factor) || identical(factor, 1)) return(args)
  if (!is.numeric(factor) || length(factor) != 1L ||
      !is.finite(factor) || factor <= 0) {
    eng_abort("coordinate_scale must be finite and positive", class = "eng_bad_args")
  }
  centre <- vapply(1:2, function(j) mean(range(args$xy[, j])), numeric(1))
  axis <- function(x, j) centre[j] + (as.numeric(x) - centre[j]) * factor
  coordinates <- function(data) {
    data$x <- axis(data$x, 1L)
    data$y <- axis(data$y, 2L)
    data
  }
  for (j in 1:2) args$xy[, j] <- axis(args$xy[, j], j)
  if (!is.null(args$boundaries)) args$boundaries <- coordinates(args$boundaries)
  if (is.data.frame(args$molecules)) {
    args$molecules <- coordinates(args$molecules)
  } else if (!is.null(args$molecules$data)) {
    args$molecules$data <- coordinates(args$molecules$data)
  }
  args
}

# Why a section cannot be used, or `NULL` when it can (spec 6.6, BI-P02): the
# reason is a short code the problem list words, the detail a short text. A
# section is looked at as it will be written: only the points that are cells of
# the data set count.
eng_ingest_section_flaw <- function(s, rows, keep) {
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
    rows <- match(as.character(s$cells), cells)
    keep <- which(!is.na(rows))
    flaw <- eng_ingest_section_flaw(s, rows, keep)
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
    args <- eng_scale_section(args, spatial$coordinate_scale[[s$name]])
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
