# The tile route (R/vapp_tile_service.R, R/vapp_tile_image.R,
# docs/rebuild/tile-service.md).

vt_tiff <- function(envir = parent.frame(), ...) {
  file <- withr::local_tempfile(fileext = ".ome.tif", .local_envir = envir)
  write_test_tiff(
    file,
    tiff_test_planes(40L, 30L, 3L),
    levels = 3L,
    names = c("DAPI", "CD3", "CD8"),
    ...
  )
  file
}

test_that("a tile is the bytes the file stores, with a count in front, whatever the compression", {
  for (compression in c("none", "deflate")) {
    file <- vt_tiff(compression = compression)
    s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
    local <- open_tiff(file)
    r <- vt_ok(vt_get(s, "l=0&x=1&y=0&c=0,2"))
    expect_identical(r$content_type, "application/octet-stream")
    expect_identical(
      r$headers[["Cache-Control"]],
      "public, max-age=31536000, immutable"
    )
    chunks <- vt_chunks(r$content)
    expect_length(chunks, 2L)
    expect_identical(chunks[[1L]], tile_bytes(local, 1L, 1L, 1L, 0L))
    expect_identical(chunks[[2L]], tile_bytes(local, 3L, 1L, 1L, 0L))
    # the default channel is 0; z and t are given or 0
    one <- vt_chunks(vt_ok(vt_get(s, "l=1&x=0&y=0&z=0&t=0"))$content)
    expect_identical(one, list(tile_bytes(local, 1L, 2L, 0L, 0L)))
    # the samples are the picture's
    values <- tiff_test_decode_tile(
      chunks[[1L]],
      local,
      local$levels[[1L]]$compression
    )
    expect_equal(
      as.vector(values),
      as.vector(tiff_test_expected_tile(
        tiff_test_planes(40L, 30L, 3L)[[1L]],
        1L,
        0L
      ))
    )
  }
})

test_that("a picture of strips answers with the strips of a virtual tile, a missing strip has 0 bytes", {
  file <- vt_tiff(strips = TRUE, compression = "deflate")
  s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
  local <- open_tiff(file)
  level <- local$levels[[1L]]
  strips <- level$strips
  expect_gt(strips, 1L)
  rows <- ceiling(level$height / level$tile_h)
  for (ty in seq_len(rows) - 1L) {
    chunks <- vt_chunks(
      vt_ok(vt_get(s, sprintf("l=0&x=0&y=%d&c=0,1", ty)))$content
    )
    expect_length(chunks, 2L * strips)
    want <- tile_bytes(local, 1L, 1L, 0L, ty)
    expect_identical(chunks[seq_len(strips)][seq_along(want)], want)
    # strips the last virtual tile does not have are 0 bytes
    expect_true(all(lengths(chunks[seq_len(strips)][-seq_along(want)]) == 0L))
  }
})

test_that("a request that is not in the form of the protocol is refused with 400", {
  file <- vt_tiff()
  s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
  bad <- c(
    "x=0&y=0",
    "l=0&y=0",
    "l=a&x=0&y=0",
    "l=-1&x=0&y=0",
    "l=0&x=0&y=0&c=0,0",
    "l=0&x=0&y=0&c=",
    "l=0&x=0&y=0&c=a",
    paste0("l=0&x=0&y=0&c=", paste(0:64, collapse = ",")),
    "l=0&x=0&y=0&file=/etc/passwd",
    "l=0&l=1&x=0&y=0",
    "l=0&x=0&y=0&z=1.5",
    "l=99999999999&x=0&y=0"
  )
  for (q in bad) {
    expect_identical(vt_get(s, q)$status, 400L, info = q)
  }
  paths <- c(
    sprintf("/cnx-data/tile/%s/%s", s$fingerprint, s$sid),
    sprintf("/cnx-data/tile/%s/%s/%s/extra", s$fingerprint, s$sid, s$iid),
    sprintf("/cnx-data/tile/%s/%s/%s/", s$fingerprint, s$sid, s$iid),
    sprintf("/cnx-data/tile/%s/../%s", s$fingerprint, s$iid),
    sprintf("/cnx-data/tile/%s/%s/..", s$fingerprint, s$sid),
    sprintf("/cnx-data/tile/%s/%s/%%2e%%2e", s$fingerprint, s$sid),
    sprintf("/cnx-data/tile/%s/%s/a\\b", s$fingerprint, s$sid),
    sprintf("/cnx-data/tile/../../manifest.json"),
    "/cnx-data/tile/x/y/z"
  )
  for (p in paths) {
    expect_identical(vt_get(s, "l=0&x=0&y=0", path = p)$status, 400L, info = p)
  }
  expect_identical(vt_get(s, "l=0&x=0&y=0", method = "POST")$status, 405L)
  # the answer to an error is a line of text and is not cached
  r <- vt_get(s, "l=0")
  expect_match(r$content_type, "^text/plain")
  expect_identical(r$headers[["Cache-Control"]], "no-store")
  # an address that is not a tile is not the route's
  expect_null(s$tiles$route(list(
    PATH_INFO = "/cnx-data/x",
    QUERY_STRING = "",
    REQUEST_METHOD = "GET"
  )))
  expect_null(s$tiles$route(list(
    PATH_INFO = "/",
    QUERY_STRING = "",
    REQUEST_METHOD = "GET"
  )))
})

