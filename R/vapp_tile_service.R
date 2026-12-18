# The tile route of the Viewer (spec 7.2 item 4, docs/rebuild/tile-service.md):
#
#   GET <prefix>/tile/<fingerprint>/<sid>/<iid>?l=&x=&y=&c=&z=&t=
#
# The tiles of a large microscope picture are the one thing that does not come
# from a static path: a static path cannot answer a byte range, and the bytes of
# one tile lie somewhere in the middle of a file. The route is a handler of the
# app (`app$httpHandler`), so it answers on the main thread for a moment; a
# picture on the web is read in worker processes and answered as a promise.
#
# The route knows only the sections and pictures the manifest lists, and takes
# no path from a request.

VAPP_TILE_MAX_CHANNELS <- 64L
VAPP_TILE_KEYS <- c("l", "x", "y", "c", "z", "t")

# An error that is an answer: `status` is the HTTP status.
vapp_tile_fail <- function(status, message) {
  rlang::abort(
    message,
    class = c("vapp_tile_status", "vapp_error"),
    status = status
  )
}

# The status an error of the picture readers stands for.
vapp_tile_status_of <- function(code) {
  switch(
    code,
    image_host = 403L,
    image_url = 403L,
    image_changed = 409L,
    image_missing = 404L,
    502L
  )
}

# The query of a request as numbers: `list(l, x, y, c, z, t)`; `c` is a vector.
# A missing `l`, `x` or `y`, something that is not a whole number, a key that is
# not one of these, a key given twice, more than VAPP_TILE_MAX_CHANNELS channels
# or one twice: 400.
vapp_tile_params <- function(query) {
  query <- sub("^\\?", "", query %||% "")
  pairs <- if (nzchar(query)) {
    strsplit(query, "&", fixed = TRUE)[[1L]]
  } else {
    character()
  }
  has_value <- grepl("=", pairs, fixed = TRUE)
  keys <- sub("=.*$", "", pairs)
  values <- ifelse(has_value, sub("^[^=]*=", "", pairs), "")
  if (anyDuplicated(keys) || any(!keys %in% VAPP_TILE_KEYS)) {
    vapp_tile_fail(
      400L,
      "the query may have l, x, y, c, z and t, each once"
    )
  }
  given <- stats::setNames(as.list(values), keys)
  number <- function(key, default = NULL) {
    value <- given[[key]]
    if (is.null(value)) {
      if (is.null(default)) {
        vapp_tile_fail(400L, sprintf("`%s` is missing", key))
      }
      return(default)
    }
    if (!grepl("^[0-9]{1,9}$", value)) {
      vapp_tile_fail(400L, sprintf("`%s` is not a whole number", key))
    }
    as.integer(value)
  }
  channels <- given[["c"]] %||% "0"
  if (!grepl("^[0-9]{1,9}(,[0-9]{1,9})*$", channels)) {
    vapp_tile_fail(400L, "`c` is not a list of channel numbers")
  }
  channels <- as.integer(strsplit(channels, ",", fixed = TRUE)[[1L]])
  if (length(channels) > VAPP_TILE_MAX_CHANNELS) {
    vapp_tile_fail(
      400L,
      sprintf("`c` names more than %d channels", VAPP_TILE_MAX_CHANNELS)
    )
  }
  if (anyDuplicated(channels)) {
    vapp_tile_fail(400L, "`c` names a channel twice")
  }
  list(
    l = number("l"),
    x = number("x"),
    y = number("y"),
    c = channels,
    z = number("z", 0L),
    t = number("t", 0L)
  )
}

# The body of an answer: the number of chunks, their byte counts, their bytes
# (little endian, docs/rebuild/tile-service.md section 2).
vapp_tile_encode <- function(chunks) {
  chunks <- unname(chunks)
  counts <- vapply(chunks, length, 0L)
  c(
    writeBin(length(chunks), raw(), size = 4L, endian = "little"),
    writeBin(counts, raw(), size = 4L, endian = "little"),
    do.call(c, c(list(raw()), chunks))
  )
}

