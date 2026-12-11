test_that("reads source", {
  x <- readLines("R/eng_bad.R")
  expect_true(any(grepl("epoch", x)))
})
