# Helpers of the tests of the tile route (R/vapp_tile_service.R).

# A data set with one section that has these pictures; returns its path.
vt_dataset <- function(images, envir = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = envir)
  path <- file.path(dir, "t.cnx")
  w <- cnxWriter(path, cnx_test_cells(20L))
  w$dataset("t")
  w$add_section(
    "s",
    rows = seq_len(20L),
    xy = cbind(seq_len(20L), seq_len(20L)),
    images = images
  )
  w$finalize()
  path
}

# The tile service of an app that serves the data set at `path`; its prefix
# `cnx-data` answers for it. Returns `list(tiles, fingerprint, sid, iid)`.
vt_service <- function(
  path,
  remote_image_hosts = NULL,
  linked_image_dirs = NULL
) {
  ds <- cnx_open_dataset(path)
  config <- list(
    login = FALSE,
    initial_dataset = "d01",
    remote_image_hosts = remote_image_hosts,
    linked_image_dirs = linked_image_dirs,
    datasets = list(list(
      id = "d01",
      name = "t",
      dir = ds$path,
      fingerprint = ds$fingerprint
    ))
  )
  registry <- vapp_registry(config)
  tiles <- vapp_tile_service(config, registry)
  tiles$allow("cnx-data", ds$fingerprint)
  section <- ds$manifest$spatial$sections[[1L]]
  list(
    tiles = tiles,
    fingerprint = ds$fingerprint,
    sid = section$id,
    iid = section$images[[1L]]$id,
    dataset = ds
  )
}

# Waits for a promise (the event loop runs it) and gives its value.
vt_wait <- function(x, timeout = 60) {
  if (!promises::is.promise(x)) {
    return(x)
  }
  out <- new.env()
  out$done <- FALSE
  promises::then(
    x,
    function(v) {
      out$value <- v
      out$done <- TRUE
    },
    function(e) {
      out$value <- e
      out$done <- TRUE
    }
  )
  t0 <- Sys.time()
  while (
    !out$done && as.numeric(difftime(Sys.time(), t0, units = "secs")) < timeout
  ) {
    later::run_now(0.02)
  }
  if (!out$done) {
    stop("the tile route did not answer in ", timeout, " s")
  }
  out$value
}

# Asks the route for a tile: `query` is the text after the `?`. Returns the
# httpResponse (`status`, `content_type`, `content`, `headers`).
vt_get <- function(
  s,
  query,
  prefix = "cnx-data",
  fingerprint = s$fingerprint,
  sid = s$sid,
  iid = s$iid,
  path = NULL,
  method = "GET"
) {
  req <- list(
    PATH_INFO = path %||%
      sprintf("/%s/tile/%s/%s/%s", prefix, fingerprint, sid, iid),
    QUERY_STRING = if (nzchar(query)) paste0("?", query) else "",
    REQUEST_METHOD = method
  )
  vt_wait(s$tiles$route(req))
}

# The chunks of a response body, decoded here independently of the route.
vt_chunks <- function(body) {
  n <- readBin(body[1:4], "integer", n = 1L, size = 4L, endian = "little")
  counts <- readBin(
    body[4L + seq_len(4L * n)],
    "integer",
    n = n,
    size = 4L,
    endian = "little"
  )
  at <- 4L + 4L * n
  out <- vector("list", n)
  for (i in seq_len(n)) {
    out[[i]] <- body[at + seq_len(counts[[i]])]
    at <- at + counts[[i]]
  }
  stopifnot(at == length(body))
  out
}

# Every test of the route asks the same way: a tile that is there answers 200.
vt_ok <- function(response) {
  testthat::expect_identical(response$status, 200L)
  response
}
