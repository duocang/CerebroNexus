# The sign-in page and its check against a real shinymanager database (spec 7.4).

login_account <- function(env = parent.frame()) {
  dir <- vapp_test_app_dir(envir = env)
  account <- vapp_test_login(dir)
  withr::local_envvar(
    CEREBRO_AUTH_PASSPHRASE = account$passphrase,
    .local_envir = env
  )
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  list(dir = dir, account = account, config = config)
}

test_that("the check of the real database is limited: five failures lock the account out", {
  x <- login_account()
  checker <- shinymanager::check_credentials(
    vapp_login_db(x$config),
    passphrase = vapp_login_passphrase(x$config)
  )
  now <- new.env()
  now$t <- 0
  limiter <- vapp_login_limiter(function() now$t)
  waited <- numeric()
  check <- vapp_login_limited_checker(
    checker,
    limiter,
    "10.2.3.4",
    function(s) waited <<- c(waited, s)
  )
  for (i in 1:5) {
    expect_false(check(x$account$user, "wrong")$result)
  }
  # the right password is not looked at while the account waits
  expect_false(check(x$account$user, x$account$password)$result)
  expect_equal(waited, 30)
  now$t <- 31
  got <- check(x$account$user, x$account$password)
  expect_true(got$result)
  expect_true(got$authorized)
})

test_that("the sign-in page carries the app's name, logo and look, and the provider's form", {
  x <- login_account()
  ui <- vapp_login_ui(htmltools::div(id = "the-app"), x$config)
  expect_true(is.function(ui))
  rendered <- htmltools::renderTags(ui(list(QUERY_STRING = "")))
  html <- paste(rendered$head, rendered$html)
  expect_match(html, "Sign in | Test app", fixed = TRUE)
  expect_match(html, "cnx-login-brand", fixed = TRUE)
  expect_match(html, "<svg", fixed = TRUE)
  expect_match(html, "--cnx-login-accent", fixed = TRUE)
  expect_match(html, "auth-user_id", fixed = TRUE)
  expect_match(html, 'autocomplete="current-password"', fixed = TRUE)
  # the words of the old Viewer's sign-in
  expect_match(html, ">Username<", fixed = TRUE)
  expect_match(html, ">Password<", fixed = TRUE)
  expect_match(html, ">Sign in<", fixed = TRUE)
  expect_false(grepl("Username:", html, fixed = TRUE))
  expect_false(grepl(">Login<", html, fixed = TRUE))
  # the button's busy words, the line for a screen reader and the script
  expect_match(html, "Signing in\u2026", fixed = TRUE)
  expect_match(html, "cnx-login-status", fixed = TRUE)
  expect_match(html, "Opening workspace", fixed = TRUE)
  # the application itself is not in the page before the sign-in
  expect_false(grepl("the-app", html, fixed = TRUE))
})

test_that("the sign-in page's styling uses its own variables only", {
  css <- vapp_login_asset("login.css")
  lines <- readLines(css, warn = FALSE)
  body <- lines[!grepl("^\\s*--cnx-login-", lines)]
  # a literal colour outside the block that defines them would be a second source
  expect_false(any(grepl("#[0-9a-fA-F]{3,8}\\b", body)))
})

test_that("no data set file is served before a sign-in, and a session's prefix is its own", {
  x <- login_account()
  server <- vapp_test_serve(
    x$dir,
    env = c(CEREBRO_AUTH_PASSPHRASE = x$account$passphrase)
  )
  fp <- x$config$datasets[[1]]$fingerprint
  # not under the fixed prefix, and not under any guess of a session's
  for (where in c("cnx-data", "cnx-00000000000000000000000000000000")) {
    for (file in c("manifest.json", "cells/names.txt.gz")) {
      got <- vapp_test_get(paste0(server$base, "/", where, "/", fp, "/", file))
      expect_equal(got$status, 404L, info = paste(where, file))
    }
  }
  expect_equal(
    vapp_test_get(paste0(
      server$base,
      "/cnx-data/derived/",
      fp,
      "/x.bin"
    ))$status,
    404L
  )
})
