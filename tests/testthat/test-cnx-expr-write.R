expr_writer <- function(n_cells, envir = parent.frame()) {
  dir <- tempfile("cnx-e-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n_cells))), path = path)
}

rand_expr <- function(genes, cells, density = 0.1, seed = 1) {
  set.seed(seed)
  m <- Matrix::rsparsematrix(
    genes,
    cells,
    density = density,
    rand.x = function(n) round(stats::rexp(n) * 3 + 0.01, 3)
  )
  dimnames(m) <- list(
    sprintf("g%d", seq_len(genes)),
    sprintf("c%d", seq_len(cells))
  )
  m
}

gz_bytes <- function(file) {
  con <- gzfile(file, "rb")
  on.exit(close(con))
  readBin(con, "raw", n = 1e9)
}

# Read every gene back through the manifest, with no help from the writer.
decode_all <- function(path) {
  m <- cnx_read_json(file.path(path, "manifest.json"))
  e <- m$expression[[1]]
  idx <- cnx_read_packed(file.path(path, e$index$path), e$index$parts)
  genes <- cnx_read_text(file.path(path, e$genes$path))
  chunks <- list()
  out <- lapply(seq_along(genes), function(g) {
    if (idx$nnz[g] == 0) {
      return(list(rows = integer(), vals = double()))
    }
    k <- idx$chunk[g]
    key <- as.character(k)
    if (is.null(chunks[[key]])) {
      chunks[[key]] <<- gz_bytes(file.path(path, cnx_chunk_path(e$id, k)))
    }
    cnx_expr_decode_record(chunks[[key]], idx$offset[g], idx$nnz[g])
  })
  names(out) <- genes
  list(genes = out, index = idx, entry = e, manifest = m)
}

expect_matrix_roundtrip <- function(path, mat) {
  d <- decode_all(path)
  expect_identical(names(d$genes), rownames(mat))
  for (g in seq_len(nrow(mat))) {
    row <- as.numeric(mat[g, ])
    want_rows <- which(cnx_round_f32(row) != 0)
    got <- d$genes[[g]]
    expect_identical(got$rows + 1L, want_rows)
    expect_identical(got$vals, cnx_round_f32(row[want_rows]))
  }
  d
}

test_that("every gene decodes to its row of the source matrix", {
  mat <- rand_expr(40, 120)
  x <- expr_writer(120)
  x$w$write_expression(mat)
  x$w$finalize()
  expect_matrix_roundtrip(x$path, mat)
})

test_that("the index holds chunk, offset, non-zero count, maximum and mean", {
  mat <- rand_expr(30, 100, density = 0.2, seed = 2)
  x <- expr_writer(100)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- decode_all(x$path)
  dense <- as.matrix(mat)
  expect_identical(d$index$nnz, as.integer(rowSums(dense != 0)))
  expect_equal(d$index$max, cnx_round_f32(pmax(0, apply(dense, 1, max))))
  expect_equal(
    d$index$mean,
    cnx_round_f32(rowSums(dense) / 100),
    tolerance = 1e-6
  )
  expect_identical(
    vapply(d$entry$index$parts, function(p) p$name, ""),
    c("chunk", "offset", "nnz", "max", "mean")
  )
  expect_identical(
    vapply(d$entry$index$parts, function(p) p$dtype, ""),
    c("u32", "u32", "u32", "f32", "f32")
  )
})

test_that("the maximum counts the zeros unless the gene is non-zero everywhere", {
  mat <- rbind(
    neg = c(-3, -1, 0, 0),
    allneg = c(-3, -1, -2, -5),
    pos = c(2, 0, 0, 7),
    zero = c(0, 0, 0, 0)
  )
  colnames(mat) <- sprintf("c%d", 1:4)
  x <- expr_writer(4)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- decode_all(x$path)
  expect_identical(d$index$max, c(0, -1, 7, 0))
  expect_identical(d$index$nnz, c(2L, 4L, 2L, 0L))
  expect_identical(d$index$mean, c(-1, -2.75, 2.25, 0))
})

test_that("a gene with no non-zero value takes no bytes and points nowhere", {
  mat <- rand_expr(10, 50, seed = 3)
  mat[c(2, 5, 10), ] <- 0
  mat <- Matrix::drop0(mat)
  x <- expr_writer(50)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- expect_matrix_roundtrip(x$path, mat)
  empty <- which(d$index$nnz == 0)
  expect_identical(empty, c(2L, 5L, 10L))
  expect_true(all(d$index$chunk[empty] == 0L))
  expect_true(all(d$index$offset[empty] == 0L))
  total <- sum(d$index$nnz) * 8
  sizes <- vapply(
    seq_len(d$entry$n_chunks) - 1,
    function(k) length(gz_bytes(file.path(x$path, cnx_chunk_path("000", k)))),
    0
  )
  expect_identical(sum(sizes), total)
})

test_that("a matrix with no non-zero value has no chunks", {
  mat <- Matrix::sparseMatrix(
    i = integer(),
    j = integer(),
    x = numeric(),
    dims = c(3, 4),
    dimnames = list(c("a", "b", "c"), sprintf("c%d", 1:4))
  )
  x <- expr_writer(4)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- decode_all(x$path)
  expect_identical(d$entry$n_chunks, 0L)
  expect_identical(d$index$nnz, c(0L, 0L, 0L))
  expect_false(dir.exists(file.path(x$path, "expr", "000", "c")))
})

test_that("small genes share a chunk until it reaches the target size", {
  withr::local_options(cerebro.cnx_chunk_bytes = 1000)
  # every gene has 25 entries = 200 bytes; five of them reach 1000
  mat <- Matrix::sparseMatrix(
    i = rep(1:12, each = 25),
    j = rep(1:25, 12),
    x = 1,
    dims = c(12, 40),
    dimnames = list(sprintf("g%d", 1:12), sprintf("c%d", 1:40))
  )
  x <- expr_writer(40)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- expect_matrix_roundtrip(x$path, mat)
  expect_identical(d$index$chunk, c(rep(0L, 5), rep(1L, 5), rep(2L, 2)))
  expect_identical(d$index$offset, c(0:4, 0:4, 0:1) * 200L)
  expect_identical(d$entry$n_chunks, 3L)
})

test_that("a gene larger than the target gets a chunk of its own", {
  withr::local_options(cerebro.cnx_chunk_bytes = 1000)
  big <- 200 # 1600 bytes
  i <- c(rep(1, 10), rep(2, big), rep(3, 10), rep(4, 10))
  j <- c(1:10, seq_len(big), 1:10, 1:10)
  mat <- Matrix::sparseMatrix(
    i = i,
    j = j,
    x = 1,
    dims = c(4, 250),
    dimnames = list(c("a", "big", "c", "d"), sprintf("c%d", 1:250))
  )
  x <- expr_writer(250)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- expect_matrix_roundtrip(x$path, mat)
  # a (80 bytes) waits, big takes its own chunk, c and d follow in the next
  expect_identical(d$index$chunk, c(0L, 1L, 2L, 2L))
  expect_identical(d$index$offset, c(0L, 0L, 0L, 80L))
  expect_identical(d$entry$n_chunks, 3L)
})

test_that("a dense matrix and a data frame are accepted", {
  dense <- matrix(
    c(0, 1.5, 0, 2, 0, 3, 4, 0, 0),
    3,
    dimnames = list(c("a", "b", "c"), c("c1", "c2", "c3"))
  )
  x <- expr_writer(3)
  x$w$write_expression(dense, name = "dense")
  y <- expr_writer(3)
  y$w$write_expression(as.data.frame(dense))
  x$w$finalize()
  y$w$finalize()
  d1 <- decode_all(x$path)
  d2 <- decode_all(y$path)
  expect_identical(d1$genes, d2$genes)
  expect_identical(d1$index$nnz, c(2L, 1L, 1L))
})

test_that("values are f32: tiny values that round to zero are dropped", {
  mat <- matrix(
    c(1e-60, 0.1, 1, 0),
    2,
    dimnames = list(c("a", "b"), c("c1", "c2"))
  )
  x <- expr_writer(2)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- decode_all(x$path)
  expect_identical(d$index$nnz, c(1L, 1L))
  expect_identical(d$genes$a$rows, 1L)
  expect_identical(d$genes$a$vals, cnx_round_f32(1))
  expect_identical(d$genes$b$vals, cnx_round_f32(0.1))
})

test_that("explicit zeros in a sparse matrix are not stored", {
  mat <- Matrix::sparseMatrix(
    i = c(1, 1, 2),
    j = c(1, 2, 2),
    x = c(0, 5, 0),
    dims = c(2, 3),
    dimnames = list(c("a", "b"), c("c1", "c2", "c3"))
  )
  expect_identical(length(mat@x), 3L)
  x <- expr_writer(3)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- decode_all(x$path)
  expect_identical(d$index$nnz, c(1L, 0L))
  expect_identical(d$genes$a$rows, 1L)
})

test_that("column names put the cells in order; missing ones are refused", {
  mat <- rand_expr(5, 8, density = 0.5, seed = 4)
  shuffled <- mat[, c(3, 1, 2, 8, 7, 6, 5, 4)]
  x <- expr_writer(8)
  x$w$write_expression(shuffled)
  x$w$finalize()
  expect_matrix_roundtrip(x$path, mat)
  y <- expr_writer(8)
  bad <- mat
  colnames(bad)[1] <- "nope"
  expect_error(y$w$write_expression(bad), class = "cnx_bad_expression")
})

test_that("bad expression input is refused and leaves no data set", {
  mat <- rand_expr(4, 6, density = 0.5)
  chk <- function(...) {
    x <- expr_writer(6)
    expect_error(x$w$write_expression(...), class = "cnx_bad_expression")
    expect_false(dir.exists(x$path))
  }
  nan <- mat
  nan[1, 1] <- NaN
  chk(nan)
  inf <- mat
  inf[1, 1] <- Inf
  chk(inf)
  chk(mat[, 1:5]) # wrong cell count
  chk(mat, gene_names = c("a", "b", "c")) # wrong gene count
  chk(mat, gene_names = c("a", "b", "b", "c")) # repeated
  chk(mat, gene_names = c("a", "", "c", "d")) # empty
  nonames <- mat
  rownames(nonames) <- NULL
  chk(nonames)
  huge <- mat
  huge[1, 1] <- 1e300
  chk(huge)
  chk(1:6)
})

test_that("gene_names overrides the row names; names are kept as given", {
  mat <- rand_expr(3, 5, density = 0.8, seed = 5)
  x <- expr_writer(5)
  x$w$write_expression(
    mat,
    gene_names = c("GeneA", "Gene.B", "Gene-C"),
    assay = "RNA",
    layer = "data"
  )
  x$w$finalize()
  d <- decode_all(x$path)
  expect_identical(names(d$genes), c("GeneA", "Gene.B", "Gene-C"))
  expect_identical(d$entry$assay, "RNA")
  expect_identical(d$entry$layer, "data")
  expect_identical(d$entry$n_genes, 3L)
  expect_identical(d$entry$value_dtype, "f32")
  expect_identical(d$entry$codec, "gzip")
  expect_identical(d$entry$chunk_path, "expr/000/c/{d}/{n}.bin.gz")
})

test_that("the data set lists no chunk one by one but checks them all", {
  mat <- rand_expr(60, 300, density = 0.3, seed = 6)
  withr::local_options(cerebro.cnx_chunk_bytes = 5000)
  x <- expr_writer(300)
  x$w$write_expression(mat)
  x$w$finalize()
  d <- decode_all(x$path)
  expect_gt(d$entry$n_chunks, 3L)
  manifest <- d$manifest
  expect_identical(cnx_check_files(x$path, manifest), character())
  # damage one chunk: shorter file
  victim <- file.path(x$path, cnx_chunk_path("000", 1))
  writeBin(readBin(victim, "raw", 10), victim)
  problems <- cnx_check_files(x$path, manifest)
  expect_length(problems, 1L)
  expect_match(problems, "size differs: expr/000/c/000/000001.bin.gz")
  # an extra file nobody listed
  writeBin(raw(3), file.path(x$path, "expr", "000", "stray.bin"))
  expect_match(
    paste(cnx_check_files(x$path, manifest), collapse = "|"),
    "not in the manifest"
  )
})

test_that("two feature spaces get their own ids and folders", {
  a <- rand_expr(5, 10, density = 0.5, seed = 7)
  b <- rand_expr(7, 10, density = 0.5, seed = 8)
  x <- expr_writer(10)
  x$w$write_expression(a, name = "RNA")
  x$w$write_expression(b, name = "Spatial")
  expect_error(
    x$w$write_expression(b, name = "RNA"),
    class = "cnx_duplicate_name"
  )
})

test_that("two feature spaces are written side by side", {
  a <- rand_expr(5, 10, density = 0.5, seed = 7)
  b <- rand_expr(7, 10, density = 0.5, seed = 8)
  x <- expr_writer(10)
  x$w$write_expression(a, name = "RNA")
  x$w$write_expression(b, name = "Spatial")
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(vapply(m$expression, function(e) e$id, ""), c("000", "001"))
  expect_true(file.exists(file.path(x$path, "expr", "001", "index.bin")))
  expect_true("expression" %in% unlist(m$pages))
})

test_that("the same matrix writes the same bytes", {
  mat <- rand_expr(40, 200, seed = 9)
  one <- function() {
    x <- expr_writer(200)
    x$w$write_expression(mat)
    x$w$finalize()
    x$path
  }
  a <- one()
  b <- one()
  on.exit(unlink(dirname(c(a, b)), recursive = TRUE))
  fa <- list.files(a, recursive = TRUE)
  expect_identical(fa, list.files(b, recursive = TRUE))
  fa <- setdiff(fa, "build.json")
  expect_identical(
    unname(tools::md5sum(file.path(a, fa))),
    unname(tools::md5sum(file.path(b, fa)))
  )
})

test_that("the chunk size option is checked", {
  withr::local_options(cerebro.cnx_chunk_bytes = -1)
  expect_error(cnx_chunk_bytes(), class = "cnx_bad_option")
})

test_that("chunk paths group a thousand chunks to a folder", {
  expect_identical(cnx_chunk_path("000", 0), "expr/000/c/000/000000.bin.gz")
  expect_identical(cnx_chunk_path("001", 999), "expr/001/c/000/000999.bin.gz")
  expect_identical(cnx_chunk_path("000", 1000), "expr/000/c/001/001000.bin.gz")
  expect_identical(
    cnx_chunk_path("000", 123456),
    "expr/000/c/123/123456.bin.gz"
  )
})
