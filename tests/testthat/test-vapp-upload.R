# Uploading a data set (V-05: SHL-003, SHL-006, SHL-304).

# A `.cnx.tar` of the sample, in the shape Shiny gives an uploaded file.
uploaded <- function(name = "mine.cnx.tar", envir = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = envir)
  tar <- packCerebro(vapp_test_sample(), file.path(dir, name))
  data.frame(
    name = name,
    size = file.size(tar),
    type = "application/x-tar",
    datapath = tar
  )
}

test_that("a good .cnx.tar becomes an entry named after the file", {
  file <- uploaded("my data.cnx.tar")
  entry <- vapp_upload_open(file, 800)
  expect_equal(entry$name, "my data")
  expect_equal(entry$id, "upload")
  expect_true(dir.exists(entry$dir))
  expect_equal(
    entry$fingerprint,
    cnx_open_dataset(vapp_test_sample())$fingerprint
  )
})

test_that("a file that is not a data set is refused with a reason", {
  refused <- function(file, max_mb = 800) {
    e <- expect_error(vapp_upload_open(file, max_mb), class = "vapp_bad_upload")
    conditionMessage(e)
  }
  good <- uploaded()
  expect_match(refused(transform(good, name = "mine.rds")), "not a .cnx.tar")
  expect_match(refused(transform(good, name = "mine.zip")), "not a .cnx.tar")
  expect_match(refused(good, max_mb = 0.001), "larger than")
  # a tar without a manifest
  stray <- withr::local_tempdir()
  writeLines("x", file.path(stray, "a.txt"))
  tar <- file.path(withr::local_tempdir(), "stray.cnx.tar")
  withr::with_dir(stray, utils::tar(tar, "a.txt", tar = "internal"))
  expect_match(
    refused(data.frame(
      name = "stray.cnx.tar",
      size = file.size(tar),
      datapath = tar
    )),
    "manifest"
  )
  # not a tar at all
  junk <- tempfile(fileext = ".cnx.tar")
  writeLines("not a tar", junk)
  withr::defer(unlink(junk))
  expect_match(
    refused(data.frame(
      name = "junk.cnx.tar",
      size = file.size(junk),
      datapath = junk
    )),
    "."
  )
})

test_that("a data set with a changed file is refused by the manifest check", {
  work <- withr::local_tempdir()
  copy <- file.path(work, "bad.cnx")
  file.copy(vapp_test_sample(), work, recursive = TRUE)
  file.rename(file.path(work, "tiny.cnx"), copy)
  victim <- list.files(copy, "\\.f32$", recursive = TRUE, full.names = TRUE)[[
    1
  ]]
  cat("x", file = victim, append = TRUE)
  # an unpacked data set is kept by the manifest's fingerprint, so this one
  # needs a manifest of its own
  cat(" ", file = file.path(copy, "manifest.json"), append = TRUE)
  tar <- packCerebro(copy, file.path(work, "bad.cnx.tar"))
  file <- data.frame(
    name = "bad.cnx.tar",
    size = file.size(tar),
    datapath = tar
  )
  e <- expect_error(vapp_upload_open(file, 800), class = "vapp_bad_upload")
  expect_match(conditionMessage(e), "not a valid data set")
})

test_that("the limit is the app's own when visitors may upload, and at most 6 MB when not", {
  expect_equal(vapp_upload_limit_mb(list(upload_ui = TRUE)), 800)
  expect_equal(
    vapp_upload_limit_mb(list(upload_ui = TRUE, max_upload_mb = 50)),
    50
  )
  expect_equal(vapp_upload_limit_mb(list(upload_ui = FALSE)), 6)
  expect_equal(
    vapp_upload_limit_mb(list(upload_ui = FALSE, max_upload_mb = 100)),
    6
  )
  expect_equal(
    vapp_upload_limit_mb(list(upload_ui = FALSE, max_upload_mb = 2)),
    2
  )
})

