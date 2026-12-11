## Tests for the format-independent export core (R/export_core.R)
##
## Nothing here touches Seurat or SingleCellExperiment: the core takes plain R
## data, which is exactly what a new input-format adapter has to provide.

core_fixture <- function(n_cells = 30L, n_genes = 12L) {
  set.seed(1)
  cells <- paste0("cell", seq_len(n_cells))
  genes <- paste0("gene", seq_len(n_genes))
  counts <- Matrix::rsparsematrix(
    n_genes,
    n_cells,
    density = 0.4,
    rand.x = function(n) rpois(n, 3) + 1
  )
  dimnames(counts) <- list(genes, cells)
  meta <- data.frame(
    cluster = rep(c("a", "b", NA), length.out = n_cells),
    nCount = Matrix::colSums(counts),
    nFeature = Matrix::colSums(counts > 0),
    extra = seq_len(n_cells),
    row.names = cells,
    stringsAsFactors = FALSE
  )
  embeddings <- list(
    umap = data.frame(
      UMAP_1 = rnorm(n_cells),
      UMAP_2 = rnorm(n_cells),
      row.names = cells
    ),
    pca = data.frame(
      PC_1 = rnorm(n_cells),
      PC_2 = rnorm(n_cells),
      row.names = cells
    )
  )
  list(
    cells = cells,
    genes = genes,
    counts = counts,
    meta = meta,
    embeddings = embeddings
  )
}

run_core_export <- function(fx, file, mode = "embedded", misc = list()) {
  stage <- .createPrivateExportStage(file)
  on.exit(unlink(stage, recursive = TRUE, force = TRUE), add = TRUE)
  export <- .exportInit("core test", "hg", misc, verbose = FALSE)
  expression_data <- .exportWriteExpression(
    export,
    fx$counts,
    expression_matrix_mode = mode,
    use_delayed_array = FALSE,
    export_stage_dir = stage,
    final_file = file,
    verbose = FALSE
  )
  .addExportExperiment(export, misc)
  .addExportMetaData(
    export,
    fx$meta,
    fx$cells,
    groups = "cluster",
    nUMI = "nCount",
    nGene = "nFeature",
    cell_cycle = NULL,
    add_all_meta_data = TRUE,
    verbose = FALSE
  )
  .addExportProjections(
    export,
    names(fx$embeddings),
    function(name) fx$embeddings[[name]],
    verbose = FALSE
  )
  .exportAddMiscResults(
    export,
    misc,
    groups = "cluster",
    cells = fx$cells,
    verbose = FALSE
  )
  suppressMessages(.exportFinalize(
    export,
    file,
    stage,
    mode,
    codec = "qs2",
    viewer_options = .viewerPackOptions("never", 500000L)
  ))
  invisible(expression_data)
}

test_that("core writes a readable .crb from plain data, without any object class", {
  fx <- core_fixture()
  file <- file.path(withr::local_tempdir(), "plain.crb")
  run_core_export(fx, file)

  expect_true(file.exists(file))
  obj <- readCerebro(file)
  expect_identical(obj$getCellNames(), fx$cells)
  expect_identical(obj$getGeneNames(), fx$genes)
  expect_identical(obj$getExperiment()$experiment_name, "core test")
  expect_true("cluster" %in% obj$getGroups())
  ## NA in a grouping column becomes an explicit "N/A" level, not a dropped cell.
  expect_true("N/A" %in% obj$getGroupLevels("cluster"))
  ## Existing rule, kept by the refactor: PCA is dropped when a non-PCA
  ## reduction (here UMAP) is available.
  expect_identical(obj$availableProjections(), "umap")
})

