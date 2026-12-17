test_that("remote TIFF response reuse expires and respects memory and channel order", {
  now <- 0
  cache <- vapp_tile_web_cache(limit = 6, ttl = 5, clock = function() now)
  requests <- 0L
  get_tile <- function(channels, n = 4) {
    key <- paste(channels, collapse = ",")
    hit <- cache$lookup(key)
    if (!is.null(hit)) return(hit)
    requests <<- requests + 1L
    vt_wait(cache$save(key, promises::promise_resolve(rep(as.raw(requests), n))))
  }
  first <- get_tile(1:2)
  now <- 4
  expect_identical(get_tile(1:2), first)
  now <- 5
  expect_false(identical(get_tile(1:2), first))
  expect_identical(requests, 2L)
  expect_false(identical(get_tile(2:1), get_tile(1:2)))
  expect_identical(requests, 4L)
  expect_false(identical(get_tile(3, 7), get_tile(3, 7)))
  expect_identical(requests, 6L)
})
