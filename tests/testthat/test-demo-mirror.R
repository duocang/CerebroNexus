test_that("a damaged installed archive is never overwritten", {
  cache <- withr::local_tempdir()
  withr::local_envvar(R_USER_CACHE_DIR = cache)
  mirror <- withr::local_tempdir()
  fake <- withr::local_tempfile()
  writeLines("damaged", fake)
  path <- "extdata/examples/cnx/test.cnx.tar"
  source <- file.path(mirror, "master", "inst", path)
  dir.create(dirname(source), recursive = TRUE)
  writeLines("correct", source)
  local_mocked_bindings(
    .demoDataPath = function(path) fake,
    .demo_data_url_base = paste0("file:///", sub("^/", "", normalizePath(mirror, winslash = "/")), "/"),
    .demo_data_files = data.frame(path = path, size = file.size(source), md5 = unname(tools::md5sum(source)))
  )
  withr::local_options(CerebroNexus.demo_mirror = NULL)
  local <- .demoDataFetch(path, quiet = TRUE, refs = "master")
  expect_equal(readLines(local), "correct")
  expect_equal(readLines(fake), "damaged")
  expect_true(startsWith(local, .demoDataCacheRoot()))
  expect_silent(expect_identical(.demoDataFetch(path, refs = "missing"), local))
})

test_that("an invalid mirror is rejected before any transfer", {
  path <- .demo_datasets[[1L]]
  for (url in list(NA_character_, "", "http://example.org", "https://a@b", "https://a?b", "http://127.0.0.1.example.org")) {
    withr::local_options(CerebroNexus.demo_mirror = url)
    expect_error(.demoDataFetch(path), "Invalid CerebroNexus.demo_mirror")
  }
})
