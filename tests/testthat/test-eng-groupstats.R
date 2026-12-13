anndata <- function(name) {
  testthat::test_path("fixtures", "anndata", name)
}

skip_if_no_h5ad <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

# A copy of the h5ad fixture the test may delete, and a recipe for it.
copied_source <- function(env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(anndata("small_csr.h5ad"), f)
  f
}

recipe_for <- function(file, groups = NULL) {
  source <- list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  )
  recipe <- eng_recipe_single(source)
  if (!is.null(groups)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", "meta", "groups"),
      as.list(groups)
    )
  }
  recipe
}

group_columns <- function(file) {
  meta <- eng_source(file)$meta()
  names(meta)[vapply(meta, function(v) is.factor(v) || is.character(v), NA)]
}

stat_bytes <- function(dir) {
  files <- sort(
    list.files(file.path(dir, "groupstats"), recursive = TRUE),
    method = "radix"
  )
  stats::setNames(
    unname(tools::md5sum(file.path(dir, "groupstats", files))),
    files
  )
}

test_that("statistics added later are the bytes the expression pass would have written", {
  skip_if_no_h5ad()
  file <- copied_source()
  columns <- group_columns(file)
  column <- columns[[1]]
  cache <- withr::local_tempdir()

  # the statistics computed in the same pass as the blocks
  with_group <- eng_plan(
    recipe_for(file),
    inputs = list(
      d01 = list(expression = stats::setNames(list("hash"), column))
    )
  )
  eng_run(with_group, cache, targets = c("d01/ingest", "d01/expression"))
  made <- file.path(cache, "res", with_group$nodes[["d01/expression"]]$key)
  ingest <- file.path(
    cache,
    "res",
    with_group$nodes[["d01/ingest"]]$key,
    "fragment"
  )
  together <- withr::local_tempdir()
  cnxAssemble(
    file.path(together, "a.cnx"),
    list(ingest, file.path(made, "fragment")),
    dataset = list(name = "a")
  )

  # the same blocks written without it, and the statistics added afterwards
  cache2 <- withr::local_tempdir()
  plan <- eng_plan(
    recipe_for(file),
    inputs = list(
      d01 = stats::setNames(list("hash"), paste0("groupstats:", column))
    )
  )
  id <- paste0("d01/groupstats:", column)
  results <- eng_run(plan, cache2, targets = c("d01/ingest", "d01/expression"))
  # the source is gone: the statistics come from the staged data
  unlink(file)
  results <- c(results, eng_run(plan, cache2, targets = id))
  expect_false(is.null(results[[paste0("d01/groupstats:", column)]]))
  later <- file.path(
    results[[paste0("d01/groupstats:", column)]]$dir,
    "fragment"
  )
  apart <- withr::local_tempdir()
  cnxAssemble(
    file.path(apart, "b.cnx"),
    list(
      file.path(results[["d01/ingest"]]$dir, "fragment"),
      file.path(results[["d01/expression"]]$dir, "fragment"),
      later
    ),
    dataset = list(name = "b")
  )
  expect_length(
    cnx_read_json(file.path(apart, "b.cnx", "manifest.json"))$expression[[
      1
    ]]$groupstats,
    1L
  )
  expect_identical(
    stat_bytes(file.path(apart, "b.cnx")),
    stat_bytes(file.path(together, "a.cnx"))
  )
  expect_true(validateCerebro(file.path(apart, "b.cnx"), "full")$ok)
})

test_that("several columns added later each get their step and all reach the data set", {
  skip_if_no_h5ad()
  file <- copied_source()
  columns <- group_columns(file)
  skip_if(length(columns) < 2L)
  inputs <- list(
    d01 = stats::setNames(
      as.list(c("h1", "h2")),
      paste0("groupstats:", columns[1:2])
    )
  )
  plan <- eng_plan(recipe_for(file), inputs = inputs)
  ids <- paste0("d01/groupstats:", columns[1:2])
  expect_true(all(ids %in% names(plan$nodes)))
  results <- eng_run(plan, withr::local_tempdir(), targets = ids)
  out <- withr::local_tempdir()
  cnxAssemble(
    file.path(out, "x.cnx"),
    c(
      list(
        file.path(results[["d01/ingest"]]$dir, "fragment"),
        file.path(results[["d01/expression"]]$dir, "fragment")
      ),
      lapply(ids, function(id) file.path(results[[id]]$dir, "fragment"))
    ),
    dataset = list(name = "x")
  )
  m <- cnx_read_json(file.path(out, "x.cnx", "manifest.json"))
  expect_length(m$expression, 1L)
  expect_length(m$expression[[1]]$groupstats, 2L)
  ds <- cnx_open_dataset(file.path(out, "x.cnx"))
  for (column in columns[1:2]) {
    expect_identical(
      ncol(ds$group_stats(column, "mean")),
      nlevels(ds$meta(column))
    )
  }
  expect_true(validateCerebro(file.path(out, "x.cnx"), "full")$ok)
})

