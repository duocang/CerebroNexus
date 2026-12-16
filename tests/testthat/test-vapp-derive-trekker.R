# The picture the app's settings put behind the Trekker nuclei (TRK-010, FP-06):
# the setting is checked when the app starts, and the picture is copied next to
# the other derived values when the page asks for it.

trekker_app <- function(image, envir = parent.frame()) {
  dir <- vapp_test_app_dir(
    envir = envir,
    edit = function(x) {
      x$datasets[[1]]$trekker_image <- image
      x
    }
  )
  list(dir = dir, config_file = file.path(dir, "config.json"))
}

write_picture <- function(dir, name = "tissue.png", size = c(40, 60)) {
  file <- file.path(dir, name)
  png::writePNG(array(0.5, c(size[[1]], size[[2]], 3)), file)
  file
}

test_that("the setting is made absolute and keeps its label and bounds", {
  app <- trekker_app(NULL)
  write_picture(app$dir)
  loaded <- vapp_check_trekker_image(
    list(file = "tissue.png", label = "H&E", bounds = list(0, 600, 0, 400)),
    "d01",
    app$dir
  )
  expect_true(vapp_is_absolute(loaded$file))
  expect_equal(loaded$label, "H&E")
  expect_equal(loaded$bounds, c(0, 600, 0, 400))
  plain <- vapp_check_trekker_image(list(file = "tissue.png"), "d01", app$dir)
  expect_null(plain$label)
  expect_null(plain$bounds)
})

test_that("a setting that does not fit is a config error that names the data set", {
  app <- trekker_app(NULL)
  write_picture(app$dir)
  bad <- function(image, pattern) {
    expect_error(
      vapp_check_trekker_image(image, "d01", app$dir),
      pattern,
      class = "vapp_bad_config"
    )
  }
  bad("tissue.png", "trekker_image of d01 has no `file`")
  bad(list(file = "none.png"), "is missing")
  bad(list(file = "../tissue.png"), "leaves the app folder")
  writeLines("x", file.path(app$dir, "tissue.tiff"))
  bad(list(file = "tissue.tiff"), "not a PNG or JPEG")
  bad(list(file = "tissue.png", bounds = list(0, 1, 2)), "bounds")
  bad(list(file = "tissue.png", bounds = list(5, 1, 0, 1)), "min below max")
  bad(list(file = "tissue.png", viewport_bounds = c(1, 0, 0, 4)), "viewport_bounds")
  bad(list(file = "tissue.png", align = list(scale_x = 0)), "scale_x")
  bad(list(file = "tissue.png", align = list(flip_y = 1)), "flip_y")
  bad(list(file = "tissue.png", align = list(opacity = 2)), "opacity")
  bad(list(file = "tissue.png", label = 3), "label")
})

test_that("the app's config carries the checked setting of its data set", {
  app <- trekker_app(list(file = "tissue.png", label = "H&E"))
  write_picture(app$dir)
  config <- vapp_read_config(app$config_file)$config
  expect_true(vapp_is_absolute(config$datasets[[1]]$trekker_image$file))
  expect_equal(config$datasets[[1]]$trekker_image$label, "H&E")
})

test_that("the request has no parameters and the kind is known", {
  ds <- vapp_stats_sample()
  expect_true("trekker_image" %in% VAPP_DERIVE_KINDS)
  expect_equal(
    vapp_derive_canonical("trekker_image", list(ignored = 1), ds),
    list(context = "trekker_image")
  )
  expect_equal(vapp_derive_ext("trekker_image", list()), "json")
})

test_that("the picture is copied by its content and the answer says its size and place", {
  app <- trekker_app(list(
    file = "tissue.png",
    label = "H&E",
    bounds = list(0, 600, 0, 400),
    viewport_bounds = list(10, 300, 20, 200),
    align = list(scale_x = 2, flip_y = TRUE, opacity = 0.3)
  ))
  write_picture(app$dir, size = c(40, 60))
  config <- vapp_read_config(app$config_file)$config
  registry <- vapp_registry(config)
  fp <- config$datasets[[1]]$fingerprint
  dir <- withr::local_tempdir()
  key <- vapp_derive_key(fp, "trekker_image", list(context = "trekker_image"))
  file <- vapp_derive_file(dir, key, list())
  out <- vapp_trekker_image_result(registry, key, file, dir)
  expect_true(out$image)
  expect_equal(c(out$width, out$height), c(60, 40))
  expect_equal(out$label, "H&E")
  expect_equal(as.numeric(out$viewport_bounds), c(10, 300, 20, 200))
  expect_equal(out$align, list(scale_x = 2, flip_y = TRUE, opacity = 0.3))
  expect_equal(as.numeric(out$bounds), c(0, 600, 0, 400))
  expect_true(file.exists(file.path(dir, fp, basename(out$rel))))
  expect_match(out$rel, paste0("^derived/", fp, "/trekker-[0-9a-f]{16}\\.png$"))
  # a different picture is another address
  write_picture(app$dir, size = c(20, 20))
  again <- vapp_trekker_image_result(registry, key, file, dir)
  expect_false(identical(again$rel, out$rel))
  expect_equal(c(again$width, again$height), c(20, 20))
  expect_equal(
    jsonlite::fromJSON(file, simplifyVector = FALSE)$rel,
    again$rel
  )
})

test_that("a data set without the setting says there is none", {
  app <- trekker_app(NULL)
  config <- vapp_read_config(app$config_file)$config
  registry <- vapp_registry(config)
  dir <- withr::local_tempdir()
  key <- vapp_derive_key(
    config$datasets[[1]]$fingerprint,
    "trekker_image",
    list(context = "trekker_image")
  )
  out <- vapp_trekker_image_result(
    registry,
    key,
    vapp_derive_file(dir, key, list()),
    dir
  )
  expect_identical(out, list(image = FALSE))
})
