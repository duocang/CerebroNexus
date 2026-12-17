test_that("a published local image serves the same framed bytes under its dataset prefix", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 3L), levels = 3L, compression = "deflate")
  src <- vt_dataset(list(list(file = file, label = "p")))
  dest <- file.path(withr::local_tempdir(), "app.cnx")
  eng_app_dataset(src, dest)
  s <- vt_service(src)
  expect_false(dir.exists(file.path(src, "cnx-tiles-v1")))
  entry <- list(id = "a", name = "t", dir = dest, tile_dir = paste0(dest, ".tiles"), fingerprint = s$fingerprint)
  msg <- vapp_entries_message(list(entry), "cnx-session")[[1L]]
  expect_identical(unlist(msg$static_tiles), paste(s$sid, s$iid, sep = "/"))
  expect_identical(msg$base_url, paste0("cnx-session/", s$fingerprint))
  for (ch in 0:2) {
    for (l in 0:2) {
      file <- file.path(entry$tile_dir, s$sid, s$iid, paste0(l, "-0-0"), paste0("0-0-", ch, ".bin"))
      response <- vt_ok(vt_get(s, sprintf("l=%d&x=0&y=0&c=%d", l, ch)))
      expect_identical(readBin(file, "raw", n = file.size(file)), response$content)
    }
  }
  expect_true(validateCerebro(dest, level = "full")$ok)
})

test_that("a linked file is not duplicated as static tiles", {
  file <- withr::local_tempfile(fileext = ".ome.tif")
  write_test_tiff(file, tiff_test_planes(40L, 30L, 3L), levels = 3L)
  src <- vt_dataset(list(list(file = file, label = "p", link = TRUE)))
  dest <- file.path(withr::local_tempdir(), "app.cnx")
  eng_app_dataset(src, dest)
  expect_false(dir.exists(paste0(dest, ".tiles")))
})

test_that("a local Zarr tile uses the same decoded samples as the route", {
  store <- file.path(withr::local_tempdir(), "store.zarr")
  data <- array(as.integer((seq_len(2 * 24 * 40) * 37) %% 3000), c(2L, 24L, 40L))
  write_test_zarr(store, data, version = 2L, codec = "zstd", levels = 2L)
  src <- vt_dataset(list(list(file = store, label = "z")))
  dest <- file.path(withr::local_tempdir(), "app.cnx")
  eng_app_dataset(src, dest)
  s <- vt_service(src)
  file <- file.path(paste0(dest, ".tiles"), s$sid, s$iid, "0-0-0", "0-0-1.bin")
  response <- vt_ok(vt_get(s, "l=0&x=0&y=0&c=1"))
  expect_identical(readBin(file, "raw", n = file.size(file)), response$content)
})
