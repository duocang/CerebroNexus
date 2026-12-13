# The writer of `tiled` pictures (R/cnx_writer_tiled.R, R/cnx_tiled_copy.R,
# R/img_tiff_decode.R): what `add_section(images = )` does with a TIFF file, a
# folder, an OME-Zarr store, and what it writes into the manifest.

tw_start <- function(n = 20L, envir = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = envir)
  path <- file.path(dir, "t.cnx")
  list(
    dir = dir,
    path = path,
    w = cnxWriter(path, cnx_test_cells(n)),
    n = n
  )
}

# A data set with one section that has these pictures; returns its path.
tw_build <- function(images, envir = parent.frame(), ...) {
  x <- tw_start(envir = envir)
  x$w$dataset("t")
  x$w$add_section(
    "s",
    rows = seq_len(x$n),
    xy = cbind(seq_len(x$n), seq_len(x$n)),
    images = images,
    ...
  )
  x$w$finalize()
  x$path
}

tw_manifest <- function(path) {
  cnx_read_json(file.path(path, "manifest.json"))
}

tw_picture <- function(path, i = 1L) {
  tw_manifest(path)$spatial$sections[[1L]]$images[[i]]
}

# The window Viv takes from the non-zero values, written out independently.
tw_window <- function(values) {
  v <- sort(values[values > 0])
  n <- length(v)
  c(
    v[[min(n, ceiling(n * 0.0005) + 1L)]],
    v[[min(n, floor(n * 0.9995) + 1L)]]
  )
}

# The plane of a channel at the coarsest of `levels` levels.
tw_coarsest <- function(plane, levels) {
  for (k in seq_len(levels - 1L)) {
    plane <- tiff_test_downsample(plane)
  }
  plane
}

expect_valid_full <- function(path) {
  v <- validateCerebro(path, level = "full")
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
}

test_that("a TIFF of every layout is copied as it is and the data set validates in full", {
  planes <- tiff_test_planes(40L, 30L, 3L)
  cases <- list(
    none = list(),
    deflate = list(compression = "deflate"),
    predictor = list(compression = "deflate", predictor = TRUE),
    strips = list(compression = "deflate", strips = TRUE),
    bigtiff_big = list(bigtiff = TRUE, endian = "big"),
    chain = list(layout = "chain"),
    uint8 = list(dtype = "uint8"),
    float = list(dtype = "float32"),
    int16 = list(dtype = "int16")
  )
  for (name in names(cases)) {
    planes <- tiff_test_planes(40L, 30L, 3L)
    if (name == "uint8") {
      planes <- lapply(planes, function(p) p %% 256L)
    }
    file <- withr::local_tempfile(fileext = ".ome.tif")
    do.call(
      write_test_tiff,
      c(
        list(
          file,
          planes,
          levels = 3L,
          names = c("DAPI", "CD3", "CD8")
        ),
        cases[[name]]
      )
    )
    path <- tw_build(list(list(file = file, label = "mx")))
    expect_valid_full(path)
    pic <- tw_picture(path)
    expect_identical(pic$kind, "tiled", info = name)
    expect_identical(pic$source$format, "ome-tiff", info = name)
    # the file in the data set is the file that was given
    copy <- file.path(path, pic$source$res$path)
    expect_identical(
      unname(tools::md5sum(copy)),
      unname(tools::md5sum(file)),
      info = name
    )
    expect_identical(pic$source$res$hash, cnx_md5(file), info = name)
    expect_equal(pic$source$res$bytes, file.size(file), info = name)
    expect_identical(
      vapply(pic$channels, `[[`, "", "name"),
      c("DAPI", "CD3", "CD8"),
      info = name
    )
    expect_identical(c(pic$width, pic$height), c(40L, 30L), info = name)
    expect_length(pic$levels, 3L)
    # the window of each channel comes from the coarsest level
    for (i in 1:3) {
      want <- tw_window(tw_coarsest(planes[[i]], 3L))
      got <- c(pic$channels[[i]]$min, pic$channels[[i]]$max)
      expect_equal(got, want, info = paste(name, "channel", i))
    }
  }
})

