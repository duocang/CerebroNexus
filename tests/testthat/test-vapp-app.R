bad_config <- function(edit, pattern, n = 1L) {
  dir <- vapp_test_app_dir(n = n, edit = edit)
  expect_error(
    vapp_read_config(file.path(dir, "config.json")),
    pattern,
    class = "vapp_bad_config"
  )
}

test_that("a config the package step wrote is read and its data sets are found", {
  dir <- vapp_test_app_dir(n = 2L)
  loaded <- vapp_read_config(file.path(dir, "config.json"))
  expect_equal(loaded$root, normalizePath(dir, winslash = "/"))
  expect_equal(
    vapply(loaded$config$datasets, function(d) d$id, ""),
    c("d01", "d02")
  )
  for (d in loaded$config$datasets) {
    expect_true(dir.exists(d$dir))
    expect_true(vapp_is_absolute(d$dir))
  }
  expect_equal(loaded$config$initial_page, "projection")
})

test_that("a config that does not fit says which field is wrong", {
  bad_config(
    function(x) {
      x$config <- 2L
      x
    },
    "version 2"
  )
  bad_config(
    function(x) {
      x$cnx_version <- 7L
      x
    },
    "CNX version 7"
  )
  bad_config(
    function(x) {
      x$name <- ""
      x
    },
    "`name`"
  )
  bad_config(
    function(x) {
      x$port <- 70000
      x
    },
    "`port`"
  )
  bad_config(
    function(x) {
      x$upload_ui <- "yes"
      x
    },
    "`upload_ui`"
  )
  bad_config(
    function(x) {
      x$max_upload_mb <- -1
      x
    },
    "`max_upload_mb`"
  )
  bad_config(
    function(x) {
      x$login <- list(credentials = "a")
      x
    },
    "`login`"
  )
  bad_config(
    function(x) {
      x$datasets <- list()
      x
    },
    "`datasets` is empty"
  )
  bad_config(
    function(x) {
      x$initial_dataset <- "d09"
      x
    },
    "`initial_dataset` d09"
  )
  bad_config(
    function(x) {
      x$datasets[[2]]$id <- "d01"
      x
    },
    "used twice",
    n = 2L
  )
  bad_config(
    function(x) {
      x$datasets[[1]]$path <- "../outside.cnx"
      x
    },
    "leaves the app folder"
  )
  bad_config(
    function(x) {
      x$datasets[[1]]$path <- "datasets/none.cnx"
      x
    },
    "folder of d01 is missing"
  )
  bad_config(
    function(x) {
      x$datasets[[1]]$fingerprint <- "cnx1-0000"
      x
    },
    "not the one config.json names"
  )
  bad_config(
    function(x) {
      x$datasets[[1]]$name <- NULL
      x
    },
    "datasets\\[1\\]\\.name"
  )
})

test_that("a missing or broken file is a config error too", {
  expect_error(
    vapp_read_config(file.path(tempdir(), "none.json")),
    class = "vapp_bad_config"
  )
  f <- tempfile(fileext = ".json")
  writeLines("{nope", f)
  on.exit(unlink(f))
  expect_error(
    vapp_read_config(f),
    "cannot be read as JSON",
    class = "vapp_bad_config"
  )
})

test_that("the settings can be made from data set folders", {
  loaded <- vapp_config_from_paths(c(vapp_test_sample(), vapp_test_sample()))
  expect_equal(
    vapply(loaded$config$datasets, function(d) d$id, ""),
    c("d01", "d02")
  )
  expect_equal(loaded$config$datasets[[1]]$name, "tiny")
  expect_error(vapp_config_from_paths(character()), class = "vapp_bad_config")
})

test_that("the registry opens a data set once and refuses an unknown id", {
  dir <- vapp_test_app_dir()
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  registry <- vapp_registry(config)
  a <- registry$open("d01")
  expect_s3_class(a, "cnx_dataset")
  expect_identical(registry$open("d01"), a)
  for (id in registry$ids) {
    ds <- registry$open(id)
    expect_identical(ds, attr(config, "checked_handles")[[ds$fingerprint]])
  }
  attr(config, "checked_handles") <- NULL
  expect_identical(vapp_registry(config)$open("d01")$manifest, a$manifest)
  expect_error(registry$open("zzz"), class = "vapp_no_dataset")
})

test_that("the shell page holds the mount point, the boot data and the script", {
  dir <- vapp_test_app_dir()
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  service <- vapp_data_service(config, vapp_registry(config))
  rendered <- htmltools::renderTags(vapp_ui(config, service)(NULL))
  expect_match(rendered$html, 'id="cnx-app"', fixed = TRUE)
  expect_match(rendered$html, 'src="cnx-web/viewer-start.js"', fixed = TRUE)
  expect_match(rendered$head, 'href="cnx-web/viewer.js"', fixed = TRUE)
  # the cover that stands until the script has drawn the shell, and the logo for the sidebar
  expect_match(rendered$html, 'id="cnx-startup"', fixed = TRUE)
  expect_match(rendered$html, "Opening workspace", fixed = TRUE)
  # the page's JSON writes "<" as \\u003c, so that no text in it can close the script
  expect_match(rendered$head, '"logo":"\\u003csvg', fixed = TRUE)
  expect_false(grepl("#1c1c1e", vapp_shell_logo(), fixed = TRUE))
  expect_match(rendered$head, '"initial_page":"projection"', fixed = TRUE)
  boot <- vapp_json_for_html(list(name = "</script><b>"))
  expect_false(grepl("</", boot, fixed = TRUE))
})

test_that("only public static Viewer pages can use deferred Shiny dependencies", {
  config <- list(login = FALSE, upload_ui = FALSE, datasets = list(list(id = "a")), initial_page = "projection")
  request <- list(QUERY_STRING = "")
  expect_true(vapp_defer_shiny(config, request))
  expect_true(vapp_defer_shiny(config, list(QUERY_STRING = "page=linked_views")))
  expect_true(vapp_defer_shiny(config, list(QUERY_STRING = "page=spatial")))
  expect_false(vapp_defer_shiny(config, list(QUERY_STRING = "page=gene_id_conversion")))
  expect_false(vapp_defer_shiny(utils::modifyList(config, list(upload_ui = TRUE)), request))
  expect_false(vapp_defer_shiny(utils::modifyList(config, list(login = TRUE)), request))
})

test_that("the app starts and shows the empty shell, with the front end served", {
  dir <- vapp_test_app_dir()
  server <- vapp_test_serve(dir)
  page <- vapp_test_get(paste0(server$base, "/"))
  expect_equal(page$status, 200L)
  expect_match(page$body, 'id="cnx-app"', fixed = TRUE)
  expect_match(page$body, "<title>Test app</title>", fixed = TRUE)
  js <- vapp_test_get(paste0(server$base, "/cnx-web/viewer.js"))
  expect_equal(js$status, 200L)
  expect_gt(nchar(js$body), 10L)
})
