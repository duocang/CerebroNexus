check_web_store <- function(version, workers) {
  dir <- withr::local_tempdir()
  store <- file.path(dir, "store.zarr")
  data <- array(as.integer((seq_len(2 * 24 * 40) * 37) %% 3000), c(2L, 24L, 40L))
  write_test_zarr(store, data, version = version, codec = "zstd", levels = 2L)
  web <- img_test_server(dir)
  host <- "127.0.0.1"
  root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  init <- eval(bquote(function() pkgload::load_all(.(root), quiet = TRUE)), globalenv())
  withr::local_options(
    cerebro.remote_image_hosts = host,
    cerebro.viewer_tile_workers = workers,
    cerebro.viewer_task_init = init
  )
  withr::defer(vapp_tile_stop())
  path <- vt_dataset(list(list(url = paste0(web$base, "/store.zarr"), label = "web")))
  s <- vt_service(path, remote_image_hosts = host)
  ref <- img_zarr_open(store)
  withr::defer(ref$close())
  for (level in 0:1) {
    r <- vt_ok(vt_get(s, paste0("l=", level, "&x=0&y=0&c=1,0")))
    expect_identical(vt_chunks(r$content), lapply(2:1, function(channel) {
      img_zarr_read_tile(ref, channel, level + 1L, 0L, 0L)
    }))
  }
}

test_that("web Zarr v2 channels agree with local samples", {
  check_web_store(2L, 0L)
})

test_that("a worker serves web Zarr v3 channels in request order", {
  check_web_store(3L, 1L)
})
