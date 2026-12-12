# buildCerebro() (E-17): the whole build of a recipe without a user interface.

bld_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

bld_source <- function(name = "small_csr.h5ad", env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", name), f)
  f
}

bld_recipe <- function(file, out, format = "h5ad", ...) {
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = normalizePath(file, winslash = "/"),
      format = format,
      identity = eng_identity(file)
    ),
    output = list(dir = out, kind = "datasets")
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  recipe
}

bld_files <- function(path) {
  rel <- sort(list.files(path, recursive = TRUE), method = "radix")
  rel <- setdiff(rel, "build.json")
  stats::setNames(unname(tools::md5sum(file.path(path, rel))), rel)
}

test_that("a recipe becomes a published data set, with a report", {
  bld_skip()
  out <- withr::local_tempdir()
  built <- buildCerebro(bld_recipe(bld_source(), out), progress = FALSE)
  expect_s3_class(built, "cerebro_build")
  d <- built$datasets[[1L]]
  expect_identical(d$id, "d01")
  expect_identical(d$n_cells, 120L)
  expect_true(file.exists(file.path(
    out,
    paste0(d$name, ".cnx"),
    "manifest.json"
  )))
  expect_identical(
    normalizePath(d$path, winslash = "/"),
    normalizePath(file.path(out, paste0(d$name, ".cnx")), winslash = "/")
  )
  expect_true(validateCerebro(d$path, "full")$ok)
  expect_identical(
    d$steps$step,
    c("probe", "ingest", "expression", "groupstats:cell_type", "assemble")
  )
  expect_false(any(d$steps$reused))
  expect_identical(
    d$fingerprint,
    cnx_open_dataset(d$path)$fingerprint
  )
  # the temporary cache is gone and nothing is left next to the data set
  expect_null(built$cache)
  expect_identical(list.files(out), paste0(d$name, ".cnx"))
})

test_that("the same recipe twice gives the same bytes, and with a cache nothing is run again", {
  bld_skip()
  file <- bld_source()
  cache <- withr::local_tempdir()
  one <- withr::local_tempdir()
  two <- withr::local_tempdir()
  three <- withr::local_tempdir()
  a <- buildCerebro(bld_recipe(file, one), cache = cache, progress = FALSE)
  b <- buildCerebro(bld_recipe(file, two), cache = cache, progress = FALSE)
  expect_true(all(b$datasets[[1L]]$steps$reused))
  expect_identical(a$datasets[[1L]]$fingerprint, b$datasets[[1L]]$fingerprint)
  expect_identical(
    bld_files(a$datasets[[1L]]$path),
    bld_files(b$datasets[[1L]]$path)
  )
  # a fresh cache gives the same data set again
  c3 <- buildCerebro(bld_recipe(file, three), progress = FALSE)
  expect_identical(
    bld_files(a$datasets[[1L]]$path),
    bld_files(c3$datasets[[1L]]$path)
  )
  expect_identical(a$cache, normalizePath(cache, winslash = "/"))
  # publishing over an existing data set replaces it and leaves no `.previous`
  d <- buildCerebro(
    bld_recipe(file, one, name = "A new name"),
    cache = cache,
    progress = FALSE
  )
  expect_true("A new name.cnx" %in% list.files(one))
  expect_false(any(grepl("previous|tmp", list.files(one))))
})

test_that("a build with a cache records the keys it needs, and cleaning keeps them", {
  bld_skip()
  cache <- withr::local_tempdir()
  one <- withr::local_tempdir()
  file <- bld_source()
  built <- buildCerebro(
    bld_recipe(file, one),
    cache = cache,
    progress = FALSE
  )
  keys <- built$datasets[[1L]]$steps$key
  expect_true(all(keys %in% eng_cache_referenced(cache)))
  expect_true(all(file.exists(file.path(cache, "used", keys))))
  # a result that no recipe needs goes; the ones the build needs stay
  stray <- file.path(cache, "res", strrep("0", 24L))
  dir.create(stray)
  writeLines("{}", file.path(stray, "step.json"))
  removed <- eng_cache_clean(cache, keep_recent = 0L)
  expect_identical(removed$key, strrep("0", 24L))
  expect_true(all(keys %in% eng_cache_keys(cache)))
  again <- buildCerebro(
    bld_recipe(file, withr::local_tempdir()),
    cache = cache,
    progress = FALSE
  )
  expect_true(all(again$datasets[[1L]]$steps$reused))
})

test_that("a published data set is replaced, and the old one is not left behind", {
  bld_skip()
  file <- bld_source()
  out <- withr::local_tempdir()
  cache <- withr::local_tempdir()
  recipe <- bld_recipe(file, out)
  first <- buildCerebro(recipe, cache = cache, progress = FALSE)
  again <- buildCerebro(recipe, cache = cache, progress = FALSE)
  expect_identical(list.files(out), basename(first$datasets[[1L]]$path))
  expect_true(validateCerebro(again$datasets[[1L]]$path, "full")$ok)
})

test_that("a recipe is read from a file", {
  bld_skip()
  out <- withr::local_tempdir()
  json <- withr::local_tempfile(fileext = ".json")
  eng_recipe_write(bld_recipe(bld_source(), out), json)
  built <- buildCerebro(json, progress = FALSE)
  expect_true(validateCerebro(built$datasets[[1L]]$path, "full")$ok)
})

