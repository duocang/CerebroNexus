test_that("large demos are opt-in and require a verified source", {
  withr::local_options(list(CerebroNexus.large_demos = list()))
  expect_length(intersect(names(.demo_datasets), cnx_demo_large_names), 0L)
  for (name in cnx_demo_large_names) {
    expect_error(downloadDemoData(name), "Configure the URL")
  }
  entry <- list(url = "http://example.invalid/a", size = 1, md5 = strrep("0", 32))
  withr::local_options(list(CerebroNexus.large_demos = list(xenium = entry)))
  expect_error(downloadDemoData("xenium"), "Configure the URL")
  entry$url <- "https://example.invalid/a"
  entry$size <- NA_real_
  withr::local_options(list(CerebroNexus.large_demos = list(xenium = entry)))
  expect_error(downloadDemoData("xenium"), "Configure the URL")
})

test_that("a malformed catalog fails before starting a download", {
  entry <- list(url = "https://example.invalid/a", size = 1, md5 = strrep("0", 32))
  for (catalog in list(
    "unexpected",
    list(xenium = entry, xenium = entry),
    list(xenium = setNames(entry, c("url_extra", "size", "md5"))),
    list(xenium = c(entry, list(size = 2))),
    list(xenium = modifyList(entry, list(size = 0.5))),
    list(xenium = modifyList(entry, list(url = "https:// /a")))
  )) {
    withr::local_options(list(CerebroNexus.large_demos = catalog))
    expect_error(downloadDemoData("xenium"), "Configure the URL")
  }
})
