# The TIFF readers (R/img_tiff_*.R): structure only, tiles as the stored bytes
# found through the tile position index. Fixtures from helper-img-tiff.R.

test_that("a SubIFD pyramid is described without reading pixels", {
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  planes <- tiff_test_planes(40L, 30L, 3L)
  write_test_tiff(
    path,
    planes,
    names = c("DAPI", "CD3", "CD20"),
    colors = c("65535", "16711935", "-16776961")
  )
  info <- readOmeTiffInfo(path)
  expect_identical(c(info$width, info$height), c(40, 30))
  expect_identical(info$dtype, "uint16")
  expect_false(info$rgb)
  expect_identical(info$channels$name, c("DAPI", "CD3", "CD20"))
  expect_identical(info$channels$color, c("#0000ff", "#00ff00", "#ff0000"))
  expect_identical(info$levels$width, c(40, 20, 10))
  expect_identical(info$levels$height, c(30, 15, 8))
  expect_identical(info$levels$tile_width, c(16, 16, 16))
  expect_identical(info$physical_size$x, 0.5)
  expect_identical(info$physical_size$unit, "µm")
  expect_identical(c(info$size_z, info$size_t), c(1L, 1L))
  description <- img_tiff_info(path)
  expect_identical(description$format, "ome-tiff")
  expect_identical(description$byte_order, "little")
  expect_identical(description$dtype, "u16")
  expect_identical(description$samples, 1L)
})

test_that("tiles come back as their stored bytes at every level and channel", {
  path <- withr::local_tempfile(fileext = ".ome.tif")
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(path, planes, compression = "deflate")
  image <- open_tiff(path)
  expect_identical(image$levels[[1L]]$compression, 8L)
  expect_equal(
    tile_values(image, 2L, 1L, 1L, 1L),
    tiff_test_expected_tile(planes[[2L]], 1L, 1L)
  )
  level2 <- tiff_test_downsample(planes[[1L]])
  expect_equal(
    tile_values(image, 1L, 2L, 1L, 0L),
    tiff_test_expected_tile(level2, 1L, 0L)
  )
  # Outside the grid there is no tile.
  expect_null(tile_bytes(image, 1L, 1L, tx = 3, ty = 0))
  expect_null(tile_bytes(image, 1L, 1L, tx = 0, ty = 2))
})

test_that("the index lists every directory with its place in the file", {
  path <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(path, tiff_test_planes(40L, 30L, 2L), compression = "deflate")
  image <- open_tiff(path)
  parts <- img_tiff_index_parts(image)
  # 2 channels x 3 levels, each directory 5 numbers.
  expect_length(parts$dirs, 5L * 2L * 3L)
  dirs <- matrix(parts$dirs, nrow = 5L)
  expect_identical(unique(dirs[1L, ]), 0)
  # 3 x 2 tiles at level 0, 2 x 1 at level 1, 1 x 1 at level 2, per channel.
  expect_identical(dirs[3L, ], rep(c(6, 2, 1), 2))
  expect_identical(dirs[2L, ], cumsum(c(0, dirs[3L, -ncol(dirs)])))
  expect_length(parts$offsets, 18L)
  expect_length(parts$counts, 18L)
  expect_length(parts$tables, 0L)
  expect_true(all(parts$counts > 0))
  expect_identical(
    parts$offsets,
    sort(parts$offsets)[order(order(parts$offsets))]
  )
  # A tree puts its files in index order: the position is that of the name.
  placed <- img_tiff_index_parts(image, file_order = c("a.tif", basename(path)))
  expect_identical(unique(matrix(placed$dirs, nrow = 5L)[1L, ]), 1)
  expect_error(
    img_tiff_index_parts(image, file_order = "other.tif"),
    class = "image_missing"
  )
})

