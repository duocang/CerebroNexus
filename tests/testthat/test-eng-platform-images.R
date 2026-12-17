test_that("a local platform declaration uses the four focus planes before morphology", {
  root <- withr::local_tempdir()
  folder <- file.path(root, "morphology_focus")
  dir.create(folder)
  for (i in 0:3) {
    write_test_tiff(file.path(folder, sprintf("morphology_focus_%04d.ome.tif", i)),
                    tiff_test_planes(40L, 30L, 1L))
  }
  write_test_tiff(file.path(root, "morphology.ome.tif"))
  src <- list(misc = function() list(cerebro_spatial_images = list(
    s = list(scan = list(path = root))
  )))
  refs <- eng_platform_refs(src, list())
  m <- list(spatial = list(sections = list(list(id = "000", name = "s"))))
  pic <- eng_platform_defaults(refs, m)$images[[1]]
  expect_equal(pic$label, "scan")
  expect_equal(pic$file$identity$files, 4)
  expect_equal(length(img_info(pic$file$path)$channels), 4L)
})

test_that("a cropped mosaic discovers its transform without applying it twice", {
  folder <- withr::local_tempdir()
  path <- file.path(folder, "mosaic_DAPI.ome.tif")
  write_test_tiff(path, tiff_test_planes(32L, 24L, 1L))
  transform <- file.path(folder, "micron_to_mosaic_pixel_transform.csv")
  writeLines(c("2 0 4", "0 2 6", "0 0 1"), transform)
  reg <- eng_platform_registration(path, NULL)
  expect_identical(reg$format, "merscope")
  expect_equal(eng_image_registration(reg), c(0.5, 0, 0, 0.5, -2, -3))
  # Follow the discovered transform all the way through the writer. Pixels
  # (4,6) and (30,22) should land at (0,0) and (13,8) micrometres.
  manifest <- list(spatial = list(sections = list(list(id = "000", name = "s"))))
  refs <- list(list(section = "s", label = "DAPI", path = path))
  pic <- eng_platform_defaults(refs, manifest)$images[[1]]
  placement <- list(
    registration = eng_image_registration(pic$registration),
    axis = "down", box = c(0, 13, 0, 8)
  )
  out <- file.path(folder, "crop.cnx")
  w <- cnxWriter(out, cnx_test_cells(2L))
  w$dataset("crop")
  w$add_section(
    "s", rows = 1:2, xy = cbind(c(0, 13), c(0, 8)),
    images = list(list(file = pic$file$path, placement = placement))
  )
  w$finalize()
  saved <- cnx_read_json(file.path(out, "manifest.json"))
  a <- unlist(saved$spatial$sections[[1]]$images[[1]]$affine)
  expect_equal(matrix(a, 2) %*% rbind(c(4, 30), c(6, 22), 1), cbind(c(0, 0), c(13, 8)))
  direct <- as.list(c(1, 0, 0, 1, 0, 0))
  expect_identical(eng_platform_registration(path, direct), direct)
})

test_that("FOV references use distinct regions and a single declared column", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file)
  m <- list(spatial = list(sections = list(list(id = "000", name = "s"))))
  refs <- lapply(1:2, function(i) list(
    path = file, label = paste0("f", i), section = "s", roi_column = "fov", region = i
  ))
  out <- eng_platform_defaults(refs, m)
  expect_identical(out$roi_column, "fov")
  expect_identical(vapply(out$images, function(i) i$region, ""), c("1", "2"))
  refs[[1]]$roi_column <- "other"
  expect_error(eng_platform_defaults(refs, m), "one ROI column")
})

test_that("CosMx positions follow field ids and the top row of each JPEG", {
  root <- withr::local_tempdir()
  positions <- file.path(root, "sample_fov_positions_file.csv")
  writeLines(c("fov,x_global_px,y_global_px", "2,10,-22", "1,-3,8"), positions)
  for (type in c("CellComposite", "CellOverlay")) dir.create(file.path(root, type))
  for (name in c("CellComposite/CellComposite_F001.jpg", "CellOverlay/CellOverlay_F002.jpg")) {
    jpeg::writeJPEG(array(0.5, c(12, 20, 3)), file.path(root, name))
  }
  refs <- eng_cosmx_refs(root, "lung", "roi")
  expect_equal(vapply(refs, "[[", "", "region"), c("2", "1"))
  expect_equal(unlist(refs[[1]]$registration), c(1, 0, 0, 1, 10, 10))
  expect_equal(unlist(refs[[2]]$registration), c(1, 0, 0, 1, -3, -20))
  write("1,3,4", positions, append = TRUE)
  expect_error(eng_cosmx_refs(root, "lung", "roi"), class = "eng_bad_recipe")
})

test_that("Xenium H&E uses its sibling imagealignment file in the vendor direction", {
  folder <- withr::local_tempdir()
  path <- file.path(folder, "Lung_he_image.ome.tif")
  writeLines(c("0,2,10", "-2,0,20", "0,0,1"), file.path(folder, "Lung_he_imagealignment.csv"))
  reg <- eng_platform_registration(path, NULL)
  expect_identical(reg$format, "xenium")
  expect_equal(eng_image_registration(reg), c(0, -2, 2, 0, 10, 20) * 0.2125)
  expect_null(eng_platform_registration(file.path(folder, "Another_he_image.ome.tif"), NULL))
})

test_that("VPT images share the parent calibration unless a closer one is present", {
  root <- withr::local_tempdir()
  folder <- file.path(root, "images")
  dir.create(folder)
  image <- file.path(folder, "mosaic_DAPI_z0.tif")
  file.create(image)
  name <- "micron_to_mosaic_pixel_transform.csv"
  writeLines(c("2 0.1 3", "0 2 4", "0 0 1"), file.path(root, name))
  reg <- eng_platform_registration(folder, NULL)
  expect_identical(reg, eng_platform_registration(image, NULL))
  points <- rbind(c(0, 3953, 3953, 0), c(0, 0, 3960, 3960), 1)
  inv <- matrix(eng_image_registration(reg), 2)
  expect_equal(inv %*% points, solve(matrix(c(2, 0, 0, 0.1, 2, 0, 3, 4, 1), 3), points)[1:2, ])
  writeLines(c("1 0 0", "0 1 0", "0 0 1"), file.path(folder, name))
  for (p in c(image, folder)) {
    expect_equal(eng_image_registration(eng_platform_registration(p, NULL)), c(1, 0, 0, 1, 0, 0))
  }
})
