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

# A selection as the page sends it (spec 9.2).
table_selection <- function(rows, n, enc = c("rows", "bits")) {
  enc <- match.arg(enc)
  data <- if (enc == "rows") {
    jsonlite::base64_enc(writeBin(as.integer(rows), raw(), size = 4L))
  } else {
    bits <- logical(8L * ((n + 7L) %/% 8L))
    bits[rows + 1L] <- TRUE
    jsonlite::base64_enc(packBits(bits))
  }
  list(n = n, enc = enc, data = data, hash = "x")
}

table_request <- function(r, rows, columns, format = "csv", enc = "rows") {
  list(
    fingerprint = r$config$datasets[[1]]$fingerprint,
    kind = "selection_table",
    params = list(
      selection = table_selection(rows, 300L, enc),
      columns = as.list(columns),
      format = format
    )
  )
}

test_that("selection_table writes the selected cells with the chosen columns", {
  r <- registry_of()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  ds <- r$registry$open(r$registry$ids[[1]])
  rows <- c(0L, 5L, 17L, 299L)
  for (enc in c("rows", "bits")) {
    got <- NULL
    service$submit(
      "A",
      table_request(r, rows, c("@cell", "cluster", "nUMI"), enc = enc),
      function(res, error) got <<- list(res = res, error = error)
    )
    service$pump()
    expect_null(got$error)
    expect_match(got$res$rel, "^derived/.+\\.csv$")
    expect_equal(got$res$name, "selection_4_cells.csv")
    fp <- r$config$datasets[[1]]$fingerprint
    out <- utils::read.csv(
      file.path(dir, fp, basename(got$res$rel)),
      stringsAsFactors = FALSE
    )
    expect_equal(nrow(out), length(rows))
    expect_equal(names(out), c("barcode", "cluster", "nUMI"))
    expect_equal(out$barcode, ds$cell_names()[rows + 1L])
    expect_equal(
      as.character(out$cluster),
      as.character(ds$meta("cluster", rows))
    )
    expect_equal(out$nUMI, as.numeric(ds$meta("nUMI", rows)))
  }
})

test_that("selection_table is one request for the same cells, whatever the encoding", {
  r <- registry_of()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  rows <- c(1L, 2L, 3L)
  answers <- list()
  for (enc in c("rows", "bits")) {
    service$submit(
      "A",
      table_request(r, rows, c("cluster"), enc = enc),
      function(res, error) answers[[length(answers) + 1L]] <<- res
    )
  }
  expect_equal(service$pending(), 1L)
  service$pump()
  expect_equal(answers[[1]]$rel, answers[[2]]$rel)
  # another column list is another file
  service$submit(
    "A",
    table_request(r, rows, c("sample")),
    function(res, error) answers[[3]] <<- res
  )
  service$pump()
  expect_false(identical(answers[[1]]$rel, answers[[3]]$rel))
})

test_that("selection_table writes an Excel file with the same rows", {
  skip_if_not_installed("readxl")
  r <- registry_of()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  got <- NULL
  service$submit(
    "A",
    table_request(r, c(2L, 4L), c("cluster", "percent_mt"), "xlsx"),
    function(res, error) got <<- res
  )
  service$pump()
  expect_match(got$rel, "\\.xlsx$")
  fp <- r$config$datasets[[1]]$fingerprint
  out <- readxl::read_xlsx(file.path(dir, fp, basename(got$rel)))
  expect_equal(nrow(out), 2L)
  expect_equal(names(out), c("cluster", "percent_mt"))
})

test_that("selection_table writes expression columns as the mean of their genes in the selected cells", {
  r <- registry_of()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  ds <- r$registry$open(r$registry$ids[[1]])
  rows <- c(0L, 5L, 17L, 299L)
  ask <- function(request) {
    got <- NULL
    service$submit("A", request, function(res, error) {
      got <<- list(res = res, error = error)
    })
    service$pump()
    got
  }
  request <- table_request(r, rows, c("@cell", "G001", "two", "cluster"))
  request$params$expression <- list(
    space = "RNA",
    columns = list(G001 = list("G001"), two = list("G001", "G002"))
  )
  got <- ask(request)
  expect_null(got$error)
  fp <- r$config$datasets[[1]]$fingerprint
  out <- utils::read.csv(
    file.path(dir, fp, basename(got$res$rel)),
    stringsAsFactors = FALSE
  )
  expect_equal(names(out), c("barcode", "G001", "two", "cluster"))
  expect_equal(
    out$G001,
    ds$expression_mean("G001", rows = rows, expr = "RNA"),
    tolerance = 1e-6
  )
  expect_equal(
    out$two,
    ds$expression_mean(c("G001", "G002"), rows = rows, expr = "RNA"),
    tolerance = 1e-6
  )
  # the columns of the file are the ones asked for, so the same cells without the expression are another file
  plain <- table_request(r, rows, c("@cell", "cluster"))
  other <- ask(plain)
  expect_false(identical(got$res$rel, other$res$rel))
  # a name that a metadata column has, or a gene the data set lacks, is refused
  clash <- request
  clash$params$expression$columns <- list(cluster = list("G001"))
  expect_match(ask(clash)$error, "name of another column")
  nogene <- request
  nogene$params$expression$columns <- list(
    G001 = list("NOPE"),
    two = list("G001")
  )
  expect_false(is.null(ask(nogene)$error))
})

test_that("selection_table refuses what is not a selection of this data set", {
  r <- registry_of()
  service <- vapp_derive_service(
    r$registry,
    withr::local_tempdir(),
    auto = FALSE
  )
  ask <- function(request) {
    msg <- NULL
    service$submit("A", request, function(res, error) msg <<- error)
    msg
  }
  ok <- table_request(r, c(1L, 2L), "cluster")
  empty <- ok
  empty$params$selection <- table_selection(integer(), 300L)
  expect_match(ask(empty), "nothing is selected")
  other <- ok
  other$params$selection <- table_selection(1L, 10L)
  expect_match(ask(other), "not over the cells")
  unordered <- ok
  unordered$params$selection <- table_selection(c(5L, 2L), 300L)
  expect_match(ask(unordered), "out of order")
  nocol <- ok
  nocol$params$columns <- list("nope")
  expect_match(ask(nocol), "no column nope")
  nofmt <- ok
  nofmt$params$format <- "pdf"
  expect_match(ask(nofmt), "csv or xlsx")
})

test_that("the answer can be sent from outside the session's reactive context", {
  r <- registry_of()
  s <- counting_service(r, withr::local_tempdir())
  fp <- r$config$datasets[[1]]$fingerprint
  prefix <- shiny::reactiveVal("cnx-abc")
  sent <- list()
  value <- list(
    rid = 3,
    fingerprint = fp,
    kind = "expr_mean",
    params = list(genes = list("G001"), space = "RNA")
  )
  shiny::isolate(vapp_derive_handle(
    s$service,
    "A",
    value,
    prefix,
    function(type, message) sent[[length(sent) + 1L]] <<- message
  ))
  # the work is done later, by the event loop, with no reactive context
  s$service$pump()
  expect_length(sent, 1L)
  expect_match(sent[[1]]$res$url, "^cnx-abc/derived/")
})