test_that("a blocking problem stops the build and lists the problems", {
  bld_skip()
  out <- withr::local_tempdir()
  recipe <- bld_recipe(
    bld_source(),
    out,
    meta.groups = list("cell_type"),
    meta.exclude = list("cell_type")
  )
  err <- tryCatch(
    buildCerebro(recipe, progress = FALSE),
    eng_build_blocked = function(e) e
  )
  expect_s3_class(err, "eng_build_blocked")
  expect_match(conditionMessage(err), "BI-M05")
  expect_true(all(err$issues$level == "blocking"))
  expect_identical(list.files(out), character())
})

test_that("warnings that are not acknowledged are returned, the others are not", {
  bld_skip()
  out <- withr::local_tempdir()
  # no projection is kept: the data set has no Projection page
  none <- list("PCA", "UMAP")
  built <- buildCerebro(
    bld_recipe(bld_source(), out, projections.exclude = none),
    progress = FALSE
  )
  expect_true("BI-J05" %in% built$issues$code)
  built <- buildCerebro(
    bld_recipe(
      bld_source(),
      out,
      projections.exclude = none,
      acknowledged = list(list(code = "BI-J05", fact = "none"))
    ),
    progress = FALSE
  )
  expect_false("BI-J05" %in% built$issues$code)
  m <- cnx_read_json(file.path(built$datasets[[1L]]$path, "manifest.json"))
  expect_length(m$projections, 0L)
})

test_that("what cannot be built is refused before any work", {
  bld_skip()
  file <- bld_source()
  out <- withr::local_tempdir()
  # nothing would be kept
  recipe <- bld_recipe(file, out)
  recipe$output$dir <- NULL
  expect_error(buildCerebro(recipe, progress = FALSE), class = "eng_bad_recipe")
  # the app is built by the publishing step
  app <- bld_recipe(file, out)
  app$output$kind <- "app"
  expect_error(
    buildCerebro(app, progress = FALSE),
    class = "eng_build_unimplemented"
  )
  # no data set
  expect_error(
    buildCerebro(eng_recipe_empty(), cache = out, progress = FALSE),
    class = "eng_build_blocked"
  )
  # the source changed
  recipe <- bld_recipe(file, out)
  writeLines("more", file, sep = "")
  cat("x", file = file, append = TRUE)
  expect_error(
    buildCerebro(recipe, progress = FALSE),
    class = "eng_source_changed"
  )
  # the source is gone
  unlink(file)
  expect_error(
    buildCerebro(recipe, progress = FALSE),
    class = "eng_build_blocked"
  )
})

test_that("the build needs no Shiny", {
  bld_skip()
  skip_if_not_installed("callr")
  out <- withr::local_tempdir()
  recipe <- bld_recipe(bld_source(), out)
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  attached <- callr::r(
    function(root, recipe) {
      suppressMessages(pkgload::load_all(root, quiet = TRUE))
      buildCerebro(recipe, progress = FALSE)
      c("package:shiny", "package:shinydashboard") %in% search()
    },
    list(root = root, recipe = recipe)
  )
  expect_false(any(attached))
})

# A sample data set built from a recipe that names only the source: what
# comes out is what the old implementation made of it (the numeric reference).
expect_build_matches <- function(path, name, rename = character()) {
  skip_if_not_installed("Seurat")
  file <- ref_sample_file(path)
  ref <- ref_read(name)
  out <- withr::local_tempdir(.local_envir = parent.frame())
  built <- buildCerebro(
    bld_recipe(file, out, format = "seurat_rds"),
    progress = FALSE
  )
  d <- built$datasets[[1L]]
  expect_true(validateCerebro(d$path, "full")$ok)
  ds <- cnx_open_dataset(d$path)
  expect_identical(length(ds$cell_names()), as.integer(ref$n_cells))
  meta <- ds$meta_table(ds$meta_names())
  expect_gte(ref_expect_meta(meta, ref, rename = rename, tolerance = 1e-5), 3L)
  for (p in intersect(names(ref$projections), ds$projection_names())) {
    ref_expect_projection(
      ds$projection(p),
      ref$projections[[p]],
      tolerance = 1e-4
    )
  }
  lazy <- structure(list(), class = "lazy_expression")
  dim.lazy_expression <- function(x) {
    c(length(ds$gene_names()), length(ds$cell_names()))
  }
  `[.lazy_expression` <- function(x, i, j) {
    as.numeric(ds$expression(i, form = "dense"))
  }
  registerS3method("dim", "lazy_expression", dim.lazy_expression)
  registerS3method("[", "lazy_expression", `[.lazy_expression`)
  ref_expect_expression(lazy, ref, tolerance = 1e-6)
  # the groups have statistics, so the Groups page can open
  m <- cnx_read_json(file.path(d$path, "manifest.json"))
  expect_gt(length(m$groups$columns), 0L)
  expect_identical(
    length(m$expression[[1L]]$groupstats),
    length(m$groups$columns)
  )
  invisible(built)
}

test_that("a small sample data set built from its recipe agrees with its numeric reference", {
  expect_build_matches(
    "visium-prostate/builder/prostate_seurat.rds",
    "visium-prostate",
    rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene")
  )
})

test_that("a medium sample data set built from its recipe agrees with its numeric reference", {
  expect_build_matches(
    "xenium-prime/builder/xenium_prime_seurat.rds",
    "xenium-prime"
  )
})