test_that("what the manifest does not list, or lies outside the picture, is 404", {
  file <- vt_tiff()
  s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
  local <- open_tiff(file)
  expect_identical(vt_get(s, "l=0&x=0&y=0", iid = "999")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0", sid = "999")$status, 404L)
  other <- paste0(CNX_FINGERPRINT_PREFIX, strrep("0", 32L))
  expect_identical(vt_get(s, "l=0&x=0&y=0", fingerprint = other)$status, 404L)
  expect_identical(
    vt_get(s, "l=0&x=0&y=0", prefix = paste0("cnx-", strrep("c", 32L)))$status,
    404L
  )
  # not in the form of a prefix: not the route's
  expect_null(vt_get(s, "l=0&x=0&y=0", prefix = "cnx-data2"))
  expect_identical(vt_get(s, "l=9&x=0&y=0")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=9&y=0")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=9")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0&c=3")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0&c=0,7")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0&z=1")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0&t=1")$status, 404L)
  # the last tile of the last level is there
  last <- length(local$levels) - 1L
  expect_identical(vt_get(s, sprintf("l=%d&x=0&y=0", last))$status, 200L)
})

test_that("a prefix answers only while it is allowed, and only for its data sets", {
  file <- vt_tiff()
  s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
  prefix <- paste0("cnx-", strrep("a", 32L))
  s$tiles$allow(prefix, s$fingerprint)
  expect_identical(vt_get(s, "l=0&x=0&y=0", prefix = prefix)$status, 200L)
  s$tiles$forget(prefix)
  expect_identical(vt_get(s, "l=0&x=0&y=0", prefix = prefix)$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 200L)
})

test_that("a login makes the answers private", {
  file <- vt_tiff()
  path <- vt_dataset(list(list(file = file, label = "p")))
  ds <- cnx_open_dataset(path)
  config <- list(
    login = list(credentials = "x", passphrase_env = "y"),
    initial_dataset = "d01",
    datasets = list(list(
      id = "d01",
      name = "t",
      dir = ds$path,
      fingerprint = ds$fingerprint
    ))
  )
  tiles <- vapp_tile_service(config, vapp_registry(config))
  prefix <- paste0("cnx-", strrep("b", 32L))
  tiles$allow(prefix, ds$fingerprint)
  section <- ds$manifest$spatial$sections[[1L]]
  r <- tiles$route(list(
    PATH_INFO = sprintf(
      "/%s/tile/%s/%s/%s",
      prefix,
      ds$fingerprint,
      section$id,
      section$images[[1L]]$id
    ),
    QUERY_STRING = "?l=0&x=0&y=0",
    REQUEST_METHOD = "GET"
  ))
  expect_identical(r$status, 200L)
  expect_identical(
    r$headers[["Cache-Control"]],
    "private, max-age=31536000, immutable"
  )
})

test_that("a file of the data set that changed is 409, one that is gone is 404", {
  file <- vt_tiff()
  s <- vt_service(vt_dataset(list(list(file = file, label = "p"))))
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 200L)
  copy <- s$dataset$resource_path(
    s$dataset$manifest$spatial$sections[[1L]]$images[[1L]]$source$res
  )
  size <- file.size(copy)
  cat("x", file = copy, append = TRUE)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 409L)
  expect_match(vt_get(s, "l=0&x=0&y=0")$content, "was changed")
  unlink(copy)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 404L)
})

