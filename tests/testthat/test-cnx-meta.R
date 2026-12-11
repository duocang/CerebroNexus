meta_writer <- function(n = 6, envir = parent.frame()) {
  dir <- tempfile("cnx-m-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(
    w = cnxWriter(path, sprintf("c%d", seq_len(n))),
    path = path
  )
}

# Write one column and read back what the manifest says and what the file holds.
roundtrip <- function(values, ..., n = length(values), envir = parent.frame()) {
  x <- meta_writer(n, envir)
  x$w$add_meta("col", values, ...)
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  e <- m$meta[[1]]
  codes <- cnx_read_array(
    file.path(x$path, e$res$path),
    e$res$dtype,
    unlist(e$res$shape),
    e$res$codec
  )
  levels <- if (!is.null(e[["levels"]])) {
    unlist(e[["levels"]])
  } else if (!is.null(e[["levels_res"]])) {
    unlist(cnx_read_json(
      file.path(x$path, e[["levels_res"]]$path),
      e[["levels_res"]]$codec
    ))
  }
  list(entry = e, data = codes, levels = levels, manifest = m, path = x$path)
}

color_vec <- function(x) {
  vapply(x, function(z) if (is.null(z)) NA_character_ else z, "")
}

test_that("a text column becomes levels in natural order with 0-based codes", {
  r <- roundtrip(c("Cluster 10", "Cluster 2", "Cluster 1", "Cluster 2"))
  expect_identical(r$entry$kind, "categorical")
  expect_identical(r$entry$dtype, "u8")
  expect_identical(r$levels, c("Cluster 1", "Cluster 2", "Cluster 10"))
  expect_identical(r$data, c(2L, 1L, 0L, 1L))
  expect_identical(unlist(r$entry$counts), c(1L, 2L, 1L))
  expect_null(r$entry$na_level)
  expect_null(r$entry$colors)
  expect_identical(r$entry$res$path, "meta/000.u8")
})

test_that("a missing value gets an N/A level at the end", {
  r <- roundtrip(c("b", NA, "a", "b", NA))
  expect_identical(r$levels, c("a", "b", "N/A"))
  expect_identical(r$data, c(1L, 2L, 0L, 1L, 2L))
  expect_identical(r$entry$na_level, 2L)
  expect_identical(unlist(r$entry$counts), c(1L, 2L, 2L))
})

test_that("an N/A that is already in the data is reused, not doubled", {
  r <- roundtrip(c("b", "N/A", NA, "a"))
  expect_identical(sum(r$levels == "N/A"), 1L)
  expect_identical(r$levels[r$entry$na_level + 1L], "N/A")
  expect_identical(unlist(r$entry$counts)[r$entry$na_level + 1L], 2L)
  # with no real missing value, "N/A" is just a value
  r2 <- roundtrip(c("b", "N/A", "a"))
  expect_null(r2$entry$na_level)
})

test_that("a factor keeps its own level order, unused levels included", {
  f <- factor(c("z", "a", "z"), levels = c("z", "q", "a"))
  r <- roundtrip(f)
  expect_identical(r$levels, c("z", "q", "a"))
  expect_identical(r$data, c(0L, 2L, 0L))
  expect_identical(unlist(r$entry$counts), c(2L, 0L, 1L))
  f2 <- factor(c("z", NA, "a"), levels = c("z", "a"))
  r2 <- roundtrip(f2)
  expect_identical(r2$levels, c("z", "a", "N/A"))
  expect_identical(r2$entry$na_level, 2L)
})

test_that("a logical column is categorical with FALSE and TRUE", {
  r <- roundtrip(c(TRUE, FALSE, TRUE, TRUE))
  expect_identical(r$entry$kind, "categorical")
  expect_identical(r$levels, c("FALSE", "TRUE"))
  expect_identical(r$data, c(1L, 0L, 1L, 1L))
  expect_identical(unlist(r$entry$counts), c(1L, 3L))
  r2 <- roundtrip(c(TRUE, TRUE, NA))
  expect_identical(r2$levels, c("FALSE", "TRUE", "N/A"))
  expect_identical(r2$entry$na_level, 2L)
  expect_identical(unlist(r2$entry$counts), c(0L, 2L, 1L))
})

test_that("a single level is still a list in the manifest", {
  r <- roundtrip(c("a", "a", "a"))
  expect_identical(r$levels, "a")
  expect_identical(unlist(r$entry$counts), 3L)
  txt <- readLines(file.path(r$path, "manifest.json"))
  expect_true(any(grepl("\"levels\": [\"a\"]", txt, fixed = TRUE)))
})

