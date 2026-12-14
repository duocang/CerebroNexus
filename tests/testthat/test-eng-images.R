test_that("a tiled image recipe preserves channel and registration settings", {
  id <- list(bytes = 10, mtime = "2026-01-01T00:00:00Z", file_id = NULL)
  r <- eng_recipe_single(list(
    kind = "file", path = "x.h5ad", format = "h5ad", identity = id
  ))
  r$output$remote_image_hosts <- list("images.example.org")
  r$output$linked_image_dirs <- list("/images")
  img <- list(
    section = "s", label = "test", url = "https://images.example.org/a.tif",
    channels = list(DAPI = list(visible = TRUE, color = "#abcdef")),
    registration = as.list(c(1, 0, 0.3, 1, 2, 4))
  )
  at <- c("datasets", "d01", "spatial", "images")
  r <- eng_recipe_edit(r, at, list(img))
  path <- withr::local_tempfile()
  eng_recipe_write(r, path)
  back <- eng_recipe_read(path)
  item <- back$datasets[[1]]$spatial$images[[1]]
  expect_equal(item$channels$DAPI$color, "#abcdef")
  expect_equal(eng_image_registration(item$registration), c(1, 0, 0.3, 1, 2, 4))
  expect_error(eng_recipe_edit(r, at, list(c(img, list(link = TRUE)))), "url")
  img$url <- "https://other.example.org/a.tif"
  expect_error(eng_recipe_edit(r, at, list(img)), "remote_image_hosts")
  img$url <- "https://example@images.example.org/a.tif"
  expect_error(eng_recipe_edit(r, at, list(img)), "credentials")
})

test_that("platform matrices respect direction, units and shear", {
  path <- withr::local_tempfile()
  for (format in c("xenium", "merscope")) {
    sep <- if (format == "xenium") "," else " "
    writeLines(gsub(",", sep, c("2,1,7", "0,4,8", "0,0,1")), path)
    reg <- list(format = format, file = list(path = path, identity = eng_identity(path)))
    a <- eng_image_registration(reg)
    if (format == "xenium") {
      expect_equal(a, c(2, 0, 1, 4, 7, 8) * 0.2125)
      expect_equal(matrix(a, 2) %*% c(3, 5, 1), matrix(c(18, 28) * 0.2125, 2))
    } else {
      expect_equal(a, c(0.5, 0, -0.125, 0.25, -2.5, -2))
      expect_equal(matrix(a, 2) %*% c(18, 28, 1), matrix(c(3, 5), 2))
    }
  }
  expect_error(eng_image_registration(c(1, 0, 0, 0, 1, 2)), "nonsingular")
})