test_that("BigTIFF, big-endian, float and signed planes are read", {
  for (case in list(
    list(bigtiff = TRUE, endian = "little", dtype = "uint16", short = "u16"),
    list(bigtiff = TRUE, endian = "big", dtype = "float32", short = "f32"),
    list(bigtiff = FALSE, endian = "big", dtype = "int16", short = "i16"),
    list(bigtiff = FALSE, endian = "little", dtype = "uint8", short = "u8")
  )) {
    path <- withr::local_tempfile(fileext = ".ome.tiff")
    planes <- tiff_test_planes(33L, 17L, 2L)
    planes <- lapply(planes, function(p) {
      switch(case$dtype, uint8 = p %% 256, int16 = p %% 30000 - 15000, p)
    })
    if (case$dtype == "float32") {
      planes <- lapply(planes, function(p) p / 4)
    }
    write_test_tiff(
      path,
      planes,
      bigtiff = case$bigtiff,
      endian = case$endian,
      dtype = case$dtype,
      compression = "deflate"
    )
    image <- open_tiff(path)
    expect_identical(image$byte_order, case$endian, info = case$dtype)
    expect_identical(image$dtype, case$short)
    expect_equal(
      tile_values(image, 2L, 1L, 2L, 1L),
      tiff_test_expected_tile(planes[[2L]], 2L, 1L),
      info = paste(case, collapse = " ")
    )
  }
})

test_that("a pyramid of reduced IFDs in the main chain and strips are read", {
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(path, planes, layout = "chain", strips = TRUE)
  image <- open_tiff(path)
  expect_length(image$levels, 3L)
  expect_identical(image$levels[[1L]]$tile_w, 40)
  # Strips of 16 rows are asked for together, 16 to a virtual tile.
  expect_identical(image$levels[[1L]]$strips, 16L)
  expect_identical(image$levels[[1L]]$strip_h, 16)
  expect_equal(image$levels[[1L]]$tile_h, 256)
  pieces <- tile_bytes(image, 2L, 1L, 0L, 0L)
  expect_length(pieces, 2L)
  expect_equal(
    tiff_test_decode_tile(pieces[[2L]], image),
    tiff_test_expected_tile(planes[[2L]], 0L, 1L, strips = TRUE)
  )
  # No second virtual tile.
  expect_null(tile_bytes(image, 2L, 1L, 0L, 1L))
})

test_that("one-row strips are grouped, and each stays one strip", {
  path <- withr::local_tempfile(fileext = ".ome.tif")
  planes <- tiff_test_planes(40L, 30L, 1L)
  write_test_tiff(
    path,
    planes,
    levels = 1L,
    tile = 1L,
    strips = TRUE,
    compression = "deflate"
  )
  image <- open_tiff(path)
  geometry <- image$levels[[1L]]
  expect_identical(geometry$strips, 256L)
  expect_equal(geometry$tile_h, 256)
  expect_equal(geometry$strip_h, 1)
  pieces <- tile_bytes(image, 1L)
  expect_length(pieces, 30L)
  for (row in c(1L, 17L, 30L)) {
    expect_equal(
      tiff_test_decode_tile(pieces[[row]], image, 8L),
      planes[[1L]][row, ],
      info = as.character(row)
    )
  }
  # A tiled image is left as it is.
  tiled <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(tiled, planes)
  other <- img_tiff_open(tiled)
  withr::defer(other$close())
  expect_identical(other$levels[[1L]]$strips, 1L)
  expect_identical(other$levels[[1L]]$strip_h, other$levels[[1L]]$tile_h)
})

