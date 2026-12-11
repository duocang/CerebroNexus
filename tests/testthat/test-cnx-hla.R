skip_if_not_installed("igraph")
skip_if_not_installed("stringdist")

hw <- function(n = 12, envir = parent.frame()) {
  dir <- tempfile("cnx-hla-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

# one TRA and one TRB chain per cell; `trb` is the TRB CDR3
tcr_frame <- function(barcode, trb, tra = rep("CAVXXXX", length(trb))) {
  data.frame(
    barcode = barcode,
    CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
    CTnt = NA_character_,
    CTaa = paste(tra, trb, sep = "_"),
    CTstrict = NA_character_,
    stringsAsFactors = FALSE
  )
}

# A: three CDR3s in one motif (1 joined to 2 and 3), B: a pair, one alone
TRB <- c(
  "CASSLGQAYEQYF", # c1
  "CASSLGQAYEQYY", # c2
  "CASSLGQGYEQYF", # c3
  "CASSLGQAYEQYF", # c4 (same as c1)
  "CASRDRGNTEAFF", # c5
  "CASRDRGNTEAFY", # c6
  "CASSWWWWWWQYF" # c7
)

manifest_of <- function(x) cnx_read_json(file.path(x$path, "manifest.json"))
read_part <- function(x, res, name) {
  out <- cnx_read_packed(
    file.path(x$path, res$path),
    res$parts,
    res$codec %||% "none"
  )
  out[[name]]
}

test_that("the network has the nodes, edges and motifs of the Hamming-1 rule", {
  x <- hw()
  x$w$add_hla(list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB)))
  x$w$finalize()
  m <- manifest_of(x)
  expect_true("hla" %in% unlist(m$pages))
  ch <- m$hla$chains[[1]]
  expect_identical(ch$chain, "TRA")
  trb <- m$hla$chains[[2]]
  expect_identical(trb$chain, "TRB")
  expect_identical(trb$status, "ok")
  expect_identical(trb$n_nodes, 6L)
  expect_identical(trb$n_edges, 3L)
  expect_identical(trb$n_components, 3L)
  expect_identical(trb$n_motifs, 2L)
  expect_identical(trb$default_min_nodes, 2L)
  expect_identical(trb$n_shown, 5L)
  expect_identical(trb$n_cells, 7L)

  tsv <- utils::read.delim(
    gzfile(file.path(x$path, trb$nodes$path)),
    stringsAsFactors = FALSE
  )
  expect_identical(nrow(tsv), 6L)
  expect_true(all(
    c("node_id", "cdr3", "v_gene", "j_gene", "motif_consensus") %in% names(tsv)
  ))
  g <- trb$graph
  count <- read_part(x, g, "count")
  expect_equal(sum(count), 7)
  expect_equal(count[match("CASSLGQAYEQYF", tsv$cdr3)], 2)
  edges <- matrix(read_part(x, g, "edges"), ncol = 2, byrow = TRUE)
  expect_identical(nrow(edges), 3L)
  joined <- apply(edges, 1, function(e) {
    paste(sort(tsv$cdr3[e + 1]), collapse = "|")
  })
  expect_true("CASSLGQAYEQYF|CASSLGQAYEQYY" %in% joined)
  expect_true("CASSLGQAYEQYF|CASSLGQGYEQYF" %in% joined)
  expect_true("CASRDRGNTEAFF|CASRDRGNTEAFY" %in% joined)
  comp <- read_part(x, g, "comp")
  expect_identical(length(unique(comp)), 3L)
  expect_identical(
    comp[tsv$cdr3 == "CASSLGQAYEQYY"],
    comp[tsv$cdr3 == "CASSLGQGYEQYF"]
  )
  cluster <- read_part(x, g, "cluster")
  expect_true(is.na(cluster[tsv$cdr3 == "CASSWWWWWWQYF"]))
  expect_false(anyNA(cluster[tsv$cdr3 != "CASSWWWWWWQYF"]))
  xy <- matrix(read_part(x, g, "xy"), ncol = 2, byrow = TRUE)
  expect_identical(dim(xy), c(6L, 2L))
  expect_false(anyNA(xy))
})