test_that("the window of a float or a signed picture is that of its values", {
  planes <- lapply(tiff_test_planes(40L, 30L, 2L), function(p) p / 7)
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, planes, levels = 2L, dtype = "float32")
  pic <- tw_picture(tw_build(list(list(file = file))))
  for (i in 1:2) {
    want <- tw_window(tw_coarsest(planes[[i]], 2L))
    expect_equal(
      c(pic$channels[[i]]$min, pic$channels[[i]]$max),
      want,
      tolerance = 1e-5
    )
  }
  signed <- lapply(tiff_test_planes(40L, 30L, 1L), function(p) p - 600L)
  write_test_tiff(file, signed, levels = 2L, dtype = "int16")
  pic <- tw_picture(tw_build(list(list(file = file))))
  # only the values above zero count
  expect_equal(
    c(pic$channels[[1L]]$min, pic$channels[[1L]]$max),
    tw_window(tw_coarsest(signed[[1L]], 2L))
  )
})

test_that("LZW and PackBits tiles are decoded like the library that wrote them", {
  skip_if_not_installed("tiff")
  set.seed(3)
  for (compression in c("LZW", "PackBits", "deflate")) {
    for (bits in c(8L, 16L)) {
      top <- 2^bits - 1
      # smooth and noisy parts, so that the codes run to every width
      plane <- outer(1:90, 1:130, function(y, x) (x * 9 + y * 5) %% 211) +
        matrix(sample(0:3, 90 * 130, replace = TRUE), 90, 130)
      plane[1:20, ] <- 0
      plane <- plane * (top / 255)
      file <- withr::local_tempfile(fileext = ".tif")
      tiff::writeTIFF(
        plane / top,
        file,
        bits.per.sample = bits,
        compression = compression
      )
      path <- tw_build(list(list(file = file)))
      pic <- tw_picture(path)
      expect_identical(
        pic$levels[[1L]]$compression,
        c(LZW = 5L, PackBits = 32773L, deflate = 8L)[[compression]]
      )
      expect_valid_full(path)
      want <- tw_window(round(plane))
      expect_equal(
        c(pic$channels[[1L]]$min, pic$channels[[1L]]$max),
        want,
        info = paste(compression, bits)
      )
    }
  }
})

test_that("a compression R does not decode gets the range of the type, and build.json says so", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 2L), levels = 1L)
  tiff_test_set_compression(file, 34712L)
  # the bytes are not JPEG 2000, but nothing reads them at this level
  path <- tw_build(list(list(file = file)))
  pic <- tw_picture(path)
  expect_identical(pic$levels[[1L]]$compression, 34712L)
  expect_equal(c(pic$channels[[1L]]$min, pic$channels[[1L]]$max), c(0, 65535))
  info <- cnx_read_json(file.path(path, "build.json"))
  expect_identical(info$channel_windows[[1L]]$channels, list(1L, 2L))
})

test_that("an RGB picture is one channel with the window of its 8 bits", {
  skip_if_not_installed("jpeg")
  block <- array(
    as.integer(outer(1:30, 1:40, function(y, x) (x * 6 + y * 3) %% 256)),
    c(30L, 40L, 3L)
  )
  for (compression in c("none", "jpeg")) {
    file <- withr::local_tempfile(fileext = ".tif")
    write_test_tiff(
      file,
      block,
      levels = 2L,
      rgb = TRUE,
      compression = compression
    )
    path <- tw_build(list(list(file = file)))
    expect_valid_full(path)
    pic <- tw_picture(path)
    expect_true(pic$rgb)
    expect_identical(pic$samples, 3L)
    expect_length(pic$channels, 1L)
    expect_equal(c(pic$channels[[1L]]$min, pic$channels[[1L]]$max), c(0, 255))
  }
})

