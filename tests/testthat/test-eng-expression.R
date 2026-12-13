anndata <- function(name) {
  testthat::test_path("fixtures", "anndata", name)
}

h5ad_recipe <- function(file, edits = list()) {
  source <- list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  )
  recipe <- eng_recipe_single(source)
  for (edit in edits) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", edit[[1]]),
      edit[[2]]
    )
  }
  recipe
}

# Run the expression step of a recipe and open what it wrote: the fragment is
# assembled alone into a data set.
expression_of <- function(
  recipe,
  cache = withr::local_tempdir(.local_envir = env),
  env = parent.frame(),
  inputs = list()
) {
  plan <- eng_plan(recipe, inputs = inputs)
  result <- eng_run(plan, cache, targets = "d01/expression")[["d01/expression"]]
  fragment <- file.path(result$dir, "fragment")
  path <- file.path(withr::local_tempdir(.local_envir = env), "x.cnx")
  cnxAssemble(path, list(fragment), dataset = list(name = "x"))
  list(
    result = result,
    fragment = fragment,
    path = path,
    ds = cnx_open_dataset(path),
    manifest = cnx_read_json(file.path(path, "manifest.json"))
  )
}

fragment_bytes <- function(dir) {
  files <- sort(list.files(dir, recursive = TRUE), method = "radix")
  stats::setNames(unname(tools::md5sum(file.path(dir, files))), files)
}

skip_if_no_h5ad <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

test_that("the step writes the matrix of the source's own assay and layer", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  x <- expression_of(h5ad_recipe(file))
  src <- eng_source(file)
  want <- src$expression("main", "X")
  e <- x$manifest$expression[[1]]
  expect_identical(e$name, "main")
  expect_identical(e$layer, "X")
  expect_identical(x$ds$gene_names(), rownames(want))
  got <- x$ds$expression(rownames(want), form = "dense")
  expect_equal(
    unname(as.matrix(got)),
    unname(as.matrix(want)),
    tolerance = 1e-6
  )
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("a layer the recipe names is the one read", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  x <- expression_of(h5ad_recipe(
    file,
    list(list(c("expression", "layer"), "counts"))
  ))
  expect_identical(x$manifest$expression[[1]]$layer, "counts")
  want <- eng_source(file)$expression("main", "counts")
  expect_equal(
    unname(as.matrix(x$ds$expression(rownames(want), form = "dense"))),
    unname(as.matrix(want)),
    tolerance = 1e-6
  )
  expect_error(
    expression_of(h5ad_recipe(
      file,
      list(list(c("expression", "assay"), "nope"))
    )),
    class = "eng_step_failed"
  )
})

test_that("the columns the step is given get their statistics in the same pass", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  src <- eng_source(file)
  meta <- src$meta()
  column <- names(meta)[vapply(
    meta,
    function(v) is.factor(v) || is.character(v),
    NA
  )][[1]]
  x <- expression_of(
    h5ad_recipe(file),
    inputs = list(d01 = list(expression = stats::setNames(list("h"), column)))
  )
  stats <- x$manifest$expression[[1]]$groupstats
  expect_length(stats, 1L)
  mean <- x$ds$group_stats(column, "mean")
  levels <- levels(factor(meta[[column]]))
  expect_equal(ncol(mean), length(levels))
  gene <- rownames(src$expression("main", "X"))[[1]]
  value <- as.numeric(src$expression("main", "X")[gene, ])
  by_level <- tapply(value, as.character(meta[[column]]), mean)
  expect_equal(
    as.numeric(mean[gene, names(by_level)]),
    as.numeric(by_level),
    tolerance = 1e-5
  )
})

test_that("a matrix read whole and a matrix read in pieces give the same bytes", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  recipe <- h5ad_recipe(file)
  whole <- expression_of(recipe)
  withr::local_options(
    cerebro.eng_stream_nnz = 1,
    cerebro.cnx_expr_budget = 40
  )
  # the source really is read in pieces now
  expect_s3_class(
    eng_source(file)$expression("main", "X"),
    "cnx_cell_source"
  )
  pieces <- expression_of(recipe)
  expect_identical(
    names(fragment_bytes(whole$fragment)),
    names(fragment_bytes(pieces$fragment))
  )
  # build.json holds the time the fragment was made; everything else is data
  a <- fragment_bytes(whole$fragment)
  b <- fragment_bytes(pieces$fragment)
  differ <- setdiff(names(a)[a != b], "build.json")
  expect_identical(differ, character(), info = paste(differ, collapse = ", "))
})

