# The values every array of `tiny.cnx` holds, read here with `readBin()` (and
# the expression with the reader), independently of the front end. The decoders
# of srcts/src/protocol are tested against `expected.json` (W-02).
#
#   cnx_make_expected(path)   a list written by cnx_write_expected()
#
#   arrays      resource path -> `{dtype, values}`, every numeric array
#   packed      resource path -> part name -> values
#   texts       resource path -> lines, every text resource
#   json        resource path -> the text of every JSON resource
#   genes       feature space id -> gene name -> `{rows, values}` (0-based
#               rows), every gene of every feature space
#
# A missing f32 is `null` (JSON has no NaN); an i32 holds its integer, the
# missing value -2147483648 included.

cnx_expected_resources <- function(m) {
  out <- list()
  walk <- function(x) {
    if (is.list(x)) {
      if (
        !is.null(x[["path"]]) &&
          !is.null(x[["dtype"]]) &&
          !is.null(x[["codec"]])
      ) {
        out[[length(out) + 1L]] <<- x
      }
      for (el in x) {
        walk(el)
      }
    }
  }
  walk(m)
  out
}

cnx_expected_read <- function(dir, path, dtype, codec, n = NA_integer_) {
  file <- file.path(dir, path)
  con <- if (identical(codec, "gzip")) gzfile(file, "rb") else file(file, "rb")
  on.exit(close(con))
  raw <- readBin(con, "raw", n = file.size(file) * 100L + 1e6)
  size <- c(u8 = 1L, u16 = 2L, u32 = 4L, i32 = 4L, f32 = 4L, f64 = 8L)[[dtype]]
  stopifnot(length(raw) %% size == 0L)
  n <- length(raw) %/% size
  rc <- rawConnection(raw)
  on.exit(close(rc), add = TRUE)
  switch(
    dtype,
    u8 = as.numeric(readBin(rc, "integer", n, size = 1L, signed = FALSE)),
    u16 = as.numeric(readBin(rc, "integer", n, size = 2L, signed = FALSE)),
    u32 = {
      v <- as.numeric(readBin(rc, "integer", n, size = 4L))
      ifelse(v < 0, v + 2^32, v)
    },
    i32 = {
      v <- as.numeric(readBin(rc, "integer", n, size = 4L))
      ifelse(is.na(v), -2147483648, v)
    },
    f32 = {
      v <- readBin(rc, "numeric", n, size = 4L)
      ifelse(is.nan(v) | is.na(v), NA_real_, v)
    },
    f64 = readBin(rc, "numeric", n, size = 8L)
  )
}

# Keep the fixture byte-identical across systems, including the final LF.
cnx_write_expected <- function(path, file) {
  json <- jsonlite::toJSON(
    cnx_make_expected(path), auto_unbox = TRUE, digits = NA, na = "null"
  )
  writeBin(charToRaw(enc2utf8(paste0(json, "\n"))), file)
}

cnx_make_expected <- function(path) {
  m <- cnx_read_json(file.path(path, "manifest.json"))
  res <- cnx_expected_resources(m)
  arrays <- list()
  packed <- list()
  texts <- list()
  json <- list()
  for (r in res) {
    p <- r[["path"]]
    dt <- r[["dtype"]]
    if (dt %in% c("u8", "u16", "u32", "i32", "f32", "f64")) {
      arrays[[p]] <- list(
        dtype = dt,
        values = I(cnx_expected_read(path, p, dt, r[["codec"]]))
      )
    } else if (identical(dt, "packed")) {
      raw <- readBin(file.path(path, p), "raw", n = r[["bytes"]])
      rc <- rawConnection(raw)
      parts <- list()
      for (pt in r[["parts"]]) {
        what <- switch(
          pt[["dtype"]],
          u32 = "integer",
          i32 = "integer",
          f32 = "numeric"
        )
        v <- readBin(rc, what, pt[["n"]], size = 4L)
        if (identical(pt[["dtype"]], "u32")) {
          v <- as.numeric(v)
          v <- ifelse(v < 0, v + 2^32, v)
        } else if (identical(pt[["dtype"]], "i32")) {
          v <- ifelse(is.na(v), -2147483648, v)
        }
        parts[[pt[["name"]]]] <- I(as.numeric(v))
      }
      close(rc)
      packed[[p]] <- parts
    } else if (identical(dt, "text")) {
      texts[[p]] <- I(readLines(gzfile(file.path(path, p)), encoding = "UTF-8"))
    } else if (identical(dt, "json")) {
      con <- if (identical(r[["codec"]], "gzip")) {
        gzfile(file.path(path, p), "rb")
      } else {
        file(file.path(path, p), "rb")
      }
      txt <- rawToChar(readBin(con, "raw", n = 1e7))
      close(con)
      json[[p]] <- txt
    }
  }
  ds <- cnx_open_dataset(path)
  genes <- list()
  for (e in m$expression) {
    names_e <- ds$gene_names(expr = e$id)
    x <- ds$expression(names_e, expr = e$id)
    # cells x genes, so the columns of the compressed form are the genes
    x <- methods::as(Matrix::t(x), "CsparseMatrix")
    one <- list()
    for (g in seq_along(names_e)) {
      at <- (x@p[[g]] + 1L):x@p[[g + 1L]]
      none <- x@p[[g + 1L]] == x@p[[g]]
      one[[names_e[[g]]]] <- list(
        rows = I(if (none) integer() else as.integer(x@i[at])),
        values = I(if (none) numeric() else x@x[at])
      )
    }
    genes[[e$id]] <- one
  }
  list(
    fingerprint = ds$fingerprint,
    arrays = arrays,
    packed = packed,
    texts = texts,
    json = json,
    genes = genes
  )
}
