# Moran's I as a derived value (SP-06): the statistic against a plain
# matrix version of it, the sample, and the request through the service.

# The same statistic written out with matrices: the symmetric k-nearest-neighbour
# indicator, each row divided by its sum, I = n / S0 * z'Wz / z'z.
moran_by_matrices <- function(x, y, v, k = 6L) {
  n <- length(v)
  d <- as.matrix(stats::dist(cbind(x, y)))
  diag(d) <- Inf
  a <- matrix(0, n, n)
  for (i in seq_len(n)) {
    a[i, order(d[i, ])[seq_len(k)]] <- 1
  }
  a <- pmax(a, t(a))
  w <- a / rowSums(a)
  z <- v - mean(v)
  n / sum(w) * sum(w * outer(z, z)) / sum(z^2)
}

test_that("the statistic is the matrix formula", {
  set.seed(1)
  x <- stats::runif(150, 0, 100)
  y <- stats::runif(150, 0, 100)
  patchy <- sin(x / 15) + cos(y / 20) + stats::rnorm(150, sd = 0.2)
  random <- stats::rnorm(150)
  expect_equal(
    vapp_morans_i(x, y, patchy),
    moran_by_matrices(x, y, patchy),
    tolerance = 1e-10
  )
  expect_equal(
    vapp_morans_i(x, y, random),
    moran_by_matrices(x, y, random),
    tolerance = 1e-10
  )
  expect_gt(vapp_morans_i(x, y, patchy), 0.5)
  expect_lt(abs(vapp_morans_i(x, y, random)), 0.2)
})

test_that("too few cells and no variation have their own answers", {
  x <- c(1, 2, 3, 4, 5, 6)
  expect_true(is.na(vapp_morans_i(x, x, c(1, 2, 3, 4, 5, 6))))
  x <- 1:20
  expect_equal(vapp_morans_i(x, rev(x), rep(2, 20)), 0)
  # cells without a value are left out of the count
  v <- c(NA, as.numeric(x[-1]))
  expect_equal(
    vapp_morans_i(x, rev(x), v),
    vapp_morans_i(x[-1], rev(x)[-1], v[-1])
  )
})

test_that("a large section is cut to a fixed sample, and the generator is left alone", {
  set.seed(5)
  before <- stats::runif(1)
  set.seed(5)
  use <- vapp_moran_sample(5000L)
  expect_length(use, 2000L)
  expect_false(is.unsorted(use))
  expect_equal(use, vapp_moran_sample(5000L))
  expect_equal(stats::runif(1), before)
  expect_equal(vapp_moran_sample(300L), seq_len(300L))
})

moran_registry <- function() {
  dir <- vapp_test_app_dir(n = 1L, envir = parent.frame())
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  list(config = config, registry = vapp_registry(config))
}

moran_request <- function(r, params) {
  list(
    fingerprint = r$config$datasets[[1]]$fingerprint,
    kind = "morans_i",
    params = params
  )
}

test_that("the service answers with the value of the section, once", {
  r <- moran_registry()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  got <- list()
  ask <- function(params, owner = "A") {
    service$submit(owner, moran_request(r, params), function(res, error) {
      got[[length(got) + 1L]] <<- list(res = res, error = error)
    })
  }
  # the section by name and by id is one request
  ask(list(section = "s_a", gene = "G001"))
  ask(list(section = "000", gene = "G001"), "B")
  expect_equal(service$pending(), 1L)
  expect_true(service$pump())
  expect_length(got, 2L)
  expect_null(got[[1]]$error)
  expect_equal(got[[1]]$res, got[[2]]$res)
  ds <- r$registry$open(r$registry$ids[[1]])
  s <- ds$section("s_a")
  v <- ds$expression(
    "G001",
    rows = s$rows,
    form = "dense",
    expr = s$expr_id
  )[1L, ]
  expect_equal(got[[1]]$res$value, moran_by_matrices(s$xy[, 1], s$xy[, 2], v))
  expect_equal(got[[1]]$res$n, 150L)
  expect_equal(got[[1]]$res$of, 150L)
  # asked again: from the file, nothing queued
  ask(list(section = "s_a", gene = "G001"))
  expect_equal(service$pending(), 0L)
  expect_equal(got[[3]]$res$value, got[[1]]$res$value)
  # another section or gene is another request
  other <- r$registry$open(r$registry$ids[[1]])$gene_names("001")[[1]]
  ask(list(section = "s_b", gene = other))
  ask(list(section = "s_a", gene = "G002"))
  expect_equal(service$pending(), 2L)
})