test_that("the file input is in the page only when uploads are allowed", {
  expect_null(vapp_upload_ui(list(upload_ui = FALSE)))
  html <- as.character(vapp_upload_ui(list(upload_ui = TRUE)))
  expect_match(html, 'id="cnx-upload"', fixed = TRUE)
  expect_match(html, 'id="cnx_upload"', fixed = TRUE)
  expect_match(html, "hidden")
})

# What a session does with an upload, over a recording service.
session_run <- function(config, prefix, file, code) {
  dir <- vapp_test_app_dir(n = 1L, envir = parent.frame())
  loaded <- vapp_read_config(file.path(dir, "config.json"))$config
  registry <- vapp_registry(loaded)
  rec <- new.env()
  rec$added <- list()
  service <- list(
    add_upload = function(session, prefix, entry) {
      rec$added[[length(rec$added) + 1L]] <- list(
        prefix = prefix,
        entry = entry
      )
    }
  )
  server <- function(input, output, session) {
    vapp_upload_session(
      input,
      output,
      session,
      config,
      registry,
      service,
      prefix
    )
  }
  shiny::testServer(server, {
    session$setInputs(cnx_upload = file)
    code(output, rec, registry)
  })
}

test_that("a session that uploads a good file gets it served and registered", {
  file <- uploaded()
  seen <- NULL
  session_run(
    list(upload_ui = TRUE),
    function() "cnx-abc",
    file,
    function(output, rec, registry) {
      seen <<- list(status = output$cnx_upload_status, added = rec$added)
      expect_equal(
        registry$open_fingerprint(rec$added[[1]]$entry$fingerprint)$n_cells,
        300L
      )
    }
  )
  expect_equal(seen$status, "mine is open.")
  expect_length(seen$added, 1L)
  expect_equal(seen$added[[1]]$prefix, "cnx-abc")
})

test_that("a bad file is explained and nothing is served", {
  file <- transform(uploaded(), name = "mine.rds")
  session_run(
    list(upload_ui = TRUE),
    function() "cnx-abc",
    file,
    function(output, rec, registry) {
      expect_match(output$cnx_upload_status, "not a .cnx.tar")
      expect_length(rec$added, 0L)
    }
  )
})

test_that("a closed app and a session before sign-in take nothing", {
  file <- uploaded()
  session_run(
    list(upload_ui = FALSE),
    function() "cnx-abc",
    file,
    function(output, rec, registry) {
      expect_match(output$cnx_upload_status, "does not take uploads")
      expect_length(rec$added, 0L)
    }
  )
  session_run(
    list(upload_ui = TRUE),
    function() NULL,
    file,
    function(output, rec, registry) {
      expect_match(output$cnx_upload_status, "does not take uploads")
      expect_length(rec$added, 0L)
    }
  )
})

test_that("the service serves an upload under the session's prefix and replaces the menu", {
  dir <- vapp_test_app_dir(n = 2L, envir = environment())
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  registry <- vapp_registry(config)
  derived <- withr::local_tempdir()
  service <- vapp_data_service(config, registry, derived)
  entry <- list(
    id = "upload",
    name = "mine",
    dir = vapp_test_sample(),
    fingerprint = cnx_open_dataset(vapp_test_sample())$fingerprint
  )
  server <- new.env()
  server$paths <- character()
  server$setStaticPath <- function(..., .list = NULL) {
    server$paths <- c(server$paths, names(.list))
    invisible()
  }
  shiny::shinyOptions(server = server)
  withr::defer(shiny::shinyOptions(server = NULL))
  session <- new.env()
  session$messages <- list()
  session$sendCustomMessage <- function(type, message) {
    session$messages[[length(session$messages) + 1L]] <- list(
      type = type,
      message = message
    )
  }
  session$onSessionEnded <- function(f) NULL
  service$add_upload(session, "cnx-data", entry)
  expect_setequal(
    server$paths,
    paste0("/cnx-data", c("/", "/derived/"), entry$fingerprint)
  )
  sent <- session$messages[[1]]
  expect_equal(sent$type, "cnx_datasets")
  expect_length(sent$message, 1L)
  expect_equal(sent$message[[1]]$key, "upload")
  expect_equal(
    sent$message[[1]]$base_url,
    paste0("cnx-data/", entry$fingerprint)
  )
})
