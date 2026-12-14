# Copying the files of a `tiled` picture into the data set (spec 4.8.1): they
# are copied as they are, in a fixed buffer, one read and one write, so the
# memory the copy needs does not depend on how large the picture is.
#
# R has no MD5 that can be fed piece by piece, so the MD5 is taken from the
# copy that was just written (spec 4.13: the one second look at a resource,
# and the file is still in the system's cache). The source is read once.

# Bytes read and written in one go. Files smaller than this are handed to the
# operating system's own copy, one call each, which matters for an OME-Zarr
# store of thousands of small files.
CNX_COPY_BUFFER <- 8 * 1024 * 1024

# What the copies did since the last reset: the files opened for reading, the
# bytes read from the sources, the bytes written, the bytes the MD5 read back,
# and the largest piece held in memory. A test of "one read, one write" and of
# "memory does not grow with the file" looks here.
cnx_copy_counter <- new.env(parent = emptyenv())

cnx_copy_counter_reset <- function() {
  cnx_copy_counter$opened <- 0
  cnx_copy_counter$read <- 0
  cnx_copy_counter$written <- 0
  cnx_copy_counter$hashed <- 0
  cnx_copy_counter$largest_piece <- 0
  invisible(NULL)
}

cnx_copy_counter_reset()

#' Copy one file to `to` in pieces of `buffer` bytes.
#'
#' @return `list(bytes, hash, copy_seconds, hash_seconds)`.
#' @noRd
cnx_copy_stream <- function(from, to, buffer = CNX_COPY_BUFFER) {
  if (!file.exists(from) || dir.exists(from)) {
    cnx_abort(sprintf("%s does not exist", from), class = "cnx_missing_file")
  }
  dir.create(dirname(to), recursive = TRUE, showWarnings = FALSE)
  size <- file.size(from)
  started <- proc.time()[["elapsed"]]
  cnx_copy_counter$opened <- cnx_copy_counter$opened + 1
  if (size <= buffer) {
    if (!file.copy(from, to, overwrite = FALSE, copy.date = FALSE)) {
      cnx_abort(sprintf("cannot copy %s", from), class = "cnx_copy_failed")
    }
    cnx_copy_counter$read <- cnx_copy_counter$read + size
    cnx_copy_counter$written <- cnx_copy_counter$written + size
    cnx_copy_counter$largest_piece <- max(cnx_copy_counter$largest_piece, size)
  } else {
    input <- base::file(from, "rb")
    output <- base::file(to, "wb")
    open <- TRUE
    ok <- FALSE
    on.exit(
      {
        if (open) {
          close(input)
          close(output)
        }
        if (!ok) {
          unlink(to)
        }
      },
      add = TRUE
    )
    repeat {
      piece <- readBin(input, "raw", n = buffer)
      if (!length(piece)) {
        break
      }
      writeBin(piece, output)
      cnx_copy_counter$read <- cnx_copy_counter$read + length(piece)
      cnx_copy_counter$written <- cnx_copy_counter$written + length(piece)
      cnx_copy_counter$largest_piece <- max(
        cnx_copy_counter$largest_piece,
        length(piece)
      )
    }
    close(input)
    close(output)
    open <- FALSE
    ok <- TRUE
  }
  copied <- proc.time()[["elapsed"]]
  if (file.size(to) != size) {
    cnx_abort(
      sprintf(
        "%s was copied to %s bytes, it has %s",
        basename(from),
        format(file.size(to), scientific = FALSE),
        format(size, scientific = FALSE)
      ),
      class = "cnx_copy_failed"
    )
  }
  hash <- cnx_md5(to)
  cnx_copy_counter$hashed <- cnx_copy_counter$hashed + size
  list(
    bytes = size,
    hash = hash,
    copy_seconds = copied - started,
    hash_seconds = proc.time()[["elapsed"]] - copied
  )
}

#' Copy the files of a picture into the data set under `dir` (a path inside
#' `root`), each at the path relative to `dir` that `members` gives.
#'
#' @param from The paths of the source files.
#' @param members Their paths inside the directory, the same length as `from`.
#' @return A data frame: `path`, `bytes`, `hash`; the total copy and hash time
#'   is the attribute `seconds` (a named vector).
#' @noRd
cnx_copy_files <- function(
  root, dir, from, members, buffer = CNX_COPY_BUFFER, cached = NULL
) {
  made <- lapply(seq_along(from), function(i) {
    dest <- file.path(cnx_full_path(root, dir), members[[i]])
    hash <- cached[[members[[i]]]]
    if (!is.null(hash)) {
      dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
      if (cnx_hard_link(from[[i]], dest)) {
        return(list(bytes = file.size(dest), hash = hash, copy_seconds = 0, hash_seconds = 0))
      }
    }
    cnx_copy_stream(from[[i]], dest, buffer)
  })
  out <- data.frame(
    path = members,
    bytes = vapply(made, function(m) m$bytes, 0),
    hash = vapply(made, function(m) m$hash, ""),
    stringsAsFactors = FALSE
  )
  attr(out, "seconds") <- c(
    copy = sum(vapply(made, function(m) m$copy_seconds, 0)),
    hash = sum(vapply(made, function(m) m$hash_seconds, 0))
  )
  out
}
