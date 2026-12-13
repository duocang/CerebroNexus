## Writes small OME-Zarr stores for the reader's tests (R/img_zarr_*.R): Zarr v2
## and v3, every codec the reader undoes, OME-NGFF 0.1 to 0.5 metadata. The
## encoders are written from the format descriptions (the zstd and zlib ones are
## the libraries'), not from the reader.

## LZ4 block format (what Blosc stores): a greedy encoder with a hash of the
## last position of every four bytes, so the stream has real matches, also
## overlapping ones. The last five bytes are literals and the last match starts
## at least twelve bytes before the end, as the format asks.
zarr_test_lz4_block <- function(src) {
  n <- length(src)
  out <- list()
  push_length <- function(value) {
    if (value < 15L) {
      return(raw())
    }
    value <- value - 15L
    c(rep(as.raw(255L), value %/% 255L), as.raw(value %% 255L))
  }
  sequence <- function(literals, offset = NULL, length = NULL) {
    lit <- length(literals)
    token <- bitwShiftL(min(lit, 15L), 4L)
    if (!is.null(offset)) {
      token <- token + min(length - 4L, 15L)
    }
    c(
      as.raw(token),
      push_length(lit),
      literals,
      if (!is.null(offset)) {
        c(
          as.raw(c(offset %% 256L, offset %/% 256L)),
          push_length(length - 4L)
        )
      }
    )
  }
  table <- new.env(parent = emptyenv())
  anchor <- 1L
  ip <- 1L
  while (ip <= n - 11L) {
    key <- paste(as.integer(src[ip:(ip + 3L)]), collapse = ",")
    candidate <- table[[key]]
    table[[key]] <- ip
    if (!is.null(candidate) && ip - candidate <= 65535L) {
      len <- 4L
      while (ip + len <= n - 5L && src[[candidate + len]] == src[[ip + len]]) {
        len <- len + 1L
      }
      out[[length(out) + 1L]] <- sequence(
        if (ip > anchor) src[anchor:(ip - 1L)] else raw(),
        ip - candidate,
        len
      )
      ip <- ip + len
      anchor <- ip
    } else {
      ip <- ip + 1L
    }
  }
  out[[length(out) + 1L]] <- sequence(src[anchor:n])
  unlist(out)
}

## One c-blosc 1 frame: header, start of each block, then per block the streams
## (a size and the bytes; a stream that does not shrink is stored as it is).
zarr_test_blosc <- function(
  payload,
  typesize,
  compressor = c("lz4", "zlib", "zstd", "none"),
  shuffle = TRUE,
  blocksize = length(payload),
  dont_split = FALSE
) {
  compressor <- match.arg(compressor)
  nbytes <- length(payload)
  nblocks <- as.integer(ceiling(nbytes / blocksize))
  blocks <- vector("list", nblocks)
  for (block in seq_len(nblocks)) {
    from <- (block - 1L) * blocksize + 1L
    bytes <- payload[from:min(nbytes, from + blocksize - 1L)]
    size <- length(bytes)
    if (shuffle && typesize > 1L && size >= typesize) {
      count <- size %/% typesize
      main <- count * typesize
      planes <- matrix(bytes[seq_len(main)], nrow = typesize)
      bytes <- c(as.vector(t(planes)), bytes[-seq_len(main)])
    }
    splits <- if (
      !dont_split &&
        typesize <= 16L &&
        blocksize %/% typesize >= 128L &&
        size == blocksize
    ) {
      typesize
    } else {
      1L
    }
    stream_size <- size %/% splits
    streams <- lapply(seq_len(splits), function(i) {
      stream <- bytes[((i - 1L) * stream_size + 1L):(i * stream_size)]
      packed <- switch(
        compressor,
        lz4 = if (length(stream) >= 16L) {
          zarr_test_lz4_block(stream)
        } else {
          stream
        },
        zlib = memCompress(stream, "gzip"),
        zstd = qs2::zstd_compress_raw(stream, 3L),
        none = stream
      )
      if (length(packed) >= stream_size) {
        packed <- stream
      }
      c(writeBin(length(packed), raw(), size = 4L), packed)
    })
    blocks[[block]] <- unlist(streams)
  }
  starts <- 16L + 4L * nblocks + c(0L, cumsum(vapply(blocks, length, 1L)))
  body <- unlist(blocks)
  flags <- (if (shuffle) 1L else 0L) +
    (if (dont_split) 16L else 0L) +
    32L * c(lz4 = 1L, zlib = 3L, zstd = 4L, none = 3L)[[compressor]]
  c(
    as.raw(c(2L, 1L, flags, typesize)),
    writeBin(
      as.integer(c(nbytes, blocksize, 16L + 4L * nblocks + length(body))),
      raw(),
      size = 4L
    ),
    writeBin(as.integer(starts[seq_len(nblocks)]), raw(), size = 4L),
    body
  )
}