test_that("core h5 mode writes the TENx sidecar next to the .crb", {
  skip_if_not_installed("HDF5Array")
  fx <- core_fixture()
  file <- file.path(withr::local_tempdir(), "plain_h5.crb")
  run_core_export(fx, file, mode = "h5")

  expect_true(file.exists(file.path(dirname(file), "plain_h5.h5")))
  obj <- readCerebro(file)
  expect_identical(obj$getExpressionBackend()$type, "h5")
  expect_equal(
    unname(as.matrix(obj$getExpressionBlock(fx$genes[1:3]))),
    unname(as.matrix(fx$counts[1:3, ])),
    ignore_attr = TRUE
  )
})

test_that("core argument checks reject bad output specs before any work", {
  expect_error(
    .exportCheckOutputArgs(c("a.crb", "b.crb"), "embedded", FALSE, FALSE),
    "one non-empty output path"
  )
  expect_error(
    .exportCheckOutputArgs(file.path(tempdir(), "x.rds"), "h5", FALSE, FALSE),
    "to end in .crb"
  )
  expect_error(
    .validateExportColumns(
      c("a", "b"),
      groups = c("a", "zzz"),
      nUMI = "a",
      nGene = "b",
      cell_cycle = NULL
    ),
    "zzz"
  )
  expect_error(
    .validateExportColumns(
      c("a"),
      groups = "a",
      nUMI = "missing",
      nGene = "a",
      cell_cycle = NULL
    ),
    "number of transcripts"
  )
})

test_that("core projections keep the PCA-only fallback and the empty-input error", {
  fx <- core_fixture()
  export <- Cerebro$new()
  expect_error(
    .addExportProjections(export, character(), identity, verbose = FALSE),
    "No dimensional reductions"
  )
  expect_warning(
    .addExportProjections(
      export,
      "pca",
      function(name) fx$embeddings[[name]],
      verbose = FALSE
    ),
    "Only PCA"
  )
  expect_identical(export$availableProjections(), "pca")
})

test_that("default projection export skips high-dimensional latent embeddings (> 3 cols)", {
  export <- Cerebro$new()
  embs <- list(
    pca = matrix(seq_len(20), nrow = 4, ncol = 5),
    rep = matrix(seq_len(40), nrow = 4, ncol = 10),
    UMAP = matrix(seq_len(8), nrow = 4, ncol = 2)
  )
  embs$score <- matrix(seq_len(4), nrow = 4, ncol = 1)
  ## The reductions left out are named even when not verbose.
  expect_message(
    .addExportProjections(
      export,
      names(embs),
      function(name) embs[[name]],
      verbose = FALSE,
      explicit = FALSE
    ),
    "without 2 or 3 dimensions: rep \\(10\\), score \\(1\\)"
  )
  expect_identical(export$availableProjections(), "UMAP")

  ## Without a 2- or 3-dimensional reduction the others are exported whole,
  ## with a warning.
  export_wide <- Cerebro$new()
  expect_warning(
    .addExportProjections(
      export_wide,
      c("pca", "rep"),
      function(name) embs[[name]],
      verbose = FALSE,
      explicit = FALSE
    ),
    "will export rep \\(10\\) as they are"
  )
  expect_identical(export_wide$availableProjections(), "rep")
  expect_identical(ncol(export_wide$projections$rep), 10L)
  embs$score <- NULL

  ## Explicit selection still exports high-dimensional reductions if requested.
  export_explicit <- Cerebro$new()
  .addExportProjections(
    export_explicit,
    c("UMAP", "rep"),
    function(name) embs[[name]],
    verbose = FALSE,
    explicit = TRUE
  )
  expect_identical(export_explicit$availableProjections(), c("UMAP", "rep"))

  ## PCA-only fallback still warns and exports PCA.
  export_pca <- Cerebro$new()
  expect_warning(
    .addExportProjections(
      export_pca,
      "pca",
      function(name) embs[[name]],
      verbose = FALSE,
      explicit = FALSE
    ),
    "Only PCA"
  )
  expect_identical(export_pca$availableProjections(), "pca")
})

