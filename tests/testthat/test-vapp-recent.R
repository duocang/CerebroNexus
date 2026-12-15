test_that("single-file TIFF responses respect channel order and both FIFO limits", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 3L), levels = 3L)
  s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
  rt <- vapp_tile_runtime(s$dataset, s$sid, s$iid, NULL)
  a <- vapp_tile_params("l=0&x=0&y=0&c=0,2")
  b <- vapp_tile_params("l=0&x=0&y=0&c=2,0")
  first <- vt_ok(vt_get(s, "l=0&x=0&y=0&c=0,2"))$content
  second <- vt_ok(vt_get(s, "l=0&x=0&y=0&c=2,0"))$content
  expect_identical(vt_chunks(first), rev(vt_chunks(second)))
  for (cache in list(vapp_tile_recent(slots = 1L), vapp_tile_recent(length(first)))) {
    expect_identical(cache("one", rt, a), first)
    expect_identical(cache("one", rt, a), first)
    expect_identical(cache("one", rt, b), second)
    expect_length(environment(cache)$state$order, 1L)
    expect_identical(cache("two", rt, a), first)
    expect_length(environment(cache)$state$order, 1L)
  }
  tiny <- vapp_tile_recent(1)
  expect_identical(tiny("one", rt, a), first)
  expect_length(environment(tiny)$state$order, 0L)
  cat("changed", file = rt$paths[[1L]], append = TRUE)
  expect_equal(vt_get(s, "l=0&x=0&y=0&c=0,2")$status, 409L)
})