test_that("a picture linked by its path is read under linked_image_dirs only", {
  file <- vt_tiff()
  path <- vt_dataset(list(list(file = file, label = "p", link = TRUE)))
  # not told: 403
  s <- vt_service(path)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 403L)
  # another folder: 403
  other <- withr::local_tempdir()
  s <- vt_service(path, linked_image_dirs = other)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 403L)
  # a folder that merely starts with the same letters: 403
  s <- vt_service(path, linked_image_dirs = paste0(dirname(file), "x"))
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 403L)
  # its own folder: the tile
  s <- vt_service(path, linked_image_dirs = dirname(file))
  local <- open_tiff(file)
  chunks <- vt_chunks(vt_ok(vt_get(s, "l=0&x=1&y=1"))$content)
  expect_identical(chunks[[1L]], tile_bytes(local, 1L, 1L, 1L, 1L))
  # the file changed: 409, gone: 404
  cat("x", file = file, append = TRUE)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 409L)
  s <- vt_service(path, linked_image_dirs = dirname(file))
  local$close()
  unlink(file)
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 404L)
})

test_that("an OME-Zarr store is decoded in R and sent as raw samples", {
  store <- file.path(withr::local_tempdir(), "store.zarr")
  data <- array(
    as.integer((seq_len(2 * 24 * 40) * 37) %% 3000),
    c(2L, 24L, 40L)
  )
  write_test_zarr(store, data, version = 2L, codec = "zstd", levels = 2L)
  s <- vt_service(vt_dataset(list(list(file = store, label = "z"))))
  img <- s$dataset$manifest$spatial$sections[[1L]]$images[[1L]]
  zarr <- img_zarr_open(file.path(
    s$dataset$path,
    img$source$res$path
  ))
  withr::defer(zarr$close())
  r <- vt_ok(vt_get(s, "l=0&x=0&y=0&c=0,1"))
  chunks <- vt_chunks(r$content)
  expect_length(chunks, 2L)
  expect_identical(chunks[[1L]], img_zarr_read_tile(zarr, 1L, 1L, 0L, 0L))
  expect_identical(chunks[[2L]], img_zarr_read_tile(zarr, 2L, 1L, 0L, 0L))
  expect_identical(vt_get(s, "l=0&x=5&y=0")$status, 404L)
})

# A picture on the web: the data set made from a server's address, and the
# route that reads it.
vt_remote <- function(envir = parent.frame(), ...) {
  x <- remote_fixture(envir = envir, ...)
  srv <- img_test_server(x$dir, envir = envir)
  img_remote_forget()
  withr::local_options(
    cerebro.remote_image_hosts = "127.0.0.1",
    .local_envir = envir
  )
  url <- paste0(srv$base, "/a.ome.tif")
  path <- vt_dataset(list(list(url = url, label = "web")), envir = envir)
  list(path = path, srv = srv, url = url, file = x$file, dir = x$dir)
}

test_that("a picture on the web is written as its address, read through byte ranges only", {
  r <- vt_remote()
  pic <- cnx_read_json(file.path(r$path, "manifest.json"))$spatial$sections[[
    1L
  ]]$images[[1L]]
  expect_identical(pic$source$url, r$url)
  expect_null(pic$source$res)
  expect_null(pic$index)
  expect_identical(pic$source$format, "ome-tiff")
  expect_identical(
    vapply(pic$channels, `[[`, "", "name"),
    c("DAPI", "CD3", "CD8")
  )
  expect_true(validateCerebro(r$path)$ok)
  # no request fetched the whole file
  seen <- r$srv$log()
  expect_true(all(grepl("^(HEAD|GET) /a.ome.tif (-|bytes=)", seen)))
  expect_false(any(grepl("^GET /a.ome.tif -", seen)))
  expect_false(file.exists(file.path(r$path, "spatial", "001", "001", "src")))
})