test_that("JPEG strips are grouped too, each one a complete picture", {
  skip_if_not_installed("jpeg")
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  rgb <- array(0, c(40L, 32L, 3L))
  rgb[,, 1L] <- 200
  rgb[,, 2L] <- 100
  write_test_tiff(
    path,
    rgb,
    rgb = TRUE,
    compression = "jpeg",
    strips = TRUE,
    levels = 1L,
    tile = 8L
  )
  image <- open_tiff(path)
  geometry <- image$levels[[1L]]
  expect_identical(geometry$strips, 32L)
  expect_equal(geometry$tile_h, 256)
  pieces <- tile_bytes(image, 1L)
  expect_length(pieces, 5L)
  for (piece in pieces) {
    # Tables spliced in front: a JPEG that decodes on its own.
    expect_identical(piece[1:2], as.raw(c(0xFF, 0xD8)))
    picture <- jpeg::readJPEG(piece)
    expect_identical(dim(picture), c(8L, 32L, 3L))
    expect_gt(mean(picture[,, 1L]), 0.7)
  }
  parts <- img_tiff_index_parts(image)
  expect_gt(length(parts$tables), 4L)
  expect_identical(parts$dirs[[5L]], as.numeric(length(parts$tables)))
})

test_that("three unnamed 8-bit channels are red, green and blue", {
  planes <- lapply(tiff_test_planes(20L, 20L, 3L), function(p) p %% 256)
  split <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(split, planes, dtype = "uint8", ome = FALSE)
  info <- readOmeTiffInfo(split)
  expect_identical(info$channels$name, c("Red", "Green", "Blue"))
  expect_identical(info$channels$color, c("#ff0000", "#00ff00", "#0000ff"))
  # Named, or 16-bit, channels are left alone.
  named <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(
    named,
    planes,
    dtype = "uint8",
    names = c("DAPI", "CD3", "CD20")
  )
  expect_identical(
    readOmeTiffInfo(named)$channels$name,
    c("DAPI", "CD3", "CD20")
  )
  wide <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(wide, tiff_test_planes(20L, 20L, 3L), ome = FALSE)
  expect_identical(
    readOmeTiffInfo(wide)$channels$name,
    paste("Channel", 1:3)
  )
})

test_that("a plain pyramidal TIFF without OME-XML names its channels", {
  path <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(path, tiff_test_planes(20L, 20L, 2L), ome = FALSE)
  info <- readOmeTiffInfo(path)
  expect_identical(info$channels$name, c("Channel 1", "Channel 2"))
  expect_identical(info$channels$color, c("#0000ff", "#00ff00"))
  expect_null(info$physical_size)
  expect_identical(nrow(info$levels), 3L)
  expect_identical(img_tiff_info(path)$format, "tiff")
})

test_that("an RGB JPEG pyramid is one channel of complete JPEG tiles", {
  skip_if_not_installed("jpeg")
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  rgb <- array(0, c(30L, 40L, 3L))
  rgb[,, 1L] <- 200
  rgb[,, 2L] <- 100
  rgb[,, 3L] <- 50
  write_test_tiff(path, rgb, rgb = TRUE, compression = "jpeg")
  image <- open_tiff(path)
  expect_true(image$rgb)
  expect_identical(image$samples, 3L)
  expect_identical(image$dtype, "u8")
  expect_length(image$channels, 1L)
  expect_identical(image$levels[[1L]]$compression, 7L)
  expect_identical(image$levels[[1L]]$photometric, 6L)
  decoded <- jpeg::readJPEG(tile_bytes(image, 1L))
  expect_identical(dim(decoded), c(16L, 16L, 3L))
  expect_equal(mean(decoded[,, 1L]), 200 / 255, tolerance = 0.03)
})

test_that("an uncompressed RGB picture is one channel of three samples", {
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  rgb <- array(rep(c(10, 20, 30), each = 1200L), c(30L, 40L, 3L))
  write_test_tiff(path, rgb, rgb = TRUE)
  image <- open_tiff(path)
  expect_true(image$rgb)
  expect_identical(image$samples, 3L)
  expect_identical(
    as.integer(tile_bytes(image, 1L))[1:3],
    c(10L, 20L, 30L)
  )
})

