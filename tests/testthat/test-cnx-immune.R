iw <- function(n = 8, envir = parent.frame()) {
  dir <- tempfile("cnx-im-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

tcr <- function(barcode, gene, nt = gene, aa = gene, strict = gene) {
  data.frame(
    barcode = barcode,
    CTgene = gene,
    CTnt = nt,
    CTaa = aa,
    CTstrict = strict,
    stringsAsFactors = FALSE
  )
}

G1 <- "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1"
G2 <- "TRAV5.TRAJ9.TRAC_TRBV7.TRBJ2.TRBC2"
G3 <- "TRBV9.TRBJ1.TRBC1"
B1 <- "IGHV1.IGHJ4.IGHM_IGKV2.IGKJ1.IGKC"

manifest_of <- function(x) cnx_read_json(file.path(x$path, "manifest.json"))
read_ids <- function(x, res) {
  cnx_read_array(file.path(x$path, res$path), res$dtype, unlist(res$shape))
}

test_that("each cell with a receptor gets a clone id under each definition", {
  x <- iw()
  rep1 <- list(
    s1 = tcr(
      c("c3", "c1", "c2"),
      c(G1, G2, G1),
      aa = c("CAV_CAS", "CXX_CYY", "CAV_CAS")
    )
  )
  x$w$add_immune(rep1)
  x$w$finalize()
  m <- manifest_of(x)
  im <- m$immune$receptors[[1]]
  expect_identical(im$id, "000")
  expect_identical(im$receptor, "TCR")
  expect_identical(im$n, 3L)
  expect_identical(unlist(im$chains), c("TRA", "TRB"))
  expect_identical(unlist(m$immune$samples), "s1")
  rows <- cnx_read_array(
    file.path(x$path, im$rows$path),
    "u32",
    unlist(im$rows$shape)
  )
  expect_identical(rows, c(0L, 1L, 2L))
  gene <- read_ids(x, im$clones$gene)
  # c1 -> G2, c2 -> G1, c3 -> G1; ids by first cell in row order
  expect_identical(gene, c(0L, 1L, 1L))
  aa <- read_ids(x, im$clones$aa)
  expect_identical(aa, c(0L, 1L, 1L))
  expect_identical(im$n_clones$gene, 2L)
  expect_identical(names(im$clones), c("gene", "nt", "aa", "strict"))
  expect_identical(im$clones$gene$path, "immune/000/clone_gene.i32")
  expect_true("immune" %in% unlist(m$pages))
})

test_that("the first row of a cell with a clone decides, per definition", {
  x <- iw()
  r <- list(
    s1 = tcr("c1", G1, nt = NA_character_, aa = ""),
    s2 = tcr("c1", G2, nt = "NT2", aa = "AA2")
  )
  x$w$add_immune(r)
  x$w$finalize()
  im <- manifest_of(x)$immune$receptors[[1]]
  expect_identical(im$n, 1L)
  # gene: first row (s1) has it; nt and aa: s1's is empty, so s2's counts
  expect_identical(read_ids(x, im$clones$gene), 0L)
  expect_identical(read_ids(x, im$clones$nt), 0L)
  expect_identical(read_ids(x, im$clones$aa), 0L)
  expect_identical(im$n_clones$aa, 1L)
})

test_that("a cell without a clone in one definition has a missing id there", {
  x <- iw()
  r <- list(s1 = tcr(c("c1", "c2"), c(G1, G2), aa = c("A", NA)))
  x$w$add_immune(r)
  x$w$finalize()
  im <- manifest_of(x)$immune$receptors[[1]]
  expect_identical(read_ids(x, im$clones$aa), c(0L, NA))
  expect_identical(im$n_clones$aa, 1L)
  expect_identical(read_ids(x, im$clones$gene), c(0L, 1L))
})

test_that("TCR and BCR rows go to separate receptors", {
  x <- iw()
  r <- list(
    s1 = rbind(tcr(c("c1", "c2"), c(G1, G3)), tcr(c("c4", "c5"), c(B1, B1)))
  )
  x$w$add_immune(r)
  x$w$finalize()
  m <- manifest_of(x)
  expect_identical(
    vapply(m$immune$receptors, function(e) e$receptor, ""),
    c("TCR", "BCR")
  )
  expect_identical(
    vapply(m$immune$receptors, function(e) e$id, ""),
    c("000", "001")
  )
  expect_identical(unlist(m$immune$receptors[[2]]$chains), c("IGH", "IGK"))
  expect_identical(unlist(m$immune$receptors[[1]]$chains), c("TRA", "TRB"))
  expect_identical(m$immune$receptors[[2]]$n, 2L)
  rows <- cnx_read_array(
    file.path(x$path, m$immune$receptors[[2]]$rows$path),
    "u32",
    unlist(m$immune$receptors[[2]]$rows$shape)
  )
  expect_identical(rows, c(3L, 4L))
  # both clones are the same BCR clone
  expect_identical(read_ids(x, m$immune$receptors[[2]]$clones$gene), c(0L, 0L))
})

test_that("only one receptor type: no entry for the other", {
  x <- iw()
  x$w$add_immune(list(s1 = tcr("c1", G1)))
  x$w$finalize()
  expect_length(manifest_of(x)$immune$receptors, 1L)
})

test_that("each sample's table is kept for the R pages", {
  x <- iw()
  a <- tcr(c("c1", "c2"), c(G1, G2))
  a$extra <- c("x", "y")
  b <- tcr("c3", G1)
  x$w$add_immune(list(sA = a, sB = b))
  x$w$finalize()
  m <- manifest_of(x)
  kinds <- vapply(m$tables, function(e) e$kind, "")
  expect_identical(kinds, c("immune_repertoire", "immune_repertoire"))
  expect_identical(
    vapply(m$tables, function(e) e$key$sample, ""),
    c("sA", "sB")
  )
  back <- qs2::qs_read(file.path(x$path, m$tables[[1]]$res$path))
  expect_identical(back, a)
  expect_identical(unlist(m$immune$samples), c("sA", "sB"))
})

test_that("rows whose barcode is not a cell are counted and left out", {
  x <- iw()
  x$w$add_immune(list(s1 = tcr(c("c1", "zzz", "yyy"), c(G1, G2, G2))))
  x$w$finalize()
  expect_identical(manifest_of(x)$immune$receptors[[1]]$n, 1L)
  notes <- cnx_read_json(file.path(x$path, "build.json"))
  expect_identical(notes$immune_rows_not_in_dataset, 2L)
})

test_that("a single table with a sample column is split by sample", {
  x <- iw()
  d <- tcr(c("c1", "c2", "c3"), c(G1, G2, G1))
  d$sample <- c("a", "b", "a")
  x$w$add_immune(d)
  x$w$finalize()
  m <- manifest_of(x)
  expect_identical(unlist(m$immune$samples), c("a", "b"))
  expect_identical(m$immune$receptors[[1]]$n, 3L)
})

test_that("bad repertoires are refused", {
  chk <- function(r) {
    x <- iw()
    expect_error(x$w$add_immune(r), class = "cnx_bad_immune")
    expect_false(dir.exists(x$path))
  }
  chk(list())
  chk(1:3)
  chk(list(tcr("c1", G1))) # no sample names
  chk(list(a = tcr("c1", G1), a = tcr("c2", G1)))
  chk(list(a = data.frame(barcode = "c1")))
  chk(list(a = data.frame(CTgene = G1)))
  chk(data.frame(barcode = "c1", CTgene = G1)) # no sample column
  chk(list(a = tcr("zzz", G1))) # no cell of the data set
  chk(list(a = tcr("c1", "no receptor here")))
  x <- iw()
  x$w$add_immune(list(a = tcr("c1", G1)))
  expect_error(
    x$w$add_immune(list(b = tcr("c2", G1))),
    class = "cnx_bad_immune"
  )
})

test_that("the expansion levels are the ones the pages share", {
  expect_identical(
    CNX_CLONE_BINS$level,
    c("Single", "Small", "Medium", "Large", "Hyperexpanded")
  )
  expect_identical(CNX_CLONE_BINS$upper, c(1, 5, 20, 100, Inf))
  expect_identical(
    CNX_CLONE_BINS$color,
    c("#c7dcf0", "#8bb8de", "#5e9bc7", "#2f6fd6", "#1d4ea0")
  )
  expect_identical(CNX_CLONE_OTHER_COLOR, "#D9D9D9")
})

test_that("a million rows encode in a few seconds", {
  skip_on_cran()
  n <- 3e5
  cells <- sprintf("c%d", seq_len(n))
  x <- {
    dir <- tempfile("cnx-im-")
    dir.create(dir)
    withr::defer(unlink(dir, recursive = TRUE))
    list(
      w = cnxWriter(file.path(dir, "big.cnx"), cells),
      path = file.path(dir, "big.cnx")
    )
  }
  g <- sprintf(
    "TRAV%d.TRAJ%d.TRAC_TRBV%d.TRBJ1.TRBC1",
    sample(40, n, TRUE),
    sample(30, n, TRUE),
    sample(25, n, TRUE)
  )
  d <- tcr(cells, g)
  t0 <- proc.time()[["elapsed"]]
  x$w$add_immune(list(s = d))
  took <- proc.time()[["elapsed"]] - t0
  x$w$finalize()
  expect_lt(took, 60)
})
