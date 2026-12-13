# Reading a TIFF file's structure: the header, the chain of directories (IFDs)
# and the values of their tags (spec 4.8.1). Nothing here decodes pixels: a tile
# is handed on as the bytes stored in the file and decoded in the browser.
#
# Classic TIFF and BigTIFF, both byte orders. Offsets and counts come back as
# doubles, which hold a file offset exactly up to 2^53.

# Errors of the image readers carry a code (the first class), so that a caller
# can tell "this file cannot be shown" from a bug, and the Builder can say what
# to do about it.
#   image_not_tiff    the file is not a TIFF
#   image_corrupt     the file is damaged: truncated, a loop of directories
#   image_unsupported something this reader does not decode, with what to do
#   image_too_coarse  no small copy of the picture (spec 4.8.1)
#   image_mismatch    files that should agree do not
#   image_missing     a file the picture needs is not there
img_abort <- function(message, code = "image_unsupported", ..., call = NULL) {
  rlang::abort(message, class = c(code, "img_error"), ..., call = call)
}

# TIFF field types: byte size of each.
IMG_TIFF_TYPE_SIZE <- c(1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4, NA, NA, 8, 8, 8)

img_tiff_type_size <- function(type) {
  if (type < 1L || type > length(IMG_TIFF_TYPE_SIZE)) {
    return(NA_real_)
  }
  IMG_TIFF_TYPE_SIZE[[type]]
}

# The tags whose arrays can be large (strip and tile offsets and counts); they
# are read when a directory's tiles are wanted, not with the directory.
IMG_TIFF_LAZY_TAGS <- c(273L, 279L, 324L, 325L)

# A handle on a local file: `read(offset, n)` returns n bytes, `close()` lets go.
# `size` is the file's size when the handle was opened.
img_file_open <- function(path) {
  if (!file.exists(path) || dir.exists(path)) {
    img_abort(
      sprintf("`%s` does not exist", basename(path)),
      "image_missing"
    )
  }
  con <- file(path, open = "rb")
  size <- file.size(path)
  open <- TRUE
  list(
    path = path,
    size = size,
    read = function(offset, n) {
      if (n == 0) {
        return(raw())
      }
      if (offset < 0 || offset + n > size) {
        img_abort(
          sprintf(
            "`%s` ends before its data do (wants %s bytes at %s, the file has %s)",
            basename(path),
            format(n, scientific = FALSE),
            format(offset, scientific = FALSE),
            format(size, scientific = FALSE)
          ),
          "image_corrupt"
        )
      }
      seek(con, offset, rw = "read")
      bytes <- readBin(con, "raw", n = n)
      if (length(bytes) != n) {
        img_abort(
          sprintf("`%s` ends before its data do", basename(path)),
          "image_corrupt"
        )
      }
      bytes
    },
    close = function() {
      if (open) {
        close(con)
        open <<- FALSE
      }
      invisible(NULL)
    }
  )
}

# Unsigned integers from raw bytes. Four- and eight-byte values come back as
# doubles, exact up to 2^53, so offsets beyond 2 GB survive.
img_tiff_uints <- function(bytes, size, endian) {
  n <- length(bytes) %/% size
  if (n == 0L) {
    return(numeric())
  }
  if (size == 1L) {
    return(as.numeric(as.integer(bytes)))
  }
  if (size == 2L) {
    return(as.numeric(readBin(
      bytes,
      "integer",
      n = n,
      size = 2L,
      signed = FALSE,
      endian = endian
    )))
  }
  if (size == 4L) {
    values <- as.numeric(readBin(
      bytes,
      "integer",
      n = n,
      size = 4L,
      endian = endian
    ))
    values[values < 0] <- values[values < 0] + 2^32
    return(values)
  }
  if (size == 8L) {
    words <- img_tiff_uints(bytes, 4L, endian)
    low <- words[c(TRUE, FALSE)]
    high <- words[c(FALSE, TRUE)]
    if (identical(endian, "big")) {
      swap <- low
      low <- high
      high <- swap
    }
    return(low + high * 2^32)
  }
  img_abort(sprintf("an integer of %d bytes", size), "image_corrupt")
}

# The values of one directory entry, from its raw bytes.
img_tiff_values <- function(bytes, type, endian) {
  signed <- function(size) {
    as.numeric(readBin(
      bytes,
      "integer",
      n = length(bytes) %/% size,
      size = size,
      endian = endian
    ))
  }
  switch(
    as.character(type),
    "1" = ,
    "7" = img_tiff_uints(bytes, 1L, endian),
    "2" = rawToChar(bytes[bytes != as.raw(0L)]),
    "3" = img_tiff_uints(bytes, 2L, endian),
    "4" = ,
    "13" = img_tiff_uints(bytes, 4L, endian),
    "16" = ,
    "18" = img_tiff_uints(bytes, 8L, endian),
    "5" = {
      parts <- img_tiff_uints(bytes, 4L, endian)
      parts[c(TRUE, FALSE)] / parts[c(FALSE, TRUE)]
    },
    "6" = signed(1L),
    "8" = signed(2L),
    "9" = signed(4L),
    "11" = readBin(
      bytes,
      "double",
      n = length(bytes) %/% 4L,
      size = 4L,
      endian = endian
    ),
    "12" = readBin(
      bytes,
      "double",
      n = length(bytes) %/% 8L,
      size = 8L,
      endian = endian
    ),
    bytes
  )
}

