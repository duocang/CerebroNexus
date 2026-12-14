# The `package` step and publishing (spec 6.7).

pk_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

pk_source <- function(env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), f)
  normalizePath(f, winslash = "/")
}

pk_recipe <- function(file, out, ...) {
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = file,
      format = "h5ad",
      identity = eng_identity(file)
    ),
    name = "My app",
    output = list(dir = out, kind = "app")
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      strsplit(path, ".", fixed = TRUE)[[1L]],
      edits[[path]]
    )
  }
  recipe
}

pk_files <- function(path) {
  rel <- sort(list.files(path, recursive = TRUE, all.files = TRUE))
  # what the build wrote about itself (times) is not part of the product's identity
  rel <- rel[basename(rel) != "build.json"]
  stats::setNames(unname(tools::md5sum(file.path(path, rel))), rel)
}

test_that("a recipe becomes an app: three entries, no Viewer code", {
  pk_skip()
  out <- withr::local_tempdir()
  built <- buildCerebro(pk_recipe(pk_source(), out), progress = FALSE)
  app <- file.path(out, "My app")
  expect_identical(
    normalizePath(app, winslash = "/"),
    built$app
  )
  expect_setequal(list.files(app), c("app.R", "config.json", "datasets"))
  d <- built$datasets[[1L]]
  expect_identical(
    d$path,
    normalizePath(
      file.path(app, "datasets", paste0(d$name, ".cnx")),
      winslash = "/"
    )
  )
  expect_true(validateCerebro(d$path)$ok)
  # nothing but the three entries and the data set's own files
  all_files <- list.files(app, recursive = TRUE)
  expect_false(any(grepl("\\.R$", setdiff(all_files, "app.R"))))
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(config$config, 1L)
  expect_identical(config$package_version, eng_package_version())
  expect_identical(config$cnx_version, CNX_VERSION)
  expect_identical(config$name, "My app")
  expect_identical(config$datasets[[1L]]$id, "d01")
  expect_identical(config$datasets[[1L]]$fingerprint, d$fingerprint)
  expect_identical(config$initial_dataset, "d01")
  expect_identical(config$initial_page, "projection")
  expect_false(config$login)
  expect_identical(
    config$datasets[[1L]]$path,
    paste0("datasets/", d$name, ".cnx")
  )
  # the product passes its own check
  expect_null(eng_validate_app(app))
})

test_that("options of the output reach config.json, and only the package step runs again", {
  pk_skip()
  file <- pk_source()
  cache <- withr::local_tempdir()
  out <- withr::local_tempdir()
  a <- buildCerebro(pk_recipe(file, out), cache = cache, progress = FALSE)
  before <- cnx_read_json(file.path(a$app, "config.json"))
  b <- buildCerebro(
    pk_recipe(
      file,
      out,
      output.welcome = "Hello",
      output.initial_page = "groups",
      output.upload_ui = TRUE,
      output.max_upload_mb = 50L
    ),
    cache = cache,
    progress = FALSE
  )
  expect_true(all(b$datasets[[1L]]$steps$reused))
  after <- cnx_read_json(file.path(b$app, "config.json"))
  expect_identical(after$welcome, "Hello")
  expect_identical(after$initial_page, "groups")
  expect_true(after$upload_ui)
  expect_identical(after$max_upload_mb, 50L)
  expect_identical(after$datasets, before$datasets)
  expect_identical(list.files(out), "My app")
})

test_that("the same recipe twice gives the same app, and the old one does not stay", {
  pk_skip()
  file <- pk_source()
  out <- withr::local_tempdir()
  buildCerebro(pk_recipe(file, out), progress = FALSE)
  one <- pk_files(file.path(out, "My app"))
  buildCerebro(pk_recipe(file, out), progress = FALSE)
  expect_identical(pk_files(file.path(out, "My app")), one)
  expect_identical(list.files(out), "My app")
})

test_that("app.R stops when the package is older than the one that made the app", {
  text <- eng_app_text("999.0.0")
  expect_no_error(parse(text = text))
  expect_error(
    eval(parse(text = text), new.env()),
    "needs CerebroNexus 999.0.0 or newer"
  )
  expect_match(text, "CerebroNexus:::vapp_app(\"config.json\")", fixed = TRUE)
  expect_false(grepl("source(", text, fixed = TRUE))
})

# ---- publishing ---------------------------------------------------------------

pk_dir <- function(dir, files) {
  dir.create(dir, recursive = TRUE)
  for (name in names(files)) {
    writeLines(files[[name]], file.path(dir, name))
  }
  dir
}

test_that("publishing replaces a product and leaves nothing beside it", {
  base <- withr::local_tempdir()
  target <- file.path(base, "app")
  pk_dir(file.path(base, "one"), c(a = "1"))
  pk_dir(file.path(base, "two"), c(a = "2", b = "x"))
  eng_publish(file.path(base, "one"), target)
  expect_identical(readLines(file.path(target, "a")), "1")
  eng_publish(file.path(base, "two"), target)
  expect_identical(readLines(file.path(target, "a")), "2")
  expect_setequal(list.files(target), c("a", "b"))
  expect_setequal(list.files(base), c("one", "two", "app"))
})