test_that("compression codes are taken by number, whatever their decoder", {
  for (code in c(1L, 5L, 7L, 8L, 32773L, 32946L, 34712L)) {
    path <- withr::local_tempfile(fileext = ".ome.tiff")
    write_test_tiff(path, tiff_test_planes(16L, 16L, 1L), levels = 1L)
    if (code == 7L) {
      # JPEG is 8-bit only.
      write_test_tiff(
        path,
        lapply(tiff_test_planes(16L, 16L, 1L), function(p) p %% 256),
        levels = 1L,
        dtype = "uint8"
      )
    }
    tiff_test_set_compression(path, code)
    image <- open_tiff(path)
    expect_identical(
      image$levels[[1L]]$compression,
      code,
      info = as.character(code)
    )
  }
  # JPEG 2000 is grey 8- or 16-bit only.
  for (dtype in c("float32", "int16")) {
    path <- withr::local_tempfile(fileext = ".ome.tiff")
    write_test_tiff(
      path,
      tiff_test_planes(16L, 16L, 1L),
      levels = 1L,
      dtype = dtype
    )
    tiff_test_set_compression(path, 34712L)
    expect_error(
      img_tiff_info(path),
      "JPEG 2000 tiles of .*samples; supported are 8- and 16-bit unsigned",
      class = "image_unsupported"
    )
  }
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  write_test_tiff(path, array(100, c(16L, 16L, 3L)), levels = 1L, rgb = TRUE)
  tiff_test_set_compression(path, 34712L)
  expect_error(
    img_tiff_info(path),
    "JPEG 2000 tiles with 3 samples per pixel",
    class = "image_unsupported"
  )
})

test_that("files that cannot be shown say what is wrong, with a code", {
  path <- withr::local_tempfile(fileext = ".tif")
  writeBin(charToRaw("not a tiff at all"), path)
  expect_error(img_tiff_info(path), "not a TIFF", class = "image_not_tiff")
  tiny <- withr::local_tempfile(fileext = ".tif")
  writeBin(charToRaw("II"), tiny)
  expect_error(img_tiff_info(tiny), "not a TIFF", class = "image_not_tiff")
  expect_error(
    img_tiff_info(file.path(tempdir(), "no-such-file.tif")),
    "does not exist",
    class = "image_missing"
  )
  # A compression the browser cannot decode.
  path <- withr::local_tempfile(fileext = ".ome.tiff")
  write_test_tiff(path, tiff_test_planes(16L, 16L, 1L), levels = 1L)
  tiff_test_set_compression(path, 33003L)
  expect_error(
    img_tiff_info(path),
    "compression 33003.*Re-export",
    class = "image_unsupported"
  )
  # Truncated: the directory is past the end of the file.
  whole <- withr::local_tempfile(fileext = ".ome.tiff")
  write_test_tiff(
    whole,
    tiff_test_planes(40L, 30L, 2L),
    compression = "deflate"
  )
  bytes <- readBin(whole, "raw", file.size(whole))
  for (keep in c(8L, 100L, length(bytes) %/% 2L, length(bytes) - 30L)) {
    cut <- withr::local_tempfile(fileext = ".ome.tiff")
    writeBin(bytes[seq_len(keep)], cut)
    expect_error(
      img_tiff_info(cut),
      class = "img_error",
      info = as.character(keep)
    )
  }
  # A loop of directories.
  looped <- withr::local_tempfile(fileext = ".ome.tiff")
  write_test_tiff(
    looped,
    tiff_test_planes(16L, 16L, 2L),
    levels = 1L,
    layout = "chain",
    ome = FALSE
  )
  h <- img_file_open(looped)
  header <- img_tiff_header(h)
  chain <- img_tiff_chain(h, header)
  h$close()
  last <- chain[[length(chain)]]
  con <- file(looped, "r+b")
  seek(con, last$offset + 2 + 12 * length(last$tags), rw = "write")
  writeBin(as.integer(header$first_ifd), con, size = 4L)
  close(con)
  expect_error(
    img_tiff_info(looped),
    "loop in its directories",
    class = "image_corrupt"
  )
})