test_that("extra metadata export drops duplicate cell_barcode and oversized per-cell string blobs", {
  n <- 1200L
  cells <- paste0("cell_", seq_len(n))
  meta <- data.frame(
    group = factor(rep(c("A", "B", "C"), length.out = n)),
    cell_id = cells,
    cluster_note = rep(c("short_a", "short_b"), length.out = n),
    stringsAsFactors = FALSE
  )
  captured <- NULL
  export <- list(
    setMetaData = function(value) captured <<- value,
    addGroup = function(...) invisible(NULL),
    setCellCycle = function(...) invisible(NULL)
  )
  ## Named even when not verbose.
  expect_message(
    .addExportMetaData(
      export,
      meta,
      cells,
      "group",
      NULL,
      NULL,
      character(),
      TRUE,
      FALSE
    ),
    "Not exporting meta data columns: cell_id \\(duplicate cell_barcode\\)"
  )
  expect_false("cell_id" %in% colnames(captured))
  expect_true("cluster_note" %in% colnames(captured))

  ## Oversized high-cardinality string blob (using lower byte threshold in helper test)
  blob <- paste0(strrep("x", 200), "_", seq_len(n))
  expect_identical(
    .exportShouldSkipExtraMetaColumn(
      blob,
      cells,
      max_bytes = 1024,
      max_unique = 100L
    ),
    "oversized high-cardinality string column"
  )
  ## Low-cardinality biological annotation is never skipped even if large
  low_card <- factor(rep(paste0("type_", 1:50), length.out = n))
  expect_null(
    .exportShouldSkipExtraMetaColumn(
      low_card,
      cells,
      max_bytes = 1024,
      max_unique = 100L
    )
  )
})

test_that("exported metadata keeps the chosen QC columns and cell barcodes", {
  meta <- data.frame(
    nCount_RNA = c(10, 20),
    nFeature_RNA = c(3, 4),
    nUMI = c(-1, -1),
    nGene = c(-2, -2),
    cell_barcode = c("x", "y"),
    group = factor(c("a", "b")),
    row.names = c("c1", "c2")
  )
  captured <- NULL
  export <- list(
    setMetaData = function(value) captured <<- value,
    addGroup = function(...) invisible(NULL),
    setCellCycle = function(...) invisible(NULL)
  )
  .addExportMetaData(
    export,
    meta,
    c("c1", "c2"),
    "group",
    "nCount_RNA",
    "nFeature_RNA",
    character(),
    TRUE,
    FALSE
  )
  expect_identical(captured$cell_barcode, c("c1", "c2"))
  expect_identical(captured$nUMI, c(10, 20))
  expect_identical(captured$nGene, c(3, 4))
  expect_false(any(
    c("nUMI.1", "nGene.1", "cell_barcode.1") %in% colnames(captured)
  ))
})

## An h5 export offered an earlier sidecar -------------------------------------

h5_reuse_export <- function(fx, sidecars = list()) {
  file <- file.path(
    withr::local_tempdir(.local_envir = parent.frame()),
    "x.crb"
  )
  withr::local_options(
    cerebro.expression_sidecars = sidecars,
    .local_envir = parent.frame()
  )
  run_core_export(fx, file, mode = "h5")
  list(
    file = file,
    sidecar = file.path(dirname(file), "x.h5")
  )
}

test_that("an h5 export takes an earlier sidecar written from the same matrix", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  fx <- core_fixture()
  first <- h5_reuse_export(fx)
  md5 <- unname(tools::md5sum(first$sidecar))
  expect_match(
    rhdf5::h5readAttributes(first$sidecar, "expression")$content_digest,
    "^[[:xdigit:]]{32}$"
  )

  ## The matrix is not transposed and written a second time.
  testthat::local_mocked_bindings(
    .writeTENxExpression = function(...) {
      stop("the matrix must not be written again")
    }
  )
  second <- h5_reuse_export(fx, list(list(path = first$sidecar, md5 = md5)))
  expect_identical(unname(tools::md5sum(second$sidecar)), md5)
  obj <- readCerebro(second$file)
  expect_identical(obj$getExpressionBackend()$md5, md5)
  expect_equal(
    unname(as.matrix(obj$getExpressionBlock(fx$genes[1:3]))),
    unname(as.matrix(fx$counts[1:3, ])),
    ignore_attr = TRUE
  )
})

