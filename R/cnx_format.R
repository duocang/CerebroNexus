# CNX format: constants and small helpers (spec section 4).
#
# Nothing in this file touches the disk. R/cnx_io.R reads and writes arrays,
# R/cnx_writer.R writes data sets, R/cnx_reader.R reads them. These are the
# only files that know where a resource lives inside a data set.

CNX_FORMAT <- "cnx"
CNX_VERSION <- 1L
CNX_FINGERPRINT_PREFIX <- "cnx1-"
CNX_PATH_MAX <- 64L

# Array types of spec 4.1: name, bytes per element, and how R reads and writes
# them. `r` is the R type a read returns.
CNX_DTYPES <- list(
  u8 = list(bytes = 1L, r = "integer", signed = FALSE),
  u16 = list(bytes = 2L, r = "integer", signed = FALSE),
  u32 = list(bytes = 4L, r = "integer", signed = FALSE),
  i32 = list(bytes = 4L, r = "integer", signed = TRUE),
  f32 = list(bytes = 4L, r = "double", signed = TRUE),
  f64 = list(bytes = 8L, r = "double", signed = TRUE)
)

# Resource types that are not plain arrays (spec 4.3). They have no shape.
# `packed` is several arrays one after the other in one file; its `parts` say
# which (see cnx_check_parts()).
CNX_FILE_TYPES <- c(
  "text",
  "json",
  "png",
  "jpeg",
  "svg",
  "qs2",
  "tiff",
  "tree",
  "packed"
)

CNX_CODECS <- c("none", "gzip")

# The `i32` missing value is the integer R itself calls NA.
CNX_I32_NA <- -2147483648

cnx_abort <- function(message, ..., class = NULL, call = NULL) {
  rlang::abort(message, class = c(class, "cnx_error"), ..., call = call)
}

cnx_is_array_dtype <- function(dtype) {
  is.character(dtype) && length(dtype) == 1L && dtype %in% names(CNX_DTYPES)
}

cnx_dtype_info <- function(dtype) {
  if (!cnx_is_array_dtype(dtype)) {
    cnx_abort(
      sprintf(
        "unknown array type %s; the types are %s",
        deparse(dtype),
        paste(names(CNX_DTYPES), collapse = ", ")
      ),
      class = "cnx_bad_dtype"
    )
  }
  CNX_DTYPES[[dtype]]
}

cnx_check_codec <- function(codec) {
  if (!(is.character(codec) && length(codec) == 1L && codec %in% CNX_CODECS)) {
    cnx_abort(
      sprintf(
        "unknown codec %s; the codecs are %s",
        deparse(codec),
        paste(CNX_CODECS, collapse = ", ")
      ),
      class = "cnx_bad_codec"
    )
  }
  codec
}

#' Check a resource path against the rules of spec 4.1 (6).
#'
#' Only lower-case letters, digits and `/ . _ -`; at most 64 characters; a
#' relative path with no empty, `.` or `..` segment.
#' @return `path`, invisibly. An error of class `cnx_bad_path` otherwise.
#' @noRd
cnx_check_path <- function(path) {
  bad <- function(why) {
    cnx_abort(
      sprintf("resource path %s is not allowed: %s", deparse(path), why),
      class = "cnx_bad_path"
    )
  }
  if (!is.character(path) || length(path) != 1L || is.na(path)) {
    bad("it must be one string")
  }
  if (!nzchar(path)) {
    bad("it is empty")
  }
  if (nchar(path, type = "bytes") > CNX_PATH_MAX) {
    bad(sprintf("it is longer than %d characters", CNX_PATH_MAX))
  }
  if (!grepl("^[a-z0-9/._-]+$", path)) {
    bad("only lower-case letters, digits and / . _ - are allowed")
  }
  if (startsWith(path, "/") || endsWith(path, "/")) {
    bad("it must be relative and name a file")
  }
  segments <- strsplit(path, "/", fixed = TRUE)[[1]]
  if (any(!nzchar(segments)) || any(segments %in% c(".", ".."))) {
    bad("it has an empty, '.' or '..' segment")
  }
  invisible(path)
}

#' The number that names the `i`-th thing of a kind: three digits, growing
#' when there are more than 999 (spec 4.1 (6)).
#' @param i A whole number from 0.
#' @noRd
cnx_id <- function(i) {
  if (
    !is.numeric(i) ||
      length(i) != 1L ||
      is.na(i) ||
      i < 0 ||
      i != floor(i)
  ) {
    cnx_abort(
      "an id number must be a whole number from 0",
      class = "cnx_bad_id"
    )
  }
  sprintf("%03.0f", i)
}

