# The OME-Zarr reader (R/img_zarr_*.R): metadata of OME-NGFF 0.1 to 0.5, Zarr v2
# and v3, every codec, chunks served as raw samples. Fixtures from
# helper-img-zarr.R, and Viv's test stores written by real tools.

zarr_data <- function(channels = 2L, height = 40L, width = 50L, scale = 1) {
  array(
    ((seq_len(channels * height * width) * 37L) %% 997L) * scale,
    c(channels, height, width)
  )
}

plane <- function(data, channel) data[channel, , ]

tile_bytes_count <- function(image) {
  image$levels[[1L]]$tile_w * image$levels[[1L]]$tile_h
}

test_that("every codec of Zarr v2 and v3 gives back the samples that were written", {
  data <- zarr_data()
  cases <- list(
    list(2L, "none"),
    list(2L, "zlib"),
    list(2L, "gzip"),
    list(2L, "zstd"),
    list(2L, "blosc_lz4"),
    list(2L, "blosc_lz4_plain"),
    list(2L, "blosc_zstd"),
    list(2L, "blosc_zlib"),
    list(3L, "none"),
    list(3L, "gzip"),
    list(3L, "zstd"),
    list(3L, "blosc_lz4"),
    list(3L, "blosc_lz4_plain"),
    list(3L, "blosc_zstd"),
    list(3L, "blosc_zlib"),
    list(3L, "zstd_crc32c")
  )
  for (case in cases) {
    label <- paste("zarr", case[[1L]], case[[2L]])
    dir <- withr::local_tempdir()
    write_test_zarr(dir, data, version = case[[1L]], codec = case[[2L]])
    image <- img_zarr_open(dir)
    expect_identical(image$format, "ome-zarr", info = label)
    expect_identical(image$dtype, "u16", info = label)
    for (channel in 1:2) {
      for (ty in 0:2) {
        for (tx in 0:3) {
          bytes <- img_zarr_read_tile(image, channel, 1L, tx, ty)
          expect_equal(
            zarr_test_values(bytes, "u16"),
            zarr_test_expected(plane(data, channel), tx, ty),
            info = paste(label, "channel", channel, "tile", tx, ty)
          )
        }
      }
    }
  }
})

test_that("sample types and byte orders are served as little-endian samples of one type", {
  base <- zarr_data(1L, 20L, 20L)
  cases <- list(
    list("uint8", "little", "u8", base %% 256),
    list("uint16", "big", "u16", base),
    list("int16", "little", "i16", base - 500),
    list("int32", "big", "i32", base * 1000 - 400000),
    list("float32", "big", "f32", base / 8),
    list("float32", "little", "f32", base / 8),
    list("float64", "little", "f32", base / 8 + 0.1),
    list("float64", "big", "f32", base / 8 + 0.1),
    list("bool", "little", "u8", (base %% 2))
  )
  for (case in cases) {
    label <- paste(case[[1L]], case[[2L]])
    for (version in c(2L, 3L)) {
      dir <- withr::local_tempdir()
      write_test_zarr(
        dir,
        case[[4L]],
        version = version,
        dtype = case[[1L]],
        endian = case[[2L]],
        codec = "zstd"
      )
      image <- img_zarr_open(dir)
      expect_identical(image$dtype, case[[3L]], info = label)
      expect_identical(image$byte_order, "little")
      got <- zarr_test_values(
        img_zarr_read_tile(image, 1L, 1L, 0L, 0L),
        case[[3L]]
      )
      wanted <- zarr_test_expected(plane(case[[4L]], 1L), 0L, 0L)
      if (case[[3L]] == "f32") {
        # What 32-bit floats keep of the numbers.
        wanted <- readBin(
          writeBin(wanted, raw(), size = 4L),
          "double",
          n = length(wanted),
          size = 4L
        )
      }
      expect_equal(got, wanted, info = paste(label, "v", version))
    }
  }
})

