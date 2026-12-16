# B-05: adding data sets. A path becomes a data set at once; the queue reads it;
# a file the Builder does not read is refused with the reason.

add_skip <- function() {
  skip_if_not_installed("mirai")
  skip_if_not_installed("processx")
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("Seurat")
  skip_if_not_installed("SingleCellExperiment")
}

test_that("the format of a file is told from its first bytes", {
  skip_if_not_installed("qs2")
  dir <- withr::local_tempdir()
  rds <- file.path(dir, "a.rds")
  saveRDS(1:3, rds)
  qs <- file.path(dir, "a.qs2")
  qs2::qs_save(1:3, qs)
  expect_equal(bapp_sniff_format(rds), "seurat_rds")
  expect_equal(bapp_sniff_format(qs), "seurat_qs2")
  h5 <- test_path("fixtures", "anndata", "small_csr.h5ad")
  expect_equal(bapp_sniff_format(h5), "h5ad")
  expect_equal(
    bapp_sniff_format(test_path("fixtures", "anndata", "small_mudata.h5mu")),
    "h5mu"
  )
  expect_equal(
    bapp_sniff_format(test_path("fixtures", "anndata", "small_sd_visium.zarr")),
    "spatialdata"
  )
  # the content decides, not the name
  moved <- file.path(dir, "oops.rds")
  file.copy(qs, moved)
  expect_error(
    bapp_sniff_format(moved),
    "holds a qs2 file but is called .rds; rename it to .qs2",
    class = "bapp_refused"
  )
})

test_that("a file that is not a data set is refused and says why", {
  dir <- withr::local_tempdir()
  txt <- file.path(dir, "notes.txt")
  writeLines("hello", txt)
  expect_error(
    bapp_sniff_format(txt),
    "notes.txt is not in a format the Builder reads \\(.txt\\).*\\.h5ad",
    class = "bapp_refused"
  )
  # an HDF5 file of a kind that is not read
  loom <- file.path(dir, "x.loom")
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), loom)
  expect_error(
    bapp_sniff_format(loom),
    "HDF5 file the Builder cannot tell the kind of.*loom, h5Seurat and 10x",
    class = "bapp_refused"
  )
  folder <- file.path(dir, "stuff")
  dir.create(folder)
  expect_error(
    bapp_sniff_format(folder),
    "folder, and not a SpatialData store",
    class = "bapp_refused"
  )
  expect_error(
    bapp_sniff_format(file.path(dir, "gone.rds")),
    "does not exist",
    class = "bapp_refused"
  )
})

test_that("added files are in the recipe at once, named, numbered and refused as needed", {
  dir <- withr::local_tempdir()
  a <- file.path(dir, "a.rds")
  saveRDS(1:3, a)
  txt <- file.path(dir, "notes.txt")
  writeLines("hello", txt)
  ws <- bapp_workspace()
  done <- bapp_ws_add_paths(ws, c(a, txt, a))
  expect_equal(done$added, c("d01", "d02"))
  expect_length(done$refused, 1L)
  expect_match(done$refused, "notes.txt")
  # the same file twice gives two data sets, the second is numbered (BI-F14)
  names <- vapply(ws$recipe$datasets, function(d) d$name, "")
  expect_equal(names, c("a", "a (2)"))
  expect_equal(ws$version, 1L)
  src <- ws$recipe$datasets[[1L]]$source
  expect_equal(src$kind, "file")
  expect_equal(src$format, "seurat_rds")
  expect_equal(src$identity$bytes, file.size(a))
  # the next number is one past the highest, even after one is removed
  ws$recipe <- eng_recipe_edit(ws$recipe, c("datasets", "d01"), NULL)
  bapp_ws_add_paths(ws, a)
  expect_equal(
    vapply(ws$recipe$datasets, function(d) d$id, ""),
    c("d02", "d03")
  )
})

test_that("the action reports what was refused, whether or not something was added", {
  dir <- withr::local_tempdir()
  a <- file.path(dir, "a.rds")
  saveRDS(1:3, a)
  txt <- file.path(dir, "notes.txt")
  writeLines("hello", txt)
  ws <- bapp_workspace()
  options(cerebro.builder.read_roots = dir)
  withr::defer(options(cerebro.builder.read_roots = NULL))
  both <- bapp_action_add_sources(ws, list(paths = list(a, txt)), "p")
  expect_true(both$ok)
  expect_match(both$error, "notes.txt")
  none <- bapp_action_add_sources(ws, list(paths = list(txt)), "p")
  expect_false(none$ok)
  # a typed path outside the folders the Builder may read is refused
  outside <- bapp_action_add_sources(
    ws,
    list(paths = list(test_path("fixtures", "anndata", "small_csr.h5ad"))),
    "p"
  )
  expect_false(outside$ok)
  expect_match(outside$error, "outside the folders the Builder may read")
  expect_false(bapp_action_add_sources(ws, list(paths = list()), "p")$ok)
})