test_that("a picture on the web needs a host the writer may read, and an address without a password", {
  x <- remote_fixture()
  srv <- img_test_server(x$dir)
  url <- paste0(srv$base, "/a.ome.tif")
  expect_error(
    vt_dataset(list(list(url = url, label = "web"))),
    "remote_image_hosts",
    class = "image_host"
  )
  withr::local_options(cerebro.remote_image_hosts = "images.example.org")
  expect_error(
    vt_dataset(list(list(url = url, label = "web"))),
    class = "image_host"
  )
  expect_length(srv$log(), 0L)
  withr::local_options(cerebro.remote_image_hosts = "127.0.0.1")
  expect_error(
    vt_dataset(list(list(
      url = sub("http://", "http://ann:pw@", url, fixed = TRUE),
      label = "web"
    ))),
    "user name or password"
  )
  withr::local_options(cerebro.remote_image_hosts = "https://127.0.0.1")
  expect_error(
    vt_dataset(list(list(url = url, label = "web"))),
    "host names"
  )
})

test_that("the route answers a remote tile with the stored bytes, 403 for a host that is not listed", {
  withr::local_options(cerebro.viewer_tile_workers = 0L)
  r <- vt_remote()
  local <- open_tiff(r$file)
  s <- vt_service(r$path, remote_image_hosts = "127.0.0.1")
  before <- length(r$srv$log())
  got <- vt_ok(vt_get(s, "l=0&x=1&y=0&c=0,2"))
  chunks <- vt_chunks(got$content)
  expect_identical(chunks[[1L]], tile_bytes(local, 1L, 1L, 1L, 0L))
  expect_identical(chunks[[2L]], tile_bytes(local, 3L, 1L, 1L, 0L))
  expect_identical(
    got$headers[["Cache-Control"]],
    "public, max-age=31536000, immutable"
  )
  expect_identical(vt_get(s, "l=0&x=9&y=0")$status, 404L)
  expect_identical(vt_get(s, "l=0&x=0&y=0&c=5")$status, 404L)
  # no host listed, or another one: 403 and no request
  for (hosts in list(NULL, "images.example.org")) {
    s2 <- vt_service(r$path, remote_image_hosts = hosts)
    n <- length(r$srv$log())
    expect_identical(vt_get(s2, "l=0&x=0&y=0")$status, 403L)
    expect_length(r$srv$log(), n)
  }
})

test_that("a remote picture that changed is 409, one that cannot be reached is 502", {
  withr::local_options(cerebro.viewer_tile_workers = 0L)
  r <- vt_remote()
  s <- vt_service(r$path, remote_image_hosts = "127.0.0.1")
  expect_identical(vt_get(s, "l=0&x=0&y=0")$status, 200L)
  cat("more", file = file.path(r$dir, "a.ome.tif"), append = TRUE)
  img_remote_forget()
  got <- vt_get(s, "l=0&x=1&y=0")
  expect_identical(got$status, 409L)
  expect_match(got$content, "was changed")
  r$srv$stop()
  img_remote_forget()
  got <- vt_get(s, "l=0&x=1&y=1")
  expect_identical(got$status, 502L)
  # a picture that was never read: the same
  s2 <- vt_service(r$path, remote_image_hosts = "127.0.0.1")
  expect_identical(vt_get(s2, "l=0&x=0&y=0")$status, 502L)
})

test_that("a remote picture is read in worker processes, and this process stays free while they do", {
  skip_if_not_installed("mirai")
  root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  init <- eval(
    bquote(function() pkgload::load_all(.(root), quiet = TRUE)),
    globalenv()
  )
  withr::local_options(
    cerebro.viewer_tile_workers = 2L,
    cerebro.viewer_task_init = init
  )
  withr::defer(vapp_tile_stop())
  r <- vt_remote()
  local <- open_tiff(r$file)
  s <- vt_service(r$path, remote_image_hosts = "127.0.0.1")
  # the app starts the workers when it starts
  expect_true(s$tiles$prepare())
  req <- list(
    PATH_INFO = sprintf("/cnx-data/tile/%s/%s/%s", s$fingerprint, s$sid, s$iid),
    QUERY_STRING = "?l=0&x=1&y=0&c=0,1,2",
    REQUEST_METHOD = "GET"
  )
  asked <- system.time(p <- s$tiles$route(req))[["elapsed"]]
  expect_true(promises::is.promise(p))
  # asking does not wait for a worker
  expect_lt(asked, 1)
  got <- vt_wait(p, 120)
  expect_identical(got$status, 200L)
  chunks <- vt_chunks(got$content)
  expect_length(chunks, 3L)
  expect_identical(chunks[[2L]], tile_bytes(local, 2L, 1L, 1L, 0L))
  # the second tile comes from workers that know the picture
  again <- vt_wait(s$tiles$route(modifyList(
    req,
    list(QUERY_STRING = "?l=1&x=0&y=0&c=1")
  )))
  expect_identical(again$status, 200L)
  expect_identical(
    vt_chunks(again$content)[[1L]],
    tile_bytes(local, 2L, 2L, 0L, 0L)
  )
  # a refusal comes back with its status, not as a crash of the worker
  expect_identical(
    vt_wait(s$tiles$route(modifyList(
      req,
      list(QUERY_STRING = "?l=0&x=9&y=0")
    )))$status,
    404L
  )
})