## A gzip stream (header 1f 8b), which memCompress does not write.
zarr_test_gzip <- function(bytes) {
  file <- tempfile()
  on.exit(unlink(file))
  con <- gzfile(file, "wb")
  writeBin(bytes, con)
  close(con)
  readBin(file, "raw", file.size(file))
}

## CRC32C (Castagnoli) of the bytes, as the Zarr v3 crc32c codec appends it. The
## numbers are doubles, so the exclusive or goes by 16-bit halves.
zarr_test_crc32c <- function(bytes) {
  xor32 <- function(a, b) {
    bitwXor(a %/% 65536, b %/% 65536) * 65536 + bitwXor(a %% 65536, b %% 65536)
  }
  table <- vapply(
    0:255,
    function(i) {
      crc <- i
      for (k in 1:8) {
        crc <- if (crc %% 2 == 1) xor32(crc %/% 2, 2197175160) else crc %/% 2
      }
      crc
    },
    numeric(1)
  )
  crc <- 4294967295
  for (b in as.integer(bytes)) {
    crc <- xor32(table[[bitwXor(crc %% 256, b) + 1L]], crc %/% 256)
  }
  crc <- 4294967295 - crc
  writeBin(
    as.integer(if (crc >= 2^31) crc - 2^32 else crc),
    raw(),
    size = 4L
  )
}

## The codecs a test store can use: `compressor` for Zarr v2, `codecs` (after
## `bytes`) for Zarr v3, and how a chunk's bytes are encoded with them.
zarr_test_codecs <- list(
  none = list(
    v2 = NULL,
    v3 = list(),
    encode = function(bytes, size) bytes
  ),
  zlib = list(
    v2 = list(id = "zlib", level = 1L),
    v3 = list(),
    encode = function(bytes, size) memCompress(bytes, "gzip")
  ),
  gzip = list(
    v2 = list(id = "gzip", level = 1L),
    v3 = list(list(name = "gzip", configuration = list(level = 1L))),
    encode = function(bytes, size) zarr_test_gzip(bytes)
  ),
  zstd = list(
    v2 = list(id = "zstd", level = 3L),
    v3 = list(list(name = "zstd", configuration = list(level = 3L))),
    encode = function(bytes, size) qs2::zstd_compress_raw(bytes, 3L)
  ),
  blosc_lz4 = list(
    v2 = list(
      id = "blosc",
      cname = "lz4",
      clevel = 5L,
      shuffle = 1L,
      blocksize = 0L
    ),
    v3 = list(list(
      name = "blosc",
      configuration = list(
        cname = "lz4",
        clevel = 5L,
        shuffle = "shuffle",
        typesize = 1L,
        blocksize = 0L
      )
    )),
    encode = function(bytes, size) zarr_test_blosc(bytes, size, "lz4", TRUE)
  ),
  blosc_lz4_plain = list(
    v2 = list(
      id = "blosc",
      cname = "lz4",
      clevel = 5L,
      shuffle = 0L,
      blocksize = 0L
    ),
    v3 = list(list(
      name = "blosc",
      configuration = list(
        cname = "lz4",
        clevel = 5L,
        shuffle = "noshuffle",
        typesize = 1L,
        blocksize = 0L
      )
    )),
    encode = function(bytes, size) zarr_test_blosc(bytes, size, "lz4", FALSE)
  ),
  blosc_zstd = list(
    v2 = list(
      id = "blosc",
      cname = "zstd",
      clevel = 5L,
      shuffle = 1L,
      blocksize = 0L
    ),
    v3 = list(list(
      name = "blosc",
      configuration = list(
        cname = "zstd",
        clevel = 5L,
        shuffle = "shuffle",
        typesize = 1L,
        blocksize = 0L
      )
    )),
    encode = function(bytes, size) {
      zarr_test_blosc(bytes, size, "zstd", TRUE, 2048L)
    }
  ),
  blosc_zlib = list(
    v2 = list(
      id = "blosc",
      cname = "zlib",
      clevel = 5L,
      shuffle = 1L,
      blocksize = 0L
    ),
    v3 = list(list(
      name = "blosc",
      configuration = list(
        cname = "zlib",
        clevel = 5L,
        shuffle = "shuffle",
        typesize = 1L,
        blocksize = 0L
      )
    )),
    encode = function(bytes, size) {
      zarr_test_blosc(bytes, size, "zlib", TRUE, 1500L)
    }
  ),
  zstd_crc32c = list(
    v2 = NULL,
    v3 = list(
      list(name = "zstd", configuration = list(level = 3L)),
      list(name = "crc32c")
    ),
    encode = function(bytes, size) {
      packed <- qs2::zstd_compress_raw(bytes, 3L)
      c(packed, zarr_test_crc32c(packed))
    }
  )
)