test_that("the members of a node are the rows of the cells that carry it", {
  x <- hw()
  x$w$add_hla(list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB)))
  x$w$finalize()
  trb <- manifest_of(x)$hla$chains[[2]]
  tsv <- utils::read.delim(
    gzfile(file.path(x$path, trb$nodes$path)),
    stringsAsFactors = FALSE
  )
  start <- read_part(x, trb$members, "start")
  rows <- read_part(x, trb$members, "rows")
  expect_identical(length(start), 7L)
  expect_identical(length(rows), 7L)
  at <- match("CASSLGQAYEQYF", tsv$cdr3)
  expect_equal(rows[(start[at] + 1):start[at + 1]], c(0, 3))
  at <- match("CASRDRGNTEAFY", tsv$cdr3)
  expect_equal(rows[(start[at] + 1):start[at + 1]], 5)
})

test_that("the graph is the one the Shiny code builds, with the same layout", {
  x <- hw()
  rep1 <- list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB))
  x$w$add_hla(rep1)
  x$w$finalize()
  trb <- manifest_of(x)$hla$chains[[2]]
  ir <- hla_annotate_ir_metadata(rep1, NULL)
  seg <- hla_parse_ir_segments(ir, "TRB")
  ref <- hla_build_motif_graph_raw(
    seg,
    meta_cols = "sample",
    context_col = NULL
  )
  expect_equal(trb$n_nodes, igraph::vcount(ref))
  expect_equal(trb$n_edges, igraph::ecount(ref))
  tsv <- utils::read.delim(
    gzfile(file.path(x$path, trb$nodes$path)),
    stringsAsFactors = FALSE
  )
  at <- match(tsv$node_id, igraph::V(ref)$node_id)
  xy <- matrix(read_part(x, trb$graph, "xy"), ncol = 2, byrow = TRUE)
  expect_equal(xy[, 1], igraph::V(ref)$layout_x[at], tolerance = 1e-5)
  expect_equal(xy[, 2], igraph::V(ref)$layout_y[at], tolerance = 1e-5)
})

test_that("the node table carries the metadata of the groups", {
  x <- hw()
  x$w$add_meta(
    "cell_type",
    rep(c("CD8 T", "CD4 T"), length.out = 12),
    group = TRUE
  )
  x$w$add_meta("sample", rep("s1", 12), group = TRUE)
  x$w$set_groups(main_group = "sample")
  md <- data.frame(
    cell_type = rep(c("CD8 T", "CD4 T"), length.out = 12),
    sample = "s1"
  )
  x$w$add_hla(
    list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB)),
    metadata = md,
    lineage_column = "cell_type"
  )
  x$w$finalize()
  h <- manifest_of(x)$hla
  expect_identical(h$lineage_column, "cell_type")
  expect_true(h$lineage_declared)
  expect_identical(h$color_levels$cell_type, 2L)
  expect_identical(unlist(h$initial_samples), "s1")
  expect_identical(unlist(h$filters$sample), "s1")
  trb <- h$chains[[2]]
  expect_true(all(
    c("cell_type", "cell_type_dist", "mhc_context", "sample_origin") %in%
      unlist(trb$node_columns)
  ))
  tsv <- utils::read.delim(
    gzfile(file.path(x$path, trb$nodes$path)),
    stringsAsFactors = FALSE
  )
  expect_true(all(
    tsv$mhc_context %in% c("Class I", "Class II", "Mixed", "Unknown")
  ))
})

test_that("a lineage column is found when none is declared", {
  x <- hw()
  x$w$add_meta(
    "cell_type",
    rep(c("CD8 T", "CD4 T"), length.out = 12),
    group = TRUE
  )
  x$w$set_groups(main_group = "cell_type")
  x$w$add_hla(
    list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB)),
    metadata = data.frame(cell_type = rep(c("CD8 T", "CD4 T"), length.out = 12))
  )
  x$w$finalize()
  h <- manifest_of(x)$hla
  expect_identical(h$lineage_column, "cell_type")
  expect_false(h$lineage_declared)
})