test_that("planes stored level by level are found with their levels", {
  # Older Bio-Formats pyramids: every plane at full resolution, then every
  # plane at the next level, and so on.
  planes <- tiff_test_planes(40L, 30L, 3L)
  stride <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(stride, planes, levels = 3L, layout = "stride")
  reference <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(reference, planes, levels = 3L, layout = "subifd")
  found <- open_tiff(stride)
  expected <- open_tiff(reference)
  expect_identical(
    vapply(found$levels, `[[`, numeric(1), "width"),
    c(40, 20, 10)
  )
  expect_length(found$channels, 3L)
  for (channel in 1:3) {
    for (level in 1:3) {
      expect_identical(
        tile_bytes(found, channel, level),
        tile_bytes(expected, channel, level),
        info = paste("channel", channel, "level", level)
      )
    }
  }
})

test_that("the z and t planes of a stack are read, whatever the order of its planes", {
  for (order in c("XYCZT", "XYZCT", "XYTCZ")) {
    for (layout in c("subifd", "stride")) {
      size <- c(C = 2L, Z = 3L, T = 2L)
      planes <- tiff_test_planes(40L, 30L, prod(size))
      path <- withr::local_tempfile(fileext = ".ome.tif")
      write_test_tiff(
        path,
        planes,
        levels = 3L,
        layout = layout,
        ome = tiff_test_stack_xml(size[["C"]], size[["Z"]], size[["T"]], order)
      )
      image <- open_tiff(path)
      expect_identical(image$size_z, 3L)
      expect_identical(image$size_t, 2L)
      expect_identical(readOmeTiffInfo(path)$size_z, 3L)
      expect_identical(readOmeTiffInfo(path)$size_t, 2L)
      expect_identical(image$physical_size$z, 3)
      expect_length(image$channels, 2L)
      parts <- img_tiff_index_parts(image)
      expect_length(parts$dirs, 5L * 3L * 2L * 3L * 2L)
      dims <- strsplit(substring(order, 3L), "")[[1L]]
      for (t in 0:1) {
        for (z in 0:2) {
          for (c in 0:1) {
            position <- c(C = c, Z = z, T = t)
            file_plane <- 0L
            stride <- 1L
            for (d in dims) {
              file_plane <- file_plane + position[[d]] * stride
              stride <- stride * size[[d]]
            }
            for (level in 1:3) {
              d <- (level - 1L) + 3L * (c + 2L * (z + 3L * t))
              got <- img_tiff_read_tile(
                image$files,
                parts,
                d,
                image$levels[[level]],
                0,
                0
              )
              expected <- planes[[file_plane + 1L]]
              for (l in seq_len(level - 1L)) {
                expected <- tiff_test_downsample(expected)
              }
              expect_equal(
                tiff_test_decode_tile(got, image),
                tiff_test_expected_tile(expected, 0, 0),
                info = paste(
                  order,
                  layout,
                  "c",
                  c,
                  "z",
                  z,
                  "t",
                  t,
                  "level",
                  level
                )
              )
            }
          }
        }
      }
    }
  }
})

test_that("a stack of the main chain has no z or t planes of its own", {
  path <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(path, tiff_test_planes(40L, 30L, 2L))
  image <- open_tiff(path)
  expect_null(image$stack)
  expect_identical(c(image$size_z, image$size_t), c(1L, 1L))
  expect_length(img_tiff_index_parts(image)$dirs, 5L * 3L * 2L)
})

