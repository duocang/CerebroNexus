# The fixed sample data set `tiny.cnx` (spec 11): 300 cells and every kind of
# content a CNX data set can hold, small enough to commit. The Viewer's
# protocol tests, the format document and the front end's decoders all read
# this one directory, so what is in it is part of the contract.
#
#   cnx_make_tiny(path, src)       build it at `path`; `src` is the directory
#                                  with the source pictures (`src/` here)
#
# To rebuild the committed copy (it is a plain regeneration; the test
# `test-cnx-tiny.R` fails when the writer starts to write other bytes):
#
#   Rscript tools/make_protocol_sample.R
#
# Everything is fixed: no random numbers beyond `set.seed()`, no clock. Only
# `build.json` (time, platform) differs between two runs.

cnx_make_tiny <- function(path, src, overwrite = FALSE) {
  n <- 300L
  cells <- sprintf("CELL%06d-1", seq_len(n))
  pic <- function(f) file.path(src, f)
  # eleven chunks or so, so the chunk list and the index mean something
  old <- options(cerebro.cnx_chunk_bytes = 3000)
  on.exit(options(old), add = TRUE)
  set.seed(20261211)

  w <- cnxWriter(path, cells, overwrite = overwrite)
  w$dataset(
    "tiny",
    organism = "human",
    description = "Fixed sample of the protocol tests",
    date_of_analysis = "2026-12-11",
    observation_unit = "cell",
    source = "synthetic"
  )

  # -- metadata ------------------------------------------------------------
  idx <- seq_len(n) - 1L
  cluster <- as.character(1 + idx %% 6)
  smp <- c("s1", "s2", "s3")[1 + idx %/% 100]
  cell_type <- c("T cell", "B cell", "Myeloid", "NK")[1 + idx %% 4]
  phase <- c("G1", "S", "G2M")[1 + idx %% 3]
  w$add_meta("cluster", cluster, group = TRUE)
  w$add_meta("sample", smp, group = TRUE)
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
  w$add_meta("phase", phase, group = TRUE)
  w$add_meta("roi", c("r1", "r2", "r3")[1 + idx %/% 100 %% 3])
  # a factor that keeps an unused level, and text with missing values
  w$add_meta(
    "batch",
    factor(c("b1", "b2")[1 + idx %% 2], levels = c("b1", "b2", "b3_unused"))
  )
  stage <- c("early", "late", NA)[1 + idx %% 3]
  w$add_meta("stage", stage)
  # more than 256 levels: the levels go to their own file and the codes to u16
  w$add_meta("barcode_label", sprintf("label %03d", idx))
  n_umi <- round(stats::rlnorm(n, 8, 0.4))
  w$add_meta("nUMI", as.numeric(n_umi))
  w$add_meta(
    "nGene",
    as.integer(pmin(n_umi, round(stats::runif(n, 500, 3000))))
  )
  mt <- round(stats::runif(n, 0, 15), 2)
  mt[seq(7, n, by = 25)] <- NA
  w$add_meta("percent_mt", mt)
  w$add_meta("keep", rep(c(TRUE, TRUE, FALSE), length.out = n))
  w$set_groups(main_group = "cluster", cell_cycle = "phase")
  w$set_spatial(sample_column = "sample", roi_column = "roi")

  # -- projections ---------------------------------------------------------
  w$add_projection(
    "umap",
    cbind(UMAP_1 = stats::rnorm(n), UMAP_2 = stats::rnorm(n))
  )
  w$add_projection("pca", matrix(stats::rnorm(3 * n), ncol = 3))
  tsne <- cbind(stats::rnorm(n, 5), stats::rnorm(n, -5))
  tsne[c(3, 40, 41), ] <- NA
  w$add_projection("tsne", tsne, axes = c("tSNE 1", "tSNE 2"))

  # -- expression: two feature spaces --------------------------------------
  rna <- cnx_tiny_matrix(120L, n, "G%03d", seed = 1)
  rna[120L, ] <- 0 # a gene that is nowhere
  w$write_expression(rna, name = "RNA", assay = "RNA", layer = "data")
  spatial_genes <- cnx_tiny_matrix(40L, n, "S%03d", seed = 2)
  w$write_expression(
    spatial_genes,
    name = "Spatial",
    assay = "Spatial",
    layer = "counts"
  )
  w$add_gene_lists(list(markers = c("G001", "G002"), other = "G010"))

  # -- spatial: a picture with three levels, outlines, molecules -----------
  half <- n %/% 2L
  tri <- function(cell, x0, y0, part = "a") {
    data.frame(
      cell = cell,
      x = x0 + c(0, 30, 15),
      y = y0 + c(0, 0, 30),
      part = part,
      stringsAsFactors = FALSE
    )
  }
  outlines <- do.call(
    rbind,
    c(
      lapply(1:20, function(i) tri(cells[i], 40 * (i %% 10), 40 * (i %/% 10))),
      list(tri(cells[1], 500, 500, part = "b"))
    )
  )
  mol <- data.frame(
    gene = sample(sprintf("G%03d", 1:10), 400, replace = TRUE),
    x = stats::runif(400, 0, 1030),
    y = stats::runif(400, 0, 700),
    stringsAsFactors = FALSE
  )
  w$add_section(
    "s_a",
    rows = seq_len(half),
    xy = cbind(stats::runif(half, 0, 1030), stats::runif(half, 0, 700)),
    expr = "RNA",
    point_size = 6,
    presets = list(rotation_degrees = 90, flip_x = TRUE),
    images = list(
      list(
        file = pic("he.png"),
        label = "he",
        affine = c(1, 0, 0, 1, 0, 0),
        roi = c(100, 900, 50, 600)
      ),
      list(
        file = pic("mask.png"),
        label = "mask",
        affine = c(10, 0, 0, 10, 20, 10)
      )
    ),
    boundaries = outlines,
    molecules = list(data = mol, total_count = 5000)
  )
  w$add_section(
    "s_b",
    rows = (half + 1L):n,
    xy = cbind(
      stats::runif(n - half, 0, 80),
      stats::runif(n - half, 0, 60)
    ),
    expr = "Spatial",
    y_axis = "up"
  )

  # -- trajectories --------------------------------------------------------
  k <- n %/% 3L
  w$add_trajectory(
    "paga",
    "paga_1",
    rows = seq_len(k),
    xy = cbind(stats::rnorm(k), stats::rnorm(k)),
    pseudotime = seq(0, 1, length.out = k),
    state = rep(c("a", "b", "c"), length.out = k),
    edges = cbind(c(0, 1, 1, 2), c(0, 0, 1, 1), c(1, 1, 2, 2), c(0, 1, 1, 2))
  )
  w$add_trajectory(
    "monocle2",
    "mono",
    rows = seq_len(80L),
    xy = cbind(stats::rnorm(80), stats::rnorm(80)),
    pseudotime = stats::runif(80, 0, 12),
    state = rep(1:3, length.out = 80)
  )
  w$add_trajectory(
    "custom_method",
    "unsupported",
    rows = 100:140,
    xy = cbind(stats::rnorm(41), stats::rnorm(41)),
    pseudotime = seq(0, 5, length.out = 41)
  )

  # -- immune receptors and HLA --------------------------------------------
  cdr3 <- c(
    "CASSLGQAYEQYF",
    "CASSLGQAYEQYY",
    "CASSLGQGYEQYF",
    "CASRDRGNTEAFF",
    "CASRDRGNTEAFY",
    "CASSIRSSYEQYF"
  )
  tcr_one <- function(first, last, label) {
    m <- last - first + 1L
    data.frame(
      barcode = cells[first:last],
      CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
      CTnt = paste0("nt", rep(1:8, length.out = m)),
      CTaa = paste("CAVXX", rep(cdr3, length.out = m), sep = "_"),
      CTstrict = paste0("TRAV1.TRBV3.", rep(1:8, length.out = m)),
      sample = label,
      stringsAsFactors = FALSE
    )
  }
  tcr <- list(s1 = tcr_one(1L, 60L, "s1"), s2 = tcr_one(61L, 120L, "s2"))
  m <- 60L
  bcr <- data.frame(
    barcode = cells[201:260],
    CTgene = "IGHV1-2.IGHJ4.IGHG1_IGKV1-5.IGKJ1.IGKC",
    CTnt = paste0("bnt", rep(1:5, length.out = m)),
    CTaa = paste(
      "CARDYW",
      rep(c("CQQ1", "CQQ2", "CQQ3"), length.out = m),
      sep = "_"
    ),
    CTstrict = paste0("IGHV1-2.IGKV1-5.", rep(1:5, length.out = m)),
    sample = "s3",
    stringsAsFactors = FALSE
  )
  w$add_immune(c(tcr, list(s3 = bcr)))
  w$add_hla(
    tcr,
    typing = list(
      s1 = c("HLA-A*02:01", "HLA-B*07:02"),
      s2 = c("HLA-A*01:01")
    ),
    metadata = data.frame(cell_type = cell_type, stringsAsFactors = FALSE),
    tcr_selection = "synthetic"
  )

  # -- Trekker: a picture, evidence, examples, per-nucleus counts ----------
  t_n <- 60L
  w$add_trekker(
    cells[seq_len(t_n)],
    cbind(stats::runif(t_n, 0, 9000), -stats::runif(t_n, 0, 9000)),
    cbind(stats::rnorm(t_n), stats::rnorm(t_n)),
    as.character(seq_len(t_n) %% 3),
    c("ExN", "InN", "Oligo")[seq_len(t_n) %% 3 + 1],
    fields = list(
      purity = list(
        values = stats::runif(t_n),
        label = "Purity",
        desc = "share of neighbours of the same type",
        by_type = data.frame(
          type = c("ExN", "InN", "Oligo"),
          n = c(20, 20, 20),
          median = c(0.5, 0.4, 0.6),
          dispersed = c(0.1, 0.2, NA)
        )
      ),
      depth = list(values = stats::rexp(t_n), min = 0)
    ),
    conf = list(
      prop_top = stats::runif(t_n),
      sb_total = as.integer(stats::rpois(t_n, 30))
    ),
    qc = list(total_nuclei = t_n, saved = 4L),
    meta = list(pipeline = "synthetic"),
    moran = data.frame(gene = c("G001", "G002"), I = c(0.4, 0.1)),
    provenance = list(list(label = "Source", value = "synthetic")),
    evidence = list(
      list(barcode = cells[5], image = pic("evidence_1.png")),
      list(barcode = cells[9], image = pic("evidence_2.jpg")),
      list(barcode = cells[12], image = pic("evidence_3.jpg"))
    ),
    examples = list(
      list(class = 0L, n = 40L, image = pic("example_1.png")),
      list(class = 1L, n = 20L, image = pic("example_2.jpg"))
    ),
    image = list(
      file = pic("trekker.png"),
      label = "he",
      affine = c(90, 0, 0, 90, 0, -9000)
    ),
    preset = list(rotation_degrees = 180, flip_y = TRUE)
  )

  # -- tables --------------------------------------------------------------
  markers <- function(by) {
    data.frame(
      group = rep(sort(unique(by)), each = 2),
      gene = sprintf("G%03d", seq_len(2 * length(unique(by)))),
      avg_log2FC = round(seq(2, 0.5, length.out = 2 * length(unique(by))), 3),
      stringsAsFactors = FALSE
    )
  }
  w$add_table(
    "marker_genes",
    list(method = "seurat", group = "cluster"),
    markers(cluster),
    metric = "avg_log2FC",
    group_by = "cluster"
  )
  w$add_table(
    "marker_genes",
    list(method = "seurat", group = "cell_type"),
    markers(cell_type),
    metric = "avg_log2FC",
    group_by = "cell_type"
  )
  w$add_table(
    "enriched_pathways",
    list(method = "enrichr", group = "cluster"),
    data.frame(
      group = c("1", "1", "2"),
      pathway = c("Cell cycle", "Apoptosis", "Cell cycle"),
      p_adj = c(0.001, 0.02, 0.03),
      stringsAsFactors = FALSE
    ),
    metric = "p_adj",
    group_by = "cluster"
  )
  w$add_table(
    "enriched_pathways",
    list(method = "enrichr", group = "cell_type"),
    data.frame(
      group = character(),
      pathway = character(),
      p_adj = numeric(),
      stringsAsFactors = FALSE
    ),
    status = "no_pathways_found",
    metric = "p_adj",
    group_by = "cell_type"
  )
  w$add_table(
    "most_expressed_genes",
    list(group = "cluster"),
    data.frame(
      group = rep(as.character(1:6), each = 2),
      gene = sprintf("G%03d", 1:12),
      mean = round(seq(5, 1, length.out = 12), 3),
      stringsAsFactors = FALSE
    ),
    metric = "mean",
    group_by = "cluster"
  )
  w$add_table(
    "extra_table",
    list(name = "qc summary"),
    data.frame(metric = c("cells", "genes"), value = c(n, 120L))
  )
  w$add_table(
    "experiment",
    NULL,
    list(experiment_name = "tiny", organism = "human", date = "2026-12-11")
  )
  w$add_table(
    "parameters",
    NULL,
    list(min_cells = 3L, resolution = 0.8)
  )
  w$add_table(
    "technical_info",
    NULL,
    list(package = "synthetic", note = "no real data")
  )
  w$add_table(
    "samples",
    NULL,
    data.frame(
      sample = c("s1", "s2", "s3"),
      n_cells = as.integer(table(smp))
    )
  )

  # -- the author's defaults -----------------------------------------------
  w$set_defaults(
    projection = "umap",
    color_by = "cell_type",
    point_size = 4,
    point_opacity = 0.8,
    variable_to_compare = "sample",
    metrics = list(
      nUMI = "nUMI",
      nGene = "nGene",
      mito = "percent_mt",
      ribo = NULL,
      ery = NULL
    ),
    display = list(
      spatial_layout = "grid",
      group_labels = TRUE,
      label_size = 12,
      gene_palette = "viridis",
      hla_legend_mode = "auto"
    ),
    immune_tabs = c("Clonal UMAP", "Abundance", "Diversity")
  )

  w$finalize()
}

# A sparse genes x cells matrix with named rows and columns: the first eight
# genes are in every cell, the rest in about one cell in seven.
cnx_tiny_matrix <- function(n_genes, n_cells, fmt, seed) {
  set.seed(seed)
  dense <- matrix(0, n_genes, n_cells)
  hit <- matrix(stats::runif(n_genes * n_cells) < 0.15, n_genes, n_cells)
  hit[seq_len(min(8L, n_genes)), ] <- TRUE
  dense[hit] <- round(stats::rexp(sum(hit), 0.5) + 0.1, 3)
  dimnames(dense) <- list(
    sprintf(fmt, seq_len(n_genes)),
    sprintf("CELL%06d-1", seq_len(n_cells))
  )
  methods::as(dense, "CsparseMatrix")
}
