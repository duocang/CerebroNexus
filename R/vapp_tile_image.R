# What the tile route holds of one picture (R/vapp_tile_service.R): where its
# bytes are, read from the manifest, and how a tile is made of them.

# The picture `iid` of the section `sid` of the data set `ds`, as the route
# reads it: `list(kind, levels, n_levels, n_channels, size_z, size_t, ...)`,
# `kind` being "tiff" (files of the data set or a linked file), "zarr" or
# "remote" (a picture on the web). Stops with an answer (404 for a picture the
# manifest does not list, 403 for a linked file outside `linked`).
vapp_tile_runtime <- function(ds, sid, iid, linked) {
  sections <- ds$manifest[["spatial"]][["sections"]]
  section <- Find(function(s) identical(s[["id"]], sid), sections)
  img <- if (!is.null(section)) {
    Find(function(i) identical(i[["id"]], iid), section[["images"]])
  }
  if (is.null(img) || !identical(img[["kind"]], "tiled")) {
    vapp_tile_fail(404L, "the data set has no such picture")
  }
  src <- img[["source"]]
  out <- list(
    levels = img[["levels"]],
    n_levels = length(img[["levels"]]),
    n_channels = length(img[["channels"]]),
    size_z = img[["size_z"]],
    size_t = img[["size_t"]],
    manifest = img
  )
  if (!is.null(src[["url"]])) {
    out$kind <- "remote"
    out$url <- src[["url"]]
    out$state <- new.env(parent = emptyenv())
    return(out)
  }
  if (!is.null(src[["link"]])) {
    path <- vapp_tile_linked_path(src[["link"]][["path"]], linked)
    out$paths <- path
    out$sizes <- src[["link"]][["bytes"]]
  } else {
    res <- src[["res"]]
    where <- ds$resource_path(res)
    if (identical(res[["dtype"]], "tree")) {
      members <- cnx_read_tree_index(ds$path, res)
      if (!is.data.frame(members)) {
        vapp_tile_fail(404L, "the file list of the picture is not readable")
      }
      out$paths <- file.path(where, members[["path"]])
      out$sizes <- members[["bytes"]]
      out$members <- members[["path"]]
    } else {
      out$paths <- where
      out$sizes <- res[["bytes"]]
    }
    out$root <- where
  }
  if (identical(src[["format"]], "ome-zarr")) {
    out$kind <- "zarr"
    out$zarr <- img_zarr_open(out$root)
    return(out)
  }
  out$kind <- "tiff"
  out$parts <- if (!is.null(img[["index"]])) {
    ds$read(img[["index"]])
  } else {
    # no index in the data set: read the directories once and keep them
    image <- img_tiff_open(out$paths[[1L]])
    on.exit(image$close(), add = TRUE)
    img_tiff_index_parts(image, out$members)
  }
  out
}

# A linked file is read only under the folders the app was told about (403
# otherwise); it has to be there (404).
vapp_tile_linked_path <- function(path, linked) {
  norm <- function(x) normalizePath(x, winslash = "/", mustWork = FALSE)
  folders <- sub("/+$", "", vapply(as.character(linked), norm, ""))
  target <- norm(path)
  inside <- length(folders) > 0L &&
    any(
      startsWith(tolower(target), paste0(tolower(folders), "/")) &
        !grepl("(^|/)\\.\\.(/|$)", target)
    )
  if (!inside) {
    vapp_tile_fail(
      403L,
      "this picture is linked by its path, and its folder is not one of the app's linked_image_dirs"
    )
  }
  if (!file.exists(target)) {
    vapp_tile_fail(404L, "the linked picture is not there any more")
  }
  target
}

# The file at position `at` (1-based) is still the file the data set was made
# with.
vapp_tile_check_file <- function(rt, at) {
  path <- rt$paths[[at]]
  if (!file.exists(path)) {
    vapp_tile_fail(404L, "a file of the picture is not there any more")
  }
  if (!identical(as.numeric(file.size(path)), as.numeric(rt$sizes[[at]]))) {
    vapp_tile_fail(
      409L,
      "a file of the picture has another size than the data set was made with; it was changed"
    )
  }
  invisible(NULL)
}

