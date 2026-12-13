# Decoding the stored bytes of a TIFF tile in R, and from the tiles of the
# coarsest level the display window each channel starts with (spec 4.8.1).
#
# The Viewer decodes tiles in the browser (srcts/src/store); R decodes them only
# here, for the coarsest level, which has at most 400 tiles. Compressions 1
# (none), 5 (LZW), 8 and 32946 (Deflate) and 32773 (PackBits) are decoded; JPEG
# 2000 (34712) and JPEG tiles of a grey channel are not, and a channel they
# hold gets the range of its sample type as a window (the manifest says so in
# `build.json`, `channel_windows`).

IMG_R_DECODABLE <- c(1L, 5L, 8L, 32773L, 32946L)

# The window (Viv's `getChannelStats`): of the pixels that are not zero, the
# one at position ceiling(n * 0.0005) and the one at floor(n * 0.9995) of the
# sorted values, counted from 0.
IMG_WINDOW_CUTOFF <- 0.0005

# Values kept in memory per channel; a coarsest level of more than this many
# non-zero samples is read at an even stride.
IMG_WINDOW_MAX_VALUES <- 2^25

#' TIFF LZW (most significant bit first, codes of 9 to 12 bits, the width
#' grows one code early). Returns the decoded bytes.
#' @noRd
img_lzw_decode <- function(bytes) {
  b <- as.integer(bytes)
  n <- length(b)
  dict <- vector("list", 4096L)
  for (i in 0:255) {
    dict[[i + 1L]] <- as.raw(i)
  }
  pieces <- list()
  k <- 0L
  next_code <- 258L
  width <- 9L
  prev <- NULL
  acc <- 0
  bits <- 0L
  i <- 1L
  repeat {
    while (bits < width) {
      if (i > n) {
        return(unlist(pieces, use.names = FALSE))
      }
      acc <- acc * 256 + b[[i]]
      i <- i + 1L
      bits <- bits + 8L
    }
    shift <- 2^(bits - width)
    code <- acc %/% shift
    acc <- acc - code * shift
    bits <- bits - width
    if (code == 257) {
      break
    }
    if (code == 256) {
      next_code <- 258L
      width <- 9L
      prev <- NULL
      next
    }
    if (is.null(prev)) {
      entry <- dict[[code + 1L]]
    } else {
      entry <- if (code < next_code) {
        dict[[code + 1L]]
      } else {
        c(prev, prev[[1L]])
      }
      if (is.null(entry)) {
        img_abort(
          "A TIFF tile has LZW data that cannot be decoded.",
          "image_corrupt"
        )
      }
      if (next_code < 4096L) {
        dict[[next_code + 1L]] <- c(prev, entry[[1L]])
        next_code <- next_code + 1L
        if (next_code == 511L) {
          width <- 10L
        } else if (next_code == 1023L) {
          width <- 11L
        } else if (next_code == 2047L) {
          width <- 12L
        }
      }
    }
    if (is.null(entry)) {
      img_abort(
        "A TIFF tile has LZW data that cannot be decoded.",
        "image_corrupt"
      )
    }
    k <- k + 1L
    pieces[[k]] <- entry
    prev <- entry
  }
  unlist(pieces, use.names = FALSE)
}

#' TIFF PackBits (run-length coding).
#' @noRd
img_packbits_decode <- function(bytes) {
  b <- as.integer(bytes)
  n <- length(b)
  pieces <- list()
  k <- 0L
  i <- 1L
  while (i <= n) {
    head <- b[[i]]
    i <- i + 1L
    if (head >= 128L) {
      head <- head - 256L
    }
    if (head >= 0L) {
      last <- min(n, i + head)
      k <- k + 1L
      pieces[[k]] <- bytes[i:last]
      i <- last + 1L
    } else if (head != -128L) {
      if (i > n) {
        break
      }
      k <- k + 1L
      pieces[[k]] <- rep(bytes[[i]], 1L - head)
      i <- i + 1L
    }
  }
  unlist(pieces, use.names = FALSE)
}