test_that("a tiled picture can be placed on an assembled fragment", {
  dir <- withr::local_tempdir()
  file <- file.path(dir, "test.ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 2L), levels = 2L)
  frag <- file.path(dir, "frag")
  w <- cnxWriter(frag, cnx_test_cells(10L), fragment = TRUE)
  w$add_section("s", 1:10, cbind(1:10, 1:10))
  w$finalize()
  out <- file.path(dir, "out.cnx")
  a <- c(1, 0, 0.3, 1, 2, 4)
  p <- list(section = "s", label = "m", file = file, registration = a)
  cnxAssemble(out, frag, pictures = list(p))
  expect_true(validateCerebro(out, level = "full")$ok)
  item <- cnx_read_json(file.path(out, "manifest.json"))$spatial$sections[[1]]$images[[1]]
  expect_equal(item$kind, "tiled")
  expect_equal(as.numeric(unlist(item$affine)), a)
})

test_that("explicit placement overrides automatic physical or pixel scale", {
  src <- list(width = 40, height = 30, physical_size = list(x = 0.5, y = 0.5, unit = "um"))
  p <- list(placement = list(box = c(0, 20, 0, 15), axis = "down"))
  expect_equal(eng_image_placement(p, src, "a"), c(0.5, 0, 0, 0.5, 0, 0))
  p$placement$box <- c(0, 40, 0, 30)
  expect_equal(eng_image_placement(p, src, "a"), c(1, 0, 0, 1, 0, 0))
  p$placement$range <- list(mode = "units", per_pixel = 0.2)
  expect_equal(eng_image_placement(p, src, "a"), c(0.2, 0, 0, 0.2, 0, 0))
  p$placement$range <- list(mode = "cell_box")
  p$placement$box <- c(2, 82, 4, 94)
  expect_equal(eng_image_placement(p, src, "a"), c(2, 0, 0, 3, 2, 4))
})

test_that("renaming and recolouring a TIFF reuse one copy and its hash", {
  dir <- withr::local_tempdir()
  cache <- file.path(dir, "cache")
  dir.create(cache)
  path <- file.path(dir, "sample.ome.tif")
  write_test_tiff(path, tiff_test_planes(), levels = 2L)
  img <- list(section = "s", label = "old", file = list(path = path, identity = eng_identity(path)))
  d <- list(spatial = list(images = list(img)))
  step <- Filter(function(s) s$name == "images", eng_steps())[[1]]
  before <- eng_step_key(step, d, character())
  cnx_copy_counter_reset()
  eng_run_images(list(dataset = d, dir = cache))
  expect_equal(cnx_copy_counter$opened, 1)
  d$spatial$images[[1]]$label <- "new"
  d$spatial$images[[1]]$channels <- list(DAPI = list(color = "#abcdef"))
  expect_identical(before, eng_step_key(step, d, character()))
  pics <- eng_cached_images(list(list(section = "s", label = "new", file = path)), cache, d$spatial$images)
  expect_equal(cnx_md5(pics[[1]]$file), cnx_md5(path))
  frag <- file.path(dir, "frag")
  w <- cnxWriter(frag, cnx_test_cells(10L), fragment = TRUE)
  w$add_section("s", 1:10, cbind(1:10, 1:10))
  w$finalize()
  out <- file.path(dir, "out.cnx")
  cnxAssemble(out, frag, pictures = pics)
  expect_true(validateCerebro(out, level = "full")$ok)
  expect_equal(cnx_copy_counter$opened, 1)
  d$spatial$images[[1]]$file$identity$bytes <- 1
  expect_false(identical(before, eng_step_key(step, d, character())))
})

test_that("a cached folder retains file names and can be assembled without a second copy", {
  dir <- withr::local_tempdir()
  cache <- file.path(dir, "cache")
  folder <- file.path(dir, "source")
  dir.create(cache)
  dir.create(folder)
  planes <- tiff_test_planes(40L, 30L, 2L)
  for (i in 1:2) {
    write_test_tiff(file.path(folder, sprintf("c%d.ome.tif", i)), planes[i])
  }
  img <- list(section = "s", label = "m", file = list(path = folder, identity = eng_identity(folder)))
  d <- list(spatial = list(images = list(img)))
  cnx_copy_counter_reset()
  eng_run_images(list(dataset = d, dir = cache))
  expect_equal(cnx_copy_counter$opened, 2)
  pics <- eng_cached_images(list(list(section = "s", label = "m", file = folder)), cache, list(img))
  expect_identical(list.files(pics[[1]]$file), list.files(folder))
  frag <- file.path(dir, "frag")
  w <- cnxWriter(frag, cnx_test_cells(10L), fragment = TRUE)
  w$add_section("s", 1:10, cbind(1:10, 1:10))
  w$finalize()
  out <- file.path(dir, "out.cnx")
  cnxAssemble(out, frag, pictures = pics)
  expect_true(validateCerebro(out, level = "full")$ok)
  expect_equal(cnx_copy_counter$opened, 2)
})

test_that("a TIFF without a small overview reports the specific reason", {
  tall <- withr::local_tempfile(fileext = ".tif")
  write_test_tiff(
    tall, list(matrix(0, 128L * 420L, 64L)), levels = 1L,
    tile = 128L, strips = TRUE, ome = FALSE
  )
  expect_equal(bapp_image_tiff_run(tall)$reason, "image_too_coarse")
})

test_that("a multi-file TIFF with different plane dimensions reports mismatch", {
  folder <- withr::local_tempdir()
  write_test_tiff(file.path(folder, "a.ome.tif"), tiff_test_planes(40L, 30L, 1L))
  write_test_tiff(file.path(folder, "b.ome.tif"), tiff_test_planes(32L, 24L, 1L))
  expect_equal(bapp_image_tiff_run(folder)$reason, "image_mismatch")
})
