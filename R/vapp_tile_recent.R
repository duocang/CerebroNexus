# A shared FIFO for compressed responses from immutable, single-file TIFFs.
# Called only after the service has checked the dataset, picture and ranges.
# Never retain linked files, remote responses or decompressed Zarr samples.
vapp_tile_recent <- function(limit = 16 * 1024^2, slots = 64L) {
  bodies <- new.env(parent = emptyenv())
  state <- new.env(parent = emptyenv())
  state$order <- character()
  state$used <- 0
  function(rest, rt, p) {
    key <- paste(rest, p$l, p$x, p$y, p$z, p$t, paste(p$c, collapse = ","), sep = "/")
    cached <- bodies[[key]]
    if (!is.null(cached)) {
      vapp_tile_check_file(rt, 1L)
      return(cached)
    }
    body <- vapp_tile_encode(vapp_tile_local_chunks(rt, p))
    n <- length(body)
    if (n > limit) {
      return(body)
    }
    while (length(state$order) >= slots || state$used + n > limit) {
      oldest <- state$order[[1L]]
      state$used <- state$used - length(bodies[[oldest]])
      rm(list = oldest, envir = bodies)
      state$order <- state$order[-1L]
    }
    assign(key, body, envir = bodies)
    state$used <- state$used + n
    state$order <- c(state$order, key)
    body
  }
}
