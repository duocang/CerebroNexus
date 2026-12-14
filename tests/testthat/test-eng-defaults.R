cat_col <- function(
  name,
  levels,
  counts = rep(10, length(levels)),
  colors = NULL,
  na = NULL
) {
  list(
    name = name,
    kind = "categorical",
    levels = as.list(levels),
    counts = as.list(counts),
    colors = colors,
    na_level = na
  )
}
num_col <- function(name) list(name = name, kind = "numeric", dtype = "f32")
proj <- function(name) list(name = name, dims = 2L)
mf <- function(meta, projections = list(), n_cells = 1000L) {
  list(n_cells = n_cells, meta = meta, projections = projections)
}

test_that("the name is the file name, and a taken name gets a number", {
  src <- list(kind = "file", path = "C:/data/My Sample.h5ad")
  expect_identical(eng_default_name(src), "My Sample")
  expect_identical(eng_default_name(src, "my sample"), "My Sample (2)")
  expect_identical(
    eng_default_name(src, c("my sample", "My Sample (2)")),
    "My Sample (3)"
  )
  expect_identical(
    eng_default_name(list(kind = "example", id = "allen")),
    "allen"
  )
})

test_that("the organism comes from the feature names", {
  expect_identical(
    eng_guess_organism(c("CD3E", "MS4A1", "GAPDH", "ACTB")),
    "hg"
  )
  expect_identical(
    eng_guess_organism(c("Cd3e", "Ms4a1", "Gapdh", "Actb")),
    "mm"
  )
  expect_identical(
    eng_guess_organism(sprintf("ENSG%011d", 1:20)),
    "hg"
  )
  expect_identical(
    eng_guess_organism(sprintf("ENSMUSG%011d", 1:20)),
    "mm"
  )
  # Ensembl identifiers of another species
  expect_identical(
    eng_guess_organism(sprintf("ENSDARG%011d", 1:20)),
    "other"
  )
  # mixed case that is neither
  expect_identical(eng_guess_organism(c("abc", "xyz", "Qrs", "TUV")), "other")
  expect_identical(eng_guess_organism(character()), "other")
  expect_identical(eng_guess_organism(c(NA, "")), "other")
  big <- c(sprintf("GENE%d", 1:1000), "Abc")
  expect_identical(eng_guess_organism(big), "hg")
})

test_that("the assay and layer are the ones the expression step takes", {
  layers <- list(
    default_assay = "main",
    assays = list(
      main = list(layers = c("counts", "data")),
      other = list(layers = "counts")
    )
  )
  expect_identical(
    eng_default_expression(layers),
    list(assay = "main", layer = "data")
  )
  layers$default_assay <- NULL
  expect_identical(eng_default_expression(layers)$assay, "main")
})

test_that("groups: usual names first, numbers and quality values never", {
  m <- mf(list(
    cat_col("orig.ident", c("a", "b")),
    cat_col("seurat_clusters", as.character(0:4)),
    cat_col("batch", c("x", "y", "z")),
    num_col("nCount_RNA"),
    cat_col("one", "only"),
    cat_col("percent.mt", c("lo", "hi")),
    cat_col("many", sprintf("v%03d", 1:101), counts = rep(1, 101))
  ))
  got <- eng_group_candidates(m)
  expect_identical(
    got$candidates,
    c("orig.ident", "seurat_clusters", "batch")
  )
  expect_match(got$blocked[["nCount_RNA"]], "number")
  expect_match(got$blocked[["one"]], "one value")
  expect_match(got$blocked[["percent.mt"]], "quality")
  expect_match(got$blocked[["many"]], "too many")
  expect_identical(
    eng_default_groups(got$candidates),
    c("seurat_clusters", "orig.ident")
  )
})

test_that("a column with a value for each cell, or only the missing level, is no group", {
  m <- mf(
    list(
      cat_col("id", sprintf("c%d", 1:5)),
      cat_col("gone", c("a", "b", "N/A"), counts = c(0, 0, 5), na = 2L),
      cat_col("ok", c("a", "b", "N/A"), counts = c(2, 2, 1), na = 2L)
    ),
    n_cells = 5L
  )
  got <- eng_group_candidates(m)
  expect_identical(got$candidates, "ok")
  expect_match(got$blocked[["id"]], "each cell")
  expect_match(got$blocked[["gone"]], "one value")
})

test_that("with no usual name, the first column that is not a grid index", {
  m <- mf(list(
    cat_col("array_row", as.character(1:5)),
    cat_col("zone", c("a", "b"))
  ))
  expect_identical(
    eng_default_groups(eng_group_candidates(m)$candidates),
    "zone"
  )
  expect_identical(eng_default_groups(c("array_row", "array_col")), "array_row")
  expect_identical(eng_default_groups(character()), character())
})

