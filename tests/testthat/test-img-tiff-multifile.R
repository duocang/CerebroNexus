# Pictures of several files (R/img_tiff_multifile.R): a folder of single-channel
# TIFF files, a UUID-linked multi-file OME-TIFF, binary-only parts, OME
# companion files.

channel_names <- function(image) {
  vapply(image$channels, `[[`, character(1), "name")
}

test_that("a folder of single-channel files is one image, a channel per file", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 3L)
  paths <- file.path(folder, sprintf("morphology_%04d.ome.tif", 0:2))
  labels <- c("DAPI", "Boundary", "RNA")
  for (i in 1:3) {
    write_test_tiff(paths[[i]], planes[i], names = labels[[i]])
  }
  # Something that is not an image of the set.
  writeLines("notes", file.path(folder, "readme.txt"))
  writeBin(raw(10), file.path(folder, "._morphology_0000.ome.tif"))

  image <- open_tiff(folder)
  expect_identical(image$format, "tiff-folder")
  expect_identical(channel_names(image), labels)
  expect_identical(image$channel_file, 1:3)
  expect_identical(image$files, normalizePath(paths, winslash = "/"))
  expect_identical(c(image$width, image$height), c(40, 30))
  # Each channel's tiles come from its own file, as that file alone serves them.
  for (i in 1:3) {
    alone <- open_tiff(paths[[i]])
    expect_identical(tile_bytes(image, i), tile_bytes(alone, 1L))
    expect_identical(
      tile_bytes(image, i, level = 2L),
      tile_bytes(alone, 1L, level = 2L)
    )
  }
  # The index puts every directory in the file that holds it.
  dirs <- matrix(img_tiff_index_parts(image)$dirs, nrow = 5L)
  expect_identical(dirs[1L, ], rep(c(0, 1, 2), each = 3L))
})

test_that("the files of a folder keep their name order, whatever the system lists", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 3L)
  for (i in c(3L, 1L, 2L)) {
    write_test_tiff(
      file.path(folder, sprintf("c%d.tif", i)),
      planes[i],
      ome = FALSE
    )
  }
  image <- open_tiff(folder)
  expect_identical(basename(image$files), c("c1.tif", "c2.tif", "c3.tif"))
  expect_identical(channel_names(image), paste("Channel", 1:3))
})

test_that("a folder of files that do not match, or hold nothing, says so and names the file", {
  folder <- withr::local_tempdir()
  expect_error(
    img_tiff_info(folder),
    "holds no TIFF files",
    class = "image_missing"
  )
  write_test_tiff(
    file.path(folder, "a.ome.tif"),
    tiff_test_planes(40L, 30L, 1L)
  )
  write_test_tiff(
    file.path(folder, "b.ome.tif"),
    tiff_test_planes(32L, 24L, 1L)
  )
  condition <- tryCatch(img_tiff_info(folder), error = identity)
  expect_s3_class(condition, "image_mismatch")
  expect_identical(condition$file, "b.ome.tif")
  expect_match(
    conditionMessage(condition),
    "`b.ome.tif` has 32 x 24 pixels at level 0, but `a.ome.tif` has 40 x 30"
  )
  # A different sample type is told apart from a different size.
  typed <- withr::local_tempdir()
  write_test_tiff(
    file.path(typed, "a.ome.tif"),
    tiff_test_planes(40L, 30L, 1L)
  )
  write_test_tiff(
    file.path(typed, "b.ome.tif"),
    lapply(tiff_test_planes(40L, 30L, 1L), function(p) p %% 256),
    dtype = "uint8"
  )
  condition <- tryCatch(img_tiff_info(typed), error = identity)
  expect_s3_class(condition, "image_mismatch")
  expect_identical(condition$file, "b.ome.tif")
  expect_match(conditionMessage(condition), "`b.ome.tif` has u8 samples")
  rgb_folder <- withr::local_tempdir()
  rgb <- array(10, c(30L, 40L, 3L))
  write_test_tiff(file.path(rgb_folder, "a.tif"), rgb, rgb = TRUE)
  write_test_tiff(
    file.path(rgb_folder, "b.tif"),
    tiff_test_planes(40L, 30L, 1L)
  )
  expect_error(
    img_tiff_info(rgb_folder),
    "RGB image",
    class = "image_unsupported"
  )
})