test_that("the running app answers tiles over HTTP, 400 for a bad request, and nothing else is changed", {
  skip_on_cran()
  file <- vt_tiff()
  path <- vt_dataset(list(list(file = file, label = "p")))
  ds <- cnx_open_dataset(path)
  app <- vapp_test_app_dir(edit = function(config) {
    config$datasets <- list(list(
      id = "d01",
      name = "t",
      path = ds$path,
      fingerprint = ds$fingerprint
    ))
    config
  })
  srv <- vapp_test_serve(app, env = c(CNX_TILE_WORKERS = "0"))
  section <- ds$manifest$spatial$sections[[1L]]
  base <- sprintf(
    "%s/cnx-data/tile/%s/%s/%s",
    srv$base,
    ds$fingerprint,
    section$id,
    section$images[[1L]]$id
  )
  get <- function(query) {
    curl::curl_fetch_memory(
      paste0(base, query),
      handle = curl::new_handle(timeout = 20)
    )
  }
  local <- open_tiff(file)
  res <- get("?l=0&x=1&y=0&c=0,2")
  expect_identical(res$status_code, 200L)
  headers <- curl::parse_headers_list(res$headers)
  expect_identical(
    headers[["cache-control"]],
    "public, max-age=31536000, immutable"
  )
  chunks <- vt_chunks(res$content)
  expect_identical(chunks[[1L]], tile_bytes(local, 1L, 1L, 1L, 0L))
  expect_identical(chunks[[2L]], tile_bytes(local, 3L, 1L, 1L, 0L))
  expect_identical(get("?l=0&x=0")$status_code, 400L)
  expect_identical(get("?l=9&x=0&y=0")$status_code, 404L)
  # the page and the data are served as before
  expect_identical(vapp_test_get(srv$base)$status, 200L)
  expect_identical(
    vapp_test_get(sprintf(
      "%s/cnx-data/%s/manifest.json",
      srv$base,
      ds$fingerprint
    ))$status,
    200L
  )
})

test_that("the running app answers a remote tile as a promise, from its workers, and the host list comes from config.json", {
  skip_on_cran()
  skip_if_not_installed("mirai")
  r <- vt_remote()
  ds <- cnx_open_dataset(r$path)
  make <- function(hosts, envir = parent.frame()) {
    vapp_test_app_dir(envir = envir, edit = function(config) {
      config$datasets <- list(list(
        id = "d01",
        name = "t",
        path = ds$path,
        fingerprint = ds$fingerprint
      ))
      config$remote_image_hosts <- hosts
      config
    })
  }
  section <- ds$manifest$spatial$sections[[1L]]
  address <- function(srv, query) {
    sprintf(
      "%s/cnx-data/tile/%s/%s/%s%s",
      srv$base,
      ds$fingerprint,
      section$id,
      section$images[[1L]]$id,
      query
    )
  }
  fetch <- function(url) {
    curl::curl_fetch_memory(url, handle = curl::new_handle(timeout = 60))
  }
  local <- open_tiff(r$file)
  srv <- vapp_test_serve(
    make(list("127.0.0.1")),
    env = c(CNX_TILE_WORKERS = "2")
  )
  res <- fetch(address(srv, "?l=0&x=1&y=0&c=0,1"))
  expect_identical(res$status_code, 200L, info = rawToChar(res$content))
  chunks <- vt_chunks(res$content)
  expect_identical(chunks[[1L]], tile_bytes(local, 1L, 1L, 1L, 0L))
  expect_identical(chunks[[2L]], tile_bytes(local, 2L, 1L, 1L, 0L))
  expect_identical(fetch(address(srv, "?l=0&x=9&y=0"))$status_code, 404L)
  # an app that was not told the host refuses
  closed <- vapp_test_serve(make(NULL), env = c(CNX_TILE_WORKERS = "2"))
  expect_identical(fetch(address(closed, "?l=0&x=1&y=0"))$status_code, 403L)
  # config.json with something that is not a host name is refused at start
  bad <- make(list("https://127.0.0.1"))
  expect_error(
    vapp_read_config(file.path(bad, "config.json")),
    "host names",
    class = "vapp_bad_config"
  )
})

