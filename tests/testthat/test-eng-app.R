# `createShinyApp()`: an app from data sets that are already built (spec 6.7).

# The sample data set (tests/protocol-samples/tiny.cnx), a copy of it whose
# manifest says it has no spatial page, and an app folder to write to.
app_sample <- function() vapp_test_sample()

app_copy_without_page <- function(page, envir = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = envir)
  copy <- file.path(dir, "nospatial.cnx")
  file.copy(app_sample(), dir, recursive = TRUE)
  file.rename(file.path(dir, "tiny.cnx"), copy)
  file <- file.path(copy, "manifest.json")
  manifest <- cnx_read_json(file)
  manifest$pages <- setdiff(unlist(manifest$pages), page)
  writeBin(charToRaw(cnx_to_json(manifest)), file)
  copy
}

app_result <- function(envir = parent.frame()) {
  file.path(withr::local_tempdir(.local_envir = envir), "my app")
}

# the start file of a generated app
app_start_file <- function(dir) file.path(dir, "app.R")

test_that("one data set becomes an app that has the files of the package step and no Viewer code", {
  result <- app_result()
  app <- createShinyApp(app_sample(), result_dir = result)
  expect_identical(app, normalizePath(result, winslash = "/"))
  expect_setequal(list.files(app), c("app.R", "config.json", "datasets"))
  expect_identical(list.files(file.path(app, "datasets")), "tiny.cnx")
  # nothing but app.R is code
  expect_false(any(grepl(
    "\\.R$",
    setdiff(list.files(app, recursive = TRUE), "app.R")
  )))
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(config$config, 1L)
  expect_identical(config$package_version, eng_package_version())
  expect_identical(config$cnx_version, CNX_VERSION)
  expect_identical(config$name, "my app")
  expect_identical(config$datasets[[1L]]$id, "d01")
  expect_identical(config$datasets[[1L]]$name, "tiny")
  expect_identical(config$datasets[[1L]]$path, "datasets/tiny.cnx")
  expect_identical(
    config$datasets[[1L]]$fingerprint,
    cnx_open_dataset(app_sample())$fingerprint
  )
  expect_identical(config$initial_dataset, "d01")
  expect_identical(config$initial_page, "projection")
  expect_null(config$welcome)
  expect_identical(config$host, "127.0.0.1")
  expect_identical(config$port, 8080L)
  expect_false(config$upload_ui)
  expect_null(config$max_upload_mb)
  expect_false(config$login)
  # the product passes its own check, and the Viewer reads it
  expect_null(eng_validate_app(app))
  loaded <- vapp_read_config(file.path(app, "config.json"))
  expect_identical(
    loaded$config$datasets[[1L]]$fingerprint,
    config$datasets[[1L]]$fingerprint
  )
  # the start file checks the installed version, then starts the package
  text <- readLines(app_start_file(app))
  expect_true(any(grepl("vapp_app(\"config.json\")", text, fixed = TRUE)))
  expect_true(any(grepl(eng_package_version(), text, fixed = TRUE)))
})

test_that("several data sets, the first page, the welcome text and the options reach config.json", {
  app <- createShinyApp(
    c(First = app_sample(), Second = app_sample()),
    result_dir = app_result(),
    dataset_labels = c(Second = "The second"),
    initial_dataset = "Second",
    initial_page = "data_info",
    welcome_message = "<h3>Hello</h3>",
    upload_ui = TRUE,
    max_request_size = 100,
    host = "localhost",
    port = NULL
  )
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(
    vapply(config$datasets, function(d) d$name, ""),
    c("First", "The second")
  )
  expect_identical(
    vapply(config$datasets, function(d) d$path, ""),
    c("datasets/First.cnx", "datasets/The second.cnx")
  )
  expect_identical(config$initial_dataset, "d02")
  expect_identical(config$initial_page, "data_info")
  expect_identical(config$welcome, "<h3>Hello</h3>")
  expect_true(config$upload_ui)
  expect_identical(config$max_upload_mb, 100L)
  expect_identical(config$host, "127.0.0.1")
  expect_null(config$port)
  expect_setequal(
    list.files(file.path(app, "datasets")),
    c("First.cnx", "The second.cnx")
  )
  expect_null(eng_validate_app(app))
})