test_that("the code type follows the number of levels", {
  pick <- function(k) {
    roundtrip(sprintf("v%06d", seq_len(k)))
  }
  r1 <- roundtrip(rep("a", 3))
  expect_identical(r1$entry$dtype, "u8")
  r256 <- pick(256)
  expect_identical(r256$entry$dtype, "u8")
  expect_false(is.null(r256$entry[["levels"]]))
  expect_identical(r256$data, 0:255)
  r257 <- pick(257)
  expect_identical(r257$entry$dtype, "u16")
  expect_null(r257$entry[["levels"]])
  expect_identical(r257$entry[["levels_res"]]$path, "meta/000.levels.json.gz")
  expect_identical(r257$levels, sprintf("v%06d", 1:257))
  expect_identical(r257$data, 0:256)
  r65536 <- pick(65536)
  expect_identical(r65536$entry$dtype, "u16")
  expect_identical(max(r65536$data), 65535L)
  r65537 <- pick(65537)
  expect_identical(r65537$entry$dtype, "u32")
  expect_identical(r65537$data[65537], 65536L)
  expect_length(r65537$levels, 65537L)
})

test_that("the N/A level counts toward the type limit", {
  r <- roundtrip(c(sprintf("v%03d", 1:256), NA))
  expect_identical(r$entry$dtype, "u16")
  expect_identical(r$entry$na_level, 256L)
})

test_that("an integer column is i32 with min and max ignoring missing values", {
  r <- roundtrip(c(5L, NA, -3L, 12L))
  expect_identical(r$entry$kind, "numeric")
  expect_identical(r$entry$dtype, "i32")
  expect_identical(r$data, c(5L, NA, -3L, 12L))
  expect_identical(r$entry$min, -3L)
  expect_identical(r$entry$max, 12L)
  expect_null(r$entry[["levels"]])
  expect_identical(r$entry$res$path, "meta/000.i32")
})

test_that("a double of whole numbers is i32 unless it is too large", {
  r <- roundtrip(c(1, 2, 3, NA))
  expect_identical(r$entry$dtype, "i32")
  expect_identical(r$data, c(1L, 2L, 3L, NA))
  big <- roundtrip(c(2147483646, -2147483646, 0))
  expect_identical(big$entry$dtype, "i32")
  too_big <- roundtrip(c(2147483647, 1))
  expect_identical(too_big$entry$dtype, "f32")
  huge <- roundtrip(c(1e12, 1))
  expect_identical(huge$entry$dtype, "f32")
})

test_that("a double with fractions is f32; min and max are f32 values", {
  v <- c(0.1, 2.5, NA, -1.25, NaN)
  r <- roundtrip(v)
  expect_identical(r$entry$dtype, "f32")
  expect_identical(r$entry$res$path, "meta/000.f32")
  expect_equal(r$data, c(0.1, 2.5, NA, -1.25, NA), tolerance = 1e-7)
  expect_identical(r$entry$max, 2.5)
  expect_identical(r$entry$min, -1.25)
  # 0.1 is not an f32; the stored minimum is the f32 that is in the array
  r2 <- roundtrip(c(0.1, 3.7))
  expect_identical(cnx_round_f32(r2$entry$min), r2$data[1])
})

test_that("infinite values keep the column f32 and stay out of min and max", {
  r <- roundtrip(c(1, Inf, 4))
  expect_identical(r$entry$dtype, "f32")
  expect_identical(r$entry$min, 1L)
  expect_identical(r$entry$max, 4L)
})

test_that("a column with no value at all has no min and no max", {
  r <- roundtrip(c(NA_real_, NA_real_))
  expect_identical(r$entry$dtype, "f32")
  expect_null(r$entry$min)
  expect_null(r$entry$max)
  r2 <- roundtrip(c(NA_integer_, NA_integer_))
  expect_identical(r2$entry$dtype, "i32")
  expect_identical(r2$data, c(NA_integer_, NA_integer_))
})

test_that("colours are normalised and matched to levels", {
  r <- roundtrip(
    c("a", "b", "a"),
    colors = c(a = "red", b = "#00FF00")
  )
  expect_identical(color_vec(r$entry$colors), c("#ff0000", "#00ff00"))
  r2 <- roundtrip(c("a", "b", NA), colors = c("#112233", "#445566"))
  expect_identical(color_vec(r2$entry$colors), c("#112233", "#445566", NA))
  r3 <- roundtrip(c("a", "b", "c"), colors = c(b = "blue"))
  expect_identical(r3$entry$colors[[1]], NULL)
  expect_identical(r3$entry$colors[[2]], "#0000ff")
})