test_that("an earlier sidecar is not taken for another matrix or a changed file", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  fx <- core_fixture()
  first <- h5_reuse_export(fx)
  md5 <- unname(tools::md5sum(first$sidecar))
  candidate <- list(list(path = first$sidecar, md5 = md5))

  ## Count the times the matrix is written; every export below must write it.
  writes <- 0L
  write_matrix <- .writeTENxExpression
  testthat::local_mocked_bindings(
    .writeTENxExpression = function(...) {
      writes <<- writes + 1L
      write_matrix(...)
    }
  )
  expect_block <- function(exported, counts) {
    expect_equal(
      unname(as.matrix(readCerebro(exported$file)$getExpressionBlock(
        fx$genes[1:3]
      ))),
      unname(as.matrix(counts[1:3, ])),
      ignore_attr = TRUE
    )
  }

  ## Another matrix: the sidecar is written again, from that matrix.
  other <- fx
  other$counts@x <- other$counts@x + 1
  rewritten <- h5_reuse_export(other, candidate)
  expect_identical(writes, 1L)
  expect_block(rewritten, other$counts)

  ## The recorded MD5 no longer describes the file (it was modified).
  tampered <- withr::local_tempfile(fileext = ".h5")
  file.copy(first$sidecar, tampered)
  connection <- file(tampered, "r+b")
  seek(connection, 2048)
  writeBin(as.raw(0:7), connection)
  close(connection)
  retaken <- h5_reuse_export(fx, list(list(path = tampered, md5 = md5)))
  expect_identical(writes, 2L)
  expect_block(retaken, fx$counts)

  ## A sidecar without a digest, a missing file and a malformed record.
  plain <- withr::local_tempfile(fileext = ".h5")
  HDF5Array::writeTENxMatrix(
    Matrix::t(fx$counts),
    plain,
    group = "expression",
    level = 0L
  )
  bad <- list(
    list(path = plain, md5 = unname(tools::md5sum(plain))),
    list(path = file.path(tempdir(), "missing.h5"), md5 = md5),
    list(path = first$sidecar, md5 = "not-a-md5"),
    "not a record"
  )
  for (index in seq_along(bad)) {
    written <- h5_reuse_export(fx, list(bad[[index]]))
    expect_identical(writes, 2L + index)
    expect_block(written, fx$counts)
  }
})

test_that("a sidecar of another matrix is not copied before its digest is read", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  fx <- core_fixture()
  first <- h5_reuse_export(fx)
  md5 <- unname(tools::md5sum(first$sidecar))
  target <- withr::local_tempfile(fileext = ".h5")
  digest <- as.character(
    rhdf5::h5readAttributes(first$sidecar, "expression")$content_digest
  )
  other_digest <- strrep("0", 32L)

  copies <- 0L
  real_copy <- base::file.copy
  testthat::local_mocked_bindings(
    file.copy = function(...) {
      copies <<- copies + 1L
      real_copy(...)
    },
    .package = "base"
  )
  ## The sidecar was written from `fx`: a digest of a changed matrix skips it.
  expect_null(.takeExpressionSidecar(
    list(list(path = first$sidecar, md5 = md5)),
    other_digest,
    target
  ))
  expect_identical(copies, 0L)
  expect_false(file.exists(target))

  ## The digest it carries: the sidecar is copied, its MD5 checked on the copy.
  expect_identical(
    .takeExpressionSidecar(
      list(list(path = first$sidecar, md5 = md5)),
      digest,
      target
    ),
    tolower(md5)
  )
  expect_identical(copies, 1L)
})