test_that("the choices are what the running app shows", {
  skip_if_not_installed("callr")
  skip_if_not_installed("curl")
  app <- createShinyApp(
    c(First = app_sample(), Second = app_sample()),
    result_dir = app_result(),
    initial_dataset = "Second",
    initial_page = "groups",
    welcome_message = "<h3>Welcome here</h3>"
  )
  server <- vapp_test_serve(app)
  page <- vapp_test_get(paste0(server$base, "/"))
  expect_equal(page$status, 200L)
  boot <- regmatches(
    page$body,
    regexec(
      "<script[^>]*id=\"cnx-boot\"[^>]*>(.*?)</script>",
      page$body
    )
  )[[1L]][[2L]]
  boot <- jsonlite::fromJSON(boot, simplifyVector = FALSE)
  expect_identical(boot$welcome, "<h3>Welcome here</h3>")
  expect_identical(boot$initial_page, "groups")
  expect_identical(boot$initial_dataset, "d02")
  expect_identical(
    vapply(boot$datasets, function(d) d$label, ""),
    c("First", "Second")
  )
  # the data are served from the app's own folder, at an address relative to the page
  fp <- cnx_open_dataset(app_sample())$fingerprint
  expect_identical(boot$datasets[[1L]]$base_url, paste0("cnx-data/", fp))
  expect_equal(
    vapp_test_get(paste0(
      server$base,
      "/cnx-data/",
      fp,
      "/manifest.json"
    ))$status,
    200L
  )
})

test_that("a .cnx.tar is taken in as a data set", {
  withr::local_options(cerebro.cnx_cache = withr::local_tempdir())
  tar <- file.path(withr::local_tempdir(), "packed.cnx.tar")
  packCerebro(app_sample(), tar)
  app <- createShinyApp(tar, result_dir = app_result())
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(config$datasets[[1L]]$name, "packed")
  expect_identical(
    config$datasets[[1L]]$fingerprint,
    cnx_open_dataset(app_sample())$fingerprint
  )
  expect_null(eng_validate_app(app))
})

test_that("the app has the layout the Builder gives its apps", {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  source <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), source)
  out <- withr::local_tempdir()
  built <- buildCerebro(
    eng_recipe_single(
      list(
        kind = "file",
        path = normalizePath(source, winslash = "/"),
        format = "h5ad",
        identity = eng_identity(source)
      ),
      name = "Built",
      output = list(dir = out, kind = "app")
    ),
    progress = FALSE
  )
  kept <- withr::local_tempdir()
  dataset <- file.path(kept, "built.cnx")
  eng_link_tree(built$datasets[[1L]]$path, dataset)
  made <- createShinyApp(
    c(built = dataset),
    result_dir = file.path(kept, "Built")
  )
  layout <- function(app) {
    files <- list.files(app, recursive = TRUE, all.files = TRUE)
    sub("^datasets/[^/]+\\.cnx/", "datasets/<name>.cnx/", files)
  }
  expect_identical(sort(layout(made)), sort(layout(built$app)))
  expect_identical(
    names(cnx_read_json(file.path(made, "config.json"))),
    names(cnx_read_json(file.path(built$app, "config.json")))
  )
  expect_identical(
    cnx_read_json(file.path(made, "config.json"))$datasets[[1L]]$fingerprint,
    cnx_read_json(file.path(built$app, "config.json"))$datasets[[
      1L
    ]]$fingerprint
  )
  expect_identical(
    readLines(app_start_file(made)),
    readLines(app_start_file(built$app))
  )
})

test_that("the parameters of the retired options are gone", {
  retired <- c(
    "cerebro_data",
    "launch_browser",
    "quiet",
    "display_mode",
    "colors",
    "cerebro_options",
    "overwrite",
    "verbose",
    "show_upload_ui",
    "point_size",
    "point_opacity",
    "percentage_cells_to_show",
    "variable_to_compare",
    "spatial_images",
    "spatial_image_settings",
    "spatial_plot_rotation",
    "extra_tables",
    "extra_tables_sheets",
    "initial_projections",
    "spatial_point_appearance",
    "spatial_roi_settings",
    "spatial_percentage_cells_to_show"
  )
  expect_length(intersect(retired, names(formals(createShinyApp))), 0L)
  expect_error(
    createShinyApp(app_sample(), app_result(), overwrite = TRUE),
    "unused argument"
  )
})

