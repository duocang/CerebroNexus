vd_cache <- new.env(parent = emptyenv())
vd_base <- function() {
  if (is.null(vd_cache$made)) {
    dir <- tempfile("cnx-vd-")
    dir.create(dir)
    vd_cache$made <- cnx_test_dataset(
      file.path(dir, "t.cnx"),
      n_cells = 90,
      n_genes = 40
    )
  }
  vd_cache$made
}

# a private copy of the data set to damage
vd_copy <- function(envir = parent.frame()) {
  base <- vd_base()
  to <- tempfile("cnx-vd-copy-")
  dir.create(to)
  withr::defer(unlink(to, recursive = TRUE), envir = envir)
  file.copy(base$path, to, recursive = TRUE)
  file.path(to, basename(base$path))
}

manifest_at <- function(path) cnx_read_json(file.path(path, "manifest.json"))
edit_manifest <- function(path, fn) {
  m <- jsonlite::read_json(file.path(path, "manifest.json"))
  m <- fn(m)
  jsonlite::write_json(
    m,
    file.path(path, "manifest.json"),
    auto_unbox = TRUE,
    null = "null",
    digits = NA
  )
}
has_problem <- function(v, resource, check) {
  any(v$problems$resource == resource & v$problems$check == check)
}
poke <- function(file, at, bytes) {
  con <- file(file, "r+b")
  on.exit(close(con))
  seek(con, at, rw = "write")
  writeBin(as.raw(bytes), con)
}

test_that("an undamaged data set passes both levels", {
  x <- vd_base()
  m <- validateCerebro(x$path)
  expect_true(m$ok)
  expect_identical(nrow(m$problems), 0L)
  f <- validateCerebro(x$path, "full")
  expect_true(f$ok)
  expect_output(print(f), "no problem")
})

test_that("a missing file is named", {
  p <- vd_copy()
  file.remove(file.path(p, "meta/000.u8"))
  v <- validateCerebro(p)
  expect_false(v$ok)
  expect_true(has_problem(v, "meta/000.u8", "missing"))
  expect_true(has_problem(validateCerebro(p, "full"), "meta/000.u8", "missing"))
})

test_that("a file the manifest does not list is found", {
  p <- vd_copy()
  writeLines("x", file.path(p, "stray.txt"))
  v <- validateCerebro(p)
  expect_true(has_problem(v, "stray.txt", "extra"))
})

test_that("a file of another size is named at both levels", {
  p <- vd_copy()
  cat("more", file = file.path(p, "proj/000.f32"), append = TRUE)
  expect_true(has_problem(validateCerebro(p), "proj/000.f32", "size"))
  expect_true(has_problem(validateCerebro(p, "full"), "proj/000.f32", "size"))
})

test_that("changed content of the same size is found by the full level only", {
  p <- vd_copy()
  poke(file.path(p, "proj/000.f32"), 8, as.raw(c(0x12, 0x34)))
  expect_true(validateCerebro(p)$ok)
  v <- validateCerebro(p, "full")
  expect_false(v$ok)
  expect_true(has_problem(v, "proj/000.f32", "hash"))
})

test_that("a code that is not a level is found", {
  p <- vd_copy()
  # cluster is the first column: u8 codes, 6 levels
  poke(file.path(p, "meta/000.u8"), 10, as.raw(99))
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, "meta/000.u8", "codes"))
  expect_true(has_problem(v, "meta/000.u8", "hash"))
})

test_that("counts that are not the counts of the codes are found", {
  p <- vd_copy()
  edit_manifest(p, function(m) {
    m$meta[[1]]$counts[[1]] <- m$meta[[1]]$counts[[1]] + 1L
    m
  })
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, "meta/000.u8", "counts"))
})

test_that("a minimum that is not the minimum is found", {
  p <- vd_copy()
  i <- which(vapply(manifest_at(p)$meta, function(m) m$name, "") == "nUMI")
  edit_manifest(p, function(m) {
    m$meta[[i]]$min <- m$meta[[i]]$min - 1
    m
  })
  v <- validateCerebro(p, "full")
  expect_true(any(
    v$problems$check == "range" & grepl("nUMI", v$problems$message)
  ))
})

test_that("rows that do not rise, or leave the cells, are found", {
  p <- vd_copy()
  file <- file.path(p, "spatial/000/rows.u32")
  poke(file, 0, as.raw(c(5, 0, 0, 0)))
  poke(file, 4, as.raw(c(3, 0, 0, 0)))
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, "spatial/000/rows.u32", "rows"))
  expect_match(
    v$problems$message[v$problems$check == "rows"][1],
    "do not rise"
  )
  q <- vd_copy()
  poke(file.path(q, "spatial/000/rows.u32"), 0, as.raw(c(0xff, 0xff, 0, 0)))
  v2 <- validateCerebro(q, "full")
  expect_true(has_problem(v2, "spatial/000/rows.u32", "rows"))
})