test_that("with a login the tiles answer under the session's prefix until the session ends", {
  file <- vt_tiff()
  path <- vt_dataset(list(list(file = file, label = "p")))
  ds <- cnx_open_dataset(path)
  config <- list(
    login = list(credentials = "x", passphrase_env = "y"),
    initial_dataset = "d01",
    datasets = list(list(
      id = "d01",
      name = "t",
      dir = ds$path,
      fingerprint = ds$fingerprint
    ))
  )
  registry <- vapp_registry(config)
  tiles <- vapp_tile_service(config, registry)
  service <- vapp_data_service(config, registry, tiles = tiles)
  server <- list(
    setStaticPath = function(...) invisible(NULL),
    removeStaticPath = function(...) invisible(NULL)
  )
  shiny::shinyOptions(server = server)
  ended <- list()
  session <- list(
    sendCustomMessage = function(...) invisible(NULL),
    onSessionEnded = function(f) {
      ended[[length(ended) + 1L]] <<- f
      invisible(NULL)
    }
  )
  prefix <- service$start_session(session)
  expect_match(prefix, "^cnx-[0-9a-f]{32}$")
  section <- ds$manifest$spatial$sections[[1L]]
  ask <- function(prefix) {
    tiles$route(list(
      PATH_INFO = sprintf(
        "/%s/tile/%s/%s/%s",
        prefix,
        ds$fingerprint,
        section$id,
        section$images[[1L]]$id
      ),
      QUERY_STRING = "?l=0&x=0&y=0",
      REQUEST_METHOD = "GET"
    ))$status
  }
  expect_identical(ask(prefix), 200L)
  # a prefix nobody was given does not answer, the shared one is not there
  expect_identical(ask(paste0("cnx-", strrep("d", 32L))), 404L)
  expect_identical(ask("cnx-data"), 404L)
  for (f in ended) {
    f()
  }
  expect_identical(ask(prefix), 404L)
})

test_that("remote_image_hosts and linked_image_dirs are read from config.json, empty by default", {
  dir <- vapp_test_app_dir()
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  expect_identical(config$remote_image_hosts, character())
  expect_identical(config$linked_image_dirs, character())
  dir <- vapp_test_app_dir(edit = function(config) {
    config$remote_image_hosts <- list("Images.Example.org", "10.1.2.3")
    config$linked_image_dirs <- list("pictures", "/data/shared")
    config
  })
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  expect_identical(
    config$remote_image_hosts,
    c("images.example.org", "10.1.2.3")
  )
  expect_identical(
    config$linked_image_dirs,
    normalizePath(
      c(file.path(dir, "pictures"), "/data/shared"),
      winslash = "/",
      mustWork = FALSE
    )
  )
  dir <- vapp_test_app_dir(edit = function(config) {
    config$remote_image_hosts <- list("images.example.org/path")
    config
  })
  expect_error(
    vapp_read_config(file.path(dir, "config.json")),
    "host names such as",
    class = "vapp_bad_config"
  )
  # the way of starting by hand takes both, too
  loaded <- vapp_config_from_paths(
    vapp_test_sample(),
    remote_image_hosts = "a.example.org",
    linked_image_dirs = tempdir()
  )
  expect_identical(loaded$config$remote_image_hosts, "a.example.org")
})

