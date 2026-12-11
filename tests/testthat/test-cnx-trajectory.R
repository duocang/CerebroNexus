tw <- function(n = 8, envir = parent.frame()) {
  dir <- tempfile("cnx-t-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

read_traj <- function(x, i = 1L) {
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  t <- m$trajectories[[i]]
  arr <- function(res) {
    cnx_read_array(
      file.path(x$path, res$path),
      res$dtype,
      unlist(res$shape),
      res$codec
    )
  }
  list(
    entry = t,
    manifest = m,
    rows = arr(t$rows),
    xy = arr(t$xy),
    pseudotime = arr(t$pseudotime$res),
    state = arr(t$state$res)
  )
}

test_that("a trajectory is written with rows, positions, pseudotime and state", {
  x <- tw()
  x$w$add_trajectory(
    "monocle2",
    "t1",
    rows = c(6, 2, 4),
    xy = cbind(c(6, 2, 4), c(60, 20, 40)),
    pseudotime = c(0.6, 0.2, 0.4),
    state = c("B", "A", "B")
  )
  x$w$finalize()
  r <- read_traj(x)
  e <- r$entry
  expect_identical(e$id, "000")
  expect_identical(e$method, "monocle2")
  expect_identical(e$name, "t1")
  expect_identical(e$n, 3L)
  expect_identical(r$rows, c(1L, 3L, 5L))
  expect_equal(r$xy, cbind(c(2, 4, 6), c(20, 40, 60)))
  expect_equal(r$pseudotime, c(0.2, 0.4, 0.6), tolerance = 1e-6)
  expect_identical(unlist(e$state[["levels"]]), c("A", "B"))
  expect_identical(r$state, c(0L, 1L, 1L))
  expect_identical(unlist(e$state$counts), c(1L, 2L))
  expect_null(e$edges)
  expect_identical(e$rows$path, "traj/000/rows.u32")
  expect_identical(e$state$res$path, "traj/000/state.u8")
  expect_equal(
    unlist(e$pseudotime[c("min", "max")]),
    c(min = 0.2, max = 0.6),
    tolerance = 1e-6
  )
  expect_null(e$state[["colors"]])
})

test_that("cells without a pseudotime are left out and counted", {
  x <- tw()
  x$w$add_trajectory(
    "paga",
    "p",
    rows = 1:5,
    xy = cbind(1:5, 1:5),
    pseudotime = c(0, NA, 2, NaN, 4),
    state = c("a", "b", "c", "a", "b")
  )
  x$w$finalize()
  r <- read_traj(x)
  expect_identical(r$rows, c(0L, 2L, 4L))
  expect_identical(r$entry$n, 3L)
  expect_identical(unlist(r$entry$state[["levels"]]), c("a", "b", "c"))
  expect_identical(unlist(r$entry$state$counts), c(1L, 1L, 1L))
  notes <- cnx_read_json(file.path(x$path, "build.json"))
  expect_identical(notes$trajectory_cells_without_pseudotime[[1]]$cells, 2L)
  y <- tw()
  expect_error(
    y$w$add_trajectory(
      "paga",
      "p",
      rows = 1:2,
      xy = cbind(1:2, 1:2),
      pseudotime = c(NA, NA)
    ),
    class = "cnx_bad_trajectory"
  )
})

test_that("a numeric state becomes a categorical one in numeric order", {
  x <- tw()
  x$w$add_trajectory(
    "monocle2",
    "t",
    rows = 1:4,
    xy = cbind(1:4, 1:4),
    pseudotime = 1:4,
    state = c(10, 2, 1, 10)
  )
  x$w$finalize()
  r <- read_traj(x)
  expect_identical(unlist(r$entry$state[["levels"]]), c("1", "2", "10"))
  expect_identical(r$state, c(2L, 1L, 0L, 2L))
})

test_that("no state at all gives one level", {
  x <- tw()
  x$w$add_trajectory(
    "pseudotime",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3
  )
  x$w$finalize()
  r <- read_traj(x)
  expect_identical(unlist(r$entry$state[["levels"]]), "cells")
  expect_identical(r$state, c(0L, 0L, 0L))
})

test_that("edges are kept as segment ends, from a matrix or the old data frame", {
  e1 <- cbind(c(0, 1), c(0, 1), c(1, 2), c(1, 2))
  x <- tw()
  x$w$add_trajectory(
    "paga",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3,
    edges = e1
  )
  x$w$finalize()
  r <- read_traj(x)
  expect_identical(r$entry$edges$n, 2L)
  got <- cnx_read_array(
    file.path(x$path, r$entry$edges$res$path),
    "f32",
    unlist(r$entry$edges$res$shape)
  )
  expect_equal(got, e1)
  df <- data.frame(
    source = c("a", "b"),
    target = c("b", "c"),
    weight = c(1, 2),
    source_dim_1 = c(0, 1),
    source_dim_2 = c(0, 1),
    target_dim_1 = c(1, 2),
    target_dim_2 = c(1, 2)
  )
  y <- tw()
  y$w$add_trajectory(
    "paga",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3,
    edges = df
  )
  y$w$finalize()
  r2 <- read_traj(y)
  got2 <- cnx_read_array(
    file.path(y$path, r2$entry$edges$res$path),
    "f32",
    unlist(r2$entry$edges$res$shape)
  )
  expect_equal(got2, e1)
  # no edges at all
  z <- tw()
  z$w$add_trajectory(
    "paga",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3,
    edges = matrix(numeric(), 0, 4)
  )
  z$w$finalize()
  expect_null(read_traj(z)$entry$edges)
})

test_that("each supported method round-trips", {
  x <- tw()
  for (m in CNX_TRAJECTORY_METHODS) {
    x$w$add_trajectory(
      m,
      "traj",
      rows = 1:4,
      xy = cbind(c(1, 2, 3, 4), c(4, 3, 2, 1)),
      pseudotime = c(0.1, 0.2, 0.3, 0.4),
      state = c("a", "b", "a", "b"),
      edges = cbind(0, 0, 1, 1)
    )
  }
  x$w$finalize()
  man <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(
    vapply(man$trajectories, function(t) t$method, ""),
    CNX_TRAJECTORY_METHODS
  )
  expect_identical(
    vapply(man$trajectories, function(t) t$id, ""),
    sprintf("%03d", seq_along(CNX_TRAJECTORY_METHODS) - 1L)
  )
  expect_true("trajectory" %in% unlist(man$pages))
})

test_that("only a supported method makes the page visible", {
  x <- tw()
  x$w$add_trajectory(
    "slingshot",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3
  )
  x$w$finalize()
  man <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_length(man$trajectories, 1L)
  expect_false("trajectory" %in% unlist(man$pages))
  y <- tw()
  y$w$add_trajectory(
    "slingshot",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3
  )
  y$w$add_trajectory(
    "paga",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3
  )
  y$w$finalize()
  expect_true(
    "trajectory" %in%
      unlist(cnx_read_json(file.path(y$path, "manifest.json"))$pages)
  )
})

test_that("the same name under two methods is fine; under one method it is not", {
  x <- tw()
  x$w$add_trajectory(
    "paga",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3
  )
  x$w$add_trajectory(
    "scvelo",
    "t",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3
  )
  expect_error(
    x$w$add_trajectory(
      "paga",
      "t",
      rows = 1:3,
      xy = cbind(1:3, 1:3),
      pseudotime = 1:3
    ),
    class = "cnx_duplicate_name"
  )
})

test_that("bad trajectories are refused", {
  chk <- function(...) {
    x <- tw()
    expect_error(
      x$w$add_trajectory("paga", "t", ...),
      class = "cnx_bad_trajectory"
    )
  }
  chk(rows = 1:3, xy = cbind(1:3, 1:3), pseudotime = 1:2)
  chk(rows = 1:3, xy = cbind(1:3, 1:3), pseudotime = c("a", "b", "c"))
  chk(rows = 1:3, xy = cbind(1:3, 1:3), pseudotime = 1:3, state = c("a", "b"))
  chk(
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3,
    edges = cbind(1, 2, 3)
  )
  chk(
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3,
    edges = cbind(1, 2, 3, NA)
  )
  chk(
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    pseudotime = 1:3,
    edges = data.frame(a = 1)
  )
  x <- tw()
  expect_error(
    x$w$add_trajectory(
      "",
      "t",
      rows = 1:3,
      xy = cbind(1:3, 1:3),
      pseudotime = 1:3
    ),
    class = "cnx_bad_trajectory"
  )
})

test_that("a trajectory with many states writes their levels to a file", {
  n <- 400
  x <- tw(n)
  x$w$add_trajectory(
    "pseudotime",
    "t",
    rows = seq_len(n),
    xy = cbind(seq_len(n), seq_len(n)),
    pseudotime = seq_len(n),
    state = sprintf("s%03d", seq_len(n))
  )
  x$w$finalize()
  r <- read_traj(x)
  expect_identical(r$entry$state$dtype, "u16")
  expect_null(r$entry$state[["levels"]])
  expect_identical(
    r$entry$state$levels_res$path,
    "traj/000/state.levels.json.gz"
  )
})