test_that("the quality roles prefer the columns of the assay", {
  m <- mf(list(
    num_col("nCount_other"),
    num_col("nCount_RNA"),
    num_col("nFeature_RNA"),
    num_col("nFeature_other"),
    cat_col("cluster", c("a", "b"))
  ))
  d <- eng_default_dataset(
    m,
    layers = list(
      default_assay = "RNA",
      assays = list(RNA = list(layers = "counts"))
    )
  )
  expect_identical(d$meta$roles$nUMI, "nCount_RNA")
  expect_identical(d$meta$roles$nGene, "nFeature_RNA")
  d2 <- eng_default_dataset(mf(list(
    num_col("total_counts"),
    num_col("n_genes_by_counts")
  )))
  expect_identical(d2$meta$roles$nUMI, "total_counts")
  expect_identical(d2$meta$roles$nGene, "n_genes_by_counts")
  d3 <- eng_default_dataset(mf(list(cat_col("cluster", c("a", "b")))))
  expect_null(d3$meta$roles)
})

test_that("whole-number text columns count as numbers for the roles", {
  m <- mf(list(
    cat_col("nUMI", c("100", "250", "30")),
    cat_col("nGene", c("10", "25", "3"))
  ))
  d <- eng_default_dataset(m)
  expect_identical(d$meta$roles$nUMI, "nUMI")
  expect_identical(d$meta$roles$nGene, "nGene")
})

test_that("cell-cycle columns are found among the group candidates", {
  m <- mf(list(
    cat_col("Phase", c("G1", "S", "G2M")),
    cat_col("cell_cycle_phase", c("G1", "S")),
    cat_col("biphasic", c("a", "b")),
    cat_col("cluster", c("a", "b"))
  ))
  d <- eng_default_dataset(m)
  expect_identical(
    unlist(d$meta$roles$cell_cycle),
    c("Phase", "cell_cycle_phase")
  )
})

test_that("the palette follows the colours the file brings", {
  without <- mf(list(cat_col("cluster", c("a", "b"))))
  with <- mf(list(cat_col(
    "cluster",
    c("a", "b"),
    colors = list("#FF0000", "#00FF00")
  )))
  expect_identical(eng_default_dataset(without)$meta$palette, "cerebro")
  expect_identical(eng_default_dataset(with)$meta$palette, "dataset")
  # colours of a column that is no group do not count
  odd <- mf(list(
    cat_col("one", "x", colors = list("#FF0000")),
    cat_col("cluster", c("a", "b"))
  ))
  expect_identical(eng_default_dataset(odd)$meta$palette, "cerebro")
})

test_that("projections: UMAP first, PCA left out unless it is all there is", {
  expect_null(eng_default_projections(character()))
  expect_identical(
    eng_default_projections(c("pca", "tsne", "umap")),
    list(default = "umap", exclude = list("pca"))
  )
  expect_identical(
    eng_default_projections(c("X_pca", "X_tsne")),
    list(default = "X_tsne", exclude = list("X_pca"))
  )
  expect_identical(
    eng_default_projections("pca"),
    list(default = "pca")
  )
  expect_identical(
    eng_default_projections(c("pca", "pca_2")),
    list(default = "pca")
  )
  expect_identical(
    eng_default_projections(c("spatial", "other")),
    list(default = "spatial")
  )
})

test_that("a manifest with nothing to say gives an almost empty data set", {
  d <- eng_default_dataset(mf(list()))
  expect_null(d$meta$groups)
  expect_null(d$meta$main_group)
  expect_null(d$projections)
  expect_null(d$organism)
  expect_null(d$expression)
  expect_identical(d$meta$palette, "cerebro")
})

test_that("the main group is the first chosen group", {
  d <- eng_default_dataset(mf(list(
    cat_col("sample", c("a", "b")),
    cat_col("cell_type", c("x", "y"))
  )))
  expect_identical(unlist(d$meta$groups), c("cell_type", "sample"))
  expect_identical(d$meta$main_group, "cell_type")
})

test_that("filling defaults never overrides, and empty lists stay", {
  defaults <- list(
    name = "n",
    meta = list(groups = list("a"), main_group = "a", palette = "cerebro"),
    projections = list(default = "umap")
  )
  mine <- list(
    id = "d01",
    meta = list(groups = list(), palette = "okabe_ito")
  )
  got <- eng_fill_defaults(mine, defaults)
  expect_identical(got$name, "n")
  expect_identical(got$meta$groups, list())
  expect_identical(got$meta$palette, "okabe_ito")
  expect_identical(got$meta$main_group, "a")
  expect_identical(got$projections$default, "umap")
  expect_identical(got$id, "d01")
})