test_that("the recipe's grouping columns do not decide what the pass counts", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  src <- eng_source(file)
  meta <- src$meta()
  columns <- names(meta)[vapply(
    meta,
    function(v) is.factor(v) || is.character(v),
    NA
  )]
  skip_if(length(columns) < 2L)
  # the recipe names the second column; the step is given the first
  recipe <- h5ad_recipe(
    file,
    list(list(c("meta", "groups"), list(columns[[2]])))
  )
  x <- expression_of(
    recipe,
    inputs = list(
      d01 = list(expression = stats::setNames(list("h"), columns[[1]]))
    )
  )
  stats <- x$manifest$expression[[1]]$groupstats
  expect_length(stats, 1L)
  expect_identical(x$ds$meta_names(), columns[[1]])
  # without a value it counts none, whatever the recipe says
  none <- expression_of(recipe)
  expect_length(none$manifest$expression[[1]]$groupstats, 0L)
})

test_that("the key follows the columns the step counts, with the content of each", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  recipe <- h5ad_recipe(file)
  key <- function(...) {
    value <- list(...)
    inputs <- if (length(value)) list(d01 = list(expression = value))
    eng_plan(recipe, inputs = inputs)$nodes[["d01/expression"]]$key
  }
  base <- key(a = "h1", b = "h2")
  expect_identical(key(b = "h2", a = "h1"), base)
  expect_false(identical(key(a = "h1"), base))
  expect_false(identical(key(a = "h1", b = "changed"), base))
  expect_false(identical(key(), base))
})

test_that("the default grouping columns, with the hash of each, are the input of the step", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  cache <- withr::local_tempdir()
  recipe <- h5ad_recipe(file)
  plan <- eng_plan(recipe)
  done <- eng_run(plan, cache, targets = "d01/ingest")
  input <- eng_expression_input(done[["d01/ingest"]]$dir)
  manifest <- cnx_read_json(file.path(
    done[["d01/ingest"]]$dir,
    "fragment",
    "fragment.json"
  ))
  expect_true(length(input) >= 1L)
  expect_identical(names(input), sort(names(input), method = "radix"))
  for (column in names(input)) {
    entry <- Find(function(m) identical(m$name, column), manifest$meta)
    expect_identical(input[[column]], entry$res$hash)
  }
  # what the engine would make the groups of an untouched recipe
  groups <- eng_default_groups(eng_group_candidates(manifest)$candidates)
  expect_setequal(names(input), groups)
  # the plan made from the cache has the same value in the key
  with <- eng_plan_with_cache(recipe, cache)
  by_hand <- eng_plan(recipe, inputs = list(d01 = list(expression = input)))
  expect_identical(
    with$nodes[["d01/expression"]]$key,
    by_hand$nodes[["d01/expression"]]$key
  )
  expect_false(identical(
    with$nodes[["d01/expression"]]$key,
    plan$nodes[["d01/expression"]]$key
  ))
  # a data set that is not ingested has the step without a value
  empty <- eng_plan_with_cache(recipe, withr::local_tempdir())
  expect_identical(
    empty$nodes[["d01/expression"]]$key,
    plan$nodes[["d01/expression"]]$key
  )
})

test_that("the key follows the source, assay, layer and block size, and nothing else", {
  skip_if_no_h5ad()
  file <- anndata("small_csr.h5ad")
  key <- function(recipe) eng_plan(recipe)$nodes[["d01/expression"]]$key
  base <- key(h5ad_recipe(file))
  same <- list(
    list(c("meta", "groups"), list("cell_type")),
    list("name", "other name"),
    list(c("meta", "rename"), list(cell_type = "type"))
  )
  for (edit in same) {
    expect_identical(key(h5ad_recipe(file, list(edit))), base)
  }
  expect_false(identical(
    key(h5ad_recipe(file, list(list(c("expression", "layer"), "counts")))),
    base
  ))
  # the block size is one of the inputs
  withr::local_options(cerebro.cnx_chunk_bytes = 1024)
  expect_false(identical(key(h5ad_recipe(file)), base))
})

test_that("the expression of a sample data set agrees with its numeric reference", {
  skip_if_not_installed("Seurat")
  file <- ref_sample_file("visium-prostate/builder/prostate_seurat.rds")
  ref <- ref_read("visium-prostate")
  source <- list(
    kind = "file",
    path = file,
    format = "seurat_rds",
    identity = eng_identity(file)
  )
  recipe <- eng_recipe_single(source)
  recipe <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "expression"),
    list(assay = "Spatial", layer = "data")
  )
  x <- expression_of(recipe)
  ds <- x$ds
  lazy <- structure(list(), class = "lazy_expression")
  dim.lazy_expression <- function(x) {
    c(length(ds$gene_names()), length(ds$cell_names()))
  }
  `[.lazy_expression` <- function(x, i, j) {
    as.numeric(ds$expression(i, form = "dense"))
  }
  registerS3method("dim", "lazy_expression", dim.lazy_expression)
  registerS3method("[", "lazy_expression", `[.lazy_expression`)
  # stored as 32-bit floats
  ref_expect_expression(lazy, ref, tolerance = 1e-6)
})