test_that("an index that disagrees with the chunks is found", {
  p <- vd_copy()
  idx <- manifest_at(p)$expression[[1]]$index
  g <- manifest_at(p)$expression[[1]]$n_genes
  # parts: chunk, offset, nnz (u32), max, mean (f32); raise gene 3's nnz by one
  nnz_at <- 4 * (2 * g) + 4 * 2
  file <- file.path(p, idx$path)
  con <- file(file, "rb")
  seek(con, nnz_at)
  old <- readBin(con, "integer", n = 1, size = 4)
  close(con)
  poke(file, nnz_at, as.raw(c(old + 1L, 0, 0, 0)))
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, idx$path, "index"))
})

test_that("a maximum in the index that is not the maximum is found", {
  p <- vd_copy()
  idx <- manifest_at(p)$expression[[1]]$index
  g <- manifest_at(p)$expression[[1]]$n_genes
  max_at <- 4 * (3 * g) + 4 * 4
  poke(file.path(p, idx$path), max_at, writeBin(500, raw(), size = 4))
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, idx$path, "index"))
})

test_that("a chunk that is not a chunk is found", {
  p <- vd_copy()
  chunk <- file.path(p, "expr/000/c/000/000000.bin.gz")
  size <- file.size(chunk)
  writeBin(as.raw(rep(7L, size)), chunk)
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, "expr/000/c/000/000000.bin.gz", "hash"))
  expect_true(any(v$problems$check == "index"))
})

test_that("a picture of another size than the manifest says is found", {
  p <- vd_copy()
  png::writePNG(
    array(0.2, c(10, 30, 3)),
    file.path(p, "spatial/000/img/000/l0.png")
  )
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, "spatial/000/img/000/l0.png", "image"))
  expect_true(has_problem(v, "spatial/000/img/000/l0.png", "size"))
})

test_that("a size in the manifest that is not the file's is found", {
  p <- vd_copy()
  edit_manifest(p, function(m) {
    m$projections[[1]]$res$bytes <- m$projections[[1]]$res$bytes + 4L
    m
  })
  v <- validateCerebro(p)
  expect_true(has_problem(v, "proj/000.f32", "size"))
  expect_true(has_problem(validateCerebro(p, "full"), "proj/000.f32", "shape"))
})

test_that("a table that has other rows than the manifest says is found", {
  p <- vd_copy()
  edit_manifest(p, function(m) {
    i <- which(vapply(m$tables, function(t) t$kind, "") == "samples")
    m$tables[[i]]$n_rows <- 99L
    m
  })
  v <- validateCerebro(p, "full")
  expect_true(any(v$problems$check == "table"))
})

test_that("a node list that does not fit the members is found", {
  p <- vd_copy()
  m <- manifest_at(p)
  ch <- m$hla$chains[[2]]
  start_at <- 0
  poke(file.path(p, ch$members$path), start_at + 4, as.raw(c(0xfe, 0xff, 0, 0)))
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, ch$members$path, "graph"))
})

test_that("a manifest that cannot be used is the one problem", {
  p <- vd_copy()
  writeLines("{ not json", file.path(p, "manifest.json"))
  v <- validateCerebro(p)
  expect_identical(nrow(v$problems), 1L)
  expect_true(has_problem(v, "manifest.json", "manifest"))
  q <- vd_copy()
  file.remove(file.path(q, "manifest.json"))
  expect_true(has_problem(validateCerebro(q), "manifest.json", "manifest"))
  r <- vd_copy()
  edit_manifest(r, function(m) {
    m$version <- 7L
    m
  })
  expect_true(has_problem(validateCerebro(r), "manifest.json", "manifest"))
})

test_that("a path that is not a directory is refused", {
  expect_error(validateCerebro(tempfile()), class = "cnx_not_a_dataset")
})

test_that("a fresh manifest only saves schema work, never the publication gate", {
  p <- vd_copy()
  key <- paste0(CNX_FINGERPRINT_PREFIX, unname(tools::md5sum(file.path(p, "manifest.json"))))
  inventory <- new.env()
  testthat::local_mocked_bindings(
    cnx_schema_check = function(...) stop("duplicate schema check")
  )
  expect_null(eng_validate_cnx(p, "manifest", key, inventory))
  expect_equal(inventory$files, eng_report_size(p)$files)
  expect_equal(inventory$bytes, eng_report_size(p)$bytes)
  for (damage in c("missing", "extra", "size", "manifest", "hash")) {
    dest <- file.path(dirname(p), "failed.cnx")
    expect_error(
      eng_publish(
        p, dest,
        validate = function(dir) eng_validate_cnx(
          dir, if (damage == "hash") "full" else "manifest", key, new.env()
        ),
        link = function(from, to) {
          dir.create(to)
          file.copy(list.files(from, full.names = TRUE), to, recursive = TRUE)
          meta <- file.path(to, "meta/000.u8")
          switch(damage,
            missing = unlink(meta),
            extra = file.create(file.path(to, "extra")),
            size = writeBin(raw(1), meta),
            manifest = cat(" ", file = file.path(to, "manifest.json"), append = TRUE),
            hash = poke(meta, 0, bitwXor(as.integer(readBin(meta, "raw", 1)), 1L))
          )
        }
      ),
      class = "eng_write_failed"
    )
    expect_false(file.exists(dest))
  }
})
