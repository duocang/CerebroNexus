# A small CNX data set with every kind of content, built from a seed (spec 11).
# Everything is made from `set.seed(seed)` and fixed vectors, so the same call
# writes the same bytes on every platform.
#
#   x <- cnx_test_dataset(path, n_cells = 300, with = "all")
#
# `with` is "all" or some of "meta", "projection", "expression", "spatial",
# "trajectory", "immune", "hla", "trekker", "tables", "defaults". The columns
# and genes are named so that tests can look them up:
#   cells    "CELL000001-1", ...
#   meta     cluster (6 levels, group), sample (3, group), cell_type (4, group,
#            with colours), nUMI (double), nGene (integer), percent_mt (double
#            with missing values), keep (logical)
#   genes    "G001" ... ; "G001" to "G008" are expressed in every cell
#   spatial  two sections ("s_a", "s_b"), a PNG on the first
CNX_TEST_PARTS <- c(
  "meta",
  "projection",
  "expression",
  "spatial",
  "trajectory",
  "immune",
  "hla",
  "trekker",
  "tables",
  "defaults"
)

cnx_test_cells <- function(n) sprintf("CELL%06d-1", seq_len(n))

cnx_test_matrix <- function(n_genes, n_cells, seed = 1, density = 0.15) {
  set.seed(seed)
  genes <- sprintf("G%03d", seq_len(n_genes))
  dense <- matrix(0, n_genes, n_cells)
  hit <- matrix(stats::runif(n_genes * n_cells) < density, n_genes, n_cells)
  hit[seq_len(min(8L, n_genes)), ] <- TRUE
  dense[hit] <- round(stats::rexp(sum(hit), 0.5) + 0.1, 3)
  dimnames(dense) <- list(genes, cnx_test_cells(n_cells))
  methods::as(dense, "CsparseMatrix")
}

