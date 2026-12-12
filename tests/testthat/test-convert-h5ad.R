# convertH5adToCerebro() as an entry of the engine (spec 6.2, X-05).

ch_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

ch_fixture <- function(name) test_path("fixtures", "anndata", name)

test_that("a small h5ad file becomes a data set, with what the file brings", {
  ch_skip()
  out <- withr::local_tempdir()
  path <- convertH5adToCerebro(
    ch_fixture("small_trajectory.h5ad"),
    file = file.path(out, "traj.cnx"),
    verbose = FALSE
  )
  expect_identical(
    normalizePath(path, winslash = "/"),
    normalizePath(file.path(out, "traj.cnx"), winslash = "/")
  )
  expect_true(validateCerebro(path, "full")$ok)
  ds <- cnx_open_dataset(path)
  expect_identical(
    ds$manifest$dataset$name,
    "small_trajectory"
  )
  expect_length(ds$manifest$trajectories, 6L)
})

test_that("it is the data set the engine builds from the same recipe", {
  ch_skip()
  out <- withr::local_tempdir()
  made <- convertH5adToCerebro(
    ch_fixture("small_csr.h5ad"),
    file = file.path(out, "a.cnx"),
    experiment_name = "same",
    verbose = FALSE
  )
  built <- buildCerebro(
    bld_recipe(
      ch_fixture("small_csr.h5ad"),
      file.path(out, "b"),
      format = "h5ad"
    ),
    progress = FALSE
  )
  a <- cnx_open_dataset(made)
  b <- cnx_open_dataset(built$datasets[[1L]]$path)
  expect_identical(a$cell_names(), b$cell_names())
  expect_identical(a$gene_names(), b$gene_names())
  expect_identical(a$meta_names(), b$meta_names())
  expect_equal(
    as.numeric(a$expression(a$gene_names()[1:3], form = "dense")),
    as.numeric(b$expression(b$gene_names()[1:3], form = "dense"))
  )
})

test_that("the choices of the call reach the data set", {
  ch_skip()
  out <- withr::local_tempdir()
  src <- eng_source(ch_fixture("small_csr.h5ad"))
  columns <- names(src$meta())
  path <- convertH5adToCerebro(
    ch_fixture("small_csr.h5ad"),
    file = file.path(out, "choices.cnx"),
    experiment_name = "Choices",
    organism = "Mouse",
    groups = columns[[1L]],
    add_all_meta_data = FALSE,
    verbose = FALSE
  )
  m <- cnx_read_json(file.path(path, "manifest.json"))
  expect_identical(m$dataset$name, "Choices")
  expect_identical(m$dataset$organism, "mm")
  expect_identical(unlist(m$groups$columns), columns[[1L]])
})

test_that("bad calls are refused before anything is read", {
  ch_skip()
  out <- withr::local_tempdir()
  expect_error(
    convertH5adToCerebro(file.path(out, "none.h5ad"), file.path(out, "x.cnx")),
    class = "eng_bad_args"
  )
  expect_error(
    convertH5adToCerebro(ch_fixture("small_csr.h5ad"), file.path(out, "x.crb")),
    class = "eng_bad_args"
  )
  expect_error(
    convertH5adToCerebro(
      ch_fixture("small_csr.h5ad"),
      file.path(out, "x.cnx"),
      groups = "no_such_column"
    ),
    class = "eng_bad_args"
  )
  expect_false(dir.exists(file.path(out, "x.cnx")))
})

test_that("a Visium h5ad file keeps its sections and pictures", {
  ch_skip()
  out <- withr::local_tempdir()
  path <- convertH5adToCerebro(
    ch_fixture("small_visium.h5ad"),
    file = file.path(out, "visium.cnx"),
    verbose = FALSE
  )
  ds <- cnx_open_dataset(path)
  expect_gt(length(ds$section_names()), 0L)
  n_pictures <- sum(vapply(
    ds$section_names(),
    function(s) length(ds$section(s)$entry$images),
    1L
  ))
  expect_gt(n_pictures, 0L)
  expect_true(validateCerebro(path, "full")$ok)
})

test_that("a sample data set converts to what the numeric reference says", {
  ch_skip()
  file <- ref_sample_file("visium-dlpfc/builder/dlpfc_anndata.h5ad")
  ref <- ref_read("visium-dlpfc")
  out <- withr::local_tempdir()
  path <- convertH5adToCerebro(
    file,
    file = file.path(out, "dlpfc.cnx"),
    spatial_split_by = "library_id",
    verbose = FALSE
  )
  ref_expect_cnx(path, ref)
  expect_length(cnx_open_dataset(path)$section_names(), 12L)
})