test_that("a restriction to the levels of a column keeps those cells, and is a request of its own", {
  r <- moran_registry()
  dir <- withr::local_tempdir()
  service <- vapp_derive_service(r$registry, dir, auto = FALSE)
  ds <- r$registry$open(r$registry$ids[[1]])
  s <- ds$section("s_a")
  sample <- as.character(ds$meta("sample", rows = s$rows))
  level <- sample[[1L]]
  expect_lt(sum(sample == level), length(sample))
  got <- NULL
  ask <- function(params) {
    service$submit("A", moran_request(r, params), function(res, error) {
      got <<- list(res = res, error = error)
    })
  }
  only <- list(list(column = "sample", level = level))
  ask(list(section = "s_a", gene = "G001", only = only))
  expect_equal(service$pending(), 1L)
  service$pump()
  expect_null(got$error)
  expect_equal(got$res$of, sum(sample == level))
  keep <- sample == level
  v <- ds$expression(
    "G001",
    rows = s$rows,
    form = "dense",
    expr = s$expr_id
  )[1L, ]
  expect_equal(
    got$res$value,
    moran_by_matrices(s$xy[keep, 1], s$xy[keep, 2], v[keep])
  )
  # the same restriction as a data frame (what a JSON array of objects may become) is the same request
  ask(list(
    section = "s_a",
    gene = "G001",
    only = data.frame(column = "sample", level = level)
  ))
  expect_equal(service$pending(), 0L)
  # no restriction is the request without the field
  ask(list(section = "s_a", gene = "G001", only = list()))
  expect_equal(service$pending(), 1L)
  expect_equal(
    vapp_moran_canonical(
      list(section = "s_a", gene = "G001", only = list()),
      ds
    ),
    vapp_moran_canonical(list(section = "s_a", gene = "G001"), ds)
  )
  # a column that is not categorical, and a level the column lacks, are told
  bad <- function(only) {
    tryCatch(
      vapp_moran_canonical(
        list(section = "s_a", gene = "G001", only = only),
        ds
      ),
      error = function(e) conditionMessage(e)
    )
  }
  expect_match(bad(list(list(column = "nope", level = "a"))), "only")
  expect_match(
    bad(list(list(column = "sample", level = "no such level"))),
    "level"
  )
})

test_that("a request about no section or no gene is answered with a message", {
  r <- moran_registry()
  service <- vapp_derive_service(
    r$registry,
    withr::local_tempdir(),
    auto = FALSE
  )
  ask <- function(params) {
    out <- NULL
    service$submit("A", moran_request(r, params), function(res, error) {
      out <<- error
    })
    out
  }
  expect_match(ask(list(section = "nope", gene = "G001")), "section")
  expect_match(ask(list(gene = "G001")), "section")
  expect_match(ask(list(section = "s_a")), "gene")
  expect_match(ask(list(section = "s_a", gene = "NOT_A_GENE")), "NOT_A_GENE")
  expect_equal(service$pending(), 0L)
})

test_that("the session is sent the value, not a file address", {
  r <- moran_registry()
  service <- vapp_derive_service(
    r$registry,
    withr::local_tempdir(),
    auto = FALSE
  )
  sent <- list()
  value <- c(
    list(rid = 3),
    moran_request(r, list(section = "s_a", gene = "G001"))
  )
  vapp_derive_handle(
    service,
    "A",
    value,
    function() "cnx-abc",
    function(type, message) sent[[length(sent) + 1L]] <<- message
  )
  service$pump()
  expect_length(sent, 1L)
  expect_equal(sent[[1]]$rid, 3)
  expect_type(sent[[1]]$res$value, "double")
  expect_null(sent[[1]]$res$url)
})

# SP-06 / SPT-C-07: the score the old function gave on the same cells, taken
# with tools/reference/capture_moran.R (tests/reference/spatial/<name>.json).
test_that("the score is the old function's on the real sections, sampled the same way", {
  files <- list.files(
    testthat::test_path("..", "reference", "spatial"),
    pattern = "\\.json$",
    full.names = TRUE
  )
  expect_gt(length(files), 0L)
  for (f in files) {
    ref <- jsonlite::fromJSON(f, simplifyVector = FALSE)
    ds <- cnx_open_dataset(ref_sample_file(file.path(
      "cnx",
      paste0(ref$dataset, ".cnx")
    )))
    for (r in ref$moran) {
      canonical <- vapp_moran_canonical(
        list(section = r$section, gene = r$gene),
        ds
      )
      got <- vapp_moran_work(ds, canonical)
      info <- sprintf("%s section %s", ref$dataset, r$section_name)
      expect_equal(got$of, r$of, info = info)
      expect_equal(got$n, r$n, info = info)
      expect_equal(got$value, r$value, tolerance = 1e-6, info = info)
    }
  }
})
