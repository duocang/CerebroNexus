# Normalized expression of 60 genes in three groups of 40 cells: genes
# 10k-9 .. 10k are high in group k, the rest is noise. A few genes carry the
# names of cell surface genes of the human list.
marker_data <- function(n_per = 40L, seed = 11L) {
  set.seed(seed)
  surface <- cell_surface_genes[["hg"]][1:5]
  genes <- c(surface, sprintf("GENE%02d", 6:60))
  n <- 3L * n_per
  rate <- matrix(1, 60L, n)
  for (k in 1:3) {
    rate[(10L * k - 9L):(10L * k), (n_per * (k - 1L) + 1L):(n_per * k)] <- 9
  }
  counts <- matrix(
    stats::rpois(60L * n, rate),
    60L,
    n,
    dimnames = list(genes, sprintf("c%03d", seq_len(n)))
  )
  counts <- methods::as(methods::as(counts, "generalMatrix"), "CsparseMatrix")
  group <- factor(rep(c("x", "y", "z"), each = n_per))
  list(counts = counts, group = group)
}

# The Seurat object the old function takes, and the normalized values the
# step is given.
marker_object <- function(d, genes = rownames(d$counts)) {
  obj <- suppressWarnings(Seurat::CreateSeuratObject(
    d$counts,
    min.cells = 0,
    min.features = 0
  ))
  obj <- Seurat::NormalizeData(obj, verbose = FALSE)
  obj$g <- d$group
  obj
}

marker_normalized <- function(obj) {
  methods::as(
    SeuratObject::LayerData(obj, assay = "RNA", layer = "data"),
    "CsparseMatrix"
  )
}

by_cluster_gene <- function(table, column) {
  table[order(as.character(table[[column]]), table$gene), ]
}

