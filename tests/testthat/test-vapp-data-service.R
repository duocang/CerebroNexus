registry_of <- function(n = 2L, ...) {
  dir <- vapp_test_app_dir(n = n, envir = parent.frame(), ...)
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  list(config = config, registry = vapp_registry(config), dir = dir)
}

# A web server and a session that only write down what they are asked.
fake_server <- function() {
  env <- new.env()
  env$paths <- character()
  env$calls <- list()
  env$setStaticPath <- function(..., .list = NULL) {
    env$paths <- c(env$paths, names(.list))
    env$calls[[length(env$calls) + 1L]] <- .list
    invisible()
  }
  env$removeStaticPath <- function(path) {
    env$paths <- setdiff(env$paths, path)
    invisible()
  }
  env
}
fake_session <- function() {
  env <- new.env()
  env$messages <- list()
  env$ended <- list()
  env$sendCustomMessage <- function(type, message) {
    env$messages[[length(env$messages) + 1L]] <- list(
      type = type,
      message = message
    )
  }
  env$onSessionEnded <- function(f) {
    env$ended[[length(env$ended) + 1L]] <- f
  }
  env$end <- function() {
    for (f in env$ended) {
      f()
    }
  }
  env
}

test_that("the headers say the bytes never change, and are private with a login", {
  open <- vapp_static_headers(FALSE)
  expect_equal(open[["Cache-Control"]], "public, max-age=31536000, immutable")
  expect_equal(open[["Content-Encoding"]], "identity")
  expect_match(vapp_static_headers(TRUE)[["Cache-Control"]], "^private, ")
})

test_that("the entries and the static paths follow the fingerprints", {
  r <- registry_of(2L)
  entries <- vapp_dataset_entries(r$registry, "cnx-data")
  expect_equal(vapply(entries, function(e) e$key, ""), c("d01", "d02"))
  expect_equal(entries[[1]]$label, "sample1")
  fp <- r$config$datasets[[1]]$fingerprint
  expect_equal(entries[[1]]$base_url, paste0("cnx-data/", fp))
  expect_false(grepl("/$", entries[[1]]$base_url))
  # both folders hold the same data set: one path, and one for what R derives
  paths <- vapp_static_paths(r$registry, "cnx-data", vapp_static_headers(FALSE))
  expect_equal(
    names(paths),
    c(paste0("/cnx-data/", fp), paste0("/cnx-data/derived/", fp))
  )
})

test_that("without a login the page knows the data sets and preloads the first manifest", {
  r <- registry_of(2L)
  service <- vapp_data_service(r$config, r$registry)
  expect_false(service$login)
  expect_length(service$page_entries(), 2L)
  html <- as.character(service$preload())
  expect_match(html, 'rel="preload"', fixed = TRUE)
  expect_match(html, "manifest.json", fixed = TRUE)
  expect_match(
    html,
    paste0("cnx-data/", r$config$datasets[[1]]$fingerprint),
    fixed = TRUE
  )
})

test_that("a session without a login is told the data sets and registers nothing", {
  r <- registry_of(2L)
  service <- vapp_data_service(r$config, r$registry)
  server <- fake_server()
  withr::local_options(list())
  shiny::shinyOptions(server = server)
  session <- fake_session()
  service$start_session(session)
  expect_equal(session$messages[[1]]$type, "cnx_datasets")
  expect_length(session$messages[[1]]$message, 2L)
  expect_length(server$paths, 0L)
  expect_length(session$ended, 0L)
})

test_that("with a login each session has its own prefix, set up at the start and removed at the end", {
  r <- registry_of(
    2L,
    login = list(credentials = "auth/credentials.sqlite", passphrase_env = "X")
  )
  service <- vapp_data_service(r$config, r$registry)
  expect_true(service$login)
  expect_null(service$page_entries())
  expect_null(service$preload())
  server <- fake_server()
  shiny::shinyOptions(server = server)
  a <- fake_session()
  b <- fake_session()
  prefix_a <- service$start_session(a)
  prefix_b <- service$start_session(b)
  expect_false(identical(prefix_a, prefix_b))
  expect_match(prefix_a, "^cnx-[0-9a-f]{32}$")
  fp <- r$config$datasets[[1]]$fingerprint
  both <- function(prefix) {
    paste0("/", prefix, c("/", "/derived/"), fp)
  }
  expect_setequal(server$paths, c(both(prefix_a), both(prefix_b)))
  # the message carries the session's own address
  expect_equal(a$messages[[1]]$message[[1]]$base_url, paste0(prefix_a, "/", fp))
  a$end()
  expect_setequal(server$paths, both(prefix_b))
  b$end()
  expect_length(server$paths, 0L)
  # every key had its leading slash, or the removal would have done nothing
  expect_true(all(startsWith(unlist(lapply(server$calls, names)), "/")))
})