## The bytes of samples of `dtype` ("uint8", "uint16", "int16", "int32",
## "float32", "float64", "bool") in the byte order `endian`.
zarr_test_samples <- function(values, dtype, endian = "little") {
  switch(
    dtype,
    bool = ,
    uint8 = as.raw(as.integer(values)),
    uint16 = writeBin(as.integer(values), raw(), size = 2L, endian = endian),
    int16 = writeBin(as.integer(values), raw(), size = 2L, endian = endian),
    int32 = writeBin(as.integer(values), raw(), size = 4L, endian = endian),
    float32 = writeBin(as.numeric(values), raw(), size = 4L, endian = endian),
    float64 = writeBin(as.numeric(values), raw(), size = 8L, endian = endian)
  )
}

zarr_test_json <- function(x, file) {
  writeBin(
    charToRaw(as.character(jsonlite::toJSON(
      x,
      auto_unbox = TRUE,
      null = "null",
      digits = NA
    ))),
    file
  )
}

## The multiscales entry of OME-NGFF `ngff` (a string "0.1" to "0.5") for the
## arrays "0", "1", ... of `levels` levels, with the pixel size `scale` (x and
## y) in `unit`.
zarr_test_multiscales <- function(
  ngff,
  axes,
  levels,
  scale = 0.5,
  unit = "micrometer",
  translation = NULL
) {
  datasets <- lapply(seq_len(levels) - 1L, function(l) {
    entry <- list(path = as.character(l))
    if (ngff %in% c("0.4", "0.5")) {
      factor <- 2^l
      sc <- ifelse(axes %in% c("x", "y"), scale * factor, 1)
      transforms <- list(list(type = "scale", scale = sc))
      if (!is.null(translation)) {
        transforms[[2L]] <- list(
          type = "translation",
          translation = translation
        )
      }
      entry$coordinateTransformations <- transforms
    }
    entry
  })
  ms <- list(version = ngff, name = "test", datasets = datasets)
  if (ngff == "0.3") {
    ms$axes <- as.list(axes)
  } else if (ngff %in% c("0.4", "0.5")) {
    ms$axes <- lapply(axes, function(a) {
      axis <- list(
        name = a,
        type = switch(a, c = "channel", t = "time", "space")
      )
      if (a %in% c("x", "y", "z")) {
        axis$unit <- unit
      }
      axis
    })
  }
  ms
}