test_that("a chunk the store does not hold is the fill value", {
  data <- zarr_data(2L, 40L, 50L)
  for (version in c(2L, 3L)) {
    dir <- withr::local_tempdir()
    write_test_zarr(
      dir,
      data,
      version = version,
      codec = "zstd",
      fill = 7,
      missing = c("0/0.1.2", "0/1.0.0")
    )
    image <- img_zarr_open(dir)
    expect_equal(
      zarr_test_values(img_zarr_read_tile(image, 1L, 1L, 2L, 1L), "u16"),
      rep(7, 256)
    )
    expect_equal(
      zarr_test_values(img_zarr_read_tile(image, 2L, 1L, 0L, 0L), "u16"),
      rep(7, 256)
    )
    # The chunks next to them are there.
    expect_equal(
      zarr_test_values(img_zarr_read_tile(image, 1L, 1L, 1L, 1L), "u16"),
      zarr_test_expected(plane(data, 1L), 1L, 1L)
    )
    # Outside the chunk grid there is nothing.
    expect_null(img_zarr_read_tile(image, 1L, 1L, 9L, 0L))
    expect_null(img_zarr_read_tile(image, 1L, 1L, 0L, 3L))
  }
  # A float store with a NaN fill.
  dir <- withr::local_tempdir()
  write_test_zarr(
    dir,
    zarr_data(1L, 20L, 20L) / 3,
    dtype = "float32",
    fill = "NaN",
    missing = "0/0.1.1"
  )
  image <- img_zarr_open(dir)
  expect_true(all(is.nan(zarr_test_values(
    img_zarr_read_tile(image, 1L, 1L, 1L, 1L),
    "f32"
  ))))
})

test_that("Zarr v2 and v3 stores of several resolution levels are described and read", {
  data <- zarr_data(3L, 70L, 90L)
  for (version in c(2L, 3L)) {
    dir <- withr::local_tempdir()
    write_test_zarr(
      dir,
      data,
      version = version,
      codec = if (version == 3L) "zstd" else "blosc_lz4",
      levels = 3L,
      scale = 0.25,
      omero = list(
        channels = list(
          list(
            label = "DAPI",
            color = "0000FF",
            window = list(start = 10, end = 900)
          ),
          list(label = "CD3", color = "00FF00"),
          list(label = "CD20")
        )
      )
    )
    image <- img_zarr_open(dir)
    expect_identical(c(image$width, image$height), c(90, 70))
    expect_identical(
      vapply(image$levels, `[[`, numeric(1), "width"),
      c(90, 45, 23)
    )
    expect_identical(
      vapply(image$levels, `[[`, numeric(1), "height"),
      c(70, 35, 18)
    )
    expect_identical(
      vapply(image$levels, `[[`, numeric(1), "tile_w"),
      c(16, 16, 16)
    )
    expect_identical(image$levels[[1L]]$compression, 1L)
    expect_identical(
      vapply(image$channels, `[[`, "", "name"),
      c("DAPI", "CD3", "CD20")
    )
    expect_identical(
      vapply(image$channels, `[[`, "", "color"),
      c("#0000ff", "#00ff00", img_default_colors(3L)[[3L]])
    )
    expect_identical(image$channels[[1L]]$min, 10)
    expect_identical(image$channels[[1L]]$max, 900)
    expect_null(image$channels[[2L]]$min)
    expect_identical(image$physical_size$x, 0.25)
    expect_identical(image$physical_size$unit, "µm")
    level2 <- plane(data, 3L)[seq(1L, 70L, 2L), seq(1L, 90L, 2L)]
    level3 <- level2[seq(1L, 35L, 2L), seq(1L, 45L, 2L)]
    expect_equal(
      zarr_test_values(img_zarr_read_tile(image, 3L, 3L, 1L, 0L), "u16"),
      zarr_test_expected(level3, 1L, 0L)
    )
    expect_equal(
      zarr_test_values(img_zarr_read_tile(image, 3L, 2L, 2L, 1L), "u16"),
      zarr_test_expected(level2, 2L, 1L)
    )
  }
})

