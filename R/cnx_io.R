# CNX array and file input and output (spec 4.1, 4.3).
#
# Arrays are raw little-endian values with no header. Everything is written in
# slices, so a large array is never copied as a whole: the peak memory above the
# input itself is one slice. Every writer returns the resource description of
# what it wrote (path, type, shape, size, hash, codec).

# Elements per slice. A slice of f32 is 4 MiB of raw bytes.
CNX_SLICE <- 1048576

# gzip header byte 9 (0-based) is the operating system; zlib sets it from the
# platform. 255 means "unknown", so the same bytes are written everywhere.
CNX_GZIP_OS_UNKNOWN <- as.raw(255L)

cnx_full_path <- function(root, path) {
  file.path(root, path)
}

cnx_md5 <- function(file) {
  paste0("md5:", unname(tools::md5sum(file)))
}

# Open a binary connection for writing. gzip files get a header that does not
# depend on the platform (see CNX_GZIP_OS_UNKNOWN).
cnx_open_write <- function(file, codec) {
  dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
  if (identical(codec, "gzip")) {
    gzfile(file, "wb", compression = 6L)
  } else {
    base::file(file, "wb")
  }
}

cnx_finish_write <- function(con, file, codec) {
  close(con)
  if (identical(codec, "gzip") && file.size(file) >= 10) {
    f <- base::file(file, "r+b")
    on.exit(close(f), add = TRUE)
    seek(f, where = 9, rw = "write")
    writeBin(CNX_GZIP_OS_UNKNOWN, f)
  }
  invisible(file)
}

# Check the values against the type and return them in the form writeBin wants.
cnx_prepare_slice <- function(x, dtype, what) {
  info <- cnx_dtype_info(dtype)
  if (is.logical(x)) {
    x <- as.integer(x)
  }
  if (!is.numeric(x)) {
    cnx_abort(
      sprintf("%s: values must be numbers, not %s", what, class(x)[1]),
      class = "cnx_bad_values"
    )
  }
  if (identical(info$r, "double")) {
    return(as.double(x))
  }
  # integer types
  if (anyNA(x)) {
    if (identical(dtype, "i32")) {
      x[is.na(x)] <- NA_integer_
    } else {
      cnx_abort(
        sprintf(
          "%s: %s has no missing value, but the data has NA",
          what,
          dtype
        ),
        class = "cnx_bad_values"
      )
    }
  }
  lo <- switch(dtype, u8 = 0, u16 = 0, u32 = 0, i32 = -2147483647)
  hi <- switch(dtype, u8 = 255, u16 = 65535, u32 = 2147483647, i32 = 2147483647)
  if (length(x) && !all(is.na(x))) {
    rng <- range(x, na.rm = TRUE)
    if (is.finite(rng[1]) && (rng[1] < lo || rng[2] > hi)) {
      cnx_abort(
        sprintf(
          "%s: values %s to %s do not fit %s (%s to %s)",
          what,
          format(rng[1]),
          format(rng[2]),
          dtype,
          format(lo),
          format(hi)
        ),
        class = "cnx_bad_values"
      )
    }
    if (is.double(x) && any(x != floor(x), na.rm = TRUE)) {
      cnx_abort(
        sprintf("%s: %s values must be whole numbers", what, dtype),
        class = "cnx_bad_values"
      )
    }
  }
  as.integer(x)
}

cnx_write_slice <- function(con, x, dtype) {
  info <- cnx_dtype_info(dtype)
  writeBin(x, con, size = info$bytes, endian = "little")
}

# Write a vector or matrix to an open connection in slices.
cnx_write_slices <- function(con, x, dtype, what) {
  is_matrix <- is.matrix(x)
  n <- if (is_matrix) nrow(x) else length(x)
  d <- if (is_matrix) ncol(x) else 1L
  step <- max(1, floor(CNX_SLICE / d))
  from <- 1
  while (from <= n) {
    to <- min(n, from + step - 1)
    slice <- if (is_matrix) {
      as.vector(t(x[from:to, , drop = FALSE]))
    } else {
      x[from:to]
    }
    cnx_write_slice(con, cnx_prepare_slice(slice, dtype, what), dtype)
    # A large live input raises R's collection threshold. Reclaim spent
    # slices periodically so a large vector cannot leave a second vector's
    # worth of temporary storage behind before the next collection.
    if (to < n && to %% (16 * step) == 0) {
      slice <- NULL
      gc(full = FALSE)
    }
    from <- to + 1
  }
  invisible(NULL)
}