test_that("defaults of an ingested h5ad match what the file holds", {
  f <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), f)
  src <- eng_source(f)
  dir <- withr::local_tempdir()
  ing <- eng_ingest(src, file.path(dir, "ingest"))
  path <- withr::local_tempfile(fileext = ".cnx")
  cnxAssemble(path, list(ing$path), dataset = list(name = "x"))
  manifest <- cnx_read_json(file.path(path, "manifest.json"))
  d <- eng_default_dataset(
    manifest,
    layers = src$layers(),
    features = paste0("GENE", 1:60),
    source = list(kind = "file", path = f)
  )
  expect_identical(d$organism, "hg")
  expect_identical(d$expression$assay, "main")
  expect_identical(
    d$expression$layer,
    eng_default_layer(src$layers()$assays$main)
  )
  expect_true(all(
    unlist(d$meta$groups) %in% vapply(manifest$meta, function(m) m$name, "")
  ))
  expect_identical(d$meta$main_group, unlist(d$meta$groups)[[1L]])
  proj <- vapply(manifest$projections, function(p) p$name, "")
  expect_true(d$projections$default %in% proj)
  # it reads the manifest only: no array is opened
  expect_false(is.null(d$blocked))
})

test_that("what the recipe leaves out is not chosen as a default", {
  m <- mf(
    list(
      cat_col("seurat_clusters", as.character(0:3)),
      cat_col("sample", c("a", "b")),
      cat_col("Phase", c("G1", "S")),
      num_col("nCount_RNA"),
      num_col("nCount_other")
    ),
    projections = list(proj("pca"), proj("umap"))
  )
  d <- eng_default_dataset(
    m,
    exclude_meta = c("seurat_clusters", "Phase", "nCount_RNA"),
    exclude_projections = "umap"
  )
  expect_identical(unlist(d$meta$groups), "sample")
  expect_identical(d$meta$main_group, "sample")
  expect_null(d$meta$roles$cell_cycle)
  expect_identical(d$meta$roles$nUMI, "nCount_other")
  expect_identical(d$projections, list(default = "pca"))
})

test_that("groups the user chose make their first the main group", {
  defaults <- list(meta = list(groups = list("a"), main_group = "a"))
  got <- eng_fill_defaults(list(meta = list(groups = list("b", "c"))), defaults)
  expect_identical(got$meta$main_group, "b")
  got <- eng_fill_defaults(
    list(meta = list(groups = list("b"), main_group = "b")),
    defaults
  )
  expect_identical(got$meta$main_group, "b")
})

test_that("the sample and ROI columns of a data set with sections are guessed by name", {
  sections <- list(list(name = "s1"))
  with <- function(meta, spatial = list(sections = sections), ...) {
    m <- mf(meta)
    m$spatial <- spatial
    eng_default_dataset(m, ...)
  }
  # the first usual name in the order of the names, any case
  d <- with(list(
    cat_col("Cluster", c("a", "b")),
    cat_col("ORIG.IDENT", c("x", "y")),
    cat_col("Sample_ID", c("x", "y")),
    cat_col("ROI", c("r1", "r2")),
    cat_col("sample_roi", c("r1", "r2"))
  ))
  expect_identical(d$spatial$sample_column, "Sample_ID")
  expect_identical(d$spatial$roi_column, "sample_roi")
  d <- with(list(cat_col("orig.ident", c("x", "y")), cat_col("roi_id", "r1")))
  expect_identical(d$spatial$sample_column, "orig.ident")
  expect_identical(d$spatial$roi_column, "roi_id")
  d <- with(list(cat_col("region_of_interest", c("r1", "r2"))))
  expect_null(d$spatial$sample_column)
  expect_identical(d$spatial$roi_column, "region_of_interest")
  # a number is not a sample, a column that is left out is not there
  d <- with(
    list(num_col("sample"), cat_col("sample_id", c("a", "b"))),
    exclude_meta = "sample_id"
  )
  expect_null(d$spatial)
  # no sections, no declaration; none of the names, none either
  expect_null(
    with(list(cat_col("sample", c("a", "b"))), spatial = NULL)$spatial
  )
  expect_null(
    with(
      list(cat_col("sample", c("a", "b"))),
      spatial = list(sections = list())
    )$spatial
  )
  expect_null(with(list(cat_col("batch", c("a", "b"))))$spatial)
  # the author's choice stays, the guess only fills what is left out
  d <- with(list(cat_col("sample", c("a", "b")), cat_col("roi", c("r", "s"))))
  got <- eng_fill_defaults(list(spatial = list(roi_column = "mine")), d)
  expect_identical(got$spatial$roi_column, "mine")
  expect_identical(got$spatial$sample_column, "sample")
})