test_that("OME-NGFF 0.1 to 0.5 metadata give the axes, the pixel size and the placement", {
  five <- array(
    ((seq_len(2 * 2 * 3 * 20 * 24) * 13L) %% 500L),
    c(2L, 2L, 3L, 20L, 24L)
  )
  axes5 <- c("t", "c", "z", "y", "x")
  for (ngff in c("0.1", "0.2", "0.3", "0.4", "0.5")) {
    dir <- withr::local_tempdir()
    write_test_zarr(
      dir,
      five,
      axes = axes5,
      version = if (ngff == "0.5") 3L else 2L,
      ngff = ngff,
      codec = "zstd",
      chunks = c(1L, 2L, 1L, 16L, 16L),
      translation = if (ngff %in% c("0.4", "0.5")) c(0, 0, 0, 10, 20)
    )
    image <- img_zarr_open(dir)
    expect_identical(image$size_z, 3L, info = ngff)
    expect_identical(image$size_t, 2L, info = ngff)
    expect_length(image$channels, 2L)
    expect_identical(c(image$width, image$height), c(24, 20), info = ngff)
    expect_identical(image$zarr$axes, axes5, info = ngff)
    if (ngff %in% c("0.4", "0.5")) {
      expect_identical(image$physical_size$x, 0.5)
      expect_identical(image$physical_size$y, 0.5)
      expect_identical(image$physical_size$z, 1)
      expect_identical(image$zarr$transform$translation, c(0, 0, 0, 10, 20))
    } else {
      expect_null(image$physical_size)
    }
    # The plane (t = 1, c = 2, z = 3) lies inside a chunk of both channels.
    expected <- five[2L, 2L, 3L, , ]
    expect_equal(
      zarr_test_values(
        img_zarr_read_tile(
          image,
          channel = 2L,
          level = 1L,
          tx = 1L,
          ty = 0L,
          z = 2,
          t = 1
        ),
        "u16"
      ),
      zarr_test_expected(expected, 1L, 0L),
      info = ngff
    )
  }
  # Without axes (0.1), fewer dimensions mean the last of (t, c, z, y, x).
  three <- array(1:(2 * 20 * 20), c(2L, 20L, 20L))
  dir <- withr::local_tempdir()
  write_test_zarr(dir, three, axes = c("c", "y", "x"), ngff = "0.1")
  expect_identical(img_zarr_open(dir)$zarr$axes, c("z", "y", "x"))
})

test_that("transformations of the whole multiscales entry multiply the dataset's", {
  dir <- withr::local_tempdir()
  write_test_zarr(dir, zarr_data(1L, 20L, 20L), codec = "zstd", scale = 0.5)
  zattrs <- file.path(dir, ".zattrs")
  attrs <- jsonlite::fromJSON(zattrs, simplifyVector = FALSE)
  attrs$multiscales[[1L]]$coordinateTransformations <- list(
    list(type = "scale", scale = list(1, 2, 2)),
    list(type = "translation", translation = list(0, 3, 4))
  )
  zarr_test_json(attrs, zattrs)
  image <- img_zarr_open(dir)
  expect_identical(image$physical_size$x, 1)
  expect_identical(image$zarr$transform$scale, c(1, 1, 1))
  expect_identical(image$zarr$transform$translation, c(0, 3, 4))
})

test_that("chunk key separators of both Zarr versions are followed", {
  data <- zarr_data(1L, 20L, 20L)
  for (case in list(
    list(2L, "."),
    list(2L, "/"),
    list(3L, "/"),
    list(3L, ".")
  )) {
    dir <- withr::local_tempdir()
    write_test_zarr(
      dir,
      data,
      version = case[[1L]],
      separator = case[[2L]],
      codec = "gzip"
    )
    image <- img_zarr_open(dir)
    expect_equal(
      zarr_test_values(img_zarr_read_tile(image, 1L, 1L, 1L, 1L), "u16"),
      zarr_test_expected(plane(data, 1L), 1L, 1L),
      info = paste(case, collapse = " ")
    )
  }
})