#' Write one array resource.
#'
#' @param root Directory of the data set (or its temporary twin).
#' @param path Resource path inside it (checked against spec 4.1 (6)).
#' @param x A vector, or a matrix. A matrix is written row by row, so the
#'   points of a projection come out interleaved (x0, y0, x1, y1, ...).
#' @param dtype One of the types of spec 4.1.
#' @param codec `"none"` or `"gzip"`.
#' @return The resource description (see `cnx_resource()`).
#' @noRd
cnx_write_array <- function(root, path, x, dtype, codec = "none") {
  cnx_check_path(path)
  cnx_check_codec(codec)
  cnx_dtype_info(dtype)
  is_matrix <- is.matrix(x)
  if (is_matrix) {
    n <- nrow(x)
    d <- ncol(x)
    shape <- c(n, d)
  } else {
    n <- length(x)
    d <- 1L
    shape <- n
  }
  file <- cnx_full_path(root, path)
  con <- cnx_open_write(file, codec)
  ok <- FALSE
  on.exit(if (!ok) try(close(con), silent = TRUE), add = TRUE)
  cnx_write_slices(con, x, dtype, path)
  ok <- TRUE
  cnx_finish_write(con, file, codec)
  cnx_resource(
    path,
    dtype,
    shape = shape,
    bytes = file.size(file),
    hash = cnx_md5(file),
    codec = codec
  )
}

# Read `n` raw elements of a type from an open connection.
cnx_read_elements <- function(con, dtype, n, what) {
  info <- cnx_dtype_info(dtype)
  if (identical(info$r, "double")) {
    x <- readBin(con, "double", n = n, size = info$bytes, endian = "little")
  } else {
    x <- readBin(
      con,
      "integer",
      n = n,
      size = info$bytes,
      signed = info$signed || info$bytes == 4L,
      endian = "little"
    )
    if (identical(dtype, "u32") && length(x) && min(x) < 0L) {
      x <- as.double(x)
      x[x < 0] <- x[x < 0] + 4294967296
    }
  }
  if (length(x) != n) {
    cnx_abort(
      sprintf(
        "%s is truncated: %s elements expected, %s found",
        what,
        format(n),
        format(length(x))
      ),
      class = "cnx_truncated"
    )
  }
  if (identical(info$r, "double")) {
    x[is.nan(x)] <- NA_real_
  }
  x
}

# What the readers below have read since the last reset, in bytes on disk, by
# kind of resource. A test of "this step reads no array" looks here.
cnx_io_counter <- new.env(parent = emptyenv())

cnx_io_counter_reset <- function() {
  for (kind in c("array", "packed", "text", "json")) {
    cnx_io_counter[[kind]] <- 0
  }
  invisible(NULL)
}

cnx_count_read <- function(kind, file) {
  cnx_io_counter[[kind]] <- (cnx_io_counter[[kind]] %||% 0) + file.size(file)
  invisible(NULL)
}

