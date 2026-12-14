# A-02: what can be checked on one machine about running an app made by
# createShinyApp() where a hosting platform runs it
# (docs/rebuild/verify-hosting.md).

hosting_app <- function(envir = parent.frame(), ...) {
  createShinyApp(
    vapp_test_sample(),
    result_dir = file.path(
      withr::local_tempdir(.local_envir = envir),
      "hosted"
    ),
    ...
  )
}

test_that("the app asks for its address only where the host has not chosen one", {
  config <- list(host = "127.0.0.1", port = 8080L)
  expect_identical(
    vapp_listen_options(config),
    list(host = "127.0.0.1", port = 8080L)
  )
  expect_identical(
    vapp_listen_options(list(host = "127.0.0.1", port = NULL)),
    list(host = "127.0.0.1")
  )
  withr::with_options(list(shiny.port = 4000L), {
    expect_identical(vapp_listen_options(config), list(host = "127.0.0.1"))
  })
  withr::with_options(list(shiny.host = "0.0.0.0", shiny.port = 4000L), {
    expect_identical(vapp_listen_options(config), list())
  })
  # and the app object carries what is left
  app <- vapp_app(file.path(hosting_app(), "config.json"))
  expect_identical(app$options$port, 8080L)
  withr::with_options(list(shiny.port = 4000L), {
    other <- vapp_app(file.path(hosting_app(), "config.json"))
    expect_null(other$options$port)
    expect_identical(other$options$host, "127.0.0.1")
  })
})

test_that("a host that sets `shiny.port` and runs the folder gets the app on that port", {
  skip_if_not_installed("curl")
  app <- hosting_app(port = httpuv::randomPort())
  asked <- jsonlite::fromJSON(file.path(app, "config.json"))$port
  port <- httpuv::randomPort()
  proc <- callr::r_bg(
    function(root, app, port) {
      pkgload::load_all(root, quiet = TRUE)
      options(shiny.port = port, shiny.host = "127.0.0.1")
      shiny::runApp(app, launch.browser = FALSE)
    },
    args = list(
      root = normalizePath(testthat::test_path("..", ".."), winslash = "/"),
      app = app,
      port = port
    ),
    env = c(callr::rcmd_safe_env()),
    stderr = "2>&1"
  )
  withr::defer(if (proc$is_alive()) proc$kill())
  expect_false(identical(as.integer(asked), port))
  status <- NA_integer_
  for (i in seq_len(120)) {
    status <- tryCatch(
      curl::curl_fetch_memory(
        sprintf("http://127.0.0.1:%d/", port),
        handle = curl::new_handle(timeout = 2)
      )$status_code,
      error = function(e) NA_integer_
    )
    if (identical(status, 200L) || !proc$is_alive()) {
      break
    }
    Sys.sleep(0.5)
  }
  expect_identical(status, 200L)
})

test_that("the names the app takes in the web server are not Shiny's own", {
  # Shiny answers /shared/, /session/, /websocket/ and /autoreload; the platforms
  # add /_w_<id>/ and /__sockjs__/. The app's are cnx-web, cnx-data and the tile
  # route under cnx-data.
  taken <- c(CerebroNexus:::VAPP_DATA_PREFIX, "cnx-web")
  reserved <- c("shared", "session", "websocket", "autoreload", "__sockjs__")
  expect_length(intersect(taken, reserved), 0L)
  expect_false(any(grepl("^_", taken)))
  # every address the page gives out is relative, so it works under any prefix
  page <- htmltools::renderTags(
    CerebroNexus:::vapp_ui(
      vapp_read_config(file.path(hosting_app(), "config.json"))$config,
      list(page_entries = function() NULL, preload = function() NULL)
    )(NULL)
  )$html
  urls <- regmatches(page, gregexpr("(src|href)=\"[^\"]*\"", page))[[1L]]
  urls <- sub("^(src|href)=\"(.*)\"$", "\\2", urls)
  urls <- urls[
    nzchar(urls) & !startsWith(urls, "data:") & !startsWith(urls, "#")
  ]
  expect_true(length(urls) >= 2L)
  # (the links to other sites in the About page are anchors, not loads)
  expect_false(any(startsWith(urls, "/")))
  loaded <- regmatches(
    page,
    gregexpr("(src=|<link[^>]*href=)\"[^\"]*\"", page)
  )[[1L]]
  expect_true(length(loaded) >= 1L)
  expect_false(any(grepl("=\"(/|[a-z]+://)", loaded)))
})

test_that("an app in a folder nobody may write to starts and serves its data", {
  skip_on_os("windows")
  skip_if_not_installed("callr")
  skip_if_not_installed("curl")
  skip_if(identical(Sys.info()[["user"]], "root"), "root can write anywhere")
  app <- hosting_app()
  before <- list.files(
    app,
    recursive = TRUE,
    all.files = TRUE,
    include.dirs = TRUE
  )
  Sys.chmod(c(app, list.dirs(app)), "0555", use_umask = FALSE)
  withr::defer(Sys.chmod(c(app, list.dirs(app)), "0755", use_umask = FALSE))
  skip_if(file.access(app, 2L) == 0L, "the folder can still be written")
  cache <- withr::local_tempdir()
  Sys.chmod(cache, "0555", use_umask = FALSE)
  withr::defer(Sys.chmod(cache, "0755", use_umask = FALSE))
  server <- vapp_test_serve(
    app,
    env = c(R_USER_CACHE_DIR = cache, HOME = cache)
  )
  fp <- cnx_open_dataset(vapp_test_sample())$fingerprint
  expect_equal(vapp_test_get(paste0(server$base, "/"))$status, 200L)
  got <- vapp_test_get(paste0(server$base, "/cnx-data/", fp, "/manifest.json"))
  expect_equal(got$status, 200L)
  expect_identical(
    list.files(app, recursive = TRUE, all.files = TRUE, include.dirs = TRUE),
    before
  )
})
