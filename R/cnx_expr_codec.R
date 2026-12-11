# The expression block format (spec 4.6): per-gene records of difference-coded
# cell rows followed by f32 values, gathered into gzip chunks. This file knows
# the byte layout and the chunk paths; cnx_expr_write.R decides which gene goes
# in which chunk, cnx_expr_read.R reads them back.

CNX_CHUNK_BYTES_DEFAULT <- 2097152

# Target size of a chunk before compression (option `cerebro.cnx_chunk_bytes`).
cnx_chunk_bytes <- function() {
  v <- getOption("cerebro.cnx_chunk_bytes", CNX_CHUNK_BYTES_DEFAULT)
  if (!is.numeric(v) || length(v) != 1L || is.na(v) || v < 1) {
    cnx_abort(
      "option cerebro.cnx_chunk_bytes must be a positive number of bytes",
      class = "cnx_bad_option"
    )
  }
  v
}

# `expr/<eid>/c/<k %/% 1000, 3 digits>/<k, 6 digits>.bin.gz`
cnx_chunk_path <- function(eid, k) {
  sprintf("expr/%s/c/%03.0f/%06.0f.bin.gz", eid, k %/% 1000, k)
}

# The same path with `{d}` and `{n}` where the digits go, as the manifest
# states it.
cnx_chunk_template <- function(eid) {
  sprintf("expr/%s/c/{d}/{n}.bin.gz", eid)
}

# One gene's record as bytes. `rows` are 0-based cell rows, ascending and
# without repeats; `vals` are the values at those rows.
cnx_expr_encode_record <- function(rows, vals) {
  n <- length(rows)
  if (!n) {
    return(raw())
  }
  step <- c(rows[1L], diff(rows))
  c(
    writeBin(as.integer(step), raw(), size = 4L, endian = "little"),
    writeBin(as.double(vals), raw(), size = 4L, endian = "little")
  )
}

# The record that starts at byte `offset` of a decompressed chunk and holds
# `nnz` entries: list(rows = 0-based rows, vals = doubles).
cnx_expr_decode_record <- function(chunk, offset, nnz) {
  if (!nnz) {
    return(list(rows = integer(), vals = double()))
  }
  end <- offset + 8 * nnz
  if (end > length(chunk)) {
    cnx_abort(
      sprintf(
        "a record of %s entries at byte %s runs past the end of the block (%s bytes)",
        format(nnz),
        format(offset),
        format(length(chunk))
      ),
      class = "cnx_corrupt"
    )
  }
  rows <- readBin(
    chunk[offset + seq_len(4 * nnz)],
    "integer",
    n = nnz,
    size = 4L,
    endian = "little"
  )
  vals <- readBin(
    chunk[offset + 4 * nnz + seq_len(4 * nnz)],
    "double",
    n = nnz,
    size = 4L,
    endian = "little"
  )
  list(rows = cumsum(rows), vals = vals)
}