test_that("the digest of an expression matrix follows its content and writer", {
  fx <- core_fixture()
  digest <- .expressionContentDigest(fx$counts, 0L)
  expect_match(digest, "^[[:xdigit:]]{32}$")
  expect_identical(.expressionContentDigest(fx$counts, 0L), digest)
  expect_false(identical(.expressionContentDigest(fx$counts, 6L), digest))
  expect_false(identical(.expressionContentDigest(fx$counts, NULL), digest))
  changed <- fx$counts
  changed@x[[1L]] <- changed@x[[1L]] + 1
  expect_false(identical(.expressionContentDigest(changed, 0L), digest))
  renamed <- fx$counts
  rownames(renamed)[[1L]] <- "other"
  expect_false(identical(.expressionContentDigest(renamed, 0L), digest))
  expect_null(.expressionContentDigest(as.matrix(fx$counts), 0L))
})

test_that("an h5 export that is offered no sidecars does not hash the matrix", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  testthat::local_mocked_bindings(
    .expressionContentDigest = function(...) {
      stop("a plain export must not hash the matrix")
    }
  )
  exported <- h5_reuse_export(core_fixture(), sidecars = NULL)
  expect_null(
    rhdf5::h5readAttributes(exported$sidecar, "expression")$content_digest
  )
  expect_true(file.exists(exported$sidecar))
})

test_that("auto expression_matrix_mode upgrades to h5 on dense matrices exceeding nnz threshold", {
  fx <- core_fixture()
  nnz <- .expressionMatrixNnz(fx$counts)
  expect_true(is.numeric(nnz) && nnz > 0)
  expect_identical(
    .expressionMatrixNnz(matrix(1, nrow = 4L, ncol = 5L)),
    20
  )
  ## Pattern matrices have no @x slot; row-compressed ones count by column.
  sparse <- Matrix::sparseMatrix(i = c(1L, 2L, 4L), j = c(1L, 3L, 3L), x = 1)
  expect_identical(.expressionMatrixNnz(sparse), 3)
  expect_identical(.expressionMatrixNnz(methods::as(sparse, "nMatrix")), 3)
  expect_identical(
    .expressionMatrixNnz(methods::as(sparse, "RsparseMatrix")),
    3
  )
  expect_identical(
    .expressionMatrixNnz(methods::as(sparse, "TsparseMatrix")),
    3
  )

  ## Off by default: "auto" decides by the cell count alone.
  withr::local_options(list(
    cerebro.h5_cell_threshold = 200000L,
    cerebro.h5_nnz_threshold = NULL
  ))
  expect_identical(
    .resolveExpressionMatrixMode("auto", ncol(fx$counts), nnz = 1e12),
    "embedded"
  )
  expect_identical(
    .upgradeAutoExpressionMode(
      auto_mode = TRUE,
      expression_matrix_mode = "embedded",
      expression_data = fx$counts,
      n_cells = ncol(fx$counts),
      file = "out.rds",
      use_delayed_array = FALSE,
      verbose = FALSE
    ),
    "embedded"
  )
  expect_error(
    .exportCheckOutputArgs("out.rds", "h5", FALSE, FALSE, auto = TRUE),
    "chose \"h5\" for more than 200,000 cells;"
  )

  withr::local_options(list(
    cerebro.h5_cell_threshold = 200000L,
    cerebro.h5_nnz_threshold = nnz - 1
  ))
  expect_identical(
    .resolveExpressionMatrixMode("auto", ncol(fx$counts), nnz = nnz),
    "h5"
  )
  expect_identical(
    .resolveExpressionMatrixMode("embedded", ncol(fx$counts), nnz = nnz),
    "embedded"
  )

  skip_if_not_installed("HDF5Array")
  upgraded <- .upgradeAutoExpressionMode(
    auto_mode = TRUE,
    expression_matrix_mode = "embedded",
    expression_data = fx$counts,
    n_cells = ncol(fx$counts),
    file = withr::local_tempfile(fileext = ".crb"),
    use_delayed_array = FALSE,
    verbose = FALSE
  )
  expect_identical(upgraded, "h5")

  ## An output name the sidecar cannot sit beside keeps the matrix embedded,
  ## with a warning rather than an error after the matrix was read.
  expect_warning(
    kept <- .upgradeAutoExpressionMode(
      auto_mode = TRUE,
      expression_matrix_mode = "embedded",
      expression_data = fx$counts,
      n_cells = ncol(fx$counts),
      file = withr::local_tempfile(fileext = ".rds"),
      use_delayed_array = FALSE,
      verbose = FALSE
    ),
    "keeps the expression matrix embedded"
  )
  expect_identical(kept, "embedded")
  expect_true(.autoNnzH5Possible(NULL, FALSE, FALSE))
})