# The chunks of a tile of a picture in files: list of raw vectors, channel by
# channel, `strips` of each.
vapp_tile_local_chunks <- function(rt, p) {
  level <- rt$levels[[p$l + 1L]]
  strips <- level[["strips"]] %||% 1L
  chunks <- list()
  # a file is opened and checked once for the whole tile, whatever the number
  # of channels it holds
  handles <- list()
  on.exit(
    for (h in handles) {
      h$close()
    },
    add = TRUE
  )
  for (channel in p$c) {
    if (identical(rt$kind, "zarr")) {
      tile <- img_zarr_read_tile(
        rt$zarr,
        channel + 1L,
        p$l + 1L,
        p$x,
        p$y,
        p$z,
        p$t
      )
      if (is.null(tile)) {
        vapp_tile_fail(404L, "the tile is outside the level")
      }
      chunks <- c(chunks, list(tile))
      next
    }
    d <- vapp_tile_directory(rt, p, channel)
    ranges <- img_tiff_tile_ranges(rt$parts, d, level, p$x, p$y)
    if (is.null(ranges)) {
      vapp_tile_fail(404L, "the tile is outside the level")
    }
    key <- as.character(ranges$file)
    if (is.null(handles[[key]])) {
      vapp_tile_check_file(rt, ranges$file + 1L)
      handles[[key]] <- img_file_open(rt$paths[[ranges$file + 1L]])
    }
    h <- handles[[key]]
    pieces <- lapply(seq_along(ranges$counts), function(i) {
      if (ranges$counts[[i]] <= 0) {
        raw()
      } else {
        h$read(ranges$offsets[[i]], ranges$counts[[i]])
      }
    })
    tile <- img_tiff_tile_from_pieces(ranges, level, pieces)
    chunks <- c(chunks, vapp_tile_pad(tile, strips))
  }
  chunks
}

# ---- pictures on the web ----------------------------------------------------

VAPP_TILE_PROFILE <- "cnx-viewer-tiles"
vapp_tile_state <- new.env(parent = emptyenv())
vapp_tile_state$running <- FALSE

# The workers that read the web: `options(cerebro.viewer_tile_workers = n)`; 3
# by default (decision 27), 0 reads in this process (tests, no mirai).
vapp_tile_workers <- function() {
  as.integer(getOption("cerebro.viewer_tile_workers", 3L))
}

vapp_tile_start_workers <- function() {
  if (isTRUE(vapp_tile_state$running)) {
    return(invisible(NULL))
  }
  mirai::daemons(
    vapp_tile_workers(),
    dispatcher = TRUE,
    .compute = VAPP_TILE_PROFILE
  )
  mirai::everywhere(
    {
      .libPaths(paths)
      init()
      NULL
    },
    paths = .libPaths(),
    init = vapp_task_init(),
    .compute = VAPP_TILE_PROFILE
  )
  vapp_tile_state$running <- TRUE
  invisible(NULL)
}

# Stops the workers (the app does so when it ends).
vapp_tile_stop <- function() {
  if (isTRUE(vapp_tile_state$running)) {
    mirai::daemons(0, .compute = VAPP_TILE_PROFILE)
    vapp_tile_state$running <- FALSE
  }
  invisible(NULL)
}

# Runs the function `name` of the package in a worker and returns a promise of
# its value; an error of the function (with its class) rejects the promise as
# an answer.
vapp_tile_job <- function(name, args) {
  run <- if (vapp_tile_workers() < 1L) {
    promises::promise_resolve(img_remote_job(name, args))
  } else {
    vapp_tile_start_workers()
    promises::as.promise(mirai::mirai(
      get("img_remote_job", envir = asNamespace("CerebroNexus"))(name, args),
      name = name,
      args = args,
      .compute = VAPP_TILE_PROFILE
    ))
  }
  promises::then(run, function(result) {
    if (!isTRUE(result$ok)) {
      vapp_tile_fail(vapp_tile_status_of(result$code), result$message)
    }
    result$value
  })
}

