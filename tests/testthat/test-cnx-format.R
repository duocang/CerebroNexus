test_that("the type table covers every array type of the spec", {
  expect_setequal(names(CNX_DTYPES), c("u8", "u16", "u32", "i32", "f32", "f64"))
  expect_equal(
    vapply(CNX_DTYPES, function(x) x$bytes, 1L),
    c(u8 = 1L, u16 = 2L, u32 = 4L, i32 = 4L, f32 = 4L, f64 = 8L)
  )
  for (d in names(CNX_DTYPES)) {
    expect_identical(cnx_dtype_info(d), CNX_DTYPES[[d]])
  }
  expect_error(cnx_dtype_info("f16"), class = "cnx_bad_dtype")
  expect_error(cnx_dtype_info(c("u8", "u16")), class = "cnx_bad_dtype")
})

test_that("only the two codecs are known", {
  expect_identical(cnx_check_codec("none"), "none")
  expect_identical(cnx_check_codec("gzip"), "gzip")
  expect_error(cnx_check_codec("zstd"), class = "cnx_bad_codec")
})

test_that("good resource paths pass", {
  good <- c(
    "manifest.json",
    "cells/names.txt.gz",
    "meta/000.u8",
    "expr/000/c/000/000012.bin.gz",
    "spatial/012/img/000/l0.png",
    "a-b_c.d"
  )
  for (p in good) {
    expect_identical(cnx_check_path(p), p)
  }
})

test_that("bad resource paths are refused with a reason", {
  bad <- c(
    "",
    "/abs/path.bin",
    "dir/",
    "Upper.bin",
    "with space.bin",
    "a//b",
    "a/./b",
    "../x",
    "a/../b",
    "café.bin",
    "a:b",
    paste(rep("a", 65), collapse = "")
  )
  for (p in bad) {
    expect_error(cnx_check_path(p), class = "cnx_bad_path")
  }
  expect_error(cnx_check_path(NA_character_), class = "cnx_bad_path")
  expect_error(cnx_check_path(c("a", "b")), class = "cnx_bad_path")
  expect_error(cnx_check_path(1), class = "cnx_bad_path")
  expect_error(
    cnx_check_path("Upper.bin"),
    "only lower-case letters",
    class = "cnx_bad_path"
  )
})

test_that("a path of exactly 64 characters is allowed, 65 is not", {
  expect_silent(cnx_check_path(strrep("a", 64)))
  expect_error(cnx_check_path(strrep("a", 65)), class = "cnx_bad_path")
})

test_that("ids have three digits and grow past 999", {
  expect_identical(cnx_id(0), "000")
  expect_identical(cnx_id(7), "007")
  expect_identical(cnx_id(999), "999")
  expect_identical(cnx_id(1000), "1000")
  expect_identical(cnx_id(123456), "123456")
  expect_error(cnx_id(-1), class = "cnx_bad_id")
  expect_error(cnx_id(1.5), class = "cnx_bad_id")
  expect_error(cnx_id(NA), class = "cnx_bad_id")
})

test_that("an array resource description has the fixed key order", {
  r <- cnx_resource(
    "proj/000.f32",
    "f32",
    shape = c(1300000, 2),
    bytes = 10400000,
    hash = "md5:9a0364b9e99bb480dd25e1f0284c8555"
  )
  expect_identical(
    names(r),
    c("path", "dtype", "shape", "bytes", "hash", "codec")
  )
  expect_identical(as.numeric(r$shape), c(1300000, 2))
  expect_identical(r$codec, "none")
})

test_that("a file resource has no shape", {
  h <- "md5:9a0364b9e99bb480dd25e1f0284c8555"
  r <- cnx_resource("tables/000.qs2", "qs2", bytes = 12, hash = h)
  expect_identical(names(r), c("path", "dtype", "bytes", "hash", "codec"))
  expect_error(
    cnx_resource("tables/000.qs2", "qs2", shape = 3, bytes = 12, hash = h),
    class = "cnx_bad_resource"
  )
  for (t in c("text", "json", "png", "jpeg", "svg", "qs2")) {
    expect_identical(cnx_resource("x.bin", t, bytes = 1, hash = h)$dtype, t)
  }
})

test_that("resource descriptions are checked", {
  h <- "md5:9a0364b9e99bb480dd25e1f0284c8555"
  expect_error(
    cnx_resource("proj/000.f32", "f32", bytes = 1, hash = h),
    class = "cnx_bad_resource"
  )
  expect_error(
    cnx_resource("proj/000.f32", "f16", shape = 1, bytes = 1, hash = h),
    class = "cnx_bad_dtype"
  )
  expect_error(
    cnx_resource("proj/000.f32", "f32", shape = 1, bytes = 1, hash = "abc"),
    class = "cnx_bad_hash"
  )
  expect_error(
    cnx_resource("Bad.f32", "f32", shape = 1, bytes = 1, hash = h),
    class = "cnx_bad_path"
  )
  expect_error(
    cnx_resource("proj/000.f32", "f32", shape = -1, bytes = 1, hash = h),
    class = "cnx_bad_shape"
  )
  expect_error(
    cnx_resource("proj/000.f32", "f32", shape = 1, bytes = NA, hash = h),
    class = "cnx_bad_resource"
  )
  expect_error(
    cnx_resource(
      "proj/000.f32",
      "f32",
      shape = 1,
      bytes = 1,
      hash = h,
      codec = "x"
    ),
    class = "cnx_bad_codec"
  )
})