test_that("arguments that do not fit are refused before anything is written", {
  result <- app_result()
  bad <- function(pattern, ...) {
    expect_error(
      createShinyApp(..., result_dir = result),
      pattern,
      class = "eng_bad_app"
    )
    expect_false(file.exists(result))
  }
  bad("give each one a name", datasets = c(app_sample(), app_sample()))
  bad(
    "unique and not empty",
    datasets = c(a = app_sample(), a = app_sample())
  )
  bad("`datasets` must be", datasets = character())
  bad(
    "initial_dataset",
    datasets = c(a = app_sample()),
    initial_dataset = "b"
  )
  bad("initial_page", datasets = app_sample(), initial_page = "nowhere")
  bad(
    "has no page spatial",
    datasets = app_copy_without_page("spatial"),
    initial_page = "spatial"
  )
  bad("`port`", datasets = app_sample(), port = 70000)
  bad("`dataset_labels`", datasets = app_sample(), dataset_labels = c(x = "y"))
  bad("`upload_ui`", datasets = app_sample(), upload_ui = NA)
  bad(
    "remote_image_hosts",
    datasets = app_sample(),
    remote_image_hosts = "https://images.example.org/path"
  )
  expect_error(
    createShinyApp(app_sample(), result_dir = file.path(tempdir(), "a:b")),
    "name every system accepts",
    class = "eng_bad_app"
  )
  # the labels become folder names, so they cannot repeat
  expect_error(
    createShinyApp(
      c(a = app_sample(), b = app_sample()),
      result_dir = result,
      dataset_labels = c(a = "same", b = "same")
    ),
    class = "eng_bad_recipe"
  )
  expect_false(file.exists(result))
})

test_that("without a projection page the app opens on Data info unless told otherwise", {
  copy <- app_copy_without_page("projection")
  app <- createShinyApp(copy, result_dir = app_result())
  expect_identical(
    cnx_read_json(file.path(app, "config.json"))$initial_page,
    "data_info"
  )
  expect_identical(
    cnx_read_json(
      file.path(
        createShinyApp(copy, result_dir = app_result(), initial_page = "about"),
        "config.json"
      )
    )$initial_page,
    "about"
  )
})

test_that("pictures from the web or from folders are named in config.json", {
  dir <- withr::local_tempdir()
  app <- createShinyApp(
    app_sample(),
    result_dir = app_result(),
    remote_image_hosts = c("Images.Example.org", "cdn.example.org"),
    linked_image_dirs = dir
  )
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(
    unlist(config$remote_image_hosts),
    c("images.example.org", "cdn.example.org")
  )
  expect_identical(unlist(config$linked_image_dirs), dir)
  loaded <- vapp_read_config(file.path(app, "config.json"))$config
  expect_identical(
    loaded$remote_image_hosts,
    c("images.example.org", "cdn.example.org")
  )
  expect_identical(
    loaded$linked_image_dirs,
    normalizePath(dir, winslash = "/", mustWork = FALSE)
  )
  plain <- createShinyApp(app_sample(), result_dir = app_result())
  expect_null(cnx_read_json(file.path(plain, "config.json"))$remote_image_hosts)
})

test_that("building again replaces the app, and a build that fails leaves the old one", {
  result <- app_result()
  first <- createShinyApp(
    app_sample(),
    result_dir = result,
    welcome_message = "one"
  )
  second <- createShinyApp(
    app_sample(),
    result_dir = result,
    welcome_message = "two"
  )
  expect_identical(first, second)
  expect_identical(
    cnx_read_json(file.path(second, "config.json"))$welcome,
    "two"
  )
  expect_identical(list.files(dirname(result)), "my app")
  # a folder that is not a data set stops the build; the app that is there stays
  broken <- withr::local_tempdir()
  expect_error(createShinyApp(broken, result_dir = result))
  expect_identical(
    cnx_read_json(file.path(second, "config.json"))$welcome,
    "two"
  )
  expect_identical(list.files(dirname(result)), "my app")
})

test_that("a run stopped between the two renames is taken back by the next one", {
  result <- app_result()
  app <- createShinyApp(
    app_sample(),
    result_dir = result,
    welcome_message = "kept"
  )
  file.rename(app, paste0(app, ".previous"))
  expect_false(file.exists(result))
  again <- createShinyApp(
    app_sample(),
    result_dir = result,
    welcome_message = "next"
  )
  expect_identical(
    cnx_read_json(file.path(again, "config.json"))$welcome,
    "next"
  )
  expect_identical(list.files(dirname(result)), "my app")
})

test_that("a folder that is not an app of this package is not replaced", {
  result <- app_result()
  dir.create(result)
  writeLines("mine", file.path(result, "notes.txt"))
  expect_error(
    createShinyApp(app_sample(), result_dir = result),
    "not an app made by this package",
    class = "eng_bad_app"
  )
  expect_identical(readLines(file.path(result, "notes.txt")), "mine")
  file.create(file.path(dirname(result), "plain-file"))
  expect_error(
    createShinyApp(
      app_sample(),
      result_dir = file.path(dirname(result), "plain-file")
    ),
    class = "eng_bad_app"
  )
})

test_that("a path too long for Windows is refused before anything is written", {
  precheck <- eng_output_precheck
  testthat::local_mocked_bindings(
    eng_output_precheck = function(dir, name, names, kind) {
      precheck(dir, name, names, kind, limit = 40L)
    }
  )
  result <- app_result()
  expect_error(
    createShinyApp(app_sample(), result_dir = result),
    class = "eng_path_too_long"
  )
  expect_false(file.exists(result))
})