# The samples of decompressed bytes as numbers (a vector, row by row).
img_samples <- function(bytes, dtype, endian) {
  n <- length(bytes)
  switch(
    dtype,
    u8 = as.integer(bytes),
    i8 = {
      v <- as.integer(bytes)
      ifelse(v > 127L, v - 256L, v)
    },
    u16 = readBin(
      bytes,
      "integer",
      n = n %/% 2L,
      size = 2L,
      signed = FALSE,
      endian = endian
    ),
    i16 = readBin(bytes, "integer", n = n %/% 2L, size = 2L, endian = endian),
    i32 = readBin(bytes, "integer", n = n %/% 4L, size = 4L, endian = endian),
    u32 = {
      v <- as.numeric(readBin(
        bytes,
        "integer",
        n = n %/% 4L,
        size = 4L,
        endian = endian
      ))
      ifelse(v < 0, v + 2^32, v)
    },
    f32 = readBin(bytes, "numeric", n = n %/% 4L, size = 4L, endian = endian),
    img_abort(
      sprintf("Sample type %s cannot be read.", dtype),
      "image_unsupported"
    )
  )
}

# Undo the horizontal differencing of predictor 2: every row is a running sum
# of its differences, as wide as the sample type is.
img_undo_predictor <- function(values, cols, dtype) {
  if (!dtype %in% c("u8", "i8", "u16", "i16", "u32", "i32")) {
    return(values)
  }
  bits <- as.integer(sub("^[ui]", "", dtype))
  modulus <- 2^bits
  m <- matrix(as.numeric(values), nrow = cols)
  m <- apply(m, 2L, cumsum) %% modulus
  if (startsWith(dtype, "i")) {
    m <- ifelse(m >= modulus / 2, m - modulus, m)
  }
  as.vector(m)
}

#' The sample values of one stored tile, or strip, of a TIFF: a vector, row by
#' row, `cols` samples to a row; `NULL` for a compression R does not decode.
#' @param bytes The stored bytes of one tile or strip.
#' @param level One level of the picture (`width`, `tile_w`, `compression`,
#'   `predictor`).
#' @param dtype,endian The sample type and byte order of the picture.
#' @noRd
img_tiff_tile_values <- function(bytes, level, dtype, endian) {
  compression <- level$compression
  if (!compression %in% IMG_R_DECODABLE) {
    return(NULL)
  }
  raw_bytes <- switch(
    as.character(compression),
    `1` = bytes,
    `5` = img_lzw_decode(bytes),
    `8` = memDecompress(bytes, type = "gzip"),
    `32946` = memDecompress(bytes, type = "gzip"),
    `32773` = img_packbits_decode(bytes)
  )
  values <- img_samples(raw_bytes, dtype, endian)
  if (identical(as.integer(level$predictor), 2L)) {
    cols <- if (level$strips > 1L) level$width else level$tile_w
    values <- img_undo_predictor(values, cols, dtype)
  }
  values
}

# The values of the picture's own pixels in one tile (the part inside the level,
# not the padding of the last row and column of tiles), or NULL when R does not
# decode the compression. `stored` is what `img_tiff_read_tile()` gives.
img_tiff_tile_pixels <- function(stored, level, tx, ty, dtype, endian) {
  strips <- level$strips %||% 1L
  pieces <- if (strips > 1L) stored else list(stored)
  cols <- if (strips > 1L) level$width else level$tile_w
  rows <- list()
  row_start <- ty * level$tile_h
  for (k in seq_along(pieces)) {
    bytes <- pieces[[k]]
    if (!length(bytes)) {
      next
    }
    values <- img_tiff_tile_values(bytes, level, dtype, endian)
    if (is.null(values)) {
      return(NULL)
    }
    rows[[length(rows) + 1L]] <- matrix(values, nrow = cols)
  }
  if (!length(rows)) {
    return(numeric())
  }
  m <- do.call(cbind, rows)
  have_rows <- min(ncol(m), level$height - row_start)
  have_cols <- min(
    cols,
    level$width - (if (strips > 1L) 0L else tx * level$tile_w)
  )
  as.vector(m[seq_len(have_cols), seq_len(max(have_rows, 0L)), drop = FALSE])
}

