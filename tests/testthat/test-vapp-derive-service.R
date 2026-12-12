# The derived-value service (V-03): the queue's order, the merging of equal
# requests, the file that is made, and what a session is told.

registry_of <- function() {
  dir <- vapp_test_app_dir(n = 1L, envir = parent.frame())
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  list(config = config, registry = vapp_registry(config))
}

# A service whose work is counted and recorded, not done.
counting_service <- function(r, dir) {
  env <- new.env()
  env$done <- character()
  env$answers <- list()
  env$service <- vapp_derive_service(
    r$registry,
    dir,
    compute = function(registry, key, canonical, dir) {
      env$done <- c(env$done, paste(canonical$genes, collapse = ","))
      list(rel = paste0("derived/", key$hash), dtype = "f32", length = 1L)
    },
    auto = FALSE
  )
  env$ask <- function(owner, genes, tag = paste(genes, collapse = ",")) {
    force(tag)
    fp <- r$config$datasets[[1]]$fingerprint
    env$service$submit(
      owner,
      list(
        fingerprint = fp,
        kind = "expr_mean",
        params = list(genes = as.list(genes), space = "RNA")
      ),
      function(res, error) {
        env$answers[[length(env$answers) + 1L]] <- list(
          tag = tag,
          owner = owner,
          res = res,
          error = error
        )
      }
    )
  }
  env
}

test_that("the sessions take turns, one request each", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  for (g in c("G001", "G002", "G003", "G004")) {
    s$ask("A", g)
  }
  s$ask("B", "G005")
  s$ask("B", "G006")
  expect_equal(s$service$pending(), 6L)
  while (s$service$pump()) {}
  # A had twenty before B asked once: B still gets its turn second
  expect_equal(
    s$done,
    c("G001", "G005", "G002", "G006", "G003", "G004")
  )
  expect_equal(length(s$answers), 6L)
  expect_true(all(vapply(s$answers, function(a) is.null(a$error), NA)))
})

test_that("one session with twenty requests does not starve another", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  genes <- sprintf("G%03d", 1:6)
  pairs <- utils::combn(genes, 3L, simplify = FALSE)
  for (i in seq_along(pairs)) {
    s$ask("A", pairs[[i]], tag = paste0("a", i))
  }
  s$ask("B", genes, tag = "b1")
  while (s$service$pump()) {}
  tags <- vapply(s$answers, function(a) a$tag, "")
  expect_length(tags, 21L)
  # B asked last of 21 and is answered second
  expect_equal(tags[1:2], c("a1", "b1"))
})

test_that("the same request made twice at once is computed once", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  s$ask("A", c("G001", "G002"), tag = "first")
  # the other order and a repeated gene are the same request
  s$ask("B", c("G002", "G001", "G001"), tag = "second")
  expect_equal(s$service$pending(), 1L)
  while (s$service$pump()) {}
  expect_equal(length(s$done), 1L)
  expect_equal(vapply(s$answers, function(a) a$tag, ""), c("first", "second"))
})

test_that("a session that goes away takes its waiting requests with it", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  s$ask("A", "G001")
  s$ask("B", "G002")
  s$ask("B", "G001", tag = "shared")
  s$service$cancel_owner("A")
  while (s$service$pump()) {}
  # A's own request is gone; the one B also asked for is still made, once
  expect_setequal(s$done, c("G001", "G002"))
  expect_true(all(vapply(s$answers, function(a) a$owner == "B", NA)))
})

test_that("wrong requests are answered with a message, not an error", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  fp <- r$config$datasets[[1]]$fingerprint
  ask <- function(request) {
    out <- NULL
    s$service$submit("A", request, function(res, error) out <<- error)
    out
  }
  expect_match(
    ask(list(fingerprint = "nope", kind = "expr_mean", params = list())),
    "fingerprint"
  )
  expect_match(
    ask(list(fingerprint = fp, kind = "other", params = list())),
    "unknown"
  )
  expect_match(
    ask(list(
      fingerprint = fp,
      kind = "expr_mean",
      params = list(genes = list(), space = "RNA")
    )),
    "genes"
  )
  expect_match(
    ask(list(
      fingerprint = fp,
      kind = "expr_mean",
      params = list(genes = list("G001"), space = "nope")
    )),
    "feature space"
  )
  expect_equal(s$service$pending(), 0L)
})

test_that("expr_mean writes the per-cell mean as a float32 file, once", {
  r <- registry_of()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  fp <- r$config$datasets[[1]]$fingerprint
  request <- list(
    fingerprint = fp,
    kind = "expr_mean",
    params = list(genes = list("G002", "G001"), space = "RNA")
  )
  got <- NULL
  service$submit("A", request, function(res, error) got <<- list(res, error))
  expect_true(service$pump())
  expect_null(got[[2]])
  res <- got[[1]]
  expect_equal(res$dtype, "f32")
  expect_equal(res$length, 300L)
  expect_match(res$rel, paste0("^derived/", fp, "/[0-9a-f]+\\.f32$"))
  file <- file.path(dir, fp, basename(res$rel))
  expect_equal(file.size(file), 300 * 4)
  bytes <- readBin(file, "numeric", n = 300, size = 4L, endian = "little")
  expected <- r$registry$open(r$registry$ids[[1]])$expression_mean(
    c("G001", "G002"),
    expr = "RNA"
  )
  expect_equal(bytes, as.numeric(expected), tolerance = 1e-6)
  # the same request again is answered at once from the file
  again <- NULL
  service$submit("B", request, function(res, error) again <<- res)
  expect_equal(service$pending(), 0L)
  expect_equal(again$rel, res$rel)
  # a gene that is not there is a message for the page
  bad <- request
  bad$params$genes <- list("NOT_A_GENE")
  msg <- NULL
  service$submit("A", bad, function(res, error) msg <<- error)
  service$pump()
  expect_type(msg, "character")
})

test_that("a session gets cnx_derived with its own address", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  fp <- r$config$datasets[[1]]$fingerprint
  sent <- list()
  send <- function(type, message) {
    sent[[length(sent) + 1L]] <<- list(type, message)
  }
  value <- list(
    rid = 7,
    fingerprint = fp,
    kind = "expr_mean",
    params = list(genes = list("G001"), space = "RNA")
  )
  vapp_derive_handle(s$service, "A", value, function() "cnx-abc", send)
  s$service$pump()
  expect_length(sent, 1L)
  expect_equal(sent[[1]][[1]], "cnx_derived")
  msg <- sent[[1]][[2]]
  expect_equal(msg$rid, 7)
  expect_match(msg$res$url, "^cnx-abc/derived/")
  expect_null(msg$res$rel)
  # before sign-in: an error to the page, no work queued
  sent <- list()
  vapp_derive_handle(s$service, "A", value, function() NULL, send)
  expect_equal(sent[[1]][[2]]$error, "sign in first")
  expect_equal(s$service$pending(), 0L)
  # without a request id there is nothing to answer
  vapp_derive_handle(s$service, "A", list(kind = "x"), function() "p", send)
  expect_length(sent, 1L)
})

test_that("the derived files are served next to the data, with the same headers", {
  r <- registry_of()
  dir <- withr::local_tempdir()
  paths <- vapp_static_paths(
    r$registry,
    "cnx-data",
    vapp_static_headers(FALSE),
    dir
  )
  fp <- r$config$datasets[[1]]$fingerprint
  expect_true(paste0("/cnx-data/derived/", fp) %in% names(paths))
  expect_true(dir.exists(file.path(dir, fp)))
})
