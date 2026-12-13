# B-01: who may open the Builder, the folder of a run, and the page.

request_of <- function(query = "") {
  list(
    PATH_INFO = "/",
    REQUEST_METHOD = "GET",
    QUERY_STRING = query,
    SERVER_NAME = "127.0.0.1",
    SERVER_PORT = "1",
    HTTP_HOST = "127.0.0.1",
    rook.url_scheme = "http"
  )
}

test_that("an access key is 64 hex digits and every run gets another", {
  a <- bapp_access_key()
  b <- bapp_access_key()
  expect_match(a, "^[0-9a-f]{64}$")
  expect_false(identical(a, b))
})

test_that("only the key of this run opens the page", {
  key <- bapp_access_key()
  expect_true(bapp_access_allowed(paste0("?access_key=", key), key))
  expect_true(bapp_access_allowed(paste0("access_key=", key, "&x=1"), key))
  # no key, a wrong key, one that is a prefix, a repeated parameter, rubbish
  expect_false(bapp_access_allowed("", key))
  expect_false(bapp_access_allowed(NULL, key))
  expect_false(bapp_access_allowed("?x=1", key))
  expect_false(bapp_access_allowed("?access_key=nope", key))
  expect_false(bapp_access_allowed(
    paste0("?access_key=", substr(key, 1, 63)),
    key
  ))
  expect_false(bapp_access_allowed(paste0("?access_key=", key, "0"), key))
  expect_false(bapp_access_allowed(
    paste0("?access_key=", key, "&access_key=x"),
    key
  ))
  expect_false(bapp_access_allowed(c("?a", "?b"), key))
  expect_false(bapp_access_allowed(NA_character_, key))
  # the old name of the parameter does not open it
  expect_false(bapp_access_allowed(paste0("?token=", key), key))
  # a run without a key lets nobody in
  expect_false(bapp_access_allowed(paste0("?access_key=", key), NULL))
  expect_false(bapp_access_allowed("?access_key=", ""))
  expect_false(bapp_access_allowed("?access_key=", NA_character_))
})

test_that("a request without the key is refused, with the key it gets the page", {
  key <- bapp_access_key()
  app <- bapp_app_object(key)
  none <- app$httpHandler(request_of(""))
  expect_equal(none$status, 403L)
  expect_match(none$headers[["Cache-Control"]], "no-store")
  expect_false(grepl("bld-app", as.character(none$content), fixed = TRUE))
  wrong <- app$httpHandler(request_of("?access_key=wrong"))
  expect_equal(wrong$status, 403L)
  ok <- app$httpHandler(request_of(paste0("?access_key=", key)))
  expect_equal(ok$status, 200L)
  html <- as.character(ok$content)
  expect_match(html, "id=\"bld-app\"", fixed = TRUE)
  expect_match(html, "cnx-web/builder.js", fixed = TRUE)
  expect_match(html, "cnx-web/builder.css", fixed = TRUE)
  # the key is not written into the page
  expect_false(grepl(key, html, fixed = TRUE))
})

test_that("an app cannot be made without a key", {
  expect_error(bapp_app_object(NULL), "access key")
  expect_error(bapp_app_object(""), "access key")
})

test_that("a session without the key is closed before it does anything", {
  key <- bapp_access_key()
  app <- bapp_app_object(key)
  server <- app$serverFuncSource()
  shiny::testServer(server, {
    expect_true(session$isClosed())
  })
  with_key <- list(clientData = list(url_search = paste0("?access_key=", key)))
  expect_true(bapp_session_allowed(with_key, key))
  no_key <- list(clientData = list(url_search = "?other=1"))
  expect_false(bapp_session_allowed(no_key, key))
})

test_that("the address that is printed carries the key", {
  expect_equal(
    bapp_address("http://127.0.0.1:4000", "abc"),
    "http://127.0.0.1:4000/?access_key=abc"
  )
  expect_equal(
    bapp_address("http://127.0.0.1:4000/", "abc"),
    "http://127.0.0.1:4000/?access_key=abc"
  )
})

test_that("only this machine's own addresses are quiet", {
  for (host in c("127.0.0.1", "localhost", "::1", "127.0.0.5")) {
    expect_true(bapp_host_is_loopback(host), info = host)
  }
  for (host in c("0.0.0.0", "192.168.1.5", "example.org", NA, NULL)) {
    expect_false(bapp_host_is_loopback(host), info = as.character(host))
  }
})

test_that("a run makes a folder of its own, with its owner written in", {
  root <- withr::local_tempdir()
  dir <- bapp_scratch_create(root)
  expect_true(dir.exists(dir))
  expect_match(
    basename(dir),
    sprintf("^cerebro-builder-%d-[0-9a-f]{8}$", Sys.getpid())
  )
  owner <- jsonlite::read_json(file.path(dir, "owner.json"))
  expect_equal(owner$pid, Sys.getpid())
  expect_true(bapp_scratch_alive(dir))
  # another run makes another folder
  expect_false(identical(dir, bapp_scratch_create(root)))
  bapp_scratch_remove(dir)
  expect_false(dir.exists(dir))
})

test_that("the folders of runs that are gone are removed, the others stay", {
  root <- withr::local_tempdir()
  own <- bapp_scratch_create(root)
  # the process of this folder is gone: no process has this number
  gone <- file.path(root, "cerebro-builder-2000000000-aaaaaaaa")
  dir.create(gone)
  writeLines('{"pid": 2000000000, "started": 1}', file.path(gone, "owner.json"))
  writeLines("x", file.path(gone, "file"))
  # a folder without a readable owner file is not proven dead
  unknown <- file.path(root, "cerebro-builder-2000000001-bbbbbbbb")
  dir.create(unknown)
  other <- file.path(root, "cerebro-builder-1-cccccccc")
  dir.create(other)
  # something else in the same place is left alone
  stranger <- file.path(root, "somebody-elses")
  dir.create(stranger)
  removed <- bapp_scratch_sweep(root)
  expect_equal(basename(removed), "cerebro-builder-2000000000-aaaaaaaa")
  expect_false(dir.exists(gone))
  expect_true(all(dir.exists(c(own, unknown, other, stranger))))
})

test_that("a folder whose number now belongs to another process is removed", {
  skip_if_not_installed("ps")
  root <- withr::local_tempdir()
  # this process's number, but another start time: the number was reused
  swept <- file.path(root, "cerebro-builder-77-eeeeeeee")
  dir.create(swept)
  writeLines(
    sprintf('{"pid": %d, "started": 1}', Sys.getpid()),
    file.path(swept, "owner.json")
  )
  expect_false(bapp_scratch_alive(swept))
  expect_equal(
    basename(bapp_scratch_sweep(root)),
    "cerebro-builder-77-eeeeeeee"
  )
})

test_that("the app removes the folder of its run when it stops", {
  root <- withr::local_tempdir()
  dir <- bapp_scratch_create(root)
  expect_true(dir.exists(dir))
  bapp_scratch_remove(dir)
  expect_false(dir.exists(dir))
  # nothing to remove is not an error
  expect_silent(bapp_scratch_remove(NULL))
  expect_silent(bapp_scratch_remove(file.path(root, "missing")))
})
