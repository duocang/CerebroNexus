# What a step is expected to need (spec 6.9.2).

budget_task <- function(step, format, bytes, probe = NULL, cache, ...) {
  id <- list(bytes = bytes, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a", format = format, identity = id)
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  key <- NA_character_
  if (!is.null(probe)) {
    key <- paste0("p", length(list.files(file.path(cache, "res"))))
    dir <- eng_result_dir(cache, key)
    dir.create(dir, recursive = TRUE)
    writeLines(cnx_to_json(probe), file.path(dir, "probe.json"))
    writeLines("{}", file.path(dir, "step.json"))
  }
  list(step = step, dataset = "d01", recipe = recipe, probe = key)
}

budget_probe <- function(cells, stored) {
  list(
    format = "h5ad",
    n_cells = cells,
    layers = list(
      default_assay = "main",
      assays = list(
        main = list(
          layers = list("X", "counts"),
          logical = list("X", "counts"),
          features = 10L,
          stored = stored
        )
      )
    )
  )
}

test_that("only the steps that hold a source are counted", {
  cache <- withr::local_tempdir()
  for (step in c("probe", "groupstats:x", "analysis:markers", "assemble")) {
    task <- budget_task(step, "h5ad", 1e9, cache = cache)
    expect_identical(eng_memory_estimate(task, cache), 0)
  }
})

test_that("a source read as one object is counted by its size", {
  cache <- withr::local_tempdir()
  gb <- 2^30
  ingest <- budget_task("ingest", "seurat_rds", gb, cache = cache)
  expect_equal(
    eng_memory_estimate(ingest, cache),
    ENG_MEMORY$base + ENG_MEMORY$ingest_object * gb
  )
  expr <- budget_task("expression", "seurat_rds", gb, cache = cache)
  expect_equal(
    eng_memory_estimate(expr, cache),
    ENG_MEMORY$base + ENG_MEMORY$expression_object * gb
  )
})

test_that("an h5ad file is counted by the values its matrix keeps and its cells", {
  cache <- withr::local_tempdir()
  gb <- 2^30
  ingest <- budget_task("ingest", "h5ad", gb, cache = cache)
  expect_equal(
    eng_memory_estimate(ingest, cache),
    ENG_MEMORY$base + ENG_MEMORY$ingest_h5ad * gb
  )
  probe <- budget_probe(1000, list(X = 5e6, counts = 2e6))
  small <- budget_task("expression", "h5ad", gb, probe, cache)
  expect_equal(
    eng_memory_estimate(small, cache),
    ENG_MEMORY$base +
      5e6 * ENG_MEMORY$expression_h5ad_value +
      1000 * ENG_MEMORY$expression_h5ad_cell
  )
  # the layer the recipe names
  other <- budget_task(
    "expression",
    "h5ad",
    gb,
    probe,
    cache,
    expression.layer = "counts"
  )
  expect_equal(
    eng_memory_estimate(other, cache),
    ENG_MEMORY$base +
      2e6 * ENG_MEMORY$expression_h5ad_value +
      1000 * ENG_MEMORY$expression_h5ad_cell
  )
})

test_that("a matrix too big for memory is counted as read in blocks", {
  cache <- withr::local_tempdir()
  probe <- budget_probe(2e6, list(X = 2.6e9, counts = 1))
  big <- budget_task("expression", "h5ad", 2^30, probe, cache)
  expect_equal(
    eng_memory_estimate(big, cache),
    ENG_MEMORY$expression_stream + 2e6 * ENG_MEMORY$expression_stream_cell
  )
  # twice the values, the same: it does not grow with them
  bigger <- budget_probe(2e6, list(X = 5.2e9, counts = 1))
  expect_equal(
    eng_memory_estimate(
      budget_task("expression", "h5ad", 2^30, bigger, cache),
      cache
    ),
    eng_memory_estimate(big, cache)
  )
})

test_that("without a probe result an h5ad file is counted by its size and nothing else", {
  cache <- withr::local_tempdir()
  task <- budget_task("expression", "h5ad", 2^30, cache = cache)
  expect_equal(eng_memory_estimate(task, cache), ENG_MEMORY$base)
})
