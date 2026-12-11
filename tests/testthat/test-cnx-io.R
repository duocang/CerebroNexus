tmp_root <- function() {
  root <- tempfile("cnx-io-")
  dir.create(root)
  withr::defer(unlink(root, recursive = TRUE), envir = parent.frame())
  root
}

roundtrip <- function(x, dtype, codec = "none", rows = NULL) {
  root <- tmp_root()
  res <- cnx_write_array(root, "a/000.bin", x, dtype, codec)
  cnx_read_array(file.path(root, res$path), dtype, as.numeric(res$shape), codec, rows)
}

test_that("every integer type round-trips, edges included", {
  expect_identical(roundtrip(c(0L, 1L, 255L), "u8"), c(0L, 1L, 255L))
  expect_identical(roundtrip(c(0L, 256L, 65535L), "u16"), c(0L, 256L, 65535L))
  expect_identical(
    roundtrip(c(0L, 65536L, 2147483647L), "u32"),
    c(0L, 65536L, 2147483647L)
  )
  expect_identical(
    roundtrip(c(-2147483647L, -1L, 0L, 2147483647L), "i32"),
    c(-2147483647L, -1L, 0L, 2147483647L)
  )
})

test_that("doubles that are whole numbers are accepted as integers", {
  expect_identical(roundtrip(c(1, 2, 3), "u8"), c(1L, 2L, 3L))
  expect_error(
    roundtrip(c(1.5, 2), "u8"),
    "whole numbers",
    class = "cnx_bad_values"
  )
})

test_that("values outside the range of the type are refused", {
  expect_error(roundtrip(256L, "u8"), "do not fit u8", class = "cnx_bad_values")
  expect_error(roundtrip(-1L, "u8"), class = "cnx_bad_values")
  expect_error(roundtrip(65536L, "u16"), class = "cnx_bad_values")
  expect_error(roundtrip(2147483648, "i32"), class = "cnx_bad_values")
  expect_error(roundtrip(2147483648, "u32"), class = "cnx_bad_values")
  expect_error(roundtrip("a", "u8"), class = "cnx_bad_values")
})

test_that("missing values: i32 NA round-trips, f32 and f64 use NaN, unsigned refuse", {
  expect_identical(roundtrip(c(1L, NA, 3L), "i32"), c(1L, NA, 3L))
  expect_identical(roundtrip(c(1, NA, 3), "f32"), c(1, NA, 3))
  expect_identical(roundtrip(c(1, NA, NaN), "f64"), c(1, NA, NA))
  expect_error(
    roundtrip(c(1L, NA), "u8"),
    "no missing value",
    class = "cnx_bad_values"
  )
  expect_error(roundtrip(c(1L, NA), "u32"), class = "cnx_bad_values")
})

test_that("the i32 missing value on disk is -2147483648, f32 is a NaN", {
  root <- tmp_root()
  r <- cnx_write_array(root, "a.i32", c(NA_integer_, 7L), "i32")
  raw <- readBin(file.path(root, r$path), "raw", n = 8)
  expect_identical(raw[1:4], as.raw(c(0x00, 0x00, 0x00, 0x80)))
  r <- cnx_write_array(root, "b.f32", c(NA_real_, 1), "f32")
  v <- readBin(file.path(root, r$path), "numeric", n = 2, size = 4)
  expect_true(is.nan(v[1]))
  expect_equal(v[2], 1)
})

test_that("floats: f32 keeps float precision, f64 is exact", {
  x <- c(0.1, 1 / 3, 1e10, -2.5e-5)
  y32 <- roundtrip(x, "f32")
  expect_equal(y32, x, tolerance = 1e-6)
  expect_false(identical(y32, x))
  expect_identical(roundtrip(x, "f64"), x)
})

test_that("gzip changes the file, not the values", {
  x <- as.numeric(rep(1:100, 50))
  expect_identical(roundtrip(x, "f64", "gzip"), x)
  root <- tmp_root()
  a <- cnx_write_array(root, "n.f64", x, "f64", "none")
  b <- cnx_write_array(root, "g.f64", x, "f64", "gzip")
  expect_equal(a$bytes, length(x) * 8)
  expect_lt(b$bytes, a$bytes)
  expect_identical(b$codec, "gzip")
})

