# Builds the data sets the specialist pages are checked against from the committed AnnData fixtures, with the
# engine (not with a private writer), so the files are what a user's build gives.
#   Rscript tests/specialist-fixtures/make-fixtures.R <checkout> <output dir>
# `fixture-trajectory.cnx` is small_trajectory.cnx under the name the tests use.
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2L)
root <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
out <- args[[2L]]
suppressMessages(pkgload::load_all(root, quiet = TRUE))
source(file.path(root, "tests", "testthat", "helper-eng-build.R"))
unlink(out, recursive = TRUE)
dir.create(out, recursive = TRUE)
built <- buildCerebro(
  bld_recipe(
    file.path(root, "tests", "testthat", "fixtures", "anndata", "small_trajectory.h5ad"),
    out,
    format = "h5ad"
  ),
  progress = FALSE
)
from <- built$datasets[[1L]]$path
file.rename(from, file.path(out, "fixture-trajectory.cnx"))
cat(file.path(out, "fixture-trajectory.cnx"), "\n")
