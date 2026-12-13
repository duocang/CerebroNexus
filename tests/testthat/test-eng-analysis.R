test_that("the share of mitochondrial and ribosomal counts is the old function's", {
  mt <- eng_percent_genes("mt", "hg", "name")[1:3]
  ribo <- eng_percent_genes("ribo", "hg", "name")[1:4]
  genes <- c("ACTB", mt, "GAPDH", ribo, "MALAT1")
  counts <- percent_counts(genes)
  deps <- analysis_deps(counts)
  ctx <- analysis_ctx(
    deps,
    list(organism = "hg"),
    "analysis:percent_mt_ribo"
  )
  eng_run_percent_mt_ribo(ctx)

  path <- fragment_dataset(list(
    file.path(deps$expression, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  total <- Matrix::colSums(counts)
  expect_equal(
    ds$meta("percent_mt"),
    unname(Matrix::colSums(counts[mt, ]) / total),
    tolerance = 1e-6
  )
  expect_equal(
    ds$meta("percent_ribo"),
    unname(Matrix::colSums(counts[ribo, ]) / total),
    tolerance = 1e-6
  )
  lists <- cnx_read_json(file.path(path, "gene_lists.json"))
  expect_identical(unlist(lists$mitochondrial_genes), mt)
  expect_identical(unlist(lists$ribosomal_genes), ribo)
  expect_true(validateCerebro(path, "full")$ok)
})

test_that("the share agrees with addPercentMtRibo on a Seurat object", {
  skip_if_not_installed("Seurat")
  genes <- c(
    "ACTB",
    eng_percent_genes("mt", "hg", "name")[1:4],
    "GAPDH",
    eng_percent_genes("ribo", "hg", "name")[1:5],
    "MALAT1"
  )
  obj <- suppressWarnings(Seurat::CreateSeuratObject(
    percent_counts(genes, n_cells = 20L, seed = 3L),
    min.cells = 0,
    min.features = 0
  ))
  old <- addPercentMtRibo(
    obj,
    assay = "RNA",
    organism = "hg",
    gene_nomenclature = "name"
  )
  file <- withr::local_tempfile(fileext = ".rds")
  saveRDS(obj, file)
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "seurat_rds",
    identity = eng_identity(file)
  ))
  recipe <- eng_recipe_edit(recipe, c("datasets", "d01", "organism"), "hg")
  recipe <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "expression", "layer"),
    "counts"
  )
  recipe <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "analyses", "percent_mt_ribo"),
    TRUE
  )
  plan <- eng_plan(recipe)
  res <- eng_run(
    plan,
    withr::local_tempdir(),
    targets = c("d01/ingest", "d01/analysis:percent_mt_ribo")
  )
  path <- fragment_dataset(list(
    file.path(res[["d01/ingest"]]$dir, "fragment"),
    file.path(res[["d01/analysis:percent_mt_ribo"]]$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  order <- match(ds$cell_names(), colnames(old))
  expect_equal(
    ds$meta("percent_mt"),
    old$percent_mt[order],
    tolerance = 1e-5,
    ignore_attr = TRUE
  )
  expect_equal(
    ds$meta("percent_ribo"),
    old$percent_ribo[order],
    tolerance = 1e-5,
    ignore_attr = TRUE
  )
})

test_that("Ensembl identifiers are matched without their version", {
  mt <- eng_percent_genes("mt", "mm", "id")[1:2]
  genes <- c("ENSMUSG00000000001", paste0(mt, ".4"), "ENSMUSG00000000003.1")
  counts <- percent_counts(genes)
  deps <- analysis_deps(counts)
  ctx <- analysis_ctx(
    deps,
    list(organism = "mm", expression = list(nomenclature = "id")),
    "analysis:percent_mt_ribo"
  )
  eng_run_percent_mt_ribo(ctx)
  path <- fragment_dataset(list(
    file.path(deps$expression, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  expect_equal(
    ds$meta("percent_mt"),
    unname(
      Matrix::colSums(counts[paste0(mt, ".4"), ]) / Matrix::colSums(counts)
    ),
    tolerance = 1e-6
  )
  lists <- cnx_read_json(file.path(path, "gene_lists.json"))
  expect_identical(unlist(lists$mitochondrial_genes), paste0(mt, ".4"))
})

test_that("a kind of gene the data does not have gives no column and a note", {
  ribo <- eng_percent_genes("ribo", "hg", "name")[1:2]
  counts <- percent_counts(c("ACTB", "GAPDH", ribo))
  deps <- analysis_deps(counts)
  ctx <- analysis_ctx(
    deps,
    list(organism = "hg"),
    "analysis:percent_mt_ribo"
  )
  eng_run_percent_mt_ribo(ctx)
  path <- fragment_dataset(list(
    file.path(deps$expression, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  expect_false("percent_mt" %in% ds$meta_names())
  expect_true("percent_ribo" %in% ds$meta_names())
  info <- cnx_read_json(file.path(ctx$dir, "analysis.json"))
  expect_match(unlist(info$left_out), "mitochondrial", fixed = TRUE)
  expect_identical(info$genes_found$mt, 0L)

  # none of either kind: a fragment of cells only
  counts <- percent_counts(c("ACTB", "GAPDH"))
  deps <- analysis_deps(counts)
  ctx <- analysis_ctx(
    deps,
    list(organism = "hg"),
    "analysis:percent_mt_ribo"
  )
  eng_run_percent_mt_ribo(ctx)
  expect_length(
    cnx_read_json(file.path(ctx$dir, "fragment", "fragment.json"))$meta,
    0L
  )
})

test_that("a cell without any counts has no share", {
  mt <- eng_percent_genes("mt", "hg", "name")[1:2]
  counts <- percent_counts(c("ACTB", mt))
  counts[, 2] <- 0
  deps <- analysis_deps(counts)
  ctx <- analysis_ctx(deps, list(organism = "hg"), "analysis:percent_mt_ribo")
  eng_run_percent_mt_ribo(ctx)
  path <- fragment_dataset(list(
    file.path(deps$expression, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  values <- cnx_open_dataset(path)$meta("percent_mt")
  expect_true(is.na(values[[2]]))
  expect_false(anyNA(values[-2]))
})

test_that("values that are not counts, or an organism without gene lists, stop the step", {
  mt <- eng_percent_genes("mt", "hg", "name")[1:2]
  counts <- percent_counts(c("ACTB", mt))
  normalized <- log1p(counts)
  deps <- analysis_deps(normalized, layer = "data")
  ctx <- analysis_ctx(deps, list(organism = "hg"), "analysis:percent_mt_ribo")
  err <- expect_error(eng_run_percent_mt_ribo(ctx), class = "eng_bad_recipe")
  expect_match(conditionMessage(err), "data", fixed = TRUE)
  expect_match(conditionMessage(err), "counts", fixed = TRUE)

  deps <- analysis_deps(counts)
  for (organism in list(NULL, "other")) {
    ctx <- analysis_ctx(
      deps,
      list(organism = organism),
      "analysis:percent_mt_ribo"
    )
    expect_error(
      eng_run_percent_mt_ribo(ctx),
      "human",
      class = "eng_bad_recipe"
    )
  }
})

# Counts of 150 genes in 30 cells of three groups (and a fourth level that has
# no cell). Gene 3 and gene 4 have the same counts, so they tie.
group_counts <- function() {
  set.seed(7)
  genes <- sprintf("G%03d", 1:150)
  m <- matrix(
    stats::rpois(150 * 30, rep(c(0.5, 4, 1), length.out = 150)),
    150,
    30,
    dimnames = list(genes, sprintf("c%02d", 1:30))
  )
  m[4, ] <- m[3, ]
  methods::as(methods::as(m, "generalMatrix"), "CsparseMatrix")
}

group_levels <- function() {
  factor(
    rep(c("b", "a", "c"), each = 10),
    levels = c("a", "b", "c", "unused")
  )
}

expected_share <- function(counts, level_cells) {
  total <- Matrix::rowSums(counts[, level_cells, drop = FALSE])
  share <- total / sum(total)
  o <- order(-share, seq_along(share))[1:100]
  data.frame(gene = rownames(counts)[o], pct = unname(share[o]))
}

test_that("the table of a group lists each level's genes by share of its counts", {
  counts <- group_counts()
  groups <- list(g = group_levels())
  deps <- analysis_deps(counts, groups)
  ctx <- analysis_ctx(
    deps,
    list(meta = list(main_group = "g")),
    "analysis:most_expressed"
  )
  eng_run_most_expressed(ctx)

  path <- fragment_dataset(list(
    file.path(deps$ingest, "fragment"),
    file.path(deps$expression, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  entry <- cnx_read_json(file.path(path, "manifest.json"))$tables[[1]]
  expect_identical(entry$kind, "most_expressed_genes")
  expect_identical(entry$key$group, "g")
  expect_identical(entry$metric, "share_of_expression")
  expect_identical(entry$group_by, "g")

  table <- ds$table("most_expressed_genes", list(group = "g"))
  expect_identical(names(table), c("g", "gene", "pct"))
  expect_identical(levels(table$g), c("a", "b", "c"))
  expect_equal(nrow(table), 300L)
  for (level in c("a", "b", "c")) {
    got <- table[table$g == level, ]
    want <- expected_share(counts, which(groups$g == level))
    expect_identical(got$gene, want$gene)
    expect_equal(got$pct, want$pct, tolerance = 1e-6)
  }
  expect_true(validateCerebro(path, "full")$ok)
})

test_that("the table is the same whether the expression pass counted the group or not", {
  counts <- group_counts()
  groups <- list(g = group_levels())
  tables <- lapply(list(character(), "g"), function(stats_for) {
    deps <- analysis_deps(counts, groups, stats_for = stats_for)
    ctx <- analysis_ctx(
      deps,
      list(meta = list(main_group = "g")),
      "analysis:most_expressed"
    )
    eng_run_most_expressed(ctx)
    path <- fragment_dataset(list(
      file.path(deps$ingest, "fragment"),
      file.path(deps$expression, "fragment"),
      file.path(ctx$dir, "fragment")
    ))
    cnx_open_dataset(path)$table("most_expressed_genes", list(group = "g"))
  })
  expect_identical(tables[[1]]$gene, tables[[2]]$gene)
  expect_identical(tables[[1]]$g, tables[[2]]$g)
  expect_equal(tables[[1]]$pct, tables[[2]]$pct, tolerance = 1e-9)
})

test_that("a data set with fewer genes than the top lists all of them", {
  counts <- group_counts()[1:20, ]
  deps <- analysis_deps(counts, list(g = group_levels()))
  ctx <- analysis_ctx(
    deps,
    list(meta = list(main_group = "g")),
    "analysis:most_expressed"
  )
  eng_run_most_expressed(ctx)
  path <- fragment_dataset(list(
    file.path(deps$ingest, "fragment"),
    file.path(deps$expression, "fragment"),
    file.path(ctx$dir, "fragment")
  ))
  table <- cnx_open_dataset(path)$table(
    "most_expressed_genes",
    list(group = "g")
  )
  expect_equal(nrow(table), 60L)
  expect_false(anyNA(table$gene))
})

test_that("most_expressed names what is wrong with the main group", {
  counts <- group_counts()
  deps <- analysis_deps(
    counts,
    list(g = group_levels(), n = seq_len(30) * 1)
  )
  run <- function(dataset) {
    eng_run_most_expressed(analysis_ctx(
      deps,
      dataset,
      "analysis:most_expressed"
    ))
  }
  expect_error(run(list()), "main_group", class = "eng_bad_recipe")
  expect_error(
    run(list(meta = list(main_group = "zz"))),
    "zz",
    class = "eng_bad_recipe"
  )
  expect_error(
    run(list(meta = list(main_group = "n"))),
    "numeric",
    class = "eng_bad_recipe"
  )
})

test_that("a plan runs both steps from the staging fragments, without the source", {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  file <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), file)
  groups <- names(eng_source(file)$meta())[
    vapply(
      eng_source(file)$meta(),
      function(v) is.factor(v) || is.character(v),
      NA
    )
  ]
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
  recipe <- edit(recipe, c("expression", "layer"), "counts")
  recipe <- edit(recipe, c("meta", "main_group"), groups[[1]])
  recipe <- edit(recipe, c("analyses", "most_expressed"), TRUE)
  plan <- eng_plan(recipe)
  expect_true("d01/analysis:most_expressed" %in% names(plan$nodes))
  cache <- withr::local_tempdir()
  # the source is gone once ingest and expression have run
  eng_run(plan, cache, targets = c("d01/ingest", "d01/expression"))
  unlink(file)
  res <- eng_run(plan, cache, targets = "d01/analysis:most_expressed")
  path <- fragment_dataset(list(
    file.path(res[["d01/ingest"]]$dir, "fragment"),
    file.path(res[["d01/expression"]]$dir, "fragment"),
    file.path(res[["d01/analysis:most_expressed"]]$dir, "fragment")
  ))
  expect_true(validateCerebro(path, "full")$ok)

  # a change of the main group moves this step's key and not the expression's
  other <- edit(recipe, c("meta", "main_group"), "zz")
  changed <- eng_plan_diff(plan, eng_plan(other))
  expect_true("d01/analysis:most_expressed" %in% changed)
  expect_false("d01/expression" %in% changed)
})

test_that("a normalised layer stored for the data set does not stop the share: the counts are taken from the source", {
  skip_if_not_installed("Seurat")
  genes <- c(
    "ACTB",
    eng_percent_genes("mt", "hg", "name")[1:4],
    "GAPDH",
    eng_percent_genes("ribo", "hg", "name")[1:5],
    "MALAT1"
  )
  obj <- suppressWarnings(Seurat::CreateSeuratObject(
    percent_counts(genes, n_cells = 20L, seed = 3L),
    min.cells = 0,
    min.features = 0
  ))
  obj <- suppressWarnings(Seurat::NormalizeData(obj, verbose = FALSE))
  old <- addPercentMtRibo(
    obj,
    assay = "RNA",
    organism = "hg",
    gene_nomenclature = "name"
  )
  file <- withr::local_tempfile(fileext = ".rds")
  saveRDS(obj, file)
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "seurat_rds",
    identity = eng_identity(file)
  ))
  recipe <- eng_recipe_edit(recipe, c("datasets", "d01", "organism"), "hg")
  recipe <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "analyses", "percent_mt_ribo"),
    TRUE
  )
  # the layer is the one the engine picks (the normalised values), not counts
  cache <- withr::local_tempdir()
  head <- eng_run(eng_plan(recipe), cache, targets = "d01/probe")
  recipe <- eng_stage_expression(recipe, head)
  expect_identical(recipe$datasets[[1L]]$expression$layer, "data")
  res <- eng_run(
    eng_plan(recipe),
    cache,
    targets = c("d01/ingest", "d01/analysis:percent_mt_ribo")
  )
  path <- fragment_dataset(list(
    file.path(res[["d01/ingest"]]$dir, "fragment"),
    file.path(res[["d01/analysis:percent_mt_ribo"]]$dir, "fragment")
  ))
  ds <- cnx_open_dataset(path)
  order <- match(ds$cell_names(), colnames(old))
  expect_equal(
    ds$meta("percent_mt"),
    old$percent_mt[order],
    tolerance = 1e-5,
    ignore_attr = TRUE
  )
  expect_equal(
    ds$meta("percent_ribo"),
    old$percent_ribo[order],
    tolerance = 1e-5,
    ignore_attr = TRUE
  )
  # what is stored for the data set is still the normalised layer
  expr <- eng_run(eng_plan(recipe), cache, targets = "d01/expression")
  manifest <- cnx_read_json(file.path(
    expr[["d01/expression"]]$dir,
    "fragment",
    "fragment.json"
  ))
  expect_identical(manifest$expression[[1L]]$layer, "data")
  info <- cnx_read_json(file.path(
    res[["d01/analysis:percent_mt_ribo"]]$dir,
    "analysis.json"
  ))
  expect_identical(info$genes_found$mt, 4L)
})

test_that("a source without a layer of counts still stops the share, and says so", {
  skip_if_not_installed("Seurat")
  genes <- c("ACTB", eng_percent_genes("mt", "hg", "name")[1:2], "GAPDH")
  counts <- percent_counts(genes, n_cells = 10L)
  obj <- suppressWarnings(Seurat::CreateSeuratObject(
    counts,
    min.cells = 0,
    min.features = 0
  ))
  obj <- suppressWarnings(Seurat::NormalizeData(obj, verbose = FALSE))
  # only the normalised values are left
  obj <- SeuratObject::SetAssayData(
    obj,
    layer = "counts",
    new.data = methods::as(counts * 0.5, "CsparseMatrix")
  )
  file <- withr::local_tempfile(fileext = ".rds")
  saveRDS(obj, file)
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "seurat_rds",
    identity = eng_identity(file)
  ))
  recipe <- eng_recipe_edit(recipe, c("datasets", "d01", "organism"), "hg")
  recipe <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "analyses", "percent_mt_ribo"),
    TRUE
  )
  cache <- withr::local_tempdir()
  head <- eng_run(eng_plan(recipe), cache, targets = "d01/probe")
  recipe <- eng_stage_expression(recipe, head)
  err <- expect_error(
    eng_run(eng_plan(recipe), cache, targets = "d01/analysis:percent_mt_ribo"),
    class = "eng_step_failed"
  )
  expect_match(conditionMessage(err), "whole numbers|counts", perl = TRUE)
})