test_that("the browser takes the manifest and an array straight from the folder, with the right headers", {
  dir <- vapp_test_app_dir()
  server <- vapp_test_serve(dir)
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  fp <- config$datasets[[1]]$fingerprint
  base <- paste0(server$base, "/cnx-data/", fp)
  manifest <- vapp_test_get(paste0(base, "/manifest.json"))
  expect_equal(manifest$status, 200L)
  expect_equal(
    manifest$headers[["cache-control"]],
    "public, max-age=31536000, immutable"
  )
  expect_equal(manifest$headers[["content-encoding"]], "identity")
  parsed <- jsonlite::fromJSON(manifest$body, simplifyVector = FALSE)
  expect_equal(parsed$format, "cnx")
  # an array: the bytes are the file's bytes
  ds <- cnx_open_dataset(config$datasets[[1]]$dir)
  rel <- ds$manifest$meta[[1]]$res$path
  got <- curl::curl_fetch_memory(paste0(base, "/", rel))
  expect_equal(got$status_code, 200L)
  expect_identical(
    got$content,
    readBin(file.path(ds$path, rel), "raw", file.size(file.path(ds$path, rel)))
  )
  # nothing outside the folder, and nothing that is not there
  expect_equal(
    curl::curl_fetch_memory(
      paste0(base, "/../config.json"),
      handle = curl::new_handle(path_as_is = TRUE)
    )$status_code,
    400L
  )
  expect_equal(vapp_test_get(paste0(base, "/no-such-file"))$status, 404L)
  # the page carries the list and the preload
  page <- vapp_test_get(paste0(server$base, "/"))
  expect_match(
    page$body,
    paste0("cnx-data/", fp, "/manifest.json"),
    fixed = TRUE
  )
  expect_match(page$body, '"datasets":[', fixed = TRUE)
})

test_that("with a login the page and the data are not there before signing in", {
  dir <- vapp_test_app_dir()
  account <- vapp_test_login(dir)
  server <- vapp_test_serve(
    dir,
    env = c(CEREBRO_AUTH_PASSPHRASE = account$passphrase)
  )
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  fp <- config$datasets[[1]]$fingerprint
  page <- vapp_test_get(paste0(server$base, "/"))
  expect_equal(page$status, 200L)
  expect_false(grepl('id="cnx-app"', page$body, fixed = TRUE))
  expect_false(grepl(fp, page$body, fixed = TRUE))
  expect_equal(
    vapp_test_get(paste0(
      server$base,
      "/cnx-data/",
      fp,
      "/manifest.json"
    ))$status,
    404L
  )
})

test_that("an app that asks for a login says so when its passphrase is missing", {
  dir <- vapp_test_app_dir()
  vapp_test_login(dir)
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  withr::local_envvar(CEREBRO_AUTH_PASSPHRASE = NA)
  unlink(file.path(dir, "viewer-auth.env"))
  expect_error(
    vapp_login_passphrase(config),
    "CEREBRO_AUTH_PASSPHRASE",
    class = "vapp_login_passphrase"
  )
})

test_that("the passphrase comes from the environment, and from viewer-auth.env when the environment has none", {
  dir <- vapp_test_app_dir()
  login <- vapp_test_login(dir)
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  # only the file: used
  withr::local_envvar(CEREBRO_AUTH_PASSPHRASE = NA)
  expect_identical(vapp_login_passphrase(config), login$passphrase)
  # both: the process's variable wins
  withr::local_envvar(CEREBRO_AUTH_PASSPHRASE = "from-the-environment")
  expect_identical(vapp_login_passphrase(config), "from-the-environment")
  # an empty variable counts as none
  withr::local_envvar(CEREBRO_AUTH_PASSPHRASE = "")
  expect_identical(vapp_login_passphrase(config), login$passphrase)
  # a file with no line for this variable gives nothing
  withr::local_envvar(CEREBRO_AUTH_PASSPHRASE = NA)
  writeLines("OTHER_NAME=abc", file.path(dir, "viewer-auth.env"))
  expect_error(vapp_login_passphrase(config), class = "vapp_login_passphrase")
  # the file is for the variable the config names
  config$login$passphrase_env <- "MY_APP_PASSPHRASE"
  writeLines(
    "MY_APP_PASSPHRASE=from-its-line",
    file.path(dir, "viewer-auth.env")
  )
  expect_identical(vapp_login_passphrase(config), "from-its-line")
})

test_that("an app that has the passphrase only in viewer-auth.env opens its login database", {
  dir <- vapp_test_app_dir()
  login <- vapp_test_login(dir)
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  withr::local_envvar(CEREBRO_AUTH_PASSPHRASE = NA)
  users <- shinymanager::read_db_decrypt(
    conn = vapp_login_db(config),
    name = "credentials",
    passphrase = vapp_login_passphrase(config)
  )
  expect_identical(users$user, login$user)
})