test_that("a folder of single-channel files is copied by name and its index points into the copies", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 3L)
  paths <- file.path(folder, sprintf("Morphology_%04d.ome.tif", c(2, 0, 1)))
  for (i in 1:3) {
    write_test_tiff(
      paths[[i]],
      planes[i],
      names = c("c", "a", "b")[[i]],
      levels = 2L,
      compression = "deflate"
    )
  }
  writeLines("not a picture", file.path(folder, "notes.txt"))
  path <- tw_build(list(list(file = folder, label = "morphology")))
  expect_valid_full(path)
  pic <- tw_picture(path)
  expect_identical(pic$source$format, "tiff-folder")
  expect_identical(pic$source$res$dtype, "tree")
  # the files keep their names; strangers stay out
  copies <- cnx_tree_files(file.path(path, pic$source$res$path))
  expect_identical(
    copies,
    sort(basename(paths), method = "radix")
  )
  for (p in paths) {
    expect_identical(
      unname(tools::md5sum(file.path(path, pic$source$res$path, basename(p)))),
      unname(tools::md5sum(p))
    )
  }
  # the channel of the first name is the file that sorts first
  expect_identical(
    vapply(pic$channels, `[[`, "", "name"),
    c("a", "b", "c")
  )
  index <- cnx_read_packed(
    file.path(path, pic$index$path),
    pic$index$parts,
    pic$index$codec
  )
  # the file of each directory is its place in the tree's sorted list
  expect_equal(matrix(index$dirs, nrow = 5L)[1L, ], rep(c(0, 1, 2), each = 2L))
})

test_that("a multi-file OME-TIFF set is copied whole, the master by its own name", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(
    file.path(folder, "master.ome.tif"),
    planes[1],
    ome = tiff_test_master_xml()
  )
  write_test_tiff(file.path(folder, "part.ome.tif"), planes[2], names = "CD3")
  path <- tw_build(list(list(file = file.path(folder, "master.ome.tif"))))
  expect_valid_full(path)
  pic <- tw_picture(path)
  expect_identical(pic$source$format, "ome-tiff-multifile")
  expect_identical(
    cnx_tree_files(file.path(path, pic$source$res$path)),
    c("master.ome.tif", "part.ome.tif")
  )
  expect_identical(
    vapply(pic$channels, `[[`, "", "name"),
    c("DAPI", "CD3")
  )
})

test_that("an OME-Zarr store is copied as a tree and its window comes from its chunks", {
  data <- array(
    as.integer((seq_len(2 * 24 * 40) * 37) %% 3000),
    c(2L, 24L, 40L)
  )
  dir <- file.path(withr::local_tempdir(), "store.zarr")
  write_test_zarr(dir, data, version = 2L, codec = "zstd", levels = 2L)
  path <- tw_build(list(list(file = dir, label = "zarr")))
  expect_valid_full(path)
  pic <- tw_picture(path)
  expect_identical(pic$source$format, "ome-zarr")
  expect_identical(pic$source$res$dtype, "tree")
  expect_null(pic$index)
  expect_identical(pic$levels[[1L]]$compression, 1L)
  expect_identical(
    length(cnx_tree_files(file.path(path, pic$source$res$path))),
    length(cnx_tree_files(dir))
  )
  # the second level of the store is every other pixel of the first
  coarse <- data[, seq(1, 24, by = 2), seq(1, 40, by = 2)]
  for (i in 1:2) {
    expect_equal(
      c(pic$channels[[i]]$min, pic$channels[[i]]$max),
      tw_window(coarse[i, , ])
    )
  }
})

test_that("a QPTIFF and a PNG can sit in the same section", {
  skip_if_not_installed("png")
  qptiff <- withr::local_tempfile(fileext = ".qptiff")
  write_test_tiff(
    qptiff,
    tiff_test_planes(40L, 30L, 2L),
    layout = "qptiff",
    names = c("DAPI", "CD3"),
    colors = c("0,0,255", "0,255,0")
  )
  png_file <- withr::local_tempfile(fileext = ".png")
  png::writePNG(matrix(runif(60 * 40), 40, 60), png_file)
  path <- tw_build(list(
    list(file = png_file, label = "background"),
    list(file = qptiff, label = "bands")
  ))
  expect_valid_full(path)
  images <- tw_manifest(path)$spatial$sections[[1L]]$images
  expect_identical(
    vapply(images, function(i) i$kind, ""),
    c("rgb", "tiled")
  )
  expect_identical(images[[2L]]$source$format, "qptiff")
  expect_identical(
    images[[2L]]$source$res$path,
    "spatial/000/img/001/src/image.qptiff"
  )
})