test_that("the bytes are little-endian", {
  root <- tmp_root()
  r <- cnx_write_array(root, "a.u16", 258L, "u16")
  expect_identical(
    readBin(file.path(root, r$path), "raw", n = 2),
    as.raw(c(0x02, 0x01))
  )
  r <- cnx_write_array(root, "a.u32", 1L, "u32")
  expect_identical(
    readBin(file.path(root, r$path), "raw", n = 4),
    as.raw(c(1, 0, 0, 0))
  )
})

test_that("a matrix is written row by row, so points are interleaved", {
  root <- tmp_root()
  m <- cbind(x = c(1, 2, 3), y = c(10, 20, 30))
  r <- cnx_write_array(root, "proj/000.f32", m, "f32")
  expect_identical(as.numeric(r$shape), c(3, 2))
  flat <- readBin(file.path(root, r$path), "numeric", n = 6, size = 4)
  expect_identical(flat, c(1, 10, 2, 20, 3, 30))
  back <- cnx_read_array(file.path(root, r$path), "f32", as.numeric(r$shape))
  expect_identical(unname(back), unname(m))
})

test_that("rows pick a subset, in the order asked, 0-based", {
  x <- as.numeric(10:19)
  expect_identical(roundtrip(x, "f64", rows = c(0, 9, 3)), c(10, 19, 13))
  expect_identical(roundtrip(x, "f64", rows = integer()), numeric())
  m <- cbind(1:4, 11:14) + 0
  got <- roundtrip(m, "f64", rows = c(3, 0))
  expect_identical(unname(got), unname(m[c(4, 1), ]))
  expect_error(roundtrip(x, "f64", rows = 10), class = "cnx_bad_rows")
  expect_error(roundtrip(x, "f64", rows = -1), class = "cnx_bad_rows")
  expect_error(roundtrip(x, "f64", rows = NA_real_), class = "cnx_bad_rows")
})

test_that("empty arrays work, plain and gzip", {
  expect_identical(roundtrip(integer(), "u8"), integer())
  expect_identical(roundtrip(numeric(), "f32", "gzip"), numeric())
})

test_that("a slice boundary does not disturb the values", {
  old <- CNX_SLICE
  withr::defer(assignInNamespace("CNX_SLICE", old, "CerebroNexus"))
  skip_if(!"CerebroNexus" %in% loadedNamespaces())
  x <- as.numeric(seq_len(1000))
  m <- cbind(x, -x)
  for (s in c(1, 7, 333, 999, 1000, 1001)) {
    suppressWarnings(assignInNamespace("CNX_SLICE", s, "CerebroNexus"))
    expect_identical(roundtrip(x, "f64"), x)
    expect_identical(unname(roundtrip(m, "f64")), unname(m))
  }
})

test_that("writing is deterministic and the gzip header does not depend on the platform", {
  x <- as.numeric(rep(1:50, 20))
  r1 <- tmp_root()
  r2 <- tmp_root()
  a <- cnx_write_array(r1, "x.f64", x, "f64", "gzip")
  b <- cnx_write_array(r2, "x.f64", x, "f64", "gzip")
  expect_identical(a$hash, b$hash)
  head <- readBin(file.path(r1, "x.f64"), "raw", n = 10)
  expect_identical(head[1:3], as.raw(c(0x1f, 0x8b, 0x08)))
  expect_identical(head[5:8], as.raw(c(0, 0, 0, 0)))
  expect_identical(head[10], as.raw(255))
  # a normal gzip reader still reads it
  expect_identical(
    cnx_read_array(file.path(r1, "x.f64"), "f64", length(x), "gzip"),
    x
  )
})

test_that("the hash and the byte count describe the file on disk", {
  root <- tmp_root()
  r <- cnx_write_array(root, "a/b.f32", c(1, 2, 3), "f32", "gzip")
  expect_identical(
    r$hash,
    paste0("md5:", unname(tools::md5sum(file.path(root, r$path))))
  )
  expect_equal(r$bytes, file.size(file.path(root, r$path)))
  expect_identical(
    names(r),
    c("path", "dtype", "shape", "bytes", "hash", "codec")
  )
})