test_that("a UUID-linked multi-file OME-TIFF is read from its master file", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(
    file.path(folder, "master.ome.tif"),
    planes[1],
    ome = tiff_test_master_xml()
  )
  write_test_tiff(
    file.path(folder, "part.ome.tif"),
    planes[2],
    names = "CD3"
  )
  image <- open_tiff(file.path(folder, "master.ome.tif"))
  expect_identical(image$format, "ome-tiff-multifile")
  expect_identical(channel_names(image), c("DAPI", "CD3"))
  expect_identical(image$channel_file, 1:2)
  expect_identical(
    basename(image$files),
    c("master.ome.tif", "part.ome.tif")
  )
  expect_identical(image$physical_size$x, 0.5)
  part <- open_tiff(file.path(folder, "part.ome.tif"))
  expect_identical(tile_bytes(image, 2L), tile_bytes(part, 1L))
  expect_identical(
    readOmeTiffInfo(file.path(folder, "master.ome.tif"))$channels$name,
    c("DAPI", "CD3")
  )
})

test_that("a missing companion file of a multi-file OME-TIFF is named", {
  folder <- withr::local_tempdir()
  write_test_tiff(
    file.path(folder, "master.ome.tif"),
    tiff_test_planes(40L, 30L, 1L),
    ome = tiff_test_master_xml("gone.ome.tif")
  )
  condition <- tryCatch(
    img_tiff_info(file.path(folder, "master.ome.tif")),
    error = identity
  )
  expect_s3_class(condition, "image_missing")
  expect_identical(condition$file, "gone.ome.tif")
  expect_match(
    conditionMessage(condition),
    "`gone.ome.tif` must sit next to it"
  )
})

test_that("a binary-only part is described by its master file", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(
    file.path(folder, "master.ome.tif"),
    planes[1],
    ome = tiff_test_master_xml()
  )
  write_test_tiff(
    file.path(folder, "part.ome.tif"),
    planes[2],
    ome = tiff_test_binary_only_xml()
  )
  image <- open_tiff(file.path(folder, "part.ome.tif"))
  expect_identical(channel_names(image), c("DAPI", "CD3"))
  expect_identical(basename(image$path), "master.ome.tif")
  # Without its master it cannot be shown.
  image$close()
  file.remove(file.path(folder, "master.ome.tif"))
  expect_error(
    img_tiff_info(file.path(folder, "part.ome.tif")),
    "holds pixels only; its description is in `master.ome.tif`",
    class = "image_missing"
  )
})

test_that("an OME companion file names the files that hold the channels", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(file.path(folder, "a.ome.tif"), planes[1], names = "x")
  write_test_tiff(file.path(folder, "b.ome.tif"), planes[2], names = "y")
  xml <- sub(
    'FileName="master.ome.tif"',
    'FileName="a.ome.tif"',
    tiff_test_master_xml("b.ome.tif"),
    fixed = TRUE
  )
  companion <- file.path(folder, "set.companion.ome")
  writeBin(charToRaw(xml), companion)

  image <- open_tiff(companion)
  expect_identical(image$format, "ome-tiff-multifile")
  # The channels are the ones the XML names, not the ones the files say.
  expect_identical(channel_names(image), c("DAPI", "CD3"))
  expect_identical(
    basename(image$files),
    c("set.companion.ome", "a.ome.tif", "b.ome.tif")
  )
  expect_identical(image$channel_file, 2:3)
  expect_identical(image$physical_size$x, 0.5)
  expect_identical(
    tile_bytes(image, 2L),
    tile_bytes(open_tiff(file.path(folder, "b.ome.tif")), 1L)
  )
  expect_identical(image$byte_order, "little")
  # A file that is not OME-XML is not one.
  writeLines("not xml", file.path(folder, "other.companion.ome"))
  expect_error(
    img_tiff_info(file.path(folder, "other.companion.ome")),
    "not a TIFF",
    class = "image_not_tiff"
  )
})