test_that("a store that cannot be read says why and what is supported", {
  make <- function(version = 2L, ...) {
    dir <- withr::local_tempdir(.local_envir = parent.frame())
    write_test_zarr(dir, zarr_data(1L, 20L, 20L), version = version, ...)
    dir
  }
  edit_array <- function(dir, change) {
    file <- if (file.exists(file.path(dir, "0", "zarr.json"))) {
      file.path(dir, "0", "zarr.json")
    } else {
      file.path(dir, "0", ".zarray")
    }
    meta <- jsonlite::fromJSON(file, simplifyVector = FALSE)
    zarr_test_json(change(meta), file)
  }
  dir <- make(codec = "zstd")
  edit_array(dir, function(m) {
    m$compressor <- list(id = "lzma")
    m
  })
  expect_error(
    img_zarr_open(dir),
    "compressed with `lzma`; supported are none, zlib, gzip, zstd, blosc",
    class = "image_unsupported"
  )
  dir <- make()
  edit_array(dir, function(m) {
    m$filters <- list(list(id = "delta"))
    m
  })
  expect_error(img_zarr_open(dir), "Zarr filters", class = "image_unsupported")
  dir <- make()
  edit_array(dir, function(m) {
    m$order <- "F"
    m
  })
  expect_error(img_zarr_open(dir), "Fortran order", class = "image_unsupported")
  dir <- make(3L, codec = "zstd")
  edit_array(dir, function(m) {
    m$codecs <- list(list(name = "sharding_indexed", configuration = list()))
    m
  })
  expect_error(
    img_zarr_open(dir),
    "codec `sharding_indexed`; supported are bytes, zstd, gzip, blosc, crc32c",
    class = "image_unsupported"
  )
  dir <- make(3L)
  edit_array(dir, function(m) {
    m$codecs <- list(list(
      name = "transpose",
      configuration = list(order = list(1, 0))
    ))
    m
  })
  expect_error(img_zarr_open(dir), "`transpose`", class = "image_unsupported")
  for (dtype in c("<i8", "<u8")) {
    dir <- make()
    edit_array(dir, function(m) {
      m$dtype <- dtype
      m
    })
    expect_error(
      img_zarr_open(dir),
      "64-bit integer samples; supported are int8, int16",
      class = "image_unsupported"
    )
  }
  dir <- make()
  edit_array(dir, function(m) {
    m$dtype <- "<c8"
    m
  })
  expect_error(
    img_zarr_open(dir),
    "unsupported Zarr data type",
    class = "image_unsupported"
  )
  # A Blosc stream this reader does not read names itself when a chunk is read.
  dir <- make(codec = "blosc_lz4")
  chunk <- file.path(dir, "0", "0.0.0")
  bytes <- readBin(chunk, "raw", file.size(chunk))
  bytes[[3L]] <- as.raw(bitwOr(as.integer(bytes[[3L]]), 4L))
  writeBin(bytes, chunk)
  expect_error(
    img_zarr_read_tile(img_zarr_open(dir), 1L, 1L, 0L, 0L),
    "bit shuffle"
  )
  # No metadata, and axes that are not (..., y, x).
  empty <- withr::local_tempdir()
  expect_error(img_zarr_open(empty), "no multiscales", class = "image_corrupt")
  dir <- make()
  zattrs <- file.path(dir, ".zattrs")
  attrs <- jsonlite::fromJSON(zattrs, simplifyVector = FALSE)
  attrs$multiscales[[1L]]$axes <- list(
    list(name = "c"),
    list(name = "x"),
    list(name = "y")
  )
  zarr_test_json(attrs, zattrs)
  expect_error(
    img_zarr_open(dir),
    "axes y and x last",
    class = "image_unsupported"
  )
})

test_that("a store with no small copy of itself is refused", {
  data <- array(1L, c(1L, 21L, 20L))
  dir <- withr::local_tempdir()
  write_test_zarr(dir, data, chunks = c(1L, 1L, 1L))
  expect_error(
    img_zarr_open(dir),
    "no small copy of itself",
    class = "image_too_coarse"
  )
})