# The TIFF header: byte order, classic or BigTIFF, first directory.
img_tiff_header <- function(h) {
  if (h$size < 8) {
    img_abort(
      sprintf("`%s` is not a TIFF file", basename(h$path)),
      "image_not_tiff"
    )
  }
  first <- h$read(0, 8L)
  endian <- switch(rawToChar(first[1:2]), II = "little", MM = "big", NULL)
  not_tiff <- function() {
    img_abort(
      sprintf("`%s` is not a TIFF file", basename(h$path)),
      "image_not_tiff"
    )
  }
  if (is.null(endian)) {
    not_tiff()
  }
  magic <- img_tiff_uints(first[3:4], 2L, endian)
  if (magic == 42) {
    return(list(
      endian = endian,
      bigtiff = FALSE,
      first_ifd = img_tiff_uints(first[5:8], 4L, endian)
    ))
  }
  if (magic == 43) {
    if (h$size < 16) {
      not_tiff()
    }
    return(list(
      endian = endian,
      bigtiff = TRUE,
      first_ifd = img_tiff_uints(h$read(8, 8L), 8L, endian)
    ))
  }
  not_tiff()
}

# One directory: its tags (small ones decoded, the offset arrays left as
# references) and the offset of the next directory.
img_tiff_read_ifd <- function(h, offset, header) {
  endian <- header$endian
  big <- header$bigtiff
  count_size <- if (big) 8L else 2L
  entry_size <- if (big) 20L else 12L
  field_size <- if (big) 8L else 4L
  n <- img_tiff_uints(h$read(offset, count_size), count_size, endian)
  if (n < 1 || n > 4096) {
    img_abort(
      sprintf(
        "`%s` has a damaged directory at %s",
        basename(h$path),
        format(offset, scientific = FALSE)
      ),
      "image_corrupt"
    )
  }
  block <- h$read(offset + count_size, n * entry_size + field_size)
  tags <- list()
  for (i in seq_len(n)) {
    entry <- block[(i - 1L) * entry_size + seq_len(entry_size)]
    tag <- img_tiff_uints(entry[1:2], 2L, endian)
    type <- img_tiff_uints(entry[3:4], 2L, endian)
    count <- if (big) {
      img_tiff_uints(entry[5:12], 8L, endian)
    } else {
      img_tiff_uints(entry[5:8], 4L, endian)
    }
    field <- entry[(entry_size - field_size + 1L):entry_size]
    size <- img_tiff_type_size(type)
    if (is.na(size)) {
      next
    }
    total <- size * count
    reference <- list(type = type, count = count)
    if (total <= field_size) {
      reference$inline <- field[seq_len(total)]
    } else {
      reference$offset <- img_tiff_uints(field, field_size, endian)
    }
    key <- as.character(tag)
    if (tag %in% IMG_TIFF_LAZY_TAGS) {
      tags[[key]] <- reference
    } else {
      bytes <- reference$inline %||% h$read(reference$offset, total)
      tags[[key]] <- img_tiff_values(bytes, type, endian)
    }
  }
  list(
    offset = offset,
    tags = tags,
    next_offset = img_tiff_uints(
      block[n * entry_size + seq_len(field_size)],
      field_size,
      endian
    )
  )
}

# The values of a tag that was left as a reference.
img_tiff_lazy <- function(h, reference, header) {
  if (is.null(reference)) {
    return(NULL)
  }
  size <- img_tiff_type_size(reference$type)
  bytes <- reference$inline %||%
    h$read(reference$offset, size * reference$count)
  img_tiff_values(bytes, reference$type, header$endian)
}

# The main chain of directories: each one's next offset leads to the following.
# A loop, or more directories than a file can sensibly hold, is an error.
img_tiff_chain <- function(h, header, limit = 100000L) {
  main <- list()
  offset <- header$first_ifd
  seen <- new.env(parent = emptyenv())
  while (offset > 0) {
    key <- format(offset, scientific = FALSE)
    if (!is.null(seen[[key]])) {
      img_abort(
        sprintf("`%s` has a loop in its directories", basename(h$path)),
        "image_corrupt"
      )
    }
    if (length(main) >= limit) {
      img_abort(
        sprintf("`%s` has more than %d directories", basename(h$path), limit),
        "image_corrupt"
      )
    }
    seen[[key]] <- TRUE
    ifd <- img_tiff_read_ifd(h, offset, header)
    main[[length(main) + 1L]] <- ifd
    offset <- ifd$next_offset
  }
  if (!length(main)) {
    img_abort(
      sprintf("`%s` has no image directories", basename(h$path)),
      "image_corrupt"
    )
  }
  main
}