# The two window numbers from the non-zero values of a channel, or c(0, 1) when
# there are none: Viv takes the value at ceiling(n * 0.0005) and the one at
# floor(n * 0.9995) of the sorted values (from 0).
img_window_from_values <- function(values) {
  values <- img_positive(values)
  n <- length(values)
  if (!n) {
    return(c(0, 1))
  }
  sorted <- sort(values)
  low <- sorted[[min(n, ceiling(n * IMG_WINDOW_CUTOFF) + 1L)]]
  high <- sorted[[min(n, floor(n * (1 - IMG_WINDOW_CUTOFF)) + 1L)]]
  if (!(low < high)) {
    high <- low + 1
  }
  c(as.numeric(low), as.numeric(high))
}

# The range a sample type can hold, as a window for a channel R cannot read.
img_dtype_range <- function(dtype) {
  switch(
    dtype,
    u8 = c(0, 255),
    i8 = c(-128, 127),
    u16 = c(0, 65535),
    i16 = c(-32768, 32767),
    u32 = c(0, 4294967295),
    i32 = c(-2147483648, 2147483647),
    c(0, 1)
  )
}

# The values above zero that are numbers (a float tile may hold NaN).
img_positive <- function(values) {
  values[is.finite(values) & values > 0]
}

# Thin out a vector of values that is longer than the budget, at an even stride.
img_thin <- function(values) {
  if (length(values) <= IMG_WINDOW_MAX_VALUES) {
    return(values)
  }
  values[seq(1L, length(values), length.out = IMG_WINDOW_MAX_VALUES)]
}

#' The starting window of every channel of an opened TIFF picture, from the
#' tiles of its coarsest level (first z plane and time point).
#'
#' @param image The picture as `img_tiff_open()` describes it.
#' @param parts Its tile index (`img_tiff_index_parts()`).
#' @param paths The files in the order of the index (`dirs$file`).
#' @return A list with one entry per channel: `c(min, max)`, or `NULL` where R
#'   cannot decode the compression.
#' @noRd
img_tiff_windows <- function(image, parts, paths) {
  n_levels <- length(image$levels)
  n_channels <- length(image$channel_file)
  level <- image$levels[[n_levels]]
  across <- ceiling(level$width / level$tile_w)
  down <- ceiling(level$height / level$tile_h)
  if (!level$compression %in% IMG_R_DECODABLE) {
    return(vector("list", n_channels))
  }
  lapply(seq_len(n_channels), function(channel) {
    d <- (n_levels - 1L) + n_levels * (channel - 1L)
    kept <- list()
    for (ty in seq_len(down) - 1L) {
      for (tx in seq_len(across) - 1L) {
        stored <- img_tiff_read_tile(paths, parts, d, level, tx, ty)
        if (is.null(stored)) {
          next
        }
        values <- img_tiff_tile_pixels(
          stored,
          level,
          tx,
          ty,
          image$dtype,
          image$byte_order
        )
        if (is.null(values)) {
          return(NULL)
        }
        kept[[length(kept) + 1L]] <- img_thin(img_positive(values))
      }
    }
    img_window_from_values(img_thin(unlist(kept, use.names = FALSE)))
  })
}

#' The starting window of every channel of an opened OME-Zarr picture, from the
#' chunks of its coarsest level.
#' @noRd
img_zarr_windows <- function(image) {
  n_levels <- length(image$levels)
  level <- image$levels[[n_levels]]
  across <- ceiling(level$width / level$tile_w)
  down <- ceiling(level$height / level$tile_h)
  lapply(seq_along(image$channels), function(channel) {
    kept <- list()
    for (ty in seq_len(down) - 1L) {
      for (tx in seq_len(across) - 1L) {
        bytes <- img_zarr_read_tile(image, channel, n_levels, tx, ty)
        if (is.null(bytes)) {
          next
        }
        values <- img_samples(bytes, image$dtype, "little")
        m <- matrix(values, nrow = level$tile_w)
        have_cols <- min(level$tile_w, level$width - tx * level$tile_w)
        have_rows <- min(level$tile_h, level$height - ty * level$tile_h)
        values <- as.vector(m[
          seq_len(have_cols),
          seq_len(have_rows),
          drop = FALSE
        ])
        kept[[length(kept) + 1L]] <- img_thin(img_positive(values))
      }
    }
    img_window_from_values(img_thin(unlist(kept, use.names = FALSE)))
  })
}