test_that("the committed samples of the protocol are what the route answers, and decode as they say", {
  samples_dir <- testthat::test_path("..", "protocol-samples", "tile")
  samples <- jsonlite::read_json(file.path(samples_dir, "samples.json"))
  services <- list()
  for (image in c("tiles", "strips", "stack")) {
    path <- vt_dataset(list(list(
      file = file.path(samples_dir, paste0(image, ".ome.tif")),
      label = image
    )))
    services[[image]] <- vt_service(path)
  }
  expect_gte(length(samples$cases), 8L)
  for (case in samples$cases) {
    expected <- readBin(
      file.path(samples_dir, case$body),
      "raw",
      file.size(file.path(samples_dir, case$body))
    )
    got <- vt_ok(vt_get(services[[case$image]], case$query))
    expect_identical(got$content, expected, info = case$name)
    chunks <- vt_chunks(expected)
    expect_identical(
      as.integer(lengths(chunks)),
      as.integer(unlist(case$chunk_bytes)),
      info = case$name
    )
    for (i in seq_along(chunks)) {
      if (length(chunks[[i]]) == 0L) {
        expect_null(case$values[[i]])
        next
      }
      file <- withr::local_tempfile()
      writeBin(chunks[[i]], file)
      expect_identical(
        unname(tools::md5sum(file)),
        case$chunk_md5[[i]],
        info = case$name
      )
      expect_identical(
        as.integer(readBin(
          chunks[[i]],
          "integer",
          n = length(chunks[[i]]) %/% 2L,
          size = 2L,
          signed = FALSE,
          endian = "little"
        )),
        as.integer(unlist(case$values[[i]])),
        info = case$name
      )
    }
  }
})

