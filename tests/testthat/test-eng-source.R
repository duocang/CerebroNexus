skip_if_no_seurat <- function() {
  testthat::skip_if_not_installed("Seurat")
  testthat::skip_if_not_installed("SeuratObject")
}

pbmc <- function() {
  file <- testthat::test_path(
    "..",
    "..",
    "inst",
    "extdata",
    "examples",
    "pbmc_seurat.rds"
  )
  readRDS(file)
}

test_that("a source is told what it is before anything is opened", {
  dir <- withr::local_tempdir()
  expect_error(
    eng_source(file.path(dir, "no.rds")),
    class = "eng_missing_source"
  )
  junk <- file.path(dir, "x.csv")
  writeLines("a", junk)
  expect_error(eng_source(junk), class = "eng_unknown_format")
  expect_error(eng_source(junk, format = "nope"), class = "eng_unknown_format")
  bad <- file.path(dir, "bad.rds")
  writeLines("this is not an rds", bad)
  expect_error(eng_source(bad, format = "h5ad"), class = "eng_format_mismatch")
  expect_error(eng_source(42), class = "eng_bad_source")

  # probe() does not open the file: a file that cannot be read still has one
  src <- eng_source(bad)
  p <- src$probe()
  expect_identical(p$container, "rds")
  expect_identical(p$bytes, as.numeric(file.size(bad)))
  expect_false(p$is_dir)
  expect_match(p$mtime, "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$")
  expect_error(src$cell_names())
  # a zip is a SpatialData store (E-05); one that is not a zip is refused with
  # the reader's words
  zip <- file.path(dir, "x.zip")
  writeLines("x", zip)
  expect_error(eng_source(zip)$cell_names())
})

test_that("the Seurat adapter gives what the object holds", {
  skip_if_no_seurat()
  object <- pbmc()
  src <- eng_source(object)
  expect_identical(src$probe()$container, "object")
  expect_identical(src$kind(), "seurat")
  expect_identical(src$format(), "seurat_rds")
  expect_identical(src$cell_names(), colnames(object))

  meta <- src$meta()
  expect_identical(nrow(meta), as.integer(ncol(object)))
  expect_identical(rownames(meta), as.character(seq_len(ncol(object))))
  expect_identical(names(meta), colnames(object@meta.data))
  expect_identical(meta$seurat_clusters, object@meta.data$seurat_clusters)

  emb <- src$embeddings()
  expect_identical(names(emb), c("pca", "umap"))
  expect_identical(rownames(emb$umap), colnames(object))
  expect_equal(unname(emb$umap), unname(object@reductions$umap@cell.embeddings))

  lay <- src$layers()
  expect_identical(lay$default_assay, "RNA")
  expect_identical(lay$assays$RNA$layers, c("counts", "data", "scale.data"))
  expect_identical(lay$assays$RNA$logical, c("counts", "data", "scale.data"))
  expect_identical(lay$assays$RNA$features, as.integer(nrow(object)))

  e <- src$expression("RNA", "data")
  expect_s4_class(e, "dgCMatrix")
  expect_identical(dim(e), as.integer(c(nrow(object), ncol(object))))
  expect_identical(colnames(e), colnames(object))
  expect_identical(attr(e, "layer"), "data")
  expect_equal(
    unname(as.matrix(e)),
    unname(as.matrix(SeuratObject::LayerData(
      object,
      assay = "RNA",
      layer = "data"
    )))
  )
  expect_error(src$expression("RNA", "nope"))
  expect_error(src$expression("nope", "data"))

  expect_identical(src$spatial(), list())
  expect_true(!is.null(src$tables()$marker_genes))
  expect_null(src$trajectories())
  expect_null(src$trekker())
  expect_null(src$extra())
  expect_null(src$immune()$unified)
  expect_null(src$hla()$typing)
  expect_null(src$group_colors())
  expect_s3_class(src, "eng_source")
  expect_null(src$release())
  expect_identical(src$cell_names(), colnames(object))
})

test_that("a layer split by sample joins when asked for by its logical name", {
  skip_if_no_seurat()
  object <- pbmc()
  half <- ncol(object) / 2
  groups <- rep(c("a", "b"), each = half)
  object[["RNA"]] <- suppressMessages(split(object[["RNA"]], f = groups))
  src <- eng_source(object)
  lay <- src$layers()$assays$RNA
  expect_true(all(
    c("counts.a", "counts.b", "data.a", "data.b") %in% lay$layers
  ))
  expect_true(all(c("counts", "data") %in% lay$logical))
  expect_false("counts.a" %in% lay$logical)
  joined <- src$expression("RNA", "counts")
  expect_identical(dim(joined), as.integer(c(nrow(object), ncol(object))))
  expect_identical(colnames(joined), colnames(object))
  plain <- pbmc()
  expect_equal(
    unname(as.matrix(joined)),
    unname(as.matrix(SeuratObject::LayerData(
      plain,
      assay = "RNA",
      layer = "counts"
    )))
  )
})