test_that(".addExportMetaData compacts low-cardinality character columns to factor on large datasets", {
  n <- 1200L
  cells <- sprintf("cell_%04d", seq_len(n))
  meta <- data.frame(
    sample = rep(c("S1", "S2"), length.out = n),
    subclass = rep(paste0("sub_", seq_len(20L)), length.out = n),
    high_card = sprintf("tag_%04d", seq_len(n)),
    with_empty = rep(c("x", ""), length.out = n),
    stringsAsFactors = FALSE
  )
  export <- .exportInit("compact", "mm", list(), verbose = FALSE)
  .addExportMetaData(
    export = export,
    meta = meta,
    cells = cells,
    groups = "sample",
    nUMI = NULL,
    nGene = NULL,
    cell_cycle = character(),
    add_all_meta_data = TRUE,
    verbose = FALSE
  )
  md <- export$getMetaData()
  expect_true(is.factor(md$subclass))
  expect_identical(nlevels(md$subclass), 20L)
  expect_true(is.character(md$high_card))
  ## "" would become a level of its own as a factor.
  expect_identical(md$with_empty, meta$with_empty)

  ## Small datasets (< 1000 cells) leave extra character columns untouched.
  small_vals <- rep(c("a", "b"), 50L)
  expect_true(is.character(.exportCompactExtraMetaColumn(small_vals, 100L)))
})

test_that("viewerPrivateImageUrl shares image MD5 cache across sessions and invalidates on edit", {
  img <- withr::local_tempfile(fileext = ".png")
  writeBin(as.raw(c(137L, 80L, 78L, 71L, 13L, 10L, 26L, 10L, 1L, 2L)), img)
  make_session <- function() {
    list(
      userData = new.env(parent = emptyenv()),
      registerDataObj = function(name, data, filterFunc) {
        paste0("session/", name)
      }
    )
  }

  util_env <- new.env(parent = globalenv())
  sys.source(
    system.file("viewer", "utility_functions.R", package = "CerebroNexus"),
    envir = util_env
  )
  s1 <- make_session()
  s2 <- make_session()

  u1 <- util_env$viewerPrivateImageUrl(img, session = s1)
  expect_match(u1, "^session/cerebro-image-[[:xdigit:]]{32}$")
  md5_before <- unname(as.character(tools::md5sum(img)))
  expect_true(grepl(md5_before, u1, fixed = TRUE))

  ## Second session hits process cache without needing s1$userData.
  expect_identical(length(ls(util_env$.cerebro_private_image_md5_cache)), 1L)
  u2 <- util_env$viewerPrivateImageUrl(img, session = s2)
  expect_identical(u2, u1)

  ## Modifying file bytes invalidates cache key and produces a new MD5 URL.
  writeBin(as.raw(c(137L, 80L, 78L, 71L, 13L, 10L, 26L, 10L, 9L, 9L, 9L)), img)
  u3 <- util_env$viewerPrivateImageUrl(img, session = s2)
  expect_false(identical(u3, u1))
})
