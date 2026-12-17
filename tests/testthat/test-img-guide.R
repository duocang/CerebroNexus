test_that("VIV-515: a conversion hint includes executable examples from the guide", {
  guide <- test_path("..", "..", "vignettes", "articles", "spatial_analysis.Rmd")
  skip_if_not(file.exists(guide), "The article is checked in the source checkout")
  lines <- readLines(guide, warn = FALSE)
  blocks <- cumsum(startsWith(lines, "```"))
  lines <- lines[blocks %% 2L == 1L]
  commands <- grep("^(bioformats2raw|raw2ometiff|vips tiffsave) ", lines, value = TRUE)
  expect_length(commands, 3L)
  for (command in commands) expect_true(grepl(command, IMG_CONVERT_HINT, fixed = TRUE))
})

test_that("VIV-516: format fixtures are distinguished from instrument files", {
  guide <- test_path("..", "..", "vignettes", "articles", "spatial_analysis.Rmd")
  skip_if_not(file.exists(guide), "The article is checked in the source checkout")
  lines <- readLines(guide, warn = FALSE)
  for (name in c("IMC", "COMET and Orion", "Stereo-seq")) {
    expect_true(any(startsWith(lines, paste0("| ", name, " | Format only |"))))
  }
  for (name in c("Xenium V1", "Xenium Prime 5K", "CosMx", "MERSCOPE", "Xenium 2.0", "Visium HD", "Akoya", "MIBI-TOF")) {
    expect_true(any(startsWith(lines, paste0("| ", name, " | Original file"))))
  }
})