#' The shape of an array resource and its count of elements.
#' @noRd
cnx_check_shape <- function(shape) {
  if (
    !is.numeric(shape) ||
      length(shape) < 1L ||
      anyNA(shape) ||
      any(shape < 0) ||
      any(shape != floor(shape))
  ) {
    cnx_abort(
      "an array shape must be whole numbers from 0",
      class = "cnx_bad_shape"
    )
  }
  as.numeric(shape)
}

#' The parts of a packed file: a list of `list(name, dtype, n)`. Every part
#' must start at a multiple of its element size, so a reader can view the
#' bytes as a typed array without copying; put the wider types first.
#' @noRd
cnx_check_parts <- function(parts) {
  bad <- function(why) {
    cnx_abort(paste("packed parts:", why), class = "cnx_bad_resource")
  }
  if (!is.list(parts) || !length(parts)) {
    bad("a packed resource needs at least one part")
  }
  at <- 0
  seen <- character()
  for (p in parts) {
    if (
      !is.list(p) ||
        !identical(names(p), c("name", "dtype", "n")) ||
        !is.character(p$name) ||
        length(p$name) != 1L ||
        is.na(p$name) ||
        !nzchar(p$name)
    ) {
      bad("each part is list(name, dtype, n)")
    }
    if (p$name %in% seen) {
      bad(sprintf("part %s appears twice", deparse(p$name)))
    }
    seen <- c(seen, p$name)
    size <- cnx_dtype_info(p$dtype)$bytes
    cnx_check_shape(p$n)
    if (at %% size != 0) {
      bad(sprintf(
        "part %s would start at byte %s, not a multiple of %d",
        deparse(p$name),
        format(at),
        size
      ))
    }
    at <- at + size * p$n
  }
  invisible(parts)
}

#' Build a resource description (spec 4.3). Keys are in a fixed order so the
#' manifest is the same bytes every time.
#' @noRd
cnx_resource <- function(
  path,
  dtype,
  shape = NULL,
  bytes,
  hash,
  codec = "none",
  parts = NULL
) {
  cnx_check_path(path)
  cnx_check_codec(codec)
  if (
    !is.character(hash) ||
      length(hash) != 1L ||
      !grepl("^md5:[0-9a-f]{32}$", hash)
  ) {
    cnx_abort(
      sprintf(
        "a hash must look like md5:<32 hex digits>, not %s",
        deparse(hash)
      ),
      class = "cnx_bad_hash"
    )
  }
  if (!is.numeric(bytes) || length(bytes) != 1L || is.na(bytes) || bytes < 0) {
    cnx_abort("a resource needs its size in bytes", class = "cnx_bad_resource")
  }
  if (cnx_is_array_dtype(dtype)) {
    if (is.null(shape)) {
      cnx_abort("an array resource needs a shape", class = "cnx_bad_resource")
    }
    out <- list(
      path = path,
      dtype = dtype,
      shape = I(cnx_check_shape(shape)),
      bytes = as.numeric(bytes),
      hash = hash,
      codec = codec
    )
  } else if (identical(dtype, "packed")) {
    if (!is.null(shape)) {
      cnx_abort("a packed resource has no shape", class = "cnx_bad_resource")
    }
    cnx_check_parts(parts)
    out <- list(
      path = path,
      dtype = dtype,
      parts = unname(lapply(parts, function(p) {
        list(name = p$name, dtype = p$dtype, n = as.numeric(p$n))
      })),
      bytes = as.numeric(bytes),
      hash = hash,
      codec = codec
    )
  } else if (
    is.character(dtype) && length(dtype) == 1L && dtype %in% CNX_FILE_TYPES
  ) {
    if (!is.null(shape)) {
      cnx_abort(
        sprintf("a %s resource has no shape", dtype),
        class = "cnx_bad_resource"
      )
    }
    out <- list(
      path = path,
      dtype = dtype,
      bytes = as.numeric(bytes),
      hash = hash,
      codec = codec
    )
  } else {
    cnx_abort(
      sprintf(
        "unknown resource type %s; the types are %s",
        deparse(dtype),
        paste(c(names(CNX_DTYPES), CNX_FILE_TYPES), collapse = ", ")
      ),
      class = "cnx_bad_dtype"
    )
  }
  out
}