# The chunks of one channel of a tile: `strips` of them, a strip that is not
# stored is `raw()`.
vapp_tile_pad <- function(tile, strips) {
  if (strips > 1L) {
    c(tile, rep(list(raw()), strips - length(tile)))
  } else {
    list(tile)
  }
}

# The numbers of the tile `p` that have to be inside the picture, else 404.
vapp_tile_check_range <- function(rt, p) {
  if (
    p$l >= rt$n_levels ||
      any(p$c >= rt$n_channels) ||
      p$z >= rt$size_z ||
      p$t >= rt$size_t
  ) {
    vapp_tile_fail(404L, "the picture has no such level, channel, z or t")
  }
  invisible(NULL)
}

# The directory of a plane at a level in the order of the tile index.
vapp_tile_directory <- function(rt, p, channel) {
  p$l + rt$n_levels * (channel + rt$n_channels * (p$z + rt$size_z * p$t))
}

# The service of an app: `allow(prefix, fingerprints)` and `forget(prefix)` say
# which prefixes answer and for which data sets (the data service calls them),
# `route(req)` is what the app's HTTP handler tries first, `preread(fingerprint)`
# starts reading what a picture on the web needs.
vapp_tile_service <- function(config, registry) {
  login <- !identical(config$login, FALSE)
  hosts <- img_check_hosts(config$remote_image_hosts)
  linked <- config$linked_image_dirs
  live <- new.env(parent = emptyenv())
  images <- new.env(parent = emptyenv())
  recent <- vapp_tile_recent()
  web <- vapp_tile_web_cache()
  cache_control <- paste0(
    if (login) "private" else "public",
    ", max-age=31536000, immutable"
  )

  allow <- function(prefix, fingerprints) {
    live[[prefix]] <- base::union(live[[prefix]], fingerprints)
    invisible(NULL)
  }
  forget <- function(prefix) {
    if (exists(prefix, envir = live, inherits = FALSE)) {
      rm(list = prefix, envir = live)
    }
    invisible(NULL)
  }

  runtime <- function(fingerprint, sid, iid) {
    key <- paste(fingerprint, sid, iid, sep = "/")
    rt <- images[[key]]
    if (is.null(rt)) {
      ds <- registry$open_fingerprint(fingerprint)
      rt <- vapp_tile_runtime(ds, sid, iid, linked)
      images[[key]] <- rt
    }
    rt
  }

  # The body (raw), or a promise of it. Errors that are answers carry a status.
  serve <- function(prefix, rest, query) {
    allowed <- live[[prefix]]
    if (is.null(allowed)) {
      vapp_tile_fail(404L, "this address does not answer (any more)")
    }
    segments <- strsplit(rest, "/", fixed = TRUE)[[1L]]
    shape <- paste0("^", CNX_FINGERPRINT_PREFIX, "[0-9a-f]{32}$")
    if (
      grepl("/$", rest) ||
        length(segments) != 3L ||
        !grepl(shape, segments[[1L]]) ||
        !all(grepl("^[A-Za-z0-9_-]{1,64}$", segments[2:3]))
    ) {
      vapp_tile_fail(
        400L,
        "a tile is asked for as tile/<fingerprint>/<section>/<picture>"
      )
    }
    if (!segments[[1L]] %in% allowed) {
      vapp_tile_fail(404L, "no such data set")
    }
    # Only an exact, previously validated request can hit. Do not intern
    # arbitrarily long query strings as environment keys.
    key <- if (nchar(query %||% "", type = "bytes") <= 1024L) paste0(rest, "?", query)
    if (!is.null(key)) {
      cached <- web$lookup(key)
      if (!is.null(cached)) return(cached)
    }
    p <- vapp_tile_params(query)
    rt <- runtime(segments[[1L]], segments[[2L]], segments[[3L]])
    vapp_tile_check_range(rt, p)
    if (identical(rt$kind, "remote")) {
      result <- vapp_tile_remote_body(rt, p, hosts)
      if (!is.null(key) && identical(rt$manifest$source$format, "ome-tiff")) {
        web$save(key, result)
      } else {
        result
      }
    } else if (
      identical(rt$kind, "tiff") && !is.null(rt$root) && length(rt$paths) == 1L
    ) {
      recent(rest, rt, p)
    } else {
      vapp_tile_encode(vapp_tile_local_chunks(rt, p))
    }
  }

  text <- function(status, message) {
    shiny::httpResponse(
      status = status,
      content_type = "text/plain; charset=utf-8",
      content = paste0(message, "\n"),
      headers = list(
        `Cache-Control` = "no-store",
        `X-Content-Type-Options` = "nosniff"
      )
    )
  }
  answer_ok <- function(body) {
    shiny::httpResponse(
      status = 200L,
      content_type = "application/octet-stream",
      content = body,
      headers = list(
        `Cache-Control` = cache_control,
        `Content-Encoding` = "identity",
        `X-Content-Type-Options` = "nosniff"
      )
    )
  }
  answer_error <- function(e) {
    if (inherits(e, "vapp_tile_status")) {
      return(text(e$status, conditionMessage(e)))
    }
    if (inherits(e, "img_error")) {
      return(text(vapp_tile_status_of(class(e)[[1L]]), conditionMessage(e)))
    }
    text(500L, paste("the tile could not be made:", conditionMessage(e)))
  }

  route <- function(req) {
    path <- req$PATH_INFO %||% ""
    m <- regmatches(
      path,
      regexec("^/(cnx-data|cnx-[0-9a-f]{32})/tile/(.*)$", path)
    )[[1L]]
    if (length(m) == 0L) {
      return(NULL)
    }
    if (!identical(req$REQUEST_METHOD, "GET")) {
      return(text(405L, "tiles are read with GET"))
    }
    result <- tryCatch(
      serve(m[[2L]], m[[3L]], req$QUERY_STRING),
      error = identity
    )
    if (promises::is.promise(result)) {
      return(promises::then(
        result,
        onFulfilled = answer_ok,
        onRejected = answer_error
      ))
    }
    if (inherits(result, "error")) answer_error(result) else answer_ok(result)
  }

  # Starts reading what the pictures on the web of a data set need (the
  # directory chain), in the workers, so that the first tile does not wait for
  # it. Failures are left for the first tile to report.
  preread <- function(fingerprint) {
    tryCatch(
      {
        ds <- registry$open_fingerprint(fingerprint)
        for (section in ds$manifest[["spatial"]][["sections"]]) {
          for (img in section[["images"]]) {
            if (is.null(img[["source"]][["url"]])) {
              next
            }
            rt <- runtime(fingerprint, section[["id"]], img[["id"]])
            if (
              identical(rt$kind, "remote") && img_host_allowed(rt$url, hosts)
            ) {
              promises::catch(
                vapp_tile_remote_described(rt, hosts),
                function(e) NULL
              )
            }
          }
        }
      },
      error = function(e) NULL
    )
    invisible(NULL)
  }

  # Starts the workers when a data set of the app has a picture on the web and
  # the app may read from some host, so the first tile does not wait for them
  # (the app calls this when it starts).
  prepare <- function() {
    if (length(hosts) == 0L || vapp_tile_workers() < 1L) {
      return(invisible(FALSE))
    }
    remote <- vapply(
      registry$entries,
      function(d) {
        ds <- registry$open_fingerprint(d$fingerprint)
        any(vapply(
          ds$manifest[["spatial"]][["sections"]],
          function(section) {
            any(vapply(
              section[["images"]],
              function(img) !is.null(img[["source"]][["url"]]),
              NA
            ))
          },
          NA
        ))
      },
      NA
    )
    if (any(remote)) {
      vapp_tile_start_workers()
    }
    invisible(any(remote))
  }

  list(
    allow = allow,
    forget = forget,
    route = route,
    preread = preread,
    prepare = prepare,
    # for tests: the prefixes that answer
    live = function() ls(live)
  )
}

# Puts the tile route in front of the handler of `app`.
vapp_tile_attach <- function(app, tiles) {
  inner <- app$httpHandler
  app$httpHandler <- function(req) {
    answer <- tiles$route(req)
    if (!is.null(answer)) {
      return(answer)
    }
    if (is.function(inner)) inner(req) else NULL
  }
  app
}