test_that("columns are numbered in order and listed with their groups", {
  x <- meta_writer(4)
  x$w$add_meta("cluster", c("a", "b", "a", "b"), group = TRUE)
  x$w$add_meta("nUMI", c(10, 20, 30, 40))
  x$w$add_meta("sample", c("s1", "s1", "s2", "s2"), group = TRUE)
  x$w$set_groups(main_group = "sample")
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(
    vapply(m$meta, function(e) e$id, ""),
    c("000", "001", "002")
  )
  expect_identical(
    vapply(m$meta, function(e) e$name, ""),
    c("cluster", "nUMI", "sample")
  )
  expect_identical(unlist(m$groups$columns), c("cluster", "sample"))
  expect_identical(m$groups$main_group, "sample")
  expect_null(m$groups$cell_cycle)
})

test_that("the main group is the first group unless one is set", {
  x <- meta_writer(2)
  x$w$add_meta("g", c("a", "b"), group = TRUE)
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(m$groups$main_group, "g")
  y <- meta_writer(2)
  y$w$finalize()
  m2 <- cnx_read_json(file.path(y$path, "manifest.json"))
  expect_identical(length(m2$groups$columns), 0L)
  expect_null(m2$groups$main_group)
})

test_that("bad columns are refused and leave no data set behind", {
  x <- meta_writer(3)
  expect_error(x$w$add_meta("a", 1:2), class = "cnx_bad_meta")
  expect_false(dir.exists(x$path))
  y <- meta_writer(3)
  expect_error(y$w$add_meta("a", list(1, 2, 3)), class = "cnx_bad_meta")
  z <- meta_writer(3)
  expect_error(
    z$w$add_meta("a", c(1, 2, 3), group = TRUE),
    class = "cnx_bad_meta"
  )
  u <- meta_writer(3)
  u$w$add_meta("a", c(1, 2, 3))
  expect_error(u$w$add_meta("a", c(1, 2, 3)), class = "cnx_duplicate_name")
  v <- meta_writer(3)
  expect_error(
    v$w$add_meta("a", c("x", "y", "z"), colors = c("red", "green")),
    class = "cnx_bad_meta"
  )
  s <- meta_writer(3)
  expect_error(
    s$w$add_meta("a", c("x", "y", "z"), colors = c("red", "nocolour", "blue")),
    class = "cnx_bad_meta"
  )
  t <- meta_writer(3)
  t$w$add_meta("a", c("x", "y", "z"))
  expect_error(t$w$set_groups(main_group = "a"), class = "cnx_bad_meta")
})

test_that("a text column of dates is categorical", {
  r <- roundtrip(as.Date(c("2024-01-02", "2023-12-31", "2024-01-02")))
  expect_identical(r$levels, c("2023-12-31", "2024-01-02"))
})

test_that("levels with quotes, commas and non-ASCII letters survive", {
  lv <- c("a,b", "say \"hi\"", "café", "细胞")
  r <- roundtrip(lv)
  expect_setequal(r$levels, lv)
  expect_identical(r$levels[r$data + 1L], lv)
})

test_that("natural order: numbers as numbers, ties by plain order, NA last", {
  expect_identical(
    cnx_natural_sort(c("Cluster 10", "Cluster 2", "Unassigned", "Cluster 1")),
    c("Cluster 1", "Cluster 2", "Cluster 10", "Unassigned")
  )
  expect_identical(
    cnx_natural_sort(c("res_1.2", "res_0.25", "res_1", "res_0.5")),
    c("res_0.25", "res_0.5", "res_1", "res_1.2")
  )
  expect_identical(
    cnx_natural_sort(c("s2_roi10", "s10_roi1", "s2_roi9")),
    c("s2_roi9", "s2_roi10", "s10_roi1")
  )
  expect_identical(cnx_natural_sort(c("b", NA, "a")), c("a", "b", NA))
  expect_identical(cnx_natural_sort(character()), character())
  # the order does not depend on the locale: upper case sorts before lower case
  expect_identical(
    cnx_natural_sort(c("b", "A", "a", "B")),
    c("A", "B", "a", "b")
  )
})

test_that("the same columns write the same bytes", {
  fill <- function(x) {
    x$w$add_meta("g", c("b", "a", NA, "b", "a"), group = TRUE)
    x$w$add_meta("v", c(0.5, 1, 2, NA, 3))
    x$w$finalize()
    x$path
  }
  a <- fill(meta_writer(5))
  b <- fill(meta_writer(5))
  expect_identical(
    unname(tools::md5sum(file.path(a, "manifest.json"))),
    unname(tools::md5sum(file.path(b, "manifest.json")))
  )
  expect_identical(
    unname(tools::md5sum(file.path(a, "meta", "000.u8"))),
    unname(tools::md5sum(file.path(b, "meta", "000.u8")))
  )
})