test_that("the same picture gives the same data set whatever its file is called", {
  planes <- tiff_test_planes(40L, 30L, 2L)
  a <- withr::local_tempfile(fileext = ".ome.tif")
  b <- file.path(withr::local_tempdir(), "Another Name.OME.TIF")
  write_test_tiff(a, planes, levels = 2L)
  file.copy(a, b)
  first <- tw_manifest(tw_build(list(list(file = a, label = "x"))))
  second <- tw_manifest(tw_build(list(list(file = b, label = "x"))))
  expect_identical(first, second)
})

test_that("a picture is read once and written once, in pieces of the buffer", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 2L), levels = 2L)
  # pad the file so that it is larger than a small buffer; the padding is
  # past the data and nothing reads it
  size <- 200 * 1024
  con <- base::file(file, "ab")
  writeBin(raw(size), con)
  close(con)
  total <- file.size(file)
  to <- withr::local_tempfile()
  cnx_copy_counter_reset()
  made <- cnx_copy_stream(file, to, buffer = 32 * 1024)
  expect_identical(made$bytes, total)
  expect_identical(made$hash, cnx_md5(file))
  expect_identical(cnx_copy_counter$opened, 1)
  expect_identical(cnx_copy_counter$read, total)
  expect_identical(cnx_copy_counter$written, total)
  expect_identical(cnx_copy_counter$largest_piece, 32 * 1024)
  # and so through the writer: the file is read once to copy it
  cnx_copy_counter_reset()
  path <- tw_build(list(list(file = file)))
  expect_identical(cnx_copy_counter$read, total)
  expect_identical(cnx_copy_counter$written, total)
  expect_lte(cnx_copy_counter$largest_piece, CNX_COPY_BUFFER)
  expect_valid_full(path)
})

test_that("a linked picture is not copied and the data set notices when the file changes", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 2L), levels = 2L)
  path <- tw_build(list(list(file = file, link = TRUE)))
  pic <- tw_picture(path)
  expect_null(pic$source$res)
  expect_equal(pic$source$link$bytes, file.size(file))
  expect_identical(
    pic$source$link$path,
    normalizePath(file, winslash = "/")
  )
  expect_false(dir.exists(file.path(path, "spatial/000/img/000/src")))
  # the index and the manifest still describe the file
  expect_valid_full(path)
  expect_true(validateCerebro(path)$ok)
  # the file changes: one more byte
  con <- base::file(file, "ab")
  writeBin(as.raw(1), con)
  close(con)
  v <- validateCerebro(path)
  expect_false(v$ok)
  expect_identical(v$problems$check, "link")
  expect_match(v$problems$message, "was changed")
  file.remove(file)
  v <- validateCerebro(path)
  expect_identical(v$problems$check, "link")
  expect_match(v$problems$message, "not there any more")
})

test_that("only one TIFF file can be linked", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  for (i in 1:2) {
    write_test_tiff(file.path(folder, sprintf("c%d.ome.tif", i)), planes[i])
  }
  expect_error(
    tw_build(list(list(file = folder, link = TRUE))),
    "only one TIFF file can be linked"
  )
})