cnx_test_dataset <- function(
  path,
  n_cells = 300,
  n_genes = 120,
  with = "all",
  seed = 1,
  overwrite = FALSE
) {
  if (identical(with, "all")) {
    with <- CNX_TEST_PARTS
  }
  stopifnot(all(with %in% CNX_TEST_PARTS))
  cells <- cnx_test_cells(n_cells)
  w <- cnxWriter(path, cells, overwrite = overwrite)
  set.seed(seed)
  has <- function(x) x %in% with
  cluster <- as.character(1 + (seq_len(n_cells) - 1) %% 6)
  sample <- c("s1", "s2", "s3")[
    1 + (seq_len(n_cells) - 1) %/% ceiling(n_cells / 3)
  ]
  cell_type <- c("T cell", "B cell", "Myeloid", "NK")[
    1 + (seq_len(n_cells) - 1) %% 4
  ]
  n_umi <- round(stats::rlnorm(n_cells, 8, 0.4))
  w$dataset("test", organism = "human", description = "a test data set")
  if (has("meta")) {
    w$add_meta("cluster", cluster, group = TRUE)
    w$add_meta("sample", sample, group = TRUE)
    w$add_meta(
      "cell_type",
      cell_type,
      group = TRUE,
      colors = c(
        `T cell` = "#1B9E77",
        `B cell` = "#D95F02",
        Myeloid = "#7570B3",
        NK = "#E7298A"
      )
    )
    w$add_meta("nUMI", as.numeric(n_umi))
    w$add_meta(
      "nGene",
      as.integer(pmin(n_umi, round(stats::runif(n_cells, 500, 3000))))
    )
    mt <- round(stats::runif(n_cells, 0, 15), 2)
    mt[seq(7, n_cells, by = 25)] <- NA
    w$add_meta("percent_mt", mt)
    w$add_meta("keep", rep(c(TRUE, TRUE, FALSE), length.out = n_cells))
    w$set_groups(main_group = "cluster")
  }
  if (has("projection")) {
    w$add_projection(
      "umap",
      cbind(UMAP_1 = stats::rnorm(n_cells), UMAP_2 = stats::rnorm(n_cells))
    )
    w$add_projection("pca", matrix(stats::rnorm(3 * n_cells), ncol = 3))
  }
  if (has("expression")) {
    w$write_expression(cnx_test_matrix(n_genes, n_cells, seed))
  }
  if (has("spatial")) {
    half <- n_cells %/% 2
    png_file <- file.path(dirname(path), "he.png")
    png::writePNG(array(0.5, c(60, 80, 3)), png_file)
    w$add_section(
      "s_a",
      rows = seq_len(half),
      xy = cbind(stats::runif(half, 0, 80), stats::runif(half, 0, 60)),
      images = list(list(file = png_file, label = "he"))
    )
    w$add_section(
      "s_b",
      rows = (half + 1):n_cells,
      xy = cbind(
        stats::runif(n_cells - half, 0, 80),
        stats::runif(n_cells - half, 0, 60)
      )
    )
    if (has("meta")) {
      w$set_spatial(sample_column = "sample")
    }
  }
  if (has("trajectory")) {
    k <- n_cells %/% 3
    w$add_trajectory(
      "paga",
      "paga_1",
      rows = seq_len(k),
      xy = cbind(stats::rnorm(k), stats::rnorm(k)),
      pseudotime = seq(0, 1, length.out = k),
      state = rep(c("a", "b", "c"), length.out = k)
    )
  }
  if (has("immune") || has("hla")) {
    m <- min(n_cells, 120L)
    cdr3 <- c(
      "CASSLGQAYEQYF",
      "CASSLGQAYEQYY",
      "CASSLGQGYEQYF",
      "CASRDRGNTEAFF",
      "CASRDRGNTEAFY",
      "CASSIRSSYEQYF"
    )
    rep_one <- function(first, last, label) {
      n <- last - first + 1L
      data.frame(
        barcode = cells[first:last],
        CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
        CTnt = paste0("nt", rep(1:8, length.out = n)),
        CTaa = paste("CAVXX", rep(cdr3, length.out = n), sep = "_"),
        CTstrict = paste0("TRAV1.TRBV3.", rep(1:8, length.out = n)),
        sample = label,
        stringsAsFactors = FALSE
      )
    }
    repertoire <- list(
      s1 = rep_one(1L, m %/% 2L, "s1"),
      s2 = rep_one(m %/% 2L + 1L, m, "s2")
    )
  }
  if (has("immune")) {
    w$add_immune(repertoire)
  }
  if (has("hla")) {
    w$add_hla(
      repertoire,
      typing = list(
        s1 = c("HLA-A*02:01", "HLA-B*07:02"),
        s2 = c("HLA-A*01:01")
      ),
      tcr_selection = "synthetic"
    )
  }
  if (has("trekker")) {
    k <- min(n_cells, 60L)
    w$add_trekker(
      cells[seq_len(k)],
      cbind(stats::runif(k, 0, 9000), -stats::runif(k, 0, 9000)),
      cbind(stats::rnorm(k), stats::rnorm(k)),
      as.character(seq_len(k) %% 3),
      c("ExN", "InN", "Oligo")[seq_len(k) %% 3 + 1],
      fields = list(purity = list(values = stats::runif(k), label = "Purity")),
      qc = list(total_nuclei = k)
    )
  }
  if (has("tables")) {
    w$add_table(
      "marker_genes",
      list(method = "seurat", group = "cluster"),
      data.frame(
        group = rep(as.character(1:6), each = 2),
        gene = sprintf("G%03d", 1:12),
        avg_log2FC = round(seq(2, 0.5, length.out = 12), 3),
        stringsAsFactors = FALSE
      ),
      metric = "avg_log2FC",
      group_by = "cluster"
    )
    w$add_table(
      "samples",
      NULL,
      data.frame(
        sample = c("s1", "s2", "s3"),
        n_cells = as.integer(table(sample))
      )
    )
    w$add_gene_lists(list(markers = c("G001", "G002"), other = "G010"))
  }
  if (has("defaults") && has("meta") && has("projection")) {
    w$set_defaults(
      projection = "umap",
      color_by = "cell_type",
      point_size = 4,
      metrics = list(nUMI = "nUMI", nGene = "nGene"),
      display = list(spatial_layout = "grid"),
      immune_tabs = c("Abundance", "Diversity")
    )
  }
  fingerprint <- w$finalize()
  list(path = path, fingerprint = fingerprint, cells = cells, n_cells = n_cells)
}