test_that("a QPTIFF is read from its own pages: bands, levels, names, colours, pixel size", {
  planes <- tiff_test_planes(40L, 30L, 3L)
  qptiff <- withr::local_tempfile(fileext = ".qptiff")
  write_test_tiff(
    qptiff,
    planes,
    levels = 3L,
    layout = "qptiff",
    names = c("DAPI", "CD3", "CD3"),
    colors = c("0,0,255", "0,255,0", "not a colour")
  )
  reference <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(reference, planes, levels = 3L)

  expect_true(img_is_tiff_path(qptiff))
  image <- open_tiff(qptiff)
  expect_identical(image$format, "qptiff")
  expect_identical(c(image$width, image$height), c(40, 30))
  # The thumbnail and the overview are not bands or levels.
  expect_identical(
    vapply(image$levels, `[[`, numeric(1), "width"),
    c(40, 20, 10)
  )
  expect_identical(
    vapply(image$channels, `[[`, character(1), "name"),
    c("DAPI", "CD3 (2)", "CD3 (3)")
  )
  expect_identical(
    vapply(image$channels, `[[`, character(1), "color"),
    c("#0000ff", "#00ff00", img_default_colors(3L)[[3L]])
  )
  # 20,000 pixels per cm: half a micrometre
  expect_identical(image$physical_size$x, 0.5)
  expect_identical(image$physical_size$unit, "µm")
  expected <- open_tiff(reference)
  for (channel in 1:3) {
    for (level in 1:3) {
      expect_identical(
        tile_bytes(image, channel, level),
        tile_bytes(expected, channel, level),
        info = paste("channel", channel, "level", level)
      )
    }
  }
})

test_that("an image with no small copy of itself is refused, with what to do", {
  tall <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(
    tall,
    list(matrix(0, 128L * 420L, 64L)),
    levels = 1L,
    tile = 128L,
    strips = TRUE,
    ome = FALSE
  )
  expect_error(
    img_tiff_info(tall),
    "has no small copy of itself",
    class = "image_too_coarse"
  )
  expect_error(img_tiff_info(tall), "bioformats2raw")
  condition <- tryCatch(img_tiff_info(tall), error = identity)
  expect_gt(condition$tiles, 400)
  # The same size with levels is fine: its smallest level is small.
  pyramid <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(
    pyramid,
    list(matrix(0, 128L * 420L, 64L)),
    levels = 7L,
    tile = 128L,
    strips = TRUE,
    ome = FALSE
  )
  expect_no_error(img_tiff_info(pyramid))
})

test_that("Viv's test OME-TIFF is read", {
  # Three int8 channels of 439 x 167, written by Bio-Formats.
  image <- open_tiff(viv_fixture("multi-channel.ome.tif"))
  expect_identical(c(image$width, image$height), c(439, 167))
  expect_identical(image$dtype, "i8")
  expect_length(image$channels, 3L)
  expect_gt(length(tile_bytes(image, 3L)), 0L)
})

test_that("the readers know TIFF paths and companions by their names", {
  expect_true(img_is_tiff_path("a/b.OME.TIF"))
  expect_true(img_is_tiff_path("a.qptiff"))
  expect_false(img_is_tiff_path("a.png"))
  expect_true(img_is_companion_path("x.companion.ome"))
  expect_false(img_is_companion_path("x.ome"))
})

test_that("a damaged file ends in an image error, never a bare R error", {
  set.seed(7)
  path <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(path, tiff_test_planes(40L, 30L, 2L), compression = "deflate")
  bytes <- readBin(path, "raw", file.size(path))
  damaged <- withr::local_tempfile(fileext = ".ome.tif")
  outcomes <- character()
  for (i in 1:150) {
    broken <- bytes
    at <- sample(seq(max(1L, length(bytes) - 800L), length(bytes)), 3L)
    broken[at] <- as.raw(sample(0:255, 3L, replace = TRUE))
    writeBin(broken, damaged)
    outcomes[[i]] <- suppressWarnings(tryCatch(
      {
        image <- img_tiff_open(damaged)
        tryCatch(img_tiff_index_parts(image), finally = image$close())
        "ok"
      },
      img_error = function(e) "image error",
      error = function(e) conditionMessage(e)
    ))
  }
  expect_identical(setdiff(outcomes, c("ok", "image error")), character())
})