test_that("the marker genes of a group are the old function's on the same values", {
  skip_if_not_installed("Seurat")
  d <- marker_data()
  obj <- marker_object(d)
  old <- CerebroNexus::getMarkerGenes(
    obj,
    assay = "RNA",
    organism = "hg",
    groups = "g",
    verbose = FALSE
  )@misc$marker_genes$cerebro_seurat$g

  deps <- analysis_deps(
    marker_normalized(obj),
    list(g = d$group),
    layer = "data",
    stats_for = "g"
  )
  ctx <- analysis_ctx(
    deps,
    list(meta = list(groups = list("g")), organism = "hg"),
    "analysis:markers"
  )
  eng_run_markers(ctx)
  path <- fragment_dataset(list(
    file.path(deps$ingest, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  entry <- cnx_read_json(file.path(path, "manifest.json"))$tables[[1]]
  expect_identical(entry$kind, "marker_genes")
  expect_identical(entry$key, list(method = "cerebro_seurat", group = "g"))
  expect_identical(entry$status, "ok")

  new <- ds$table("marker_genes", list(method = "cerebro_seurat", group = "g"))
  expect_identical(names(new), names(old))
  expect_gt(nrow(old), 20L)
  old <- by_cluster_gene(as.data.frame(old), "g")
  new <- by_cluster_gene(as.data.frame(new), "g")
  expect_identical(new$gene, old$gene)
  expect_identical(as.character(new$g), as.character(old$g))
  expect_identical(levels(new$g), levels(old$g))
  for (col in c("p_val", "avg_log2FC", "pct.1", "pct.2", "p_val_adj")) {
    expect_equal(new[[col]], old[[col]], tolerance = 1e-4, ignore_attr = TRUE)
  }
  expect_identical(new$on_cell_surface, old$on_cell_surface)
  expect_true(any(new$on_cell_surface))
  expect_true(validateCerebro(path, "full")$ok)
})

test_that("cells without a group are left out, and a column with one group has no table", {
  skip_if_not_installed("Seurat")
  d <- marker_data()
  obj <- marker_object(d)
  group <- d$group
  group[c(3, 50, 100)] <- NA
  one <- factor(rep("only", length(group)))
  deps <- analysis_deps(
    marker_normalized(obj),
    list(g = group, one = one),
    layer = "data"
  )
  ctx <- analysis_ctx(
    deps,
    list(meta = list(groups = list("g", "one")), organism = "hg"),
    "analysis:markers"
  )
  expect_no_warning(eng_run_markers(ctx))
  path <- fragment_dataset(list(
    file.path(deps$ingest, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  tables <- cnx_read_json(file.path(path, "manifest.json"))$tables
  expect_length(tables, 1L)
  new <- cnx_open_dataset(path)$table(
    "marker_genes",
    list(method = "cerebro_seurat", group = "g")
  )
  expect_identical(levels(new$g), c("x", "y", "z"))

  # the same as the old function on the object without those cells
  without <- obj[, which(!is.na(group))]
  without$g <- droplevels(group[!is.na(group)])
  old <- CerebroNexus::getMarkerGenes(
    without,
    assay = "RNA",
    organism = "hg",
    groups = "g",
    verbose = FALSE
  )@misc$marker_genes$cerebro_seurat$g
  old <- by_cluster_gene(as.data.frame(old), "g")
  new <- by_cluster_gene(as.data.frame(new), "g")
  expect_gt(nrow(old), 20L)
  expect_identical(new$gene, old$gene)
  expect_equal(new$p_val, old$p_val, tolerance = 1e-4, ignore_attr = TRUE)
  expect_equal(
    new$avg_log2FC,
    old$avg_log2FC,
    tolerance = 1e-4,
    ignore_attr = TRUE
  )
  info <- cnx_read_json(file.path(ctx$dir, "analysis.json"))
  expect_match(unlist(info$left_out), "one has fewer than two groups")
})

test_that("a group without markers gives an empty table that says so", {
  skip_if_not_installed("Seurat")
  set.seed(5)
  counts <- matrix(
    stats::rpois(30 * 40, 0.3),
    30,
    40,
    dimnames = list(sprintf("GENE%02d", 1:30), sprintf("c%02d", 1:40))
  )
  counts <- methods::as(methods::as(counts, "generalMatrix"), "CsparseMatrix")
  deps <- analysis_deps(
    counts,
    list(g = factor(rep(c("p", "q"), 20))),
    layer = "data"
  )
  ctx <- analysis_ctx(
    deps,
    list(meta = list(groups = list("g"))),
    "analysis:markers"
  )
  eng_run_markers(ctx)
  path <- fragment_dataset(list(
    file.path(deps$ingest, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  entry <- cnx_read_json(file.path(path, "manifest.json"))$tables[[1]]
  expect_identical(entry$status, "no_markers_found")
  table <- cnx_open_dataset(path)$table(
    "marker_genes",
    list(method = "cerebro_seurat", group = "g")
  )
  expect_equal(nrow(table), 0L)
  expect_true(all(c("g", "gene", "p_val", "avg_log2FC") %in% names(table)))
  expect_true(validateCerebro(path, "full")$ok)
})

test_that("underscores in gene names come back in the results", {
  skip_if_not_installed("Seurat")
  d <- marker_data()
  genes <- sub("^GENE", "GENE_", rownames(d$counts))
  obj <- marker_object(d)
  normalized <- marker_normalized(obj)
  rownames(normalized) <- genes
  deps <- analysis_deps(
    normalized,
    list(g = d$group),
    layer = "data"
  )
  ctx <- analysis_ctx(
    deps,
    list(meta = list(groups = list("g"))),
    "analysis:markers"
  )
  eng_run_markers(ctx)
  path <- fragment_dataset(list(
    file.path(deps$ingest, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  table <- cnx_open_dataset(path)$table(
    "marker_genes",
    list(method = "cerebro_seurat", group = "g")
  )
  expect_true(any(grepl("^GENE_", table$gene)))
  expect_true(all(table$gene %in% genes))
  expect_false("on_cell_surface" %in% names(table))
})

test_that("a recipe without grouping columns, or a numeric one, stops the markers step", {
  skip_if_not_installed("Seurat")
  d <- marker_data()
  deps <- analysis_deps(
    marker_normalized(marker_object(d)),
    list(g = d$group, n = seq_along(d$group) * 1),
    layer = "data"
  )
  run <- function(dataset) {
    eng_run_markers(analysis_ctx(deps, dataset, "analysis:markers"))
  }
  expect_error(run(list()), "meta.groups", class = "eng_bad_recipe")
  expect_error(
    run(list(meta = list(groups = list("zz")))),
    "zz",
    class = "eng_bad_recipe"
  )
  expect_error(
    run(list(meta = list(groups = list("n")))),
    "numeric",
    class = "eng_bad_recipe"
  )
})

test_that("only a computed marker analysis makes the markers step, an imported one the attach step", {
  file <- withr::local_tempfile(fileext = ".rds")
  writeLines("x", file)
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "seurat_rds",
    identity = eng_identity(file)
  ))
  set <- function(r, path, value) {
    eng_recipe_edit(r, c("datasets", "d01", path), value)
  }
  imported <- set(
    set(
      recipe,
      c("analyses", "markers"),
      list(
        mode = "import",
        method = "mine",
        group = "g",
        sources = list(list(
          file = list(
            path = normalizePath(file, winslash = "/"),
            identity = eng_identity(file)
          ),
          sheet = NULL,
          mapping = "single",
          level = "x"
        ))
      )
    ),
    c("analyses", "pathways"),
    TRUE
  )
  nodes <- names(eng_plan(imported)$nodes)
  expect_false("d01/analysis:markers" %in% nodes)
  expect_true(all(c("d01/attach", "d01/analysis:pathways") %in% nodes))
  expect_true(
    "d01/attach" %in% eng_plan(imported)$nodes[["d01/analysis:pathways"]]$deps
  )
})

test_that("a plan finds the markers from the staging fragments, without the source", {
  skip_if_not_installed("Seurat")
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  file <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), file)
  meta <- eng_source(file)$meta()
  groups <- names(meta)[vapply(
    meta,
    function(v) (is.factor(v) || is.character(v)) && length(unique(v)) > 1L,
    NA
  )]
  skip_if(!length(groups))
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  ))
  edit <- function(r, path, value) {
    eng_recipe_edit(r, c("datasets", "d01", path), value)
  }
  recipe <- edit(recipe, c("meta", "groups"), as.list(groups[[1]]))
  recipe <- edit(recipe, c("analyses", "markers"), list(mode = "compute"))
  plan <- eng_plan(recipe)
  expect_true("d01/analysis:markers" %in% names(plan$nodes))
  cache <- withr::local_tempdir()
  eng_run(plan, cache, targets = c("d01/ingest", "d01/expression"))
  unlink(file)
  res <- eng_run(plan, cache, targets = "d01/analysis:markers")
  path <- fragment_dataset(list(
    file.path(res[["d01/ingest"]]$dir, "fragment"),
    file.path(res[["d01/expression"]]$dir, "fragment"),
    file.path(res[["d01/analysis:markers"]]$dir, "fragment")
  ))
  tables <- cnx_read_json(file.path(path, "manifest.json"))$tables
  expect_identical(tables[[1]]$kind, "marker_genes")
  expect_true(validateCerebro(path, "full")$ok)

  # the computed markers have a key of their own; a change of the groups
  # moves it, a change of the pathways switch does not
  other <- edit(recipe, c("analyses", "pathways"), TRUE)
  changed <- eng_plan_diff(plan, eng_plan(other))
  expect_false("d01/analysis:markers" %in% changed)
})