test_that("the typing goes to a table and the declarations to the manifest", {
  x <- hw()
  x$w$add_hla(
    list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB)),
    typing = list(s1 = c("HLA-A*02:01", "HLA-B*07:02")),
    tcr_selection = "synthetic",
    tcr_selection_detail = "demo",
    observation_unit = "analysis_unit",
    receptor_key = "v_gene+cdr3"
  )
  x$w$finalize()
  m <- manifest_of(x)
  h <- m$hla
  expect_true(h$typing)
  expect_identical(h$tcr_selection, "synthetic")
  expect_identical(h$tcr_selection_detail, "demo")
  expect_identical(h$observation_unit, "analysis_unit")
  expect_identical(h$receptor_key, "v_gene+cdr3")
  kinds <- vapply(m$tables, function(t) t$kind, "")
  expect_true("hla_typing" %in% kinds)
  tab <- qs2::qs_read(file.path(
    x$path,
    m$tables[[which(kinds == "hla_typing")]]$res$path
  ))
  expect_true(all(c("sample", "locus", "allele") %in% names(tab)))
  expect_identical(sort(tab$allele), c("HLA-A*02:01", "HLA-B*07:02"))
})

test_that("without typing or declarations the manifest says so", {
  x <- hw()
  x$w$add_hla(list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB)))
  x$w$finalize()
  h <- manifest_of(x)$hla
  expect_false(h$typing)
  expect_null(h$tcr_selection)
  expect_null(h$lineage_column)
  expect_identical(h$observation_unit, "cell")
  expect_identical(h$receptor_key, "cdr3")
})

test_that("a repertoire that is too large for a graph is recorded, not built", {
  n <- 2600
  set.seed(7)
  aa <- c("A", "C", "D", "E", "F", "G", "H", "I", "K", "L")
  seqs <- unique(replicate(
    n + 200,
    paste0("CAS", paste(sample(aa, 10, TRUE), collapse = ""), "F")
  ))[seq_len(n)]
  x <- hw(n)
  x$w$add_hla(list(s1 = tcr_frame(sprintf("c%d", seq_len(n)), seqs)))
  x$w$finalize()
  trb <- manifest_of(x)$hla$chains[[2]]
  expect_identical(trb$status, "guard")
  expect_match(trb$message, "CDR3-length bin")
  expect_false(dir.exists(file.path(x$path, "hla", trb$id)))
})

test_that("rows outside the data set are counted and left out", {
  x <- hw(7)
  x$w$add_hla(list(
    s1 = tcr_frame(c(sprintf("c%d", 1:7), "zz"), c(TRB, "CASSLGQAYEQYF"))
  ))
  x$w$finalize()
  expect_identical(
    cnx_read_json(file.path(x$path, "build.json"))$hla_rows_not_in_dataset,
    2L
  )
  expect_identical(manifest_of(x)$hla$chains[[2]]$n_cells, 7L)
})

test_that("bad input is refused", {
  b <- function(...) {
    x <- hw()
    expect_error(x$w$add_hla(...), class = "cnx_bad_hla")
  }
  ok <- list(s1 = tcr_frame(sprintf("c%d", 1:7), TRB))
  b(ok, tcr_selection = "random")
  b(ok, observation_unit = "donor")
  b(ok, receptor_key = "v_gene")
  b(ok, lineage_column = "absent", metadata = data.frame(a = 1:12))
  b(ok, metadata = data.frame(a = 1:3))
  b(ok, typing = list(s1 = "not an allele"))
  bcr <- data.frame(
    barcode = c("c1", "c2"),
    CTgene = "IGHV1.IGHJ4.IGHM_IGKV2.IGKJ1.IGKC",
    CTaa = "CAR_CQQ",
    stringsAsFactors = FALSE
  )
  b(list(s1 = bcr))
  b(list(s1 = data.frame(barcode = "c1", CTgene = "TRBV1")))
  x <- hw()
  x$w$add_hla(ok)
  expect_error(x$w$add_hla(ok), class = "cnx_bad_hla")
})