test_that("a product that does not pass its check never reaches the target", {
  base <- withr::local_tempdir()
  target <- file.path(base, "app")
  pk_dir(file.path(base, "old"), c(a = "old"))
  eng_publish(file.path(base, "old"), target)
  pk_dir(file.path(base, "bad"), c(a = "bad"))
  expect_error(
    eng_publish(file.path(base, "bad"), target, validate = function(dir) "no"),
    class = "eng_write_failed"
  )
  expect_identical(readLines(file.path(target, "a")), "old")
  expect_setequal(list.files(base), c("old", "bad", "app"))
})

test_that("a volume that fills up while the product is put together leaves nothing", {
  base <- withr::local_tempdir()
  target <- file.path(base, "app")
  pk_dir(file.path(base, "old"), c(a = "old"))
  eng_publish(file.path(base, "old"), target)
  pk_dir(file.path(base, "new"), c(a = "1", b = "2", c = "3"))
  # a copy that fails after the first file, as a full disk does
  full <- function(from, to) {
    dir.create(to)
    file.copy(file.path(from, "a"), to)
    eng_abort("no space left on the device", class = "eng_write_failed")
  }
  expect_error(
    eng_publish(file.path(base, "new"), target, link = full),
    class = "eng_write_failed"
  )
  expect_identical(readLines(file.path(target, "a")), "old")
  expect_setequal(list.files(base), c("old", "new", "app"))
})

test_that("a process stopped between the two renames is put right by the next run", {
  skip_if_not_installed("callr")
  base <- withr::local_tempdir()
  target <- file.path(base, "app")
  pk_dir(file.path(base, "old"), c(a = "old"))
  pk_dir(file.path(base, "new"), c(a = "new"))
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  eng_publish(file.path(base, "old"), target)
  # the first rename is done when the process is killed
  expect_error(
    callr::r(
      function(root, from, target) {
        suppressMessages(pkgload::load_all(root, quiet = TRUE))
        eng_publish(
          from,
          target,
          after_backup = function() tools::pskill(Sys.getpid(), 9L)
        )
      },
      list(root, file.path(base, "new"), target)
    )
  )
  expect_false(dir.exists(target))
  expect_true(dir.exists(paste0(target, ".previous")))
  # the next run starts by putting the old product back
  expect_true(eng_publish_recover(target))
  expect_identical(readLines(file.path(target, "a")), "old")
  expect_false(dir.exists(paste0(target, ".previous")))
  # and one that only publishes does it too
  file.rename(target, paste0(target, ".previous"))
  eng_publish(file.path(base, "new"), target)
  expect_identical(readLines(file.path(target, "a")), "new")
  expect_false(dir.exists(paste0(target, ".previous")))
  expect_false(any(grepl("tmp", list.files(base))))
})

test_that("a place that another running build is writing to is refused", {
  skip_if_not_installed("callr")
  base <- withr::local_tempdir()
  target <- file.path(base, "app")
  pk_dir(file.path(base, "new"), c(a = "new"))
  other <- callr::r_bg(function() Sys.sleep(60))
  withr::defer(other$kill())
  Sys.sleep(0.5)
  busy <- paste0(target, ".tmp-", other$get_pid())
  dir.create(busy)
  expect_error(
    eng_publish(file.path(base, "new"), target),
    class = "eng_output_busy"
  )
  expect_false(dir.exists(target))
  # a build that is gone left its directory; it is removed and the publish goes on
  other$kill()
  other$wait(10000)
  eng_publish(file.path(base, "new"), target)
  expect_false(dir.exists(busy))
  expect_identical(readLines(file.path(target, "a")), "new")
})

test_that("a path that Windows would not take is refused before the build", {
  long <- file.path(tempdir(), strrep("a", 200))
  expect_error(
    eng_output_precheck(long, "My app", "dataset", limit = 259L),
    class = "eng_path_too_long"
  )
  expect_error(
    eng_output_precheck(long, "My app", "dataset", limit = 259L),
    "choose a shorter place"
  )
  expect_null(eng_output_precheck(tempdir(), "My app", "dataset", limit = 259L))
  expect_null(eng_output_precheck(long, "My app", "dataset", limit = NULL))
  # a data set alone
  expect_error(
    eng_output_precheck(long, "x", kind = "datasets", limit = 259L),
    class = "eng_path_too_long"
  )
  # off Windows there is no limit unless one is given
  skip_if(identical(.Platform$OS.type, "windows"))
  expect_null(eng_output_precheck(long, "My app", "dataset"))
})

test_that("names that cannot be file names are made safe, and clashes are refused", {
  expect_identical(
    eng_safe_name(c("a/b", "c: d", "e. ", "ok")),
    c("a_b", "c_ d", "e", "ok")
  )
  recipe <- list(datasets = list(list(name = "A"), list(name = "a")))
  expect_error(eng_package_names(recipe), class = "eng_bad_recipe")
})

test_that("an initial page named as the manifest names it reaches config.json as the Viewer's id", {
  pk_skip()
  out <- withr::local_tempdir()
  a <- buildCerebro(
    pk_recipe(pk_source(), out, output.initial_page = "expression"),
    cache = withr::local_tempdir(),
    progress = FALSE
  )
  expect_identical(
    cnx_read_json(file.path(a$app, "config.json"))$initial_page,
    "gene_expression"
  )
})