test_that("the statistics are listed in the same order whether the expression pass or a later step made them", {
  skip_if_no_h5ad()
  file <- copied_source()
  columns <- group_columns(file)
  skip_if(length(columns) < 2L)
  columns <- columns[1:2]
  manifest_bytes <- function(dir) {
    readBin(
      file.path(dir, "x.cnx", "manifest.json"),
      "raw",
      file.size(file.path(dir, "x.cnx", "manifest.json"))
    )
  }
  # both columns counted in the pass over the blocks, in the order of the
  # recipe: the second column first
  together <- eng_plan(
    recipe_for(file),
    inputs = list(
      d01 = list(
        expression = stats::setNames(list("h2", "h1"), rev(columns))
      )
    )
  )
  one <- eng_run(
    together,
    withr::local_tempdir(),
    targets = c("d01/ingest", "d01/expression")
  )
  out_one <- withr::local_tempdir()
  cnxAssemble(
    file.path(out_one, "x.cnx"),
    lapply(one[c("d01/ingest", "d01/expression")], function(r) {
      file.path(r$dir, "fragment")
    }),
    dataset = list(name = "x")
  )
  # no column counted in the pass; one step for each column, the second
  # column's fragment first
  apart <- eng_plan(
    recipe_for(file),
    inputs = list(
      d01 = stats::setNames(
        as.list(c("h1", "h2")),
        paste0("groupstats:", columns)
      )
    )
  )
  ids <- paste0("d01/groupstats:", rev(columns))
  two <- eng_run(apart, withr::local_tempdir(), targets = ids)
  out_two <- withr::local_tempdir()
  cnxAssemble(
    file.path(out_two, "x.cnx"),
    c(
      lapply(two[c("d01/ingest", "d01/expression")], function(r) {
        file.path(r$dir, "fragment")
      }),
      lapply(ids, function(id) file.path(two[[id]]$dir, "fragment"))
    ),
    dataset = list(name = "x")
  )
  ids_of <- function(dir) {
    vapply(
      cnx_read_json(file.path(dir, "x.cnx", "manifest.json"))$expression[[
        1
      ]]$groupstats,
      function(g) g$id,
      ""
    )
  }
  expect_length(ids_of(out_one), 2L)
  expect_identical(ids_of(out_one), sort(ids_of(out_one), method = "radix"))
  expect_identical(ids_of(out_two), ids_of(out_one))
  expect_identical(manifest_bytes(out_two), manifest_bytes(out_one))
})

test_that("a column that is numeric is refused with its name", {
  skip_if_no_h5ad()
  file <- copied_source()
  numeric <- names(eng_source(file)$meta())[
    vapply(eng_source(file)$meta(), is.numeric, NA)
  ][[1]]
  plan <- eng_plan(
    recipe_for(file),
    inputs = list(
      d01 = stats::setNames(list("h"), paste0("groupstats:", numeric))
    )
  )
  err <- expect_error(
    eng_run(
      plan,
      withr::local_tempdir(),
      targets = paste0("d01/groupstats:", numeric)
    ),
    class = "eng_step_failed"
  )
  expect_match(conditionMessage(err), numeric, fixed = TRUE)
})

test_that("statistics for a feature space no fragment has are not assembled", {
  dir <- withr::local_tempdir()
  stats <- file.path(dir, "stats")
  w <- cnxWriter(stats, c("a", "b", "c"), fragment = TRUE)
  w$add_meta("g", c("x", "y", "x"), group = TRUE)
  w$add_group_stats("RNA", "g", matrix(1, 4, 2), matrix(1, 4, 2))
  w$finalize()
  cells <- file.path(dir, "cells")
  v <- cnxWriter(cells, c("a", "b", "c"), fragment = TRUE)
  v$add_meta("g", c("x", "y", "x"), group = TRUE)
  v$finalize()
  expect_error(
    cnxAssemble(
      file.path(dir, "x.cnx"),
      list(cells, stats),
      dataset = list(name = "x")
    ),
    class = "cnx_inconsistent"
  )
})

test_that("the writer takes statistics only for a grouping column and only in a fragment", {
  dir <- withr::local_tempdir()
  w <- cnxWriter(file.path(dir, "s"), c("a", "b", "c"), fragment = TRUE)
  w$add_meta("g", c("x", "y", "x"), group = TRUE)
  w$add_meta("plain", c("x", "y", "x"))
  expect_error(
    w$add_group_stats("RNA", "plain", matrix(1, 4, 2), matrix(1, 4, 2)),
    class = "cnx_bad_expression"
  )
  w2 <- cnxWriter(file.path(dir, "s2"), c("a", "b", "c"), fragment = TRUE)
  w2$add_meta("g", c("x", "y", "x"), group = TRUE)
  expect_error(
    w2$add_group_stats("RNA", "g", matrix(1, 4, 3), matrix(1, 4, 3)),
    class = "cnx_bad_expression"
  )
  w3 <- cnxWriter(file.path(dir, "s3.cnx"), c("a", "b", "c"))
  w3$add_meta("g", c("x", "y", "x"), group = TRUE)
  expect_error(
    w3$add_group_stats("RNA", "g", matrix(1, 4, 2), matrix(1, 4, 2)),
    class = "cnx_bad_expression"
  )
})