# What the web page of the picture says, checked against the manifest: the
# picture on the web is not the one the data set was made from when these
# differ.
vapp_tile_remote_check <- function(rt, described) {
  img <- rt$manifest
  same <- identical(as.numeric(described$width), as.numeric(img[["width"]])) &&
    identical(as.numeric(described$height), as.numeric(img[["height"]])) &&
    identical(described$n_levels, rt$n_levels) &&
    identical(described$n_channels, rt$n_channels)
  if (!same) {
    vapp_tile_fail(
      409L,
      "the picture on the web is not the one the data set was made from (its size, levels or channels differ)"
    )
  }
  described
}

# A promise of the description of the picture on the web (`img_remote_describe`),
# read once, in a worker.
vapp_tile_remote_described <- function(rt, hosts) {
  state <- rt$state
  if (!is.null(state$described)) {
    return(promises::promise_resolve(state$described))
  }
  if (is.null(state$pending)) {
    state$pending <- promises::then(
      vapp_tile_job("img_remote_describe", list(url = rt$url, hosts = hosts)),
      onFulfilled = function(described) {
        state$pending <- NULL
        state$described <- vapp_tile_remote_check(rt, described)
        state$described
      },
      onRejected = function(e) {
        state$pending <- NULL
        stop(e)
      }
    )
  }
  state$pending
}

# A promise of the body of a tile of a picture on the web: its byte ranges come
# from the description, the bytes from the workers, one job for each channel.
vapp_tile_remote_body <- function(rt, p, hosts) {
  if (!img_host_allowed(rt$url, hosts)) {
    vapp_tile_fail(
      403L,
      "the host of this picture is not one of the app's remote_image_hosts"
    )
  }
  level <- rt$levels[[p$l + 1L]]
  strips <- level[["strips"]] %||% 1L
  promises::then(vapp_tile_remote_described(rt, hosts), function(described) {
    if (!is.null(described$store)) {
      return(vapp_tile_job("img_zarr_response", list(image = described$store, p = p)))
    }
    all_ranges <- lapply(p$c, function(channel) {
      d <- vapp_tile_directory(rt, p, channel)
      ranges <- img_tiff_tile_ranges(described$parts, d, level, p$x, p$y)
      if (is.null(ranges)) {
        vapp_tile_fail(404L, "the tile is outside the level")
      }
      ranges
    })
    # one job for each file, whatever the number of channels it holds: a job
    # costs this process more than a range does
    files <- vapply(all_ranges, function(r) r$file, 0)
    jobs <- lapply(unique(files), function(file) {
      mine <- which(files == file)
      offsets <- unlist(lapply(all_ranges[mine], function(r) r$offsets))
      counts <- unlist(lapply(all_ranges[mine], function(r) r$counts))
      at <- file + 1L
      promises::then(
        vapp_tile_job(
          "img_remote_fetch_tile",
          list(
            url = described$files[[at]],
            hosts = hosts,
            size = described$sizes[[at]],
            offsets = offsets,
            counts = counts
          )
        ),
        function(pieces) {
          # back to the channels of this file
          ends <- cumsum(vapply(
            all_ranges[mine],
            function(r) length(r$counts),
            0L
          ))
          starts <- c(0L, utils::head(ends, -1L))
          mapply(
            function(m, from, to) {
              vapp_tile_pad(
                img_tiff_tile_from_pieces(
                  all_ranges[[m]],
                  level,
                  pieces[seq(from + 1L, to)]
                ),
                strips
              )
            },
            mine,
            starts,
            ends,
            SIMPLIFY = FALSE
          )
        }
      )
    })
    # A single file already supplies the requested channels in order. Avoid
    # a second round through the event loop to collect just one result.
    if (length(jobs) == 1L) {
      return(promises::then(jobs[[1L]], function(channels) {
        vapp_tile_encode(unlist(channels, recursive = FALSE))
      }))
    }
    promises::then(
      promises::promise_all(.list = jobs),
      function(per_file) {
        # the channels in the order they were asked for
        per_channel <- vector("list", length(all_ranges))
        for (k in seq_along(per_file)) {
          per_channel[which(files == unique(files)[[k]])] <- per_file[[k]]
        }
        vapp_tile_encode(unlist(per_channel, recursive = FALSE))
      }
    )
  })
}
