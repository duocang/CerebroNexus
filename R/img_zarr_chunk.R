# Reading the chunks of an OME-Zarr picture (spec 4.8.1): a chunk is undone to
# the raw samples of its array, and one channel's plane of it is served as
# little-endian samples of the type the manifest names (64-bit floats rounded to
# 32-bit ones).
#
# Zarr v2 compressors: none, zlib, gzip, zstd, Blosc. Zarr v3 codecs: bytes,
# zstd, gzip, blosc, crc32c. Blosc streams are lz4, zstd or zlib, with no shuffle
# or the byte shuffle; its decoder is that of R/zarr.R.

# The bytes of one chunk undone to the raw samples of the array's type.
img_zarr_decode <- function(bytes, array) {
  if (array$version == 3L) {
    for (codec in rev(array$meta$codecs)) {
      bytes <- switch(
        as.character(codec$name),
        zstd = qs2::zstd_decompress_raw(bytes),
        gzip = memDecompress(bytes, type = "gzip"),
        crc32c = bytes[seq_len(length(bytes) - 4L)],
        blosc = .zarrBlosc(bytes),
        bytes
      )
    }
    return(bytes)
  }
  compressor <- array$meta$compressor
  if (is.null(compressor)) {
    return(bytes)
  }
  switch(
    as.character(compressor$id),
    zstd = qs2::zstd_decompress_raw(bytes),
    gzip = ,
    zlib = memDecompress(bytes, type = "gzip"),
    blosc = .zarrBlosc(bytes)
  )
}

# The file of the chunk at `index` (a number per axis, from 0), relative to its
# array's folder.
img_zarr_chunk_file <- function(array, index) {
  meta <- array$meta
  if (array$version == 3L) {
    encoding <- meta$chunk_key_encoding
    v2 <- identical(encoding$name, "v2")
    separator <- encoding$configuration$separator %||% if (v2) "." else "/"
    key <- paste(index, collapse = separator)
    return(if (v2) key else paste0("c", separator, key))
  }
  paste(index, collapse = as.character(meta$dimension_separator %||% "."))
}

# The bytes per sample of a store's sample type.
IMG_ZARR_SAMPLE_BYTES <- c(
  int8 = 1L,
  uint8 = 1L,
  bool = 1L,
  int16 = 2L,
  uint16 = 2L,
  int32 = 4L,
  uint32 = 4L,
  float32 = 4L,
  float64 = 8L
)

# The fill value of an array as a number: what a chunk that was never written
# holds. Zarr writes the special floats as strings.
img_zarr_fill_value <- function(array) {
  fill <- array$meta$fill_value
  if (is.null(fill)) {
    return(0)
  }
  if (is.character(fill)) {
    return(switch(
      fill,
      "NaN" = NaN,
      "Infinity" = Inf,
      "-Infinity" = -Inf,
      suppressWarnings(as.numeric(fill))
    ))
  }
  as.numeric(fill)
}

# `n` samples of `value` in the type the picture is served as.
img_zarr_fill_plane <- function(value, type, n) {
  if (is.na(value) && !is.nan(value)) {
    value <- 0
  }
  switch(
    type$name,
    float32 = ,
    float64 = writeBin(rep(value, n), raw(), size = 4L, endian = "little"),
    bool = ,
    uint8 = rep(as.raw(value %% 256), n),
    int8 = writeBin(rep(as.integer(value), n), raw(), size = 1L),
    int16 = writeBin(rep(as.integer(value), n), raw(), size = 2L),
    uint16 = writeBin(
      rep(as.integer(value %% 65536), n),
      raw(),
      size = 2L
    ),
    int32 = writeBin(rep(as.integer(value), n), raw(), size = 4L),
    uint32 = writeBin(
      rep(as.integer(if (value >= 2^31) value - 2^32 else value), n),
      raw(),
      size = 4L
    )
  )
}

# The raw samples of one channel's plane of one chunk of a level (1-based): the
# chunk at column `tx` and row `ty`, the z and t planes `z` and `t` (0-based).
# A chunk the store does not hold is the fill value; a position outside the
# level's chunk grid is NULL. The samples are little-endian.
img_zarr_read_tile <- function(image, channel, level, tx, ty, z = 0, t = 0) {
  img_guard(
    image$path,
    img_zarr_tile(image, channel, level, tx, ty, z, t)
  )
}

img_zarr_tile <- function(image, channel, level, tx, ty, z, t) {
  zarr <- image$zarr
  array <- zarr$arrays[[level]]
  axes <- zarr$axes
  ndim <- length(axes)
  chunks <- img_zarr_chunks(array)
  shape <- as.integer(unlist(array$meta$shape))
  if (
    tx < 0 ||
      ty < 0 ||
      tx >= ceiling(shape[[ndim]] / chunks[[ndim]]) ||
      ty >= ceiling(shape[[ndim - 1L]] / chunks[[ndim - 1L]])
  ) {
    return(NULL)
  }
  index <- integer(ndim)
  # Where the plane lies inside its chunk: the chunk is stored in C order, so
  # the planes of its non-spatial axes are laid out one after another.
  inner <- 0L
  planes_per <- 1L
  for (axis in rev(seq_len(ndim - 2L))) {
    position <- switch(
      axes[[axis]],
      c = channel - 1L,
      z = as.integer(z),
      t = as.integer(t),
      0L
    )
    index[[axis]] <- position %/% chunks[[axis]]
    inner <- inner + (position %% chunks[[axis]]) * planes_per
    planes_per <- planes_per * chunks[[axis]]
  }
  index[[ndim]] <- as.integer(tx)
  index[[ndim - 1L]] <- as.integer(ty)
  type <- zarr$source
  plane <- chunks[[ndim]] * chunks[[ndim - 1L]]
  if (!is.null(zarr$hosts)) img_zarr_member(img_zarr_chunk_file(array, index))
  chunk_path <- do.call(
    file.path,
    as.list(c(
      array$directory,
      strsplit(img_zarr_chunk_file(array, index), "/", fixed = TRUE)[[1L]]
    ))
  )
  payload <- img_zarr_bytes(chunk_path, zarr$hosts)
  if (is.null(payload)) {
    return(img_zarr_fill_plane(img_zarr_fill_value(array), type, plane))
  }
  bytes <- img_zarr_decode(
    payload,
    array
  )
  size <- IMG_ZARR_SAMPLE_BYTES[[type$name]]
  from <- inner * plane * size
  if (length(bytes) < from + plane * size) {
    img_abort(
      sprintf(
        "A Zarr chunk of `%s` is shorter than its shape says.",
        basename(array$directory)
      ),
      "image_corrupt"
    )
  }
  bytes <- bytes[from + seq_len(plane * size)]
  if (identical(type$name, "float64")) {
    # 32-bit floats are what the browser draws; the 64-bit ones are rounded.
    values <- readBin(
      bytes,
      "double",
      n = plane,
      size = 8L,
      endian = type$endian
    )
    return(writeBin(values, raw(), size = 4L, endian = "little"))
  }
  if (size > 1L && !identical(type$endian, "little")) {
    bytes <- as.vector(matrix(bytes, nrow = size)[size:1L, , drop = FALSE])
  }
  bytes
}
