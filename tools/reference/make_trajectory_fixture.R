#!/usr/bin/env Rscript
# S-08/S-09: none of the large sample `.crb` files holds a trajectory, so the
# trajectory reference is taken from the small test fixture
# tests/testthat/fixtures/anndata/small_trajectory.h5ad, converted by the OLD
# converter into a `.crb`.
#
# Usage (WSL, local file system: the converter needs to chmod its staging dir):
#   Rscript tools/reference/make_trajectory_fixture.R <repo root> <out dir>
# then run capture.R / capture_stats.R on <out dir>/cerebro_small_trajectory.crb.
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2L)
suppressMessages(pkgload::load_all(args[[1]], quiet = TRUE))
dir.create(args[[2]], recursive = TRUE, showWarnings = FALSE)
convertH5adToCerebro(
  file.path(args[[1]], "tests/testthat/fixtures/anndata/small_trajectory.h5ad"),
  result_dir = args[[2]],
  experiment_name = "fixture trajectory",
  organism = "Human",
  groups = c("cell_type", "donor"),
  expression_matrix_mode = "embedded",
  viewer_binary = "never",
  verbose = FALSE
)