#' Read one array resource.
#'
#' @param file Full path of the file.
#' @param rows 0-based row numbers to keep, or `NULL` for all. Rows are the
#'   first dimension of the shape.
#' @return A vector (one dimension) or a matrix (two).
#' @noRd
cnx_read_array <- function(file, dtype, shape, codec = "none", rows = NULL) {
  cnx_check_codec(codec)
  info <- cnx_dtype_info(dtype)
  shape <- cnx_check_shape(shape)
  if (length(shape) > 2L) {
    cnx_abort("arrays have one or two dimensions", class = "cnx_bad_shape")
  }
  if (!file.exists(file)) {
    cnx_abort(sprintf("%s does not exist", file), class = "cnx_missing_file")
  }
  cnx_count_read("array", file)
  n <- shape[1]
  d <- if (length(shape) == 2L) shape[2] else 1
  con <- if (identical(codec, "gzip")) {
    gzfile(file, "rb")
  } else {
    base::file(file, "rb")
  }
  on.exit(close(con), add = TRUE)
  x <- cnx_read_elements(con, dtype, n * d, basename(file))
  if (length(shape) == 2L) {
    x <- matrix(x, nrow = n, ncol = d, byrow = TRUE)
  }
  if (!is.null(rows)) {
    rows <- cnx_check_rows(rows, n)
    x <- if (length(shape) == 2L) x[rows + 1, , drop = FALSE] else x[rows + 1]
  }
  x
}

cnx_check_rows <- function(rows, n) {
  if (
    !is.numeric(rows) ||
      anyNA(rows) ||
      any(rows != floor(rows)) ||
      (length(rows) && (min(rows) < 0 || max(rows) >= n))
  ) {
    cnx_abort(
      sprintf("rows must be whole numbers from 0 to %s", format(n - 1)),
      class = "cnx_bad_rows"
    )
  }
  rows
}

#' Write several arrays one after the other into one file (spec 4.3, `packed`).
#' @param parts A named list; each element is `list(x = values, dtype = type)`.
#' @noRd
cnx_write_packed <- function(root, path, parts, codec = "none") {
  cnx_check_path(path)
  cnx_check_codec(codec)
  described <- lapply(names(parts), function(nm) {
    list(name = nm, dtype = parts[[nm]]$dtype, n = length(parts[[nm]]$x))
  })
  cnx_check_parts(described)
  file <- cnx_full_path(root, path)
  con <- cnx_open_write(file, codec)
  ok <- FALSE
  on.exit(if (!ok) try(close(con), silent = TRUE), add = TRUE)
  for (nm in names(parts)) {
    cnx_write_slices(
      con,
      parts[[nm]]$x,
      parts[[nm]]$dtype,
      sprintf("%s (%s)", path, nm)
    )
  }
  ok <- TRUE
  cnx_finish_write(con, file, codec)
  cnx_resource(
    path,
    "packed",
    bytes = file.size(file),
    hash = cnx_md5(file),
    codec = codec,
    parts = described
  )
}

#' Read a packed file back as a named list of arrays.
#' @param parts The `parts` of its resource description (as read from JSON).
#' @noRd
cnx_read_packed <- function(file, parts, codec = "none") {
  cnx_check_codec(codec)
  if (!file.exists(file)) {
    cnx_abort(sprintf("%s does not exist", file), class = "cnx_missing_file")
  }
  cnx_count_read("packed", file)
  con <- if (identical(codec, "gzip")) {
    gzfile(file, "rb")
  } else {
    base::file(file, "rb")
  }
  on.exit(close(con), add = TRUE)
  out <- list()
  for (p in parts) {
    out[[p$name]] <- cnx_read_elements(con, p$dtype, p$n, basename(file))
  }
  out
}

#' Write raw bytes as one file (a block that is already encoded).
#' @param dtype The file type, or `NULL` for a file that is not listed in the
#'   manifest by itself (an expression chunk): then only path, size and hash
#'   come back.
#' @return The resource description of a file of type `dtype`.
#' @noRd
cnx_write_bytes <- function(root, path, bytes, dtype, codec = "none") {
  cnx_check_path(path)
  cnx_check_codec(codec)
  file <- cnx_full_path(root, path)
  con <- cnx_open_write(file, codec)
  ok <- FALSE
  on.exit(if (!ok) try(close(con), silent = TRUE), add = TRUE)
  writeBin(bytes, con)
  ok <- TRUE
  cnx_finish_write(con, file, codec)
  if (is.null(dtype)) {
    return(list(path = path, bytes = file.size(file), hash = cnx_md5(file)))
  }
  cnx_resource(
    path,
    dtype,
    bytes = file.size(file),
    hash = cnx_md5(file),
    codec = codec
  )
}

