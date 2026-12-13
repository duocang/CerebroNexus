# Writes the tile fixtures of VIV-12 (srcts/test/store-tile*.test.ts): for each
# case a tile response body (docs/rebuild/tile-service.md) made from TIFF files
# the R test helper writes, and the values the R side reads out of the same
# bytes. Run from the repository root:
#   Rscript srcts/test/fixtures/tiles/make-tiles.R
suppressMessages(pkgload::load_all(".", quiet = TRUE))
source("tests/testthat/helper-img-tiff.R")
out <- "srcts/test/fixtures/tiles"
tmp <- tempfile("tiles-")
dir.create(tmp)

response <- function(chunks) {
  sizes <- vapply(chunks, length, 0L)
  c(
    writeBin(length(chunks), raw(), size = 4L, endian = "little"),
    writeBin(as.integer(sizes), raw(), size = 4L, endian = "little"),
    unlist(chunks)
  )
}

# The stored chunks of one tile of one channel: one for a real tile, `strips`
# for a virtual tile of strips (the strips the file does not have are empty).
chunks_of <- function(image, channel, level, tx, ty) {
  lv <- image$levels[[level]]
  d <- (level - 1L) + length(image$levels) * (channel - 1L)
  parts <- img_tiff_index_parts(image)
  got <- img_tiff_read_tile(image$files, parts, d, lv, tx, ty)
  if (lv$strips > 1L) {
    out <- rep(list(raw()), lv$strips)
    for (i in seq_along(got)) out[[i]] <- got[[i]]
    out
  } else {
    list(got)
  }
}

make_case <- function(name, planes, rgb = FALSE, tx, ty, level = 1L, ...) {
  path <- file.path(tmp, paste0(name, ".tif"))
  write_test_tiff(path, planes = planes, rgb = rgb, ...)
  image <- img_tiff_open(path)
  on.exit(image$close())
  lv <- image$levels[[level]]
  n_channels <- length(image$channel_file)
  chunks <- list()
  expected <- list()
  for (channel in seq_len(n_channels)) {
    these <- chunks_of(image, channel, level, tx, ty)
    chunks <- c(chunks, these)
    values <- NULL
    if (lv$compression == 7L) {
      px <- jpeg::readJPEG(these[[1L]])
      values <- round(as.vector(aperm(px, c(3L, 2L, 1L))) * 255)
    } else {
      values <- unlist(lapply(these, function(b) {
        if (!length(b)) {
          return(NULL)
        }
        tiff_test_decode_tile(b, image, lv$compression)
      }))
    }
    expected[[channel]] <- as.numeric(values)
  }
  writeBin(response(chunks), file.path(out, paste0(name, ".bin")))
  spec <- list(
    dtype = image$dtype,
    samples = image$samples,
    byteOrder = image$byte_order,
    compression = lv$compression,
    predictor = lv$predictor,
    strips = lv$strips,
    stripHeight = lv$strip_h,
    tileWidth = lv$tile_w,
    tileHeight = lv$tile_h,
    levelWidth = lv$width,
    levelHeight = lv$height,
    row = ty
  )
  jsonlite::write_json(
    list(spec = spec, expected = expected),
    file.path(out, paste0(name, ".json")),
    auto_unbox = TRUE,
    digits = NA
  )
  invisible(NULL)
}

planes <- tiff_test_planes(40L, 30L, 2L)
make_case("u16-none", planes, tx = 2L, ty = 1L, compression = "none", dtype = "uint16")
make_case("u16-none-big", planes, tx = 1L, ty = 0L, compression = "none", dtype = "uint16", endian = "big")
make_case("u16-deflate", planes, tx = 2L, ty = 1L, compression = "deflate", dtype = "uint16")
make_case("i16-deflate-big", planes, tx = 1L, ty = 1L, compression = "deflate", dtype = "int16", endian = "big")
make_case("f32-none", planes, tx = 0L, ty = 1L, compression = "none", dtype = "float32")
make_case("u8-none", lapply(planes, function(p) p %% 256L), tx = 2L, ty = 0L, compression = "none", dtype = "uint8")
make_case("u16-strips-none", planes, tx = 0L, ty = 0L, compression = "none", dtype = "uint16", strips = TRUE)
make_case("u16-strips-deflate", planes, tx = 0L, ty = 0L, compression = "deflate", dtype = "uint16", strips = TRUE)
# smooth, so that two correct JPEG decoders agree to a few levels
xs <- matrix(rep(0:39, each = 30), 30L, 40L)
ys <- matrix(rep(0:29, times = 40), 30L, 40L)
rgb <- array(
  as.integer(round(c(
    20 + 5 * xs,
    30 + 6 * ys,
    128 + 60 * sin((xs + ys) / 8)
  ))),
  c(30L, 40L, 3L)
)
make_case("rgb-none", rgb, rgb = TRUE, tx = 1L, ty = 1L, compression = "none")
make_case("rgb-jpeg", rgb, rgb = TRUE, tx = 1L, ty = 0L, compression = "jpeg")
make_case("rgb-jpeg-strips", rgb, rgb = TRUE, tx = 0L, ty = 0L, compression = "jpeg", strips = TRUE)
unlink(tmp, recursive = TRUE)
cat("wrote", length(list.files(out, "\\.json$")), "cases\n")