# Preliminary measurement of VIV-11 (the formal one is VIV-25): a page request
# that R answers, in an app whose other client asks for tiles all the time. Off
# unless CNX_TILE_LATENCY is set; it writes its numbers to the file named there.
test_that("another client's page is not slowed while one client streams tiles (preliminary, CNX_TILE_LATENCY)", {
  report <- Sys.getenv("CNX_TILE_LATENCY", "")
  skip_if(!nzchar(report), "set CNX_TILE_LATENCY to a file name to measure")
  skip_if_not_installed("callr")
  skip_if_not_installed("mirai")
  root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  dir <- withr::local_tempdir()
  file <- file.path(dir, "a.ome.tif")
  write_test_tiff(
    file,
    tiff_test_planes(1024L, 1024L, 3L),
    levels = 4L,
    tile = 256L,
    names = c("A", "B", "C"),
    compression = "deflate"
  )
  web <- img_test_server(dir)
  withr::local_options(cerebro.remote_image_hosts = "127.0.0.1")
  lines <- character()
  for (mode in c("local", "remote")) {
    img <- if (mode == "local") {
      list(file = file, label = "p")
    } else {
      list(url = paste0(web$base, "/a.ome.tif"), label = "p")
    }
    path <- vt_dataset(list(img))
    ds <- cnx_open_dataset(path)
    app <- vapp_test_app_dir(edit = function(config) {
      config$datasets <- list(list(
        id = "d01",
        name = "t",
        path = ds$path,
        fingerprint = ds$fingerprint
      ))
      config$remote_image_hosts <- list("127.0.0.1")
      config
    })
    srv <- vapp_test_serve(app, env = c(CNX_TILE_WORKERS = "3"))
    section <- ds$manifest$spatial$sections[[1L]]
    urls <- unlist(lapply(0:3, function(x) {
      lapply(0:3, function(y) {
        sprintf(
          "%s/cnx-data/tile/%s/%s/%s?l=0&x=%d&y=%d&c=0,1,2",
          srv$base,
          ds$fingerprint,
          section$id,
          section$images[[1L]]$id,
          x,
          y
        )
      })
    }))
    page <- function(n) {
      vapply(
        seq_len(n),
        function(i) {
          system.time(curl::curl_fetch_memory(
            paste0(srv$base, "/"),
            handle = curl::new_handle(timeout = 30)
          ))[["elapsed"]]
        },
        0
      )
    }
    # the first tile starts what has to start; the page is asked once as well
    curl::curl_fetch_memory(urls[[1L]])
    invisible(page(5L))
    idle <- page(60L)
    streamer <- callr::r_bg(
      function(urls, seconds) {
        done <- 0L
        failed <- 0L
        stop_at <- Sys.time() + seconds
        pool <- curl::new_pool(total_con = 6L, host_con = 6L)
        repeat {
          if (Sys.time() > stop_at) {
            break
          }
          for (u in sample(urls, 6L, replace = TRUE)) {
            curl::multi_add(
              curl::new_handle(url = u, timeout = 60),
              done = function(res) {
                if (res$status_code == 200L) {
                  done <<- done + 1L
                } else {
                  failed <<- failed + 1L
                }
              },
              fail = function(e) failed <<- failed + 1L,
              pool = pool
            )
          }
          curl::multi_run(pool = pool)
        }
        c(done = done, failed = failed)
      },
      args = list(urls = urls, seconds = 40)
    )
    Sys.sleep(2)
    busy <- page(60L)
    stream <- streamer$wait(60000)
    counts <- tryCatch(streamer$get_result(), error = function(e) {
      c(done = NA, failed = NA)
    })
    q <- function(x) {
      sprintf(
        "median %.1f ms, p95 %.1f ms, max %.1f ms",
        1000 * stats::median(x),
        1000 * stats::quantile(x, 0.95),
        1000 * max(x)
      )
    }
    lines <- c(
      lines,
      sprintf(
        "%s: idle %s | while another client streams tiles %s | ratio of medians %.2f | tiles answered %s, failed %s",
        mode,
        q(idle),
        q(busy),
        stats::median(busy) / stats::median(idle),
        counts[["done"]],
        counts[["failed"]]
      )
    )
  }
  # the CPU time this process spends for a tile, asked in the same way as the
  # app's handler does (the waiting is not counted: the event loop sleeps)
  init <- eval(
    bquote(function() pkgload::load_all(.(root), quiet = TRUE)),
    globalenv()
  )
  withr::local_options(
    cerebro.viewer_tile_workers = 3L,
    cerebro.viewer_task_init = init
  )
  withr::defer(vapp_tile_stop())
  for (mode in c("local", "remote")) {
    img <- if (mode == "local") {
      list(file = file, label = "p")
    } else {
      list(url = paste0(web$base, "/a.ome.tif"), label = "p")
    }
    s <- vt_service(vt_dataset(list(img)), remote_image_hosts = "127.0.0.1")
    s$tiles$prepare()
    ask <- function(x, y) {
      vt_get(s, sprintf("l=0&x=%d&y=%d&c=0,1,2", x, y))
    }
    invisible(ask(0L, 0L))
    n <- 200L
    before <- proc.time()
    wall <- system.time(
      for (i in seq_len(n)) {
        stopifnot(identical(
          ask((i - 1L) %% 4L, ((i - 1L) %/% 4L) %% 4L)$status,
          200L
        ))
      }
    )[["elapsed"]]
    cpu <- proc.time() - before
    lines <- c(
      lines,
      sprintf(
        "%s, %d tiles of 3 channels one after the other in the app's process: %.1f ms of CPU a tile (user %.1f + system %.1f), %.1f ms of wall time a tile",
        mode,
        n,
        1000 * (cpu[["user.self"]] + cpu[["sys.self"]]) / n,
        1000 * cpu[["user.self"]] / n,
        1000 * cpu[["sys.self"]] / n,
        1000 * wall / n
      )
    )
  }
  writeLines(lines, report)
  expect_length(lines, 4L)
})

test_that("VIV-C-605 preread shares one description with the first remote tile", {
  withr::local_options(cerebro.viewer_tile_workers = 0L)
  r <- vt_remote()
  s <- vt_service(r$path, remote_image_hosts = "127.0.0.1")
  img_remote_forget()
  before <- length(r$srv$log())
  s$tiles$preread(s$fingerprint)
  s$tiles$preread(s$fingerprint)
  for (i in seq_len(10)) later::run_now(0.02)
  ready <- length(r$srv$log())
  expect_gt(ready, before)
  got <- vt_ok(vt_get(s, "l=0&x=1&y=0&c=0"))
  expect_identical(vt_chunks(got$content)[[1]], tile_bytes(open_tiff(r$file), 1L, 1L, 1L, 0L))
  # Only the requested strip of bytes is fetched when the view opens.
  expect_length(r$srv$log(), ready + 1L)
})