test_that("a login: the database is copied in, the passphrase is not written anywhere", {
  skip_if_not_installed("shinymanager")
  skip_if_not_installed("scrypt")
  skip_if_not_installed("openssl")
  made <- withr::local_tempdir()
  eng_login_write(
    made,
    eng_login_accounts(list(list(
      username = "ann",
      password = "a-long-password"
    )))
  )
  passphrase <- eng_login_read_env(file.path(made, "viewer-auth.env"))
  withr::local_envvar(CNX_TEST_APP_PASSPHRASE = passphrase)
  auth <- list(
    credentials = file.path(made, "auth", "credentials.sqlite"),
    passphrase_env = "CNX_TEST_APP_PASSPHRASE",
    timeout_minutes = 30
  )
  app <- createShinyApp(app_sample(), result_dir = app_result(), auth = auth)
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(
    config$login,
    list(
      credentials = "auth/credentials.sqlite",
      passphrase_env = "CNX_TEST_APP_PASSPHRASE",
      timeout_minutes = 30L
    )
  )
  expect_identical(
    unname(tools::md5sum(file.path(app, "auth", "credentials.sqlite"))),
    unname(tools::md5sum(auth$credentials))
  )
  files <- list.files(app, recursive = TRUE, all.files = TRUE)
  expect_false("viewer-auth.env" %in% files)
  # the passphrase is in no file of the app, and the user name only inside the encrypted database
  for (f in setdiff(files, grep("^datasets/", files, value = TRUE))) {
    bytes <- readBin(file.path(app, f), "raw", file.size(file.path(app, f)))
    expect_false(grepl(
      passphrase,
      rawToChar(bytes[bytes != as.raw(0L)]),
      fixed = TRUE,
      useBytes = TRUE
    ))
  }
  expect_null(eng_validate_app(app, passphrase_file = FALSE))
  expect_match(eng_validate_app(app), "viewer-auth.env is missing")
  if (.Platform$OS.type != "windows") {
    expect_equal(
      unname(file.mode(file.path(app, "auth", "credentials.sqlite"))),
      as.octmode("600")
    )
    expect_equal(unname(file.mode(file.path(app, "auth"))), as.octmode("700"))
  }
  # the Viewer reads it
  loaded <- vapp_read_config(file.path(app, "config.json"))$config
  expect_identical(loaded$login$passphrase_env, "CNX_TEST_APP_PASSPHRASE")
})

test_that("a login that cannot be used is refused", {
  skip_if_not_installed("shinymanager")
  result <- app_result()
  withr::local_envvar(CNX_TEST_APP_PASSPHRASE = NA)
  expect_error(
    createShinyApp(
      app_sample(),
      result_dir = result,
      auth = list(
        credentials = "nowhere.sqlite",
        passphrase_env = "CNX_TEST_APP_PASSPHRASE"
      )
    ),
    "readable SQLite file"
  )
  expect_false(file.exists(result))
})

test_that("the names a manifest gives its pages are taken for the Viewer's page ids", {
  # the seven pages whose two names differ
  expect_identical(eng_app_page_id("markers"), "marker_genes")
  expect_identical(eng_app_page_id("most_expressed"), "most_expressed_genes")
  expect_identical(eng_app_page_id("pathways"), "enriched_pathways")
  expect_identical(eng_app_page_id("extra"), "extra_material")
  expect_identical(eng_app_page_id("immune"), "immune_repertoire")
  expect_identical(eng_app_page_id("hla"), "hla_tcr_motifs")
  expect_identical(eng_app_page_id("expression"), "gene_expression")
  # an id, and every page the schema of a recipe allows, comes out as an id
  expect_identical(eng_app_page_id("marker_genes"), "marker_genes")
  schema <- cnx_read_json(system.file(
    "cnx",
    "recipe.schema.json",
    package = "CerebroNexus"
  ))
  allowed <- schema$properties$output$properties$initial_page$enum
  expect_gt(length(allowed), 10L)
  expect_true(all(
    vapply(allowed, eng_app_page_id, "") %in% names(ENG_APP_PAGES)
  ))
  # nothing else is made up
  expect_identical(eng_app_page_id("nowhere"), "nowhere")
  expect_identical(eng_app_page_id(NULL), NULL)

  app <- createShinyApp(
    app_sample(),
    result_dir = app_result(),
    initial_page = "markers"
  )
  expect_identical(
    cnx_read_json(file.path(app, "config.json"))$initial_page,
    "marker_genes"
  )
  # and the Viewer shows it: it does not fall back to Data info
  boot <- vapp_read_config(file.path(app, "config.json"))$config
  expect_identical(boot$initial_page, "marker_genes")
})
