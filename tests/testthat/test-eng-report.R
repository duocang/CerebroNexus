# The build report (spec 6.7.3).

rp_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

rp_source <- function(env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), f)
  normalizePath(f, winslash = "/")
}

rp_recipe <- function(file, out, login = FALSE) {
  eng_recipe_single(
    list(
      kind = "file",
      path = file,
      format = "h5ad",
      identity = eng_identity(file)
    ),
    name = "My app",
    output = list(dir = out, kind = "app", login = login)
  )
}

test_that("the report says what was built, step by step", {
  rp_skip()
  file <- rp_source()
  out <- withr::local_tempdir()
  cache <- withr::local_tempdir()
  built <- buildCerebro(rp_recipe(file, out), cache = cache, progress = FALSE)
  report <- built$report
  expect_identical(report$schema_version, 1L)
  expect_identical(report$kind, "app")
  d <- report$datasets[[1L]]
  expect_identical(d$fingerprint, built$datasets[[1L]]$fingerprint)
  expect_identical(d$n_cells, 120L)
  expect_gt(d$expression[[1L]]$n_genes, 0L)
  files <- list.files(
    built$datasets[[1L]]$path,
    recursive = TRUE,
    all.files = TRUE,
    full.names = TRUE
  )
  expect_identical(d$files, length(files))
  expect_identical(d$bytes, sum(file.size(files)))
  expect_identical(
    vapply(d$steps, function(s) s$step, ""),
    built$datasets[[1L]]$steps$step
  )
  expect_true(all(
    c("probe", "ingest", "expression", "assemble") %in%
      built$datasets[[1L]]$steps$step
  ))
  expect_false(any(vapply(d$steps, function(s) s$reused, NA)))
  expect_true(all(vapply(d$steps, function(s) s$seconds >= 0, NA)))
  expect_setequal(
    unlist(report$output_members),
    c("app.R", "config.json", "datasets/My app.cnx")
  )

  # the same build again: every step comes from the cache, the data are the same
  again <- buildCerebro(rp_recipe(file, out), cache = cache, progress = FALSE)
  expect_true(all(vapply(
    again$report$datasets[[1L]]$steps,
    function(s) s$reused,
    NA
  )))
  expect_identical(again$report$identity, report$identity)
  expect_identical(
    vapply(again$report$datasets[[1L]]$steps, function(s) s$seconds, 0),
    vapply(d$steps, function(s) s$seconds, 0)
  )

  # the cache keeps it, and it reads back
  kept <- list.files(file.path(cache, "reports"), full.names = TRUE)
  expect_length(kept, 1L)
  expect_identical(eng_report_read(kept)$identity, report$identity)
})

test_that("the report names no machine and holds no password", {
  skip_if_not_installed("shinymanager")
  skip_if_not_installed("scrypt")
  skip_if_not_installed("openssl")
  rp_skip()
  file <- rp_source()
  out <- withr::local_tempdir()
  built <- buildCerebro(
    rp_recipe(file, out, login = TRUE),
    accounts = list(list(username = "ada", password = "correct horse")),
    progress = FALSE
  )
  report <- built$report
  expect_identical(report$kind, "app+login")
  expect_true(all(
    c("auth/credentials.sqlite", "viewer-auth.env") %in%
      unlist(report$output_members)
  ))
  expect_identical(eng_report_leaks(report), character())
  text <- eng_report_json(report)
  passphrase <- eng_login_read_env(file.path(built$app, ENG_LOGIN_ENV_FILE))
  # the user name as a whole value: "ada" is also a piece of "metadata"
  for (s in c(file, out, tempdir(), "correct horse", passphrase, "\"ada\"")) {
    expect_false(grepl(s, text, fixed = TRUE), info = s)
  }
})

test_that("a report of another version is not read, and leaks are found", {
  path <- withr::local_tempfile(fileext = ".json")
  writeLines("{\"schema_version\": 2}", path)
  expect_error(eng_report_read(path), class = "eng_bad_report")
  expect_match(
    eng_report_scrub("cannot read C:/Users/x/data.h5ad now"),
    "<path>"
  )
  expect_match(eng_report_scrub("cannot read /home/x/data.h5ad now"), "<path>")
  expect_identical(
    eng_report_scrub("column 'a/b' is empty"),
    "column 'a/b' is empty"
  )
  found <- eng_report_leaks(list(
    a = list(path = "C:/Users/x/y"),
    password = "x",
    b = list("/home/x/y", "fine")
  ))
  expect_length(found, 3L)
})

test_that("the report names what the ingest left out of the source", {
  rp_skip()
  file <- rp_source()
  out <- withr::local_tempdir()
  cache <- withr::local_tempdir()
  # a source of 120 cells has no column the rule leaves out: say it of the
  # third one of the fixture (`batch_note`)
  calls <- 0L
  local_mocked_bindings(
    eng_ingest_skip_reason = function(values, cells, ...) {
      calls <<- calls + 1L
      if (calls == 3L) "oversized high-cardinality string column"
    }
  )
  built <- buildCerebro(rp_recipe(file, out), cache = cache, progress = FALSE)
  d <- built$report$datasets[[1L]]
  expect_match(
    unlist(d$left_out),
    "metadata column batch_note left out: oversized",
    all = FALSE
  )
  expect_identical(
    as.character(unlist(
      cnx_read_json(file.path(
        built$cache,
        "reports",
        list.files(file.path(built$cache, "reports"))[[1L]]
      ))$datasets[[1L]]$left_out
    )),
    as.character(unlist(d$left_out))
  )
})