## Writes an OME-Zarr store at `dir` from `data`, an R array whose dimensions
## are the `axes` (the last two y and x), and returns `dir`.
##
## version 2 or 3 is the Zarr format, `ngff` the OME-NGFF version of the
## metadata, `codec` a name of zarr_test_codecs, `dtype` the stored type,
## `chunks` the chunk shape (default: whole planes of 16 x 16), `levels` the
## number of resolution levels (each half the size of the one before), `missing`
## the chunks ("level/position", the position's numbers joined by ".", as in
## "0/0.1.0") left out, `fill`
## the fill value, `separator` the chunk key separator, `omero` an omero block.
write_test_zarr <- function(
  dir,
  data,
  axes = c("c", "y", "x"),
  version = 2L,
  ngff = if (version == 3L) "0.5" else "0.4",
  codec = "none",
  dtype = "uint16",
  endian = "little",
  chunks = NULL,
  levels = 1L,
  missing = character(),
  fill = 0,
  separator = if (version == 3L) "/" else ".",
  omero = NULL,
  scale = 0.5,
  unit = "micrometer",
  translation = NULL
) {
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  nd <- length(axes)
  size <- c(
    uint8 = 1L,
    bool = 1L,
    uint16 = 2L,
    int16 = 2L,
    int32 = 4L,
    float32 = 4L,
    float64 = 8L
  )[[dtype]]
  codec_set <- zarr_test_codecs[[codec]]
  stopifnot(!is.null(codec_set))
  group_meta <- zarr_test_multiscales(
    ngff,
    axes,
    levels,
    scale,
    unit,
    translation
  )
  attrs <- if (version == 3L) {
    list(
      ome = c(
        list(version = ngff, multiscales = list(group_meta)),
        if (!is.null(omero)) list(omero = omero)
      )
    )
  } else {
    c(
      list(multiscales = list(group_meta)),
      if (!is.null(omero)) list(omero = omero)
    )
  }
  if (version == 3L) {
    zarr_test_json(
      list(zarr_format = 3L, node_type = "group", attributes = attrs),
      file.path(dir, "zarr.json")
    )
  } else {
    zarr_test_json(list(zarr_format = 2L), file.path(dir, ".zgroup"))
    zarr_test_json(attrs, file.path(dir, ".zattrs"))
  }
  level_data <- data
  for (l in seq_len(levels) - 1L) {
    dims <- dim(level_data)
    shape <- dims
    chunk <- if (is.null(chunks)) c(rep(1L, nd - 2L), 16L, 16L) else chunks
    array_dir <- file.path(dir, as.character(l))
    dir.create(array_dir, showWarnings = FALSE)
    if (version == 3L) {
      meta <- list(
        zarr_format = 3L,
        node_type = "array",
        shape = shape,
        data_type = dtype,
        chunk_grid = list(
          name = "regular",
          configuration = list(chunk_shape = chunk)
        ),
        chunk_key_encoding = list(
          name = "default",
          configuration = list(separator = separator)
        ),
        fill_value = fill,
        codecs = c(
          list(list(name = "bytes", configuration = list(endian = endian))),
          codec_set$v3
        ),
        attributes = list()
      )
      zarr_test_json(meta, file.path(array_dir, "zarr.json"))
    } else {
      code <- paste0(
        if (size == 1L) {
          "|"
        } else if (endian == "big") {
          ">"
        } else {
          "<"
        },
        switch(
          dtype,
          uint8 = "u1",
          bool = "b1",
          uint16 = "u2",
          int16 = "i2",
          int32 = "i4",
          float32 = "f4",
          float64 = "f8"
        )
      )
      meta <- list(
        zarr_format = 2L,
        shape = shape,
        chunks = chunk,
        dtype = code,
        compressor = codec_set$v2,
        fill_value = fill,
        filters = NULL,
        order = "C",
        dimension_separator = separator
      )
      zarr_test_json(meta, file.path(array_dir, ".zarray"))
    }
    grid <- ceiling(dims / chunk)
    positions <- as.matrix(expand.grid(lapply(grid, function(n) {
      seq_len(n) - 1L
    })))
    for (row in seq_len(nrow(positions))) {
      position <- positions[row, ]
      if (paste0(l, "/", paste(position, collapse = ".")) %in% missing) {
        next
      }
      block <- array(fill, chunk)
      ranges <- lapply(seq_len(nd), function(a) {
        from <- position[[a]] * chunk[[a]] + 1L
        seq(from, min(dims[[a]], from + chunk[[a]] - 1L))
      })
      src <- do.call(`[`, c(list(level_data), ranges, list(drop = FALSE)))
      idx <- lapply(ranges, seq_along)
      block <- do.call(`[<-`, c(list(block), idx, list(value = src)))
      flat <- as.vector(aperm(block, rev(seq_len(nd))))
      bytes <- zarr_test_samples(flat, dtype, endian)
      encoded <- codec_set$encode(bytes, size)
      name <- paste(c(if (version == 3L) "c", position), collapse = separator)
      target <- file.path(array_dir, name)
      dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)
      writeBin(encoded, target)
    }
    # The next level keeps every second row and column.
    keep <- lapply(seq_len(nd), function(a) {
      if (a >= nd - 1L) seq(1L, dims[[a]], by = 2L) else seq_len(dims[[a]])
    })
    level_data <- do.call(`[`, c(list(level_data), keep, list(drop = FALSE)))
  }
  dir
}

## The values a chunk plane of `data` (axes c, y, x) should hold: the plane of
## `channel` (1-based) at tile (tx, ty) of a level, padded with `fill`, row-major.
zarr_test_expected <- function(plane, tx, ty, tile = 16L, fill = 0) {
  block <- matrix(fill, tile, tile)
  rows <- ty * tile + seq_len(tile)
  cols <- tx * tile + seq_len(tile)
  r <- rows[rows <= nrow(plane)]
  k <- cols[cols <= ncol(plane)]
  block[seq_along(r), seq_along(k)] <- plane[r, k]
  as.vector(t(block))
}

## The samples of a served tile (little-endian, in the manifest's type).
zarr_test_values <- function(bytes, dtype) {
  switch(
    dtype,
    u8 = as.integer(bytes),
    u16 = readBin(
      bytes,
      "integer",
      n = length(bytes) %/% 2L,
      size = 2L,
      signed = FALSE
    ),
    i16 = readBin(bytes, "integer", n = length(bytes) %/% 2L, size = 2L),
    i32 = readBin(bytes, "integer", n = length(bytes) %/% 4L, size = 4L),
    f32 = readBin(bytes, "double", n = length(bytes) %/% 4L, size = 4L)
  )
}
