# VIV-510 / 513 / 1111. Fixtures made independently by tifffile.
test_that("multiplex OME-TIFF formats keep channels and pixels through both resolutions", {
  cases <- list(comet = c(133L, 127L, 196L), orion = c(24892L, 16129L, 16891L))
  for (name in names(cases)) {
    file <- test_path("fixtures", "platform-images", paste0(name, ".ome.tif"))
    info <- readOmeTiffInfo(file)
    expect_identical(info$channels$name, c("A", "B", "C"))
    expect_equal(info$levels$width, c(128, 64))
    expect_equal(info$levels$height, c(64, 32))
    image <- open_tiff(file)
    for (channel in 1:3) {
      expected <- cases[[name]][[channel]]
      expect_equal(tile_values(image, channel, 1L, 0L, 0L)[4 * 32 + 11], expected)
      expect_equal(tile_values(image, channel, 2L, 0L, 0L)[2 * 32 + 6], expected)
    }
  }
})

test_that("a flat ssDNA-format image explains how to convert, its pyramid opens", {
  flat <- test_path("fixtures", "platform-images", "ssdna-flat.tif")
  expect_error(img_tiff_info(flat), "bioformats2raw", class = "image_too_coarse")
  expect_error(img_tiff_info(flat), "vips tiffsave")
  image <- open_tiff(test_path("fixtures", "platform-images", "ssdna-pyramid.tif"))
  expect_length(image$levels, 2L)
  expect_equal(tile_values(image, 1L, 1L, 0L, 0L)[4 * 16 + 11], 133)
  expect_equal(tile_values(image, 1L, 2L, 0L, 0L)[2 * 16 + 6], 133)
})
