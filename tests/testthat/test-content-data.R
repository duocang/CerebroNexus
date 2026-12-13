# FP-09: the specialist-content acceptance data sets (immune repertoire, HLA,
# Trekker, extra material, pictures on spatial sections). Each one is an
# official object (Seurat) plus the files the Builder is given on the side,
# exported through the engine to <cnx-content>/<name>.cnx, and checked against
# the numbers the OLD implementation gives for the same content
# (tests/reference/content/<name>.json). docs/rebuild/datasets.md says where
# each comes from. The tests skip where the exported data sets are not on the
# machine; CNX_CONTENT_DATA names their folder.

content_names <- c(
  "complete-viewer",
  "pbmc-tcr-bcr",
  "hla-dextramer",
  "trekker-demo",
  "trekker-4-tissues",
  "visium-breast-crop",
  "xenium-mouse-brain"
)

content_root <- function() test_path("..", "..")

test_that("each content data set has a reference with the old numbers", {
  for (name in content_names) {
    ref <- content_ref_read(content_root(), name)
    expect_identical(ref$dataset, name)
    expect_gt(ref$n_cells, 0L)
    expect_true(is.character(ref$source) && nzchar(ref$source), info = name)
    # the S-08 part is what ref_expect_cnx() takes
    expect_true(
      all(c("meta", "projections", "expression") %in% names(ref)),
      info = name
    )
  }
  # the five kinds of content each have a data set whose reference counts them
  have <- function(key) {
    any(vapply(
      content_names,
      function(n) !is.null(content_ref_read(content_root(), n)$content[[key]]),
      NA
    ))
  }
  for (key in c(
    "immune",
    "hla",
    "trekker",
    "extra",
    "pictures",
    "attachments"
  )) {
    expect_true(have(key), info = key)
  }
})

for (name in content_names) {
  local({
    name <- name
    test_that(
      paste("the exported", name, "agrees with the old implementation"),
      {
        path <- content_cnx_path(name)
        content_expect(path, content_ref_read(content_root(), name))
      }
    )
  })
}

# The inputs are not in the repository either; this builds the two smallest
# data sets that carry immune, HLA and Trekker content from them again, so a
# change of the engine shows here and not only in the exported files.
test_that("data sets built again from their inputs agree with the references", {
  specs_file <- file.path(
    content_root(),
    "tools",
    "reference",
    "content_specs.R"
  )
  skip_if_not(
    file.exists(specs_file),
    "tools/ is not part of the installed package"
  )
  inputs <- content_inputs_dir()
  skip_if(is.na(inputs), "the content inputs are not on this machine")
  skip_if_not_installed("Seurat")
  source(specs_file, local = TRUE)
  specs <- content_specs(inputs)
  for (name in c("hla-dextramer", "trekker-demo")) {
    out <- withr::local_tempdir()
    content_build(name, specs, inputs, out)
    path <- file.path(out, paste0(name, ".cnx"))
    expect_true(dir.exists(path), info = name)
    expect_no_error(validateCerebro(path, "full"))
    content_expect(
      path,
      content_ref_read(content_root(), name)
    )
  }
})