test_that("the Seurat adapter gives the sections of an object that has spatial coordinates", {
  skip_if_no_seurat()
  object <- make_synthetic_spatial_seurat(n_cells = 40, n_genes = 20)
  src <- eng_source(object)
  sections <- src$spatial()
  expect_length(sections, 1L)
  s <- sections[[1]]
  expect_identical(s$name, "fov")
  expect_identical(s$y_axis, "up")
  expect_identical(sort(s$cells), sort(colnames(object)))
  expect_identical(dim(s$xy), c(40L, 2L))
  tc <- SeuratObject::GetTissueCoordinates(object, image = "fov")
  expect_equal(s$xy[, 1], tc$x[match(s$cells, tc$cell)])
  expect_equal(s$xy[, 2], tc$y[match(s$cells, tc$cell)])
  expect_length(s$images, 0L)
  expect_null(s$boundaries)

  # a reduction called spatial is a section too, and comes first
  m <- cbind(SP_1 = seq_len(40), SP_2 = rev(seq_len(40)))
  rownames(m) <- colnames(object)
  object[["spatial"]] <- SeuratObject::CreateDimReducObject(
    embeddings = m,
    key = "SP_",
    assay = "Spatial"
  )
  sections <- eng_source(object)$spatial()
  expect_identical(
    vapply(sections, function(s) s$name, ""),
    c("spatial", "fov")
  )
  expect_equal(unname(sections[[1]]$xy), unname(m))
  expect_identical(sections[[1]]$from, "reduction.spatial")
})

test_that("the Seurat adapter agrees with the numeric reference of a Visium data set", {
  skip_if_no_seurat()
  file <- ref_sample_file("visium-prostate/builder/prostate_seurat.rds")
  ref <- ref_read("visium-prostate")
  src <- eng_source(file, format = "seurat_rds")
  expect_identical(src$format(), "seurat_rds")
  expect_identical(length(src$cell_names()), as.integer(ref$n_cells))

  meta <- src$meta()
  compared <- ref_expect_meta(
    meta,
    ref,
    rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene")
  )
  expect_gte(compared, 5L)

  emb <- src$embeddings()
  expect_true("umap" %in% names(emb))
  ref_expect_projection(emb$umap, ref$projections$umap)

  e <- src$expression("Spatial", "data")
  ref_expect_expression(e, ref)

  sections <- src$spatial()
  expect_identical(
    vapply(sections, function(s) s$name, ""),
    names(ref$tables$spatial)
  )
  for (s in sections) {
    ref_expect_section(s, ref$tables$spatial[[s$name]])
    expect_length(s$images, ref$tables$spatial[[s$name]]$n_images)
    expect_true(all(file.exists(vapply(s$images, function(i) i$file, ""))))
    for (i in s$images) {
      expect_length(i$affine, 6L)
      expect_gt(i$affine[[1]], 0)
    }
  }
})

test_that("the Seurat adapter agrees with the numeric reference of an image-based data set", {
  skip_if_no_seurat()
  file <- ref_sample_file("xenium-prime/builder/xenium_prime_seurat.rds")
  ref <- ref_read("xenium-prime")
  src <- eng_source(file)
  sections <- src$spatial()
  expect_identical(
    vapply(sections, function(s) s$name, ""),
    names(ref$tables$spatial)
  )
  for (s in sections) {
    ref_expect_section(s, ref$tables$spatial[[s$name]])
    expect_identical(s$y_axis, "up")
  }
  emb <- src$embeddings()
  for (p in names(ref$projections)) {
    ref_expect_projection(emb[[p]], ref$projections[[p]])
  }
})

test_that("a build reads the file of a source once, and drops it when it no longer needs it", {
  skip_if_no_seurat()
  file <- withr::local_tempfile(fileext = ".rds")
  object <- pbmc()
  saveRDS(object, file)
  small <- object[, 1:10]
  real_read <- base::readRDS
  reads <- 0L
  testthat::local_mocked_bindings(
    readRDS = function(...) {
      reads <<- reads + 1L
      real_read(...)
    },
    .package = "base"
  )
  # outside a build every opening reads the file
  eng_source(file)$cell_names()
  eng_source(file)$cell_names()
  expect_identical(reads, 2L)
  reads <- 0L
  eng_read_cache_begin()
  withr::defer(eng_read_cache_end())
  a <- eng_source(file)$cell_names()
  b <- eng_source(file)$meta()
  c3 <- eng_source(file)$layers()
  expect_identical(reads, 1L)
  expect_identical(nrow(b), length(a))
  # a changed file is read again
  saveRDS(small, file)
  expect_length(eng_source(file)$cell_names(), 10L)
  expect_identical(reads, 2L)
  eng_read_cache_end()
  expect_null(eng_read_cache$object)
  expect_false(eng_read_cache$on)
})