test_that("a folder of files that each describe the whole multi-file set is one image", {
  # Xenium 3 writes its four morphology images so: every file carries the
  # OME-XML of the set, which names the files; the set is counted once.
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(
    file.path(folder, "master.ome.tif"),
    planes[1],
    ome = tiff_test_master_xml()
  )
  write_test_tiff(
    file.path(folder, "part.ome.tif"),
    planes[2],
    ome = tiff_test_master_xml()
  )
  image <- open_tiff(folder)
  expect_identical(image$format, "ome-tiff-multifile")
  expect_identical(channel_names(image), c("DAPI", "CD3"))
  expect_length(image$channels, 2L)
  expect_identical(
    tile_bytes(image, 2L),
    tile_bytes(open_tiff(file.path(folder, "master.ome.tif")), 2L)
  )
  # A third file that describes the same two planes adds no channel.
  write_test_tiff(
    file.path(folder, "zz.ome.tif"),
    planes[2],
    ome = tiff_test_master_xml()
  )
  expect_length(img_tiff_info(folder)$channels, 2L)
})

test_that("a name that two channels share is told apart by its place", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(file.path(folder, "a.ome.tif"), planes[1], names = "CD3")
  write_test_tiff(file.path(folder, "b.ome.tif"), planes[2], names = "CD3")
  expect_identical(
    channel_names(img_tiff_info(folder)),
    c("CD3 (1)", "CD3 (2)")
  )
})

test_that("Viv's folder of channel files is read", {
  image <- open_tiff(viv_fixture("multi-tiff"))
  expect_identical(c(image$width, image$height), c(439, 167))
  expect_identical(image$dtype, "u8")
  expect_identical(channel_names(image), paste("Channel", 1:3))
  expect_identical(image$channel_file, 1:3)
  for (i in 1:3) {
    expect_gt(length(tile_bytes(image, i)), 0L)
  }
})

test_that("Xenium Prime 5K's morphology images are four channels, not sixteen", {
  folder <- Sys.getenv("CNX_XENIUM5K_MORPHOLOGY")
  skip_if(
    !nzchar(folder) || !dir.exists(folder),
    "CNX_XENIUM5K_MORPHOLOGY (the morphology_focus folder) is not set"
  )
  image <- open_tiff(folder)
  expect_identical(image$format, "ome-tiff-multifile")
  expect_length(image$channels, 4L)
  expect_length(image$files, 4L)
  expect_identical(image$dtype, "u16")
  expect_identical(c(image$width, image$height), c(34154, 23912))
  expect_identical(image$levels[[1L]]$compression, 34712L)
})

test_that("a binary-only part in a folder is read through its master, whatever the name order", {
  folder <- withr::local_tempdir()
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(
    file.path(folder, "z_master.ome.tif"),
    planes[1],
    ome = sub(
      "master.ome.tif",
      "z_master.ome.tif",
      sub(
        "part.ome.tif",
        "a_part.ome.tif",
        tiff_test_master_xml(),
        fixed = TRUE
      ),
      fixed = TRUE
    )
  )
  write_test_tiff(
    file.path(folder, "a_part.ome.tif"),
    planes[2],
    ome = tiff_test_binary_only_xml("z_master.ome.tif")
  )
  image <- open_tiff(folder)
  expect_identical(channel_names(image), c("DAPI", "CD3"))
  expect_identical(
    basename(image$files),
    c("z_master.ome.tif", "a_part.ome.tif")
  )
})
