test_that("large demos are opt-in and require a verified source", {
  withr::local_options(list(CerebroNexus.large_demos = list()))
  expect_length(intersect(names(.demo_datasets), .demoLargeNames), 0L)
  for (name in .demoLargeNames) {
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