test_that("a package a format needs that is missing is a problem of the data set", {
  state <- bapp_source_state(
    list(
      kind = "file",
      path = test_path("fixtures", "anndata", "small_csr.h5ad"),
      format = "h5ad",
      identity = eng_identity(test_path(
        "fixtures",
        "anndata",
        "small_csr.h5ad"
      ))
    )
  )
  expect_true(state$state %in% c("ok", "missing_package"))
  mockery_free <- bapp_source_state(
    list(kind = "file", path = tempfile(), format = "h5ad", identity = list())
  )
  expect_equal(mockery_free$state, "missing")
})

test_that("several files are read at the same time, up to the number of workers, and the user can go on", {
  add_skip()
  ws <- bapp_test_ws(workers = 2L)
  h5 <- test_path("fixtures", "anndata", "small_csr.h5ad")
  dir <- withr::local_tempdir()
  files <- file.path(dir, c("one.h5ad", "two.h5ad", "three.h5ad"))
  file.copy(h5, files)
  bapp_ws_add_paths(ws, files)
  # the data sets are in the state before anything was read
  first <- bapp_ws_state(ws)
  expect_equal(
    vapply(first$datasets, function(d) d$name, ""),
    c("one", "two", "three")
  )
  expect_true(all(bapp_test_statuses(first) %in% c("queued", "probing")))
  seen <- new.env()
  seen$log <- list()
  edited <- FALSE
  state <- bapp_test_settle(
    ws,
    function(state) {
      # while the others are read, a data set can be renamed and another added
      if (!edited) {
        edited <<- TRUE
        reply <- bapp_ws_edit(
          ws,
          bapp_test_edit(c("datasets", "d03", "name"), "Third")
        )
        expect_true(reply$ok)
        added <- bapp_ws_add_paths(ws, h5)
        expect_equal(added$added, "d04")
      }
      all(bapp_test_statuses(state) %in% c("ready", "failed", "blocked")) &&
        length(state$datasets) == 4L
    },
    # Four sources and two workers need several waves of cold R starts.
    # This tests the concurrency limit and eventual completion.
    timeout = 600,
    seen = seen
  )
  expect_equal(unname(bapp_test_statuses(state)), rep("ready", 4L))
  running <- vapply(
    seen$log,
    function(x) sum(x$tasks$state == "running"),
    0L
  )
  # two at a time, never more than the workers
  expect_equal(max(running), 2L)
  expect_equal(
    vapply(state$datasets, function(d) d$name, ""),
    c("one", "two", "Third", "small_csr")
  )
  # what the cache made possible is in the recipe
  d <- ws$recipe$datasets[[1L]]
  expect_equal(d$expression$assay, "main")
  expect_false(is.null(d$meta$groups))
  expect_false(is.null(d$projections$default))
})

test_that("an .rds that holds a SingleCellExperiment gets its format written when it is read", {
  add_skip()
  ws <- bapp_test_ws(workers = 1L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_SCE.rds"))
  expect_equal(ws$recipe$datasets[[1L]]$source$format, "seurat_rds")
  state <- bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  expect_equal(bapp_test_statuses(state)[["d01"]], "ready")
  expect_equal(ws$recipe$datasets[[1L]]$source$format, "sce_rds")
})

test_that("a file that cannot be read says why and does not hold the others up", {
  add_skip()
  ws <- bapp_test_ws(workers = 2L)
  dir <- withr::local_tempdir()
  bad <- file.path(dir, "bad.rds")
  saveRDS(list(1, 2), bad)
  bapp_ws_add_paths(
    ws,
    c(bad, test_path("fixtures", "anndata", "small_csr.h5ad"))
  )
  state <- bapp_test_settle(ws, function(state) {
    all(bapp_test_statuses(state) %in% c("ready", "failed", "blocked"))
  })
  expect_equal(unname(bapp_test_statuses(state)), c("failed", "ready"))
  expect_match(state$datasets[[1L]]$detail, ".+")
})

test_that("typed additions are visible together before the next queue tick", {
  add_skip()
  ws <- bapp_test_ws(workers = 1L)
  dir <- withr::local_tempdir()
  withr::local_options(cerebro.builder.read_roots = dir)
  files <- file.path(dir, c("one.h5ad", "two.h5ad"))
  expect_true(all(vapply(files, function(f) file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), f), TRUE)))
  ws$ticking <- TRUE
  bapp_ws_jobs(ws)
  for (file in files) {
    expect_true(bapp_action_add_sources(ws, list(paths = list(file)), "p")$ok)
  }
  expect_true(ws$refresh_pending)
  expect_equal(unname(bapp_test_statuses(bapp_ws_state(ws))), c("queued", "queued"))
  bapp_ws_tick(ws)
  expect_false(ws$refresh_pending)
  expect_true(all(c("d01/probe", "d02/probe") %in% names(ws$plan$nodes)))
})