#' Write lines of text: UTF-8, LF, one line per element.
#' @noRd
cnx_write_text <- function(root, path, lines, codec = "gzip") {
  cnx_check_path(path)
  cnx_check_codec(codec)
  lines <- enc2utf8(as.character(lines))
  if (anyNA(lines)) {
    cnx_abort(
      sprintf("%s: text lines cannot be NA", path),
      class = "cnx_bad_values"
    )
  }
  if (any(grepl("\n", lines, fixed = TRUE))) {
    cnx_abort(
      sprintf("%s: a text line contains a line break", path),
      class = "cnx_bad_values"
    )
  }
  file <- cnx_full_path(root, path)
  con <- cnx_open_write(file, codec)
  ok <- FALSE
  on.exit(if (!ok) try(close(con), silent = TRUE), add = TRUE)
  step <- 100000L
  from <- 1L
  while (from <= length(lines)) {
    to <- min(length(lines), from + step - 1L)
    writeBin(
      charToRaw(paste0(paste(lines[from:to], collapse = "\n"), "\n")),
      con
    )
    from <- to + 1L
  }
  ok <- TRUE
  cnx_finish_write(con, file, codec)
  cnx_resource(
    path,
    "text",
    bytes = file.size(file),
    hash = cnx_md5(file),
    codec = codec
  )
}

cnx_read_text <- function(file, codec = "gzip") {
  cnx_check_codec(codec)
  if (!file.exists(file)) {
    cnx_abort(sprintf("%s does not exist", file), class = "cnx_missing_file")
  }
  cnx_count_read("text", file)
  con <- if (identical(codec, "gzip")) {
    gzfile(file, "rb")
  } else {
    base::file(file, "rb")
  }
  on.exit(close(con), add = TRUE)
  x <- readLines(con, encoding = "UTF-8", warn = FALSE)
  Encoding(x) <- "UTF-8"
  x
}

#' Describe a file that something else already wrote in place (images,
#' qs2 tables, JSON). The bytes are not copied; this only measures them.
#' @noRd
cnx_describe_file <- function(root, path, dtype, codec = "none") {
  file <- cnx_full_path(root, path)
  if (!file.exists(file)) {
    cnx_abort(sprintf("%s does not exist", file), class = "cnx_missing_file")
  }
  cnx_resource(
    path,
    dtype,
    bytes = file.size(file),
    hash = cnx_md5(file),
    codec = codec
  )
}

#' Write a JSON resource: UTF-8, LF, stable number format.
#' @noRd
cnx_write_json <- function(root, path, x, codec = "none") {
  cnx_check_path(path)
  cnx_check_codec(codec)
  json <- cnx_to_json(x)
  file <- cnx_full_path(root, path)
  con <- cnx_open_write(file, codec)
  ok <- FALSE
  on.exit(if (!ok) try(close(con), silent = TRUE), add = TRUE)
  writeBin(charToRaw(enc2utf8(paste0(json, "\n"))), con)
  ok <- TRUE
  cnx_finish_write(con, file, codec)
  cnx_resource(
    path,
    "json",
    bytes = file.size(file),
    hash = cnx_md5(file),
    codec = codec
  )
}

# The one place JSON text is made, so every JSON file and the manifest have the
# same number format and layout.
cnx_to_json <- function(x) {
  as.character(jsonlite::toJSON(
    x,
    auto_unbox = TRUE,
    digits = NA,
    null = "null",
    na = "null",
    pretty = 2L
  ))
}

cnx_read_json <- function(file, codec = "none") {
  cnx_check_codec(codec)
  if (!file.exists(file)) {
    cnx_abort(sprintf("%s does not exist", file), class = "cnx_missing_file")
  }
  cnx_count_read("json", file)
  con <- if (identical(codec, "gzip")) {
    gzfile(file, "rb")
  } else {
    base::file(file, "rb")
  }
  on.exit(close(con), add = TRUE)
  txt <- paste(
    readLines(con, encoding = "UTF-8", warn = FALSE),
    collapse = "\n"
  )
  jsonlite::fromJSON(txt, simplifyVector = FALSE)
}
