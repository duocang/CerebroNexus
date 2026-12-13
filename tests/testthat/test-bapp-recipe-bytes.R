# Gate B, condition 4 (spec 13, 6.14): the recipe the Builder keeps (the text of
# `recipe.json`, which is also `bld_state.recipe`), given to `buildCerebro()`
# on a cache of its own, makes the same app the Builder's Build button made:
# the same files, and the same bytes in each of them.
#
# One thing differs and is allowed to: `build.json` says when and with what the
# data set was written (`created`, the time of the write). It is compared field
# by field; every other field must be equal. Nothing else is left out of the
# comparison, and nothing is compared by size or by the manifest's hashes alone:
# every byte of every file is read and compared.

recipe_bytes_skip <- function() {
  skip_if_not_installed("mirai")
  skip_if_not_installed("processx")
  skip_if_not_installed("Seurat")
  skip_if_not_installed("rhdf5")
}

# A stand-in for the app the Builder starts after a build.
recipe_bytes_launcher <- function(dir, port, log) {
  processx::process$new(
    file.path(R.home("bin"), "Rscript"),
    c(
      "-e",
      sprintf(
        "s <- httpuv::startServer('127.0.0.1', %dL, list(call = function(req) list(status = 200L, headers = list(`Content-Type` = 'text/plain'), body = 'ok'))); repeat httpuv::service(50)",
        port
      )
    ),
    stdout = log,
    stderr = "2>&1",
    cleanup = TRUE,
    windows_hide_window = TRUE
  )
}

# Every file and directory under `dir`, relative, sorted bytewise.
recipe_bytes_entries <- function(dir) {
  sort(
    list.files(
      dir,
      recursive = TRUE,
      all.files = TRUE,
      include.dirs = TRUE,
      no.. = TRUE
    ),
    method = "radix"
  )
}

# The first byte at which two files differ (`NA` when they are the same), and
# whether they are the same size.
recipe_bytes_diff <- function(a, b) {
  x <- readBin(a, "raw", file.size(a))
  y <- readBin(b, "raw", file.size(b))
  if (length(x) != length(y)) {
    return(sprintf("sizes differ: %d and %d bytes", length(x), length(y)))
  }
  at <- which(x != y)
  if (length(at)) {
    return(sprintf("first difference at byte %d", at[[1L]]))
  }
  NA_character_
}

# Compare two published apps; returns the list of what is not the same, empty
# when they are the same except for `build.json`'s `created` fields.
recipe_bytes_compare <- function(one, two) {
  problems <- character()
  a <- recipe_bytes_entries(one)
  b <- recipe_bytes_entries(two)
  if (!identical(a, b)) {
    problems <- c(
      problems,
      sprintf(
        "only in the Builder's: %s",
        paste(setdiff(a, b), collapse = ", ")
      ),
      sprintf(
        "only in buildCerebro()'s: %s",
        paste(setdiff(b, a), collapse = ", ")
      )
    )
  }
  both <- intersect(a, b)
  files <- both[!dir.exists(file.path(one, both))]
  for (f in files) {
    if (basename(f) == "build.json") {
      next
    }
    why <- recipe_bytes_diff(file.path(one, f), file.path(two, f))
    if (!is.na(why)) {
      problems <- c(problems, sprintf("%s: %s", f, why))
    }
  }
  # build.json: the fields that are the same must be the same; `created` is
  # the time of the write
  for (f in files[basename(files) == "build.json"]) {
    x <- jsonlite::fromJSON(file.path(one, f), simplifyVector = FALSE)
    y <- jsonlite::fromJSON(file.path(two, f), simplifyVector = FALSE)
    x$created <- NULL
    y$created <- NULL
    if (!identical(x, y)) {
      problems <- c(
        problems,
        sprintf("%s: fields other than `created` differ", f)
      )
    }
  }
  problems
}

