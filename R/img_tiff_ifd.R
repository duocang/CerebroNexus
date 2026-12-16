# What one TIFF directory (IFD) says about its plane: size, tiles or strips,
# sample type and how the pixels are compressed (spec 4.8.1). Compression is
# only recognised here by its number; decoding happens in the browser.

# TIFF compression codes the browser decoders handle (docs/rebuild/cnx-format.md,
# `levels[].compression`).
IMG_TIFF_COMPRESSIONS <- c(
  none = 1L,
  lzw = 5L,
  jpeg = 7L,
  deflate = 8L,
  packbits = 32773L,
  deflate_old = 32946L,
  jpeg2000 = 34712L
)

# What a picture needs to be converted to when it is stored some way the Viewer
# cannot read.
IMG_CONVERT_HINT <- paste0(
  "Convert it once to a pyramidal OME-TIFF or OME-Zarr. ",
  "Run bioformats2raw input.tif pyramid.zarr and then ",
  "raw2ometiff pyramid.zarr slide.ome.tif. For a single plane, use ",
  "vips tiffsave input.tif output.tif --tile --pyramid --compression deflate --bigtiff."
)

# The sample type of a directory, in the names of the manifest (spec 4.8.1), or
# NULL for a type that is not supported. `format` is TIFF's SampleFormat: 1
# unsigned, 2 signed, 3 floating point.
img_tiff_dtype <- function(bits, format) {
  switch(
    paste(format, bits),
    "1 8" = "u8",
    "1 16" = "u16",
    "1 32" = "u32",
    "2 8" = "i8",
    "2 16" = "i16",
    "2 32" = "i32",
    "3 32" = "f32",
    NULL
  )
}

# Bytes per sample of a manifest sample type.
img_dtype_bytes <- function(dtype) {
  c(u8 = 1L, i8 = 1L, u16 = 2L, i16 = 2L, u32 = 4L, i32 = 4L, f32 = 4L)[[dtype]]
}

# The names the old readers and `readOmeTiffInfo()` use for the types.
img_dtype_long <- function(dtype) {
  c(
    u8 = "uint8",
    u16 = "uint16",
    u32 = "uint32",
    i8 = "int8",
    i16 = "int16",
    i32 = "int32",
    f32 = "float32"
  )[[dtype]]
}

# The geometry of one directory and whether this reader supports it. `context`
# names the file in the messages.
img_tiff_geometry <- function(ifd, context) {
  tags <- ifd$tags
  get <- function(tag, default = NULL) {
    value <- tags[[as.character(tag)]]
    if (is.null(value)) default else value
  }
  width <- get(256L)[[1L]]
  height <- get(257L)[[1L]]
  if (is.null(width) || is.null(height)) {
    img_abort(
      sprintf("%s has a plane without a width or height.", context),
      "image_corrupt"
    )
  }
  samples <- as.integer(get(277L, 1)[[1L]])
  bits <- get(258L, 1)[[1L]]
  format <- get(339L, 1)[[1L]]
  compression <- as.integer(get(259L, 1)[[1L]])
  planar <- get(284L, 1)[[1L]]
  tiled <- !is.null(tags[["324"]])
  if (!tiled && is.null(tags[["273"]])) {
    img_abort(
      sprintf("%s has a plane without tiles or strips.", context),
      "image_corrupt"
    )
  }
  dtype <- img_tiff_dtype(bits, format)
  if (is.null(dtype)) {
    img_abort(
      sprintf(
        "%s stores %d-bit samples of format %d; supported are 8-, 16- and 32-bit integers and 32-bit floats.",
        context,
        bits,
        format
      ),
      "image_unsupported"
    )
  }
  if (!(compression %in% IMG_TIFF_COMPRESSIONS)) {
    img_abort(
      sprintf(
        "%s uses TIFF compression %d, which the viewer cannot decode. Re-export it with no compression, LZW, Deflate/ZLIB, PackBits, JPEG 2000 (grey) or (8-bit RGB) JPEG.",
        context,
        compression
      ),
      "image_unsupported"
    )
  }
  if (samples != 1 && !(samples %in% c(3, 4) && identical(dtype, "u8"))) {
    img_abort(
      sprintf(
        "%s stores %d samples per pixel; supported are one (a plane per channel) or 8-bit RGB.",
        context,
        samples
      ),
      "image_unsupported"
    )
  }
  if (samples > 1 && planar != 1) {
    img_abort(
      sprintf(
        "%s stores RGB as separate planes; re-export it interleaved (chunky).",
        context
      ),
      "image_unsupported"
    )
  }
  predictor <- as.integer(get(317L, 1)[[1L]])
  if (!(predictor %in% c(1, 2))) {
    img_abort(
      sprintf(
        "%s uses TIFF predictor %d; re-export it without the floating-point predictor.",
        context,
        predictor
      ),
      "image_unsupported"
    )
  }
  if (compression == 7L && !identical(dtype, "u8")) {
    img_abort(
      sprintf("%s stores JPEG tiles that are not 8-bit.", context),
      "image_unsupported"
    )
  }
  if (compression == 34712L && samples != 1) {
    img_abort(
      sprintf(
        "%s stores JPEG 2000 tiles with %d samples per pixel; only one grey plane per channel is supported.",
        context,
        samples
      ),
      "image_unsupported"
    )
  }
  if (compression == 34712L && !(dtype %in% c("u8", "u16"))) {
    img_abort(
      sprintf(
        "%s stores JPEG 2000 tiles of %s samples; supported are 8- and 16-bit unsigned integers.",
        context,
        img_dtype_long(dtype)
      ),
      "image_unsupported"
    )
  }
  list(
    width = width,
    height = height,
    tile_w = if (tiled) get(322L)[[1L]] else width,
    tile_h = if (tiled) {
      get(323L)[[1L]]
    } else {
      min(height, get(278L, height)[[1L]])
    },
    tiled = tiled,
    samples = samples,
    dtype = dtype,
    compression = compression,
    predictor = predictor,
    photometric = as.integer(get(262L, 1)[[1L]]),
    reduced = bitwAnd(as.integer(get(254L, 0)[[1L]]), 1L) == 1L
  )
}

# Is this directory a reduced-resolution copy (NewSubfileType bit 0)?
img_tiff_is_reduced <- function(ifd) {
  bitwAnd(as.integer(ifd$tags[["254"]] %||% 0), 1L) == 1L
}

# A plane stored in strips of a few rows would be a request per strip: strips
# are asked for in groups of about 256 rows, one virtual tile each (spec 4.8.1).
# `strips` is the strips in a virtual tile, `strip_h` the rows of one.
img_tiff_group_strips <- function(g) {
  g$strips <- 1L
  g$strip_h <- g$tile_h
  if (!isTRUE(g$tiled) && g$tile_h < 128) {
    g$strips <- as.integer(ceiling(256 / g$tile_h))
    g$tile_h <- g$strip_h * g$strips
  }
  g
}