test_that("after signing in a session gets its own address, and the address is gone when the session ends", {
  skip_if_not_installed("chromote")
  skip_if(
    is.null(tryCatch(chromote::find_chrome(), error = function(e) NULL)),
    "no Chrome"
  )
  dir <- vapp_test_app_dir()
  account <- vapp_test_login(dir)
  server <- vapp_test_serve(
    dir,
    env = c(CEREBRO_AUTH_PASSPHRASE = account$passphrase)
  )
  b <- chromote::ChromoteSession$new()
  closed <- FALSE
  withr::defer(if (!closed) b$close())
  js <- function(expr) {
    b$Runtime$evaluate(
      expr,
      awaitPromise = TRUE,
      returnByValue = TRUE
    )$result$value
  }
  wait_for <- function(expr, seconds = 30) {
    until <- Sys.time() + seconds
    while (Sys.time() < until) {
      value <- js(expr)
      if (!is.null(value) && !identical(value, FALSE)) {
        return(value)
      }
      Sys.sleep(0.25)
    }
    NULL
  }
  # what the server sends over the websocket (the page may reload after the sign-in)
  frames <- character()
  b$Network$enable()
  b$Network$webSocketFrameReceived(callback_ = function(msg) {
    frames <<- c(frames, msg$response$payloadData)
  })
  b$Page$navigate(paste0(server$base, "/"))
  expect_true(isTRUE(wait_for("!!document.getElementById('auth-go_auth')")))
  # nothing was sent before the sign-in
  expect_false(any(grepl("cnx_datasets", frames, fixed = TRUE)))
  # Shiny sends the text boxes a moment after the last key; click after that
  js(sprintf(
    "(function(){ var u = document.getElementById('auth-user_id'), p = document.getElementById('auth-user_pwd'); u.value = '%s'; p.value = '%s'; u.dispatchEvent(new Event('input', {bubbles: true})); p.dispatchEvent(new Event('input', {bubbles: true})); return true; })()",
    account$user,
    account$password
  ))
  Sys.sleep(1)
  js("document.getElementById('auth-go_auth').click(); true")
  for (i in seq_len(60)) {
    if (any(grepl("cnx_datasets", frames, fixed = TRUE))) {
      break
    }
    # a call to the browser also handles its pending events
    js("1")
    Sys.sleep(0.25)
  }
  sent <- frames[grepl("cnx_datasets", frames, fixed = TRUE)]
  expect_length(sent, 1L)
  base_url <- jsonlite::fromJSON(
    sent,
    simplifyVector = FALSE
  )$custom$cnx_datasets[[1]]$base_url
  expect_match(base_url, "^cnx-[0-9a-f]{32}/cnx1-")
  url <- paste0(server$base, "/", base_url, "/manifest.json")
  expect_equal(vapp_test_get(url)$status, 200L)
  expect_match(vapp_test_get(url)$headers[["cache-control"]], "^private")
  b$close()
  closed <- TRUE
  status <- NA_integer_
  for (i in seq_len(40)) {
    status <- vapp_test_get(url)$status
    if (status == 404L) {
      break
    }
    Sys.sleep(0.5)
  }
  expect_equal(status, 404L)
})

test_that("a static image belongs to one dataset revision and each login prefix", {
  r <- registry_of(
    1L,
    login = list(credentials = "auth/credentials.sqlite", passphrase_env = "X")
  )
  d <- r$config$datasets[[1]]
  tiles <- paste0(d$dir, ".tiles")
  dir.create(tiles)
  index <- file.path(tiles, "pictures.txt")
  writeLines(c("stale", "000/000"), index)
  config <- function() vapp_read_config(file.path(r$dir, "config.json"))$config
  expect_null(config()$datasets[[1]]$tile_dir)
  writeLines(c(d$fingerprint, "000/000"), index)
  cfg <- config()
  service <- vapp_data_service(cfg, vapp_registry(cfg))
  server <- fake_server()
  shiny::shinyOptions(server = server)
  a <- fake_session()
  b <- fake_session()
  path <- function(session) {
    paste0("/", service$start_session(session), "/cnx-tiles-v1/", d$fingerprint)
  }
  pa <- path(a)
  pb <- path(b)
  expect_false(identical(pa, pb))
  expect_true(all(c(pa, pb) %in% server$paths))
  expect_identical(a$messages[[1]]$message[[1]]$static_tiles, list("000/000"))
  a$end()
  expect_false(pa %in% server$paths)
  expect_true(pb %in% server$paths)
  b$end()
  expect_length(server$paths, 0L)
})
