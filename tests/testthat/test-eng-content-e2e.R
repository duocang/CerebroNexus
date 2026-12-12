# X-04: the special content of a built data set against the numeric reference:
# trajectories (the trajectory fixture) and the immune repertoire (the T-cell
# sample). What the reference has no sample for (HLA, Trekker, extra tables
# and pictures) is checked on the fixtures by test-eng-attach.R and
# test-eng-ingest.R; the sample data have none of it (spec 11).

# A column the file keeps as 32-bit floats against the reference's sums: they
# agree to about 1e-5 of the scale of the column.
e2e_expect_f32_column <- function(x, ref, info, weighted = TRUE) {
  got <- ref_num_sig(x)
  expect_identical(got$n, ref$n, info = info)
  expect_identical(got$n_na, ref$n_na, info = info)
  scale <- max(ref$abs_sum, 1)
  for (key in c("min", "max")) {
    expect_lt(
      abs(got[[key]] - ref[[key]]),
      1e-5 * max(abs(ref[[key]]), 1),
      label = paste(info, key)
    )
  }
  for (key in c("sum", "abs_sum")) {
    expect_lt(
      abs(got[[key]] - ref[[key]]),
      1e-5 * scale,
      label = paste(info, key)
    )
  }
  # the weights are positions in the old table, which kept the cells without a
  # value; where those are left out the positions are not the same
  if (weighted) {
    expect_lt(
      abs(got$wsum - ref$wsum),
      1e-5 * scale * 9973,
      label = paste(info, "wsum")
    )
  }
}

e2e_expect_trajectory <- function(ds, t, ref) {
  info <- paste(t$method, t$name)
  xy <- ds$read(t$xy)
  # the old data set kept every cell and gave those without a pseudotime a
  # missing value; the file keeps the cells that have one
  pt <- ref$meta$columns$pseudotime
  expect_identical(
    nrow(xy),
    as.integer(ref$meta$nrow - pt$n_na),
    info = info
  )
  pt$n <- pt$n - pt$n_na
  pt$n_na <- 0L
  e2e_expect_f32_column(
    ds$read(t$pseudotime$res),
    pt,
    paste(info, "pseudotime"),
    weighted = ref$meta$columns$pseudotime$n_na == 0L
  )
  if (ref$meta$columns$pseudotime$n_na == 0L) {
    e2e_expect_f32_column(xy[, 1L], ref$meta$columns$DR_1, paste(info, "DR_1"))
    e2e_expect_f32_column(xy[, 2L], ref$meta$columns$DR_2, paste(info, "DR_2"))
    state <- as.character(unlist(t$state$levels))[ds$read(t$state$res) + 1L]
    want <- ref$meta$columns$state
    got <- ref_text_sig(state)
    for (key in c("n", "n_unique", "md5")) {
      expect_identical(
        got[[key]],
        want[[key]],
        info = paste(info, "state", key)
      )
    }
  }
  # the edges keep where they start and end, not the names of the nodes
  edges <- ds$read(t$edges$res)
  expect_identical(nrow(edges), as.integer(ref$edges$nrow), info = info)
  cols <- ref$edges$columns
  for (j in seq_along(c(
    "source_dim_1",
    "source_dim_2",
    "target_dim_1",
    "target_dim_2"
  ))) {
    nm <- c("source_dim_1", "source_dim_2", "target_dim_1", "target_dim_2")[[j]]
    e2e_expect_f32_column(edges[, j], cols[[nm]], paste(info, nm))
  }
}

test_that("the trajectories of the fixture are what the reference has", {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  ref <- ref_read("fixture-trajectory")
  out <- withr::local_tempdir()
  built <- buildCerebro(
    bld_recipe(
      test_path("fixtures", "anndata", "small_trajectory.h5ad"),
      out,
      format = "h5ad"
    ),
    progress = FALSE
  )
  ds <- cnx_open_dataset(built$datasets[[1L]]$path)
  want <- ref$tables$trajectories
  got <- vapply(
    ds$manifest$trajectories,
    function(t) paste0(t$method, "::", t$name),
    ""
  )
  expect_setequal(got, names(want))
  for (t in ds$manifest$trajectories) {
    e2e_expect_trajectory(ds, t, want[[paste0(t$method, "::", t$name)]])
  }
})