test_that("the channels the author names are shown, with their own colour and window", {
  planes <- tiff_test_planes(40L, 30L, 6L)
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, planes, levels = 2L, names = LETTERS[1:6])
  shown <- function(...) {
    tw_picture(tw_build(list(list(file = file, ...))))$channels
  }
  # without a setting the first four are shown
  ch <- shown()
  expect_identical(
    vapply(ch, `[[`, NA, "visible"),
    c(TRUE, TRUE, TRUE, TRUE, FALSE, FALSE)
  )
  # a vector of names shows those only
  ch <- shown(channels = c("B", "F"))
  expect_identical(
    vapply(ch, `[[`, NA, "visible"),
    c(FALSE, TRUE, FALSE, FALSE, FALSE, TRUE)
  )
  # a list sets colour, window, name and colour map; others are hidden
  ch <- shown(
    channels = list(
      A = list(color = "red", min = 100, max = 900),
      D = list(label = "CD4", colormap = "viridis", visible = TRUE),
      E = list(visible = FALSE)
    )
  )
  expect_identical(ch[[1L]]$color, "#ff0000")
  expect_equal(c(ch[[1L]]$min, ch[[1L]]$max), c(100, 900))
  expect_identical(ch[[4L]]$name, "CD4")
  expect_identical(ch[[4L]]$colormap, "viridis")
  expect_identical(
    vapply(ch, `[[`, NA, "visible"),
    c(TRUE, FALSE, FALSE, TRUE, FALSE, FALSE)
  )
})

test_that("wrong channel settings are refused with a message that says which", {
  planes <- tiff_test_planes(40L, 30L, 2L)
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, planes, levels = 2L, names = c("A", "B"))
  refused <- function(channels, pattern) {
    expect_error(
      tw_build(list(list(file = file, channels = channels))),
      pattern
    )
  }
  refused(c("A", "Z"), "has no channel `Z`; it has A, B")
  refused(
    list(A = list(color = "not a colour")),
    "channel `A` has an invalid colour"
  )
  refused(list(A = list(min = 5, max = 5)), "min must be below max")
  refused(list(A = list(min = 99999)), "min must be below max")
  refused(list(A = list(colormap = "rainbow")), "`colormap` must be one of")
  refused(list(A = list(visible = "yes")), "`visible` must be TRUE or FALSE")
  refused(list(A = list(bogus = 1)), "unknown setting `bogus`")
  refused(list(A = list(label = "B"), B = list()), "used twice")
  refused(list(A = 3), "must be a list of")
})

test_that("channel settings and the other keys of a tiled picture are for tiled pictures only", {
  skip_if_not_installed("png")
  png_file <- withr::local_tempfile(fileext = ".png")
  png::writePNG(matrix(0.5, 8, 8), png_file)
  expect_error(
    tw_build(list(list(file = png_file, channels = "A"))),
    "`channels` is only for a TIFF"
  )
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(
    file,
    array(1L, c(30L, 40L, 3L)),
    rgb = TRUE,
    levels = 2L
  )
  expect_error(
    tw_build(list(list(file = file, channels = "RGB"))),
    "no channel settings"
  )
})

test_that("a region needs a region column, and a value of it", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 1L), levels = 2L)
  expect_error(
    tw_build(list(list(file = file, region = "fov1"))),
    "no region column"
  )
  x <- tw_start()
  x$w$dataset("t")
  x$w$add_meta("fov", rep(c("fov1", "fov2"), 10L))
  x$w$set_spatial(roi_column = "fov")
  x$w$add_section(
    "s",
    rows = 1:20,
    xy = cbind(1:20, 1:20),
    images = list(list(file = file, region = "fov9"))
  )
  expect_error(x$w$finalize(), "not a value of the column")
  x <- tw_start()
  x$w$dataset("t")
  x$w$add_meta("fov", rep(c("fov1", "fov2"), 10L))
  x$w$set_spatial(roi_column = "fov")
  x$w$add_section(
    "s",
    rows = 1:20,
    xy = cbind(1:20, 1:20),
    images = list(list(file = file, region = "fov2"))
  )
  x$w$finalize()
  expect_identical(tw_picture(x$path)$region, "fov2")
  expect_valid_full(x$path)
})