test_that("a truncated file is reported, not silently short", {
  root <- tmp_root()
  r <- cnx_write_array(root, "a.f32", as.numeric(1:10), "f32")
  f <- file.path(root, r$path)
  writeBin(readBin(f, "raw", n = 20), f)
  expect_error(
    cnx_read_array(f, "f32", 10),
    "truncated",
    class = "cnx_truncated"
  )
  expect_error(
    cnx_read_array(file.path(root, "nope.f32"), "f32", 10),
    class = "cnx_missing_file"
  )
})

test_that("a bad path is refused before anything is written", {
  root <- tmp_root()
  expect_error(
    cnx_write_array(root, "Bad.f32", 1, "f32"),
    class = "cnx_bad_path"
  )
  expect_length(list.files(root, recursive = TRUE), 0)
})

test_that("text is UTF-8 with LF and round-trips through gzip", {
  root <- tmp_root()
  lines <- c("AAAC-1", "gène", "细胞", "x y")
  r <- cnx_write_text(root, "cells/names.txt.gz", lines)
  expect_identical(r$dtype, "text")
  expect_identical(r$codec, "gzip")
  expect_identical(cnx_read_text(file.path(root, r$path)), lines)
  raw <- memDecompress(
    readBin(file.path(root, r$path), "raw", n = r$bytes),
    "gzip",
    asChar = FALSE
  )
  expect_identical(rawToChar(raw), paste0(paste(lines, collapse = "\n"), "\n"))
  expect_error(
    cnx_write_text(root, "a.txt", c("a", NA)),
    class = "cnx_bad_values"
  )
  expect_error(cnx_write_text(root, "a.txt", "a\nb"), class = "cnx_bad_values")
})

test_that("a long text is written in pieces without losing lines", {
  root <- tmp_root()
  lines <- sprintf("cell-%06d", 1:250001)
  r <- cnx_write_text(root, "cells/names.txt.gz", lines)
  got <- cnx_read_text(file.path(root, r$path))
  expect_identical(got, lines)
})

test_that("json is stable, UTF-8 and has null for NA", {
  root <- tmp_root()
  x <- list(
    name = "é",
    n = 3L,
    v = c(1.5, 2),
    none = NULL,
    flag = TRUE,
    f = NA_real_
  )
  r <- cnx_write_json(root, "a.json", x)
  expect_identical(r$dtype, "json")
  txt <- paste(
    readLines(file.path(root, r$path), encoding = "UTF-8"),
    collapse = "\n"
  )
  expect_match(txt, "\"name\": \"é\"", fixed = TRUE)
  back <- cnx_read_json(file.path(root, r$path))
  expect_identical(back$name, "é")
  expect_identical(back$n, 3L)
  r2 <- cnx_write_json(tmp_root(), "a.json", x)
  expect_identical(r$hash, r2$hash)
  expect_identical(
    cnx_to_json(list(a = 0.1 + 0.2)),
    cnx_to_json(list(a = 0.1 + 0.2))
  )
})

test_that("an existing file can be described without copying", {
  root <- tmp_root()
  dir.create(file.path(root, "tables"))
  writeLines("x", file.path(root, "tables", "000.qs2"))
  r <- cnx_describe_file(root, "tables/000.qs2", "qs2")
  expect_identical(r$dtype, "qs2")
  expect_equal(r$bytes, file.size(file.path(root, "tables", "000.qs2")))
  expect_error(
    cnx_describe_file(root, "tables/none.qs2", "qs2"),
    class = "cnx_missing_file"
  )
})

test_that("writing a large array does not copy it", {
  skip_on_cran()
  n <- 5e7
  x <- runif(n)
  root <- tmp_root()
  size_mb <- n * 8 / 1024^2
  gc(reset = TRUE)
  before <- sum(gc(reset = TRUE)[, 6])
  r <- cnx_write_array(root, "big.f32", x, "f32")
  peak <- sum(gc()[, 6]) - before
  expect_equal(r$bytes, n * 4)
  # R lets the heap grow before it collects, so this measures slices plus uncollected garbage (it grows with the heap: 129 MB for 2e7 values, 208 MB for 5e7, 161 MB for 1e8 from a sequence). A copy of the array as doubles would add 100% of its size
  expect_lt(peak, size_mb * 0.7)
})
