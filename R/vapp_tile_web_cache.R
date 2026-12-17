# Cache only successful remote TIFF responses. Access is checked by the
# service on every hit. Bound both retained bytes and the number of keys.
vapp_tile_web_cache <- function(limit = 16 * 1024^2, slots = 64L, ttl = 5, clock = Sys.time) {
  items <- new.env(parent = emptyenv())
  state <- new.env(parent = emptyenv())
  state$order <- character()
  state$used <- 0
  drop <- function(key) {
    state$used <- state$used - length(items[[key]]$body)
    state$order <- state$order[state$order != key]
    rm(list = key, envir = items)
  }
  lookup <- function(key) {
    entry <- items[[key]]
    if (is.null(entry)) return(NULL)
    if (as.numeric(clock()) < entry$until) return(entry$body)
    drop(key)
    NULL
  }
  save <- function(key, result) {
    promises::then(result, function(body) {
      n <- length(body)
      if (n > limit || !is.null(items[[key]])) return(body)
      while (length(state$order) >= slots || state$used + n > limit) {
        drop(state$order[[1L]])
      }
      items[[key]] <- list(body = body, until = as.numeric(clock()) + ttl)
      state$used <- state$used + n
      state$order <- c(state$order, key)
      body
    })
  }
  list(lookup = lookup, save = save)
}