test_that("the comparison finds a changed byte, a missing file and a changed field", {
  one <- withr::local_tempdir()
  two <- withr::local_tempdir()
  for (d in c(one, two)) {
    writeBin(as.raw(1:10), file.path(d, "a.bin"))
    writeLines('{"created": "x", "tool": "t"}', file.path(d, "build.json"))
  }
  expect_length(recipe_bytes_compare(one, two), 0L)
  # `created` alone is allowed to differ
  writeLines('{"created": "y", "tool": "t"}', file.path(two, "build.json"))
  expect_length(recipe_bytes_compare(one, two), 0L)
  # any other field is not
  writeLines('{"created": "x", "tool": "u"}', file.path(two, "build.json"))
  expect_match(recipe_bytes_compare(one, two), "other than `created`")
  writeLines('{"created": "x", "tool": "t"}', file.path(two, "build.json"))
  # one byte
  writeBin(as.raw(c(1:9, 11L)), file.path(two, "a.bin"))
  expect_match(recipe_bytes_compare(one, two), "first difference at byte 10")
  # a file more
  writeBin(as.raw(1:10), file.path(two, "a.bin"))
  writeBin(as.raw(1L), file.path(two, "b.bin"))
  expect_match(recipe_bytes_compare(one, two)[[1L]], "only in the Builder's")
})

test_that("the recipe the Builder keeps, given to buildCerebro(), makes the same app byte for byte", {
  recipe_bytes_skip()
  out <- withr::local_tempdir()
  withr::local_options(
    cerebro.builder.picker = function(kind) list(paths = out),
    cerebro.builder.launcher = recipe_bytes_launcher
  )
  ws <- bapp_test_ws(workers = 2L)
  # two data sets of two kinds, every setting the default
  bapp_ws_add_paths(
    ws,
    c(
      bapp_test_example("pbmc_seurat.rds"),
      test_path("fixtures", "anndata", "small_csr.h5ad")
    )
  )
  bapp_test_settle(
    ws,
    function(state) {
      all(bapp_test_statuses(state) %in% c("ready", "failed"))
    },
    timeout = 300
  )
  expect_true(all(bapp_test_statuses(bapp_ws_state(ws)) == "ready"))
  # the Build button: asks for the folder (the stand-in answers `out`), builds
  expect_true(bapp_action_build(ws, list(), "page1")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 300
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  built <- state$build$result$path
  expect_true(file.exists(file.path(built, "config.json")))
  # the statistics of the default groups were counted in the pass that wrote
  # the blocks: no step read the blocks again for them (GB-04)
  tasks <- eng_jobs_status(ws$jobs)
  expect_true("expression" %in% tasks$step)
  expect_false(any(startsWith(tasks$step, "groupstats")))

  # what the Builder keeps: the text of `recipe.json`, exactly as it would be
  # written (it is the text `bld_state.recipe` carries)
  json <- bapp_ws_state(ws)$recipe
  expect_type(json, "character")
  recipe_file <- file.path(withr::local_tempdir(), "recipe.json")
  writeBin(charToRaw(json), recipe_file)
  expect_identical(
    readBin(recipe_file, "raw", file.size(recipe_file)),
    charToRaw(eng_recipe_json(ws$recipe))
  )

  # move the Builder's app aside, so that the same recipe, unchanged, builds
  # into the same place; a cache of its own, so that no step is taken from the
  # Builder's work
  kept <- withr::local_tempdir()
  expect_true(file.rename(built, file.path(kept, "app")))
  cache <- withr::local_tempdir()
  headless <- buildCerebro(recipe_file, cache = cache, progress = FALSE)
  expect_equal(
    normalizePath(headless$app, winslash = "/"),
    normalizePath(built, winslash = "/")
  )
  expect_length(headless$datasets, 2L)
  # nothing came from the Builder's cache: every step ran
  expect_false(any(unlist(lapply(headless$datasets, function(d) {
    d$steps$reused
  }))))

  expect_equal(
    recipe_bytes_compare(file.path(kept, "app"), headless$app),
    character()
  )
  # the same fingerprints, which is what the manifests' hashes add up to
  expect_equal(
    vapply(headless$datasets, function(d) d$fingerprint, ""),
    vapply(
      jsonlite::fromJSON(
        file.path(kept, "app", "config.json"),
        simplifyVector = FALSE
      )$datasets,
      function(d) d$fingerprint,
      ""
    )
  )
})