test_that("the affine is the identity, the numbers given, or the physical scale", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 1L), levels = 2L)
  affine <- function(a) {
    unlist(tw_picture(tw_build(list(list(file = file, affine = a))))$affine)
  }
  expect_equal(affine(NULL), c(1, 0, 0, 1, 0, 0))
  expect_equal(affine(c(2, 0.1, -0.1, 2, 5, 6)), c(2, 0.1, -0.1, 2, 5, 6))
  # the test file has pixels of 0.5 micrometres
  expect_equal(affine("physical"), c(0.5, 0, 0, 0.5, 0, 0))
  expect_error(affine(c(1, 2, 3)), "6 finite numbers")
  # a Zarr store shifts the picture by its translation
  data <- array(as.integer(seq_len(24 * 40) %% 99 + 1L), c(1L, 24L, 40L))
  dir <- file.path(withr::local_tempdir(), "t.zarr")
  write_test_zarr(dir, data, scale = 0.25, translation = c(0, 10, 20))
  zarr <- unlist(
    tw_picture(tw_build(list(list(file = dir, affine = "physical"))))$affine
  )
  expect_equal(zarr, c(0.25, 0, 0, 0.25, 20, 10))
})

test_that("a picture without pixel size cannot be put at its physical scale", {
  file <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(
    file,
    tiff_test_planes(40L, 30L, 1L),
    levels = 2L,
    ome = FALSE
  )
  expect_error(
    tw_build(list(list(file = file, affine = "physical"))),
    "needs the file to say how large a pixel is"
  )
})

test_that("a file the readers refuse keeps its error code", {
  big <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(
    big,
    tiff_test_planes(336L, 336L, 1L),
    levels = 1L,
    tile = 16L
  )
  err <- expect_error(tw_build(list(list(file = big))), "no small copy")
  expect_s3_class(err, "image_too_coarse")
  expect_s3_class(err, "cnx_bad_image")
  junk <- withr::local_tempfile(fileext = ".tif")
  writeBin(as.raw(1:50), junk)
  err <- expect_error(tw_build(list(list(file = junk))))
  expect_s3_class(err, "cnx_bad_image")
})

test_that("pictures of the same name, an unknown file and a web address are refused", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 1L), levels = 2L)
  expect_error(
    tw_build(list(
      list(file = file, label = "x"),
      list(file = file, label = "x")
    )),
    "there is already a"
  )
  expect_error(
    tw_build(list(list(file = file.path(tempdir(), "nothing.ome.tif")))),
    "must be an existing file or folder"
  )
  expect_error(
    tw_build(list(list(url = "https://user:pw@example.org/a.ome.tif"))),
    "without a user name or password"
  )
})

test_that("build.json says how much each picture is and how long the copy took", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 2L), levels = 2L)
  path <- tw_build(list(list(file = file, label = "mx")))
  info <- cnx_read_json(file.path(path, "build.json"))
  one <- info$images[[1L]]
  expect_identical(one$label, "mx")
  expect_equal(one$bytes, file.size(file))
  expect_identical(one$files, 1L)
  expect_false(one$link)
  expect_gte(one$copy_seconds, 0)
  expect_gte(one$hash_seconds, 0)
})

test_that("a picture in a trekker image is a PNG or JPEG only", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 1L), levels = 2L)
  expect_error(
    cnx_section_image(
      new.env(),
      "trekker",
      list(file = file),
      root = "trekker/img"
    ),
    "only a section's picture"
  )
})

test_that("fragments with tiled pictures assemble, trees and single files alike", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  for (i in 1:2) {
    write_test_tiff(file.path(folder, sprintf("c%d.ome.tif", i)), planes[i])
  }
  single <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(single, planes, levels = 2L)
  dir <- withr::local_tempdir()
  w <- cnxWriter(file.path(dir, "f1"), cnx_test_cells(20L), fragment = TRUE)
  w$add_section(
    "a",
    1:10,
    cbind(1:10, 1:10),
    images = list(
      list(file = folder, label = "folder"),
      list(file = single, label = "single")
    )
  )
  w$add_section(
    "b",
    11:20,
    cbind(1:10, 1:10),
    images = list(list(file = single, label = "single"))
  )
  w$finalize()
  for (link in c(TRUE, FALSE)) {
    out <- file.path(dir, paste0("out", link, ".cnx"))
    cnxAssemble(out, file.path(dir, "f1"), link = link)
    expect_valid_full(out)
    images <- tw_manifest(out)$spatial$sections[[2L]]$images
    expect_identical(
      images[[1L]]$source$res$path,
      "spatial/001/img/000/src/image.ome.tif"
    )
  }
})
