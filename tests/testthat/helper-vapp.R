# A Viewer app folder for the tests: `config.json` over a copy of the small
# committed sample data set (tests/protocol-samples/tiny.cnx).

vapp_test_sample <- function() {
  path <- testthat::test_path("..", "protocol-samples", "tiny.cnx")
  normalizePath(path, winslash = "/", mustWork = TRUE)
}

vapp_test_app_dir <- function(
  n = 1L,
  envir = parent.frame(),
  login = FALSE,
  edit = identity
) {
  dir <- tempfile("vapp-app-")
  dir.create(file.path(dir, "datasets"), recursive = TRUE)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  fingerprint <- cnx_open_dataset(vapp_test_sample())$fingerprint
  datasets <- lapply(seq_len(n), function(i) {
    name <- sprintf("sample%d", i)
    file.copy(
      vapp_test_sample(),
      file.path(dir, "datasets"),
      recursive = TRUE
    )
    file.rename(
      file.path(dir, "datasets", "tiny.cnx"),
      file.path(dir, "datasets", paste0(name, ".cnx"))
    )
    list(
      id = sprintf("d%02d", i),
      name = name,
      path = sprintf("datasets/%s.cnx", name),
      fingerprint = fingerprint
    )
  })
  config <- list(
    config = 1L,
    package_version = "9.0.0",
    cnx_version = 1L,
    name = "Test app",
    datasets = datasets,
    initial_dataset = "d01",
    initial_page = "projection",
    welcome = NULL,
    host = "127.0.0.1",
    port = NULL,
    upload_ui = FALSE,
    max_upload_mb = NULL,
    login = login
  )
  config <- edit(config)
  jsonlite::write_json(
    config,
    file.path(dir, "config.json"),
    auto_unbox = TRUE,
    null = "null",
    pretty = TRUE
  )
  dir
}

# Starts the app of `dir` in another R process and returns the address, once it
# answers. The process is stopped when `envir` ends.
vapp_test_serve <- function(dir, envir = parent.frame(), env = character()) {
  testthat::skip_if_not_installed("callr")
  testthat::skip_if_not_installed("curl")
  port <- httpuv::randomPort()
  root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  proc <- callr::r_bg(
    function(root, dir, port) {
      pkgload::load_all(root, quiet = TRUE)
      # the worker processes load this source tree, too
      options(
        cerebro.viewer_task_init = eval(
          bquote(function() pkgload::load_all(.(root), quiet = TRUE)),
          globalenv()
        )
      )
      workers <- Sys.getenv("CNX_TILE_WORKERS", "")
      if (nzchar(workers)) {
        options(cerebro.viewer_tile_workers = as.integer(workers))
      }
      old <- setwd(dir)
      on.exit(setwd(old))
      shiny::runApp(
        CerebroNexus:::vapp_app("config.json"),
        host = "127.0.0.1",
        port = port,
        launch.browser = FALSE
      )
    },
    args = list(root = root, dir = dir, port = port),
    env = c(callr::rcmd_safe_env(), env),
    stderr = "2>&1"
  )
  withr::defer(if (proc$is_alive()) proc$kill(), envir = envir)
  base <- sprintf("http://127.0.0.1:%d", port)
  for (i in seq_len(120)) {
    ok <- tryCatch(
      curl::curl_fetch_memory(
        paste0(base, "/"),
        handle = curl::new_handle(timeout = 2)
      )$status_code ==
        200L,
      error = function(e) FALSE
    )
    if (ok) {
      return(list(base = base, proc = proc))
    }
    if (!proc$is_alive()) {
      stop("the app stopped: ", paste(proc$read_output(), collapse = "\n"))
    }
    Sys.sleep(0.5)
  }
  stop(
    "the app did not answer in 60 s: ",
    paste(proc$read_output(), collapse = "\n")
  )
}

vapp_test_get <- function(url) {
  res <- curl::curl_fetch_memory(url, handle = curl::new_handle(timeout = 10))
  list(
    status = res$status_code,
    headers = curl::parse_headers_list(res$headers),
    body = rawToChar(res$content)
  )
}

# Login files in `dir` (as the build writes them) and a config that asks for
# them. Returns the account and the passphrase.
vapp_test_login <- function(dir) {
  testthat::skip_if_not_installed("shinymanager")
  testthat::skip_if_not_installed("openssl")
  account <- list(username = "ann", password = "a-long-password")
  eng_login_write(dir, eng_login_accounts(list(account)))
  config <- cnx_read_json(file.path(dir, "config.json"))
  config$login <- list(
    credentials = "auth/credentials.sqlite",
    passphrase_env = "CEREBRO_AUTH_PASSPHRASE",
    timeout_minutes = 15
  )
  jsonlite::write_json(
    config,
    file.path(dir, "config.json"),
    auto_unbox = TRUE,
    null = "null",
    pretty = TRUE
  )
  list(
    user = account$username,
    password = account$password,
    passphrase = eng_login_read_env(file.path(dir, "viewer-auth.env"))
  )
}
