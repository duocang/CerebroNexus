# The page template, part 3: what needs no Shiny (spec 7.3). Every page of the
# Viewer that statistics are shown for has this shape; a page copies the three
# `vapp_template_*` files and changes the names.

# A selection as the browser sends it (spec 9.2) in a form R can use:
# `n` cells in all, `rows` the selected ones (1-based, ascending), `hash` the
# browser's key of the content. `NULL` for "nothing sent".
vapp_selection_decode <- function(x) {
  if (is.null(x)) {
    return(NULL)
  }
  bad <- function(why) {
    vapp_abort(
      paste0("the selection is not valid: ", why),
      class = "vapp_bad_selection"
    )
  }
  n <- x$n
  if (!is.numeric(n) || length(n) != 1L || is.na(n) || n < 0 || n != floor(n)) {
    bad("`n` is not a count")
  }
  if (!is.character(x$data) || length(x$data) != 1L || is.na(x$data)) {
    bad("`data` is not text")
  }
  if (!is.character(x$hash) || length(x$hash) != 1L) {
    bad("`hash` is missing")
  }
  n <- as.integer(n)
  bytes <- tryCatch(
    openssl::base64_decode(x$data),
    error = function(e) bad("`data` is not base64")
  )
  rows <- if (identical(x$enc, "rows")) {
    if (length(bytes) %% 4L != 0L) {
      bad("the rows are not whole numbers")
    }
    r <- readBin(
      bytes,
      "integer",
      n = length(bytes) %/% 4L,
      size = 4L,
      endian = "little"
    )
    if (
      anyNA(r) || any(r < 0L) || any(r >= n) || is.unsorted(r, strictly = TRUE)
    ) {
      bad("the rows are out of order or beyond `n`")
    }
    r + 1L
  } else if (identical(x$enc, "bits")) {
    if (length(bytes) != ceiling(n / 8)) {
      bad("the bitmap does not fit `n`")
    }
    bits <- as.logical(rawToBits(bytes))
    if (length(bits) > n && any(bits[(n + 1L):length(bits)])) {
      bad("the bitmap has bits beyond `n`")
    }
    which(bits[seq_len(n)])
  } else {
    bad("`enc` is neither rows nor bits")
  }
  list(n = n, rows = rows, hash = x$hash, count = length(rows))
}

# The palette the browser is showing: a named list of colour vectors, one per
# column; `NULL` when nothing was sent.
vapp_palette_decode <- function(x) {
  if (is.null(x)) {
    return(NULL)
  }
  lapply(x, function(v) as.character(unlist(v, use.names = FALSE)))
}

# What the template page shows for a data set and a selection.
vapp_template_summary <- function(dataset, selection) {
  total <- format(dataset$n_cells, big.mark = ",")
  if (is.null(selection)) {
    return(sprintf("%s cells, none selected", total))
  }
  sprintf(
    "%s cells, %s selected",
    total,
    format(selection$count, big.mark = ",")
  )
}