test_that("Viv's OME-Zarr 0.4 (Blosc) and 0.5 (Zstd) stores are read as the package's Zarr reader reads them", {
  v04 <- viv_fixture("ome-zarr", "blobs_image_v04.ome.zarr")
  v05 <- viv_fixture("ome-zarr", "blobs_image_v05.ome.zarr")
  expect_true(img_zarr_is_image(v04))
  expect_true(img_zarr_is_image(v05))
  expect_false(img_zarr_is_image(viv_fixture("multi-tiff")))
  expect_false(img_zarr_is_image(viv_fixture("multi-channel.ome.tif")))
  for (store in list(v04, v05)) {
    image <- img_zarr_open(store)
    expect_identical(c(image$width, image$height), c(12, 12))
    # The 64-bit floats of the store are served as 32-bit ones.
    expect_identical(image$dtype, "f32")
    expect_length(image$channels, 3L)
    expect_identical(image$levels[[1L]]$tile_w, 12)
    expect_identical(image$levels[[1L]]$compression, 1L)
    context <- .zarrContext(store)
    values <- .zarrRead(context, "0")
    for (channel in 1:3) {
      tile <- img_zarr_read_tile(image, channel, 1L, 0L, 0L)
      expect_length(tile, 12L * 12L * 4L)
      expect_identical(
        tile,
        writeBin(as.vector(values[,, channel]), raw(), size = 4L),
        info = as.character(channel)
      )
    }
    expect_null(img_zarr_read_tile(image, 1L, 1L, 5L, 0L))
  }
  # Both stores hold the same picture.
  expect_identical(
    img_zarr_read_tile(img_zarr_open(v04), 3L, 1L, 0L, 0L),
    img_zarr_read_tile(img_zarr_open(v05), 3L, 1L, 0L, 0L)
  )
})

test_that("a bioformats2raw store (OME-NGFF 0.1, no axes) is read from its first image", {
  store <- viv_fixture("bioformats-zarr", "data.zarr")
  expect_true(img_zarr_is_image(store))
  image <- img_zarr_open(store)
  # (t, c, z, y, x) of 1 x 3 x 1 x 167 x 439 int8, two levels.
  expect_identical(c(image$width, image$height), c(439, 167))
  expect_identical(image$dtype, "i8")
  expect_length(image$channels, 3L)
  expect_identical(vapply(image$levels, `[[`, numeric(1), "width"), c(439, 219))
  expect_identical(
    vapply(image$channels, `[[`, "", "name"),
    paste("Channel", 1:3)
  )
  planes <- lapply(1:3, function(channel) {
    img_zarr_read_tile(image, channel, 1L, 0L, 0L)
  })
  expect_true(all(lengths(planes) == tile_bytes_count(image)))
  expect_true(all(vapply(planes, function(b) any(b != as.raw(0)), TRUE)))
  expect_false(identical(planes[[1L]], planes[[2L]]))
  # The same image as Viv's OME-TIFF test file, which stores it plainly.
  tiff <- open_tiff(viv_fixture("multi-channel.ome.tif"))
  stored <- tile_bytes(tiff, 2L)
  if (identical(tiff$levels[[1L]]$compression, 8L)) {
    stored <- memDecompress(stored, type = "gzip")
  }
  # The chunk is padded to its size, the strip of the TIFF is cut at its rows:
  # the rows both have are the same.
  level <- image$levels[[1L]]
  n_rows <- length(stored) %/% image$width
  rows <- matrix(planes[[2L]], nrow = level$tile_w)[
    seq_len(image$width),
    seq_len(n_rows)
  ]
  expect_identical(
    as.vector(rows),
    as.vector(matrix(stored, nrow = image$width))
  )
})

test_that("the folder of a picture says what it is opened as", {
  expect_identical(
    img_open(viv_fixture("ome-zarr", "blobs_image_v05.ome.zarr"))$format,
    "ome-zarr"
  )
  tiff <- img_open(viv_fixture("multi-channel.ome.tif"))
  withr::defer(tiff$close())
  expect_identical(tiff$format, "ome-tiff")
  info <- readOmeTiffInfo(viv_fixture("ome-zarr", "blobs_image_v04.ome.zarr"))
  expect_identical(info$dtype, "float32")
  expect_identical(nrow(info$levels), 1L)
})

test_that("a chunk that is not what its codec says is an image error", {
  dir <- withr::local_tempdir()
  write_test_zarr(dir, zarr_data(1L, 20L, 20L), codec = "zstd")
  writeBin(as.raw(1:40), file.path(dir, "0", "0.0.0"))
  expect_error(
    img_zarr_read_tile(img_zarr_open(dir), 1L, 1L, 0L, 0L),
    class = "image_corrupt"
  )
})
