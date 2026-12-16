# Picture files of the spatial sections: choosing one, looking at it, saying
# what it is (spec 6.6.8, 6.12.1; capability list `features/builder-input.md`
# BI-F21, BI-X03, BI-P13). The file stays where it is: nothing is copied into
# the run's folder, only what the file is (its size in pixels and in bytes, its
# kind, why it cannot be used) is kept, by the file's identity, so a file that
# is chosen twice is looked at once.
#
# Two looks, each where it belongs:
#   - the head, in this process: the first and the last bytes of the file
#     (`bapp_image_head()`): is it what its name says, its size in pixels, does
#     it end where a picture ends. A few small reads, whatever the size of the
#     file, so the page is never held up by a picture;
#   - the whole file, in a process of its own (`bapp_image_deep()`): the chunks
#     of a PNG, the end of a JPEG, and a full decode of a picture of up to 32
#     million pixels (a larger one is not decoded: that would hold R's memory
#     for a check). A TIFF is described by `img_tiff_info()` (VIV, not changed
#     here). The answer comes to the timer (`bapp_ws_pictures_tick()`).
# A picture that cannot be used is a blocking problem `BI-X03` with the reason
# in it; the file is still in the recipe (the user is told, not stopped).

# -- what is known of each picture, by the file's identity --------------------------------------

# The path of a picture in the recipe as a file system has it: a picture that
# was uploaded is under `sources/` of the run's folder.
bapp_picture_path <- function(ws, path) {
  if (startsWith(path, "sources/")) {
    file.path(bapp_ws_home(ws), path)
  } else {
    path
  }
}

# The whole key of a file: the path, and what the file system says it is.
bapp_picture_key <- function(path, identity) {
  paste(
    normalizePath(path, winslash = "/", mustWork = FALSE),
    identity$bytes,
    identity$mtime,
    identity$file_id %||% "",
    sep = "|"
  )
}

# What the workspace keeps of pictures.
bapp_pictures_init <- function(ws) {
  ws$pic_cache <- new.env(parent = emptyenv())
  ws$pic_clock <- 0L
  ws$pic_counts <- new.env(parent = emptyenv())
  ws$pic_counts$heads <- 0L
  ws$pic_counts$deeps <- 0L
  ws$picture_runner <- NULL
  ws$picture_target <- NULL
  ws$picture_uploads <- list()
  ws$actions <- c(
    ws$actions,
    list(
      pick_picture = bapp_action_pick_picture,
      set_picture = bapp_action_set_picture
    )
  )
  ws$pickers$image_file <- bapp_picked_picture
  ws$pickers$image_folder <- bapp_picked_picture
  invisible(ws)
}

bapp_pic_get <- function(ws, key) {
  if (exists(key, envir = ws$pic_cache, inherits = FALSE)) {
    get(key, envir = ws$pic_cache, inherits = FALSE)
  }
}

bapp_pic_put <- function(ws, key, entry) {
  ws$pic_clock <- ws$pic_clock + 1L
  entry$used <- ws$pic_clock
  assign(key, entry, envir = ws$pic_cache)
  invisible(entry)
}

# What a file is: its head, and the look at the whole of it when that has been
# asked for. A file looked at is not looked at again.
bapp_picture_entry <- function(ws, path, identity) {
  key <- bapp_picture_key(path, identity)
  entry <- bapp_pic_get(ws, key)
  if (is.null(entry)) {
    ws$pic_counts$heads <- ws$pic_counts$heads + 1L
    head <- bapp_image_head(path)
    entry <- list(key = key, path = path, head = head, state = "none")
    if (is.null(head$reason)) {
      entry$state <- "queued"
      entry$task <- list(
        path = path,
        format = head$format,
        width = head$width,
        height = head$height,
        entropy = head$entropy,
        decode_pixels = BAPP_PICTURE_DECODE_PIXELS
      )
    }
    bapp_pic_put(ws, key, entry)
    bapp_pictures_prune(ws)
    bapp_pictures_pump(ws)
    entry <- bapp_pic_get(ws, key)
  } else {
    bapp_pic_put(ws, key, entry)
  }
  entry
}

# Forget the pictures looked at longest ago when there are too many.
bapp_pictures_prune <- function(ws) {
  keys <- ls(ws$pic_cache, all.names = TRUE)
  if (length(keys) <= BAPP_PICTURE_CACHE_MAX) {
    return(invisible(NULL))
  }
  entries <- lapply(keys, function(k) bapp_pic_get(ws, k))
  used <- vapply(entries, function(e) e$used, 0L)
  idle <- vapply(entries, function(e) !e$state %in% c("queued", "running"), NA)
  drop <- keys[idle][order(used[idle])]
  drop <- utils::head(drop, length(keys) - BAPP_PICTURE_CACHE_MAX)
  rm(list = drop, envir = ws$pic_cache)
  invisible(NULL)
}

# The process that is given a picture to check: a TIFF is described by the
# package's reader (loaded first), a PNG or JPEG by the function of its own.
bapp_pictures_start <- function(ws, entry) {
  task <- entry$task
  ws$pic_counts$deeps <- ws$pic_counts$deeps + 1L
  if (!is.null(ws$picture_runner)) {
    entry$deep <- ws$picture_runner(task)
    entry$state <- "done"
    entry$task <- NULL
    return(bapp_pic_put(ws, entry$key, entry))
  }
  profile <- paste0(
    ws$jobs$profile %||% paste0("cerebro-builder-", Sys.getpid()),
    "-picture"
  )
  tiff <- identical(task$format, "tiff")
  init <- ws$queue_options$init %||% bapp_worker_init()
  if (is.null(init)) {
    init <- function() loadNamespace("CerebroNexus")
    environment(init) <- baseenv()
  }
  entry$job <- if (tiff) {
    mirai::mirai(
      {
        init()
        run(path)
      },
      init = init,
      run = bapp_image_tiff_caller(),
      path = task$path,
      .compute = profile
    )
  } else {
    mirai::mirai(
      run(path, format, width, height, entropy, decode_pixels),
      run = bapp_image_worker(),
      path = task$path,
      format = task$format,
      width = task$width,
      height = task$height,
      entropy = task$entropy %||% 0,
      decode_pixels = task$decode_pixels,
      .compute = profile
    )
  }
  entry$state <- "running"
  bapp_pic_put(ws, entry$key, entry)
}

# Start the checks that wait, as many as may run at the same time.
bapp_pictures_pump <- function(ws) {
  repeat {
    entries <- lapply(ls(ws$pic_cache, all.names = TRUE), function(k) {
      bapp_pic_get(ws, k)
    })
    state <- vapply(entries, function(e) e$state, "")
    if (
      sum(state == "running") >= BAPP_PICTURE_JOBS || !any(state == "queued")
    ) {
      return(invisible(NULL))
    }
    waiting <- entries[state == "queued"]
    first <- waiting[[which.min(vapply(waiting, function(e) e$used, 0L))]]
    bapp_pictures_start(ws, first)
  }
}

#' Take the answers of the checks that have finished
#'
#' Called by the timer (`bapp_ws_tick()`). Also starts the checks that wait for
#' a place, and lets go of uploaded pictures nothing refers to.
#' @return `TRUE` when what the page is told of the pictures changed.
#' @noRd
bapp_ws_pictures_tick <- function(ws) {
  changed <- FALSE
  for (key in ls(ws$pic_cache, all.names = TRUE)) {
    entry <- bapp_pic_get(ws, key)
    if (!identical(entry$state, "running") || mirai::unresolved(entry$job)) {
      next
    }
    answer <- entry$job$data
    entry$deep <- if (mirai::is_error_value(answer)) {
      list(
        reason = "unreadable",
        detail = paste(
          "the process that checks pictures ended:",
          as.character(answer)
        )
      )
    } else {
      answer
    }
    entry$job <- NULL
    entry$task <- NULL
    entry$state <- "done"
    assign(key, entry, envir = ws$pic_cache)
    changed <- TRUE
  }
  bapp_pictures_pump(ws)
  bapp_pictures_sweep(ws)
  changed
}

#' Stop the checks that run (the workspace is closed)
#' @noRd
bapp_pictures_stop <- function(ws) {
  for (key in ls(ws$pic_cache, all.names = TRUE)) {
    entry <- bapp_pic_get(ws, key)
    if (identical(entry$state, "running")) {
      tryCatch(mirai::stop_mirai(entry$job), error = function(e) NULL)
    }
  }
  invisible(NULL)
}

# A picture file looked at at once, in this process: for the callers that have
# no workspace (a script, the attached pictures of another panel).
bapp_picture_look <- function(path) {
  head <- bapp_image_head(path)
  if (!is.null(head$reason)) {
    return(list(head = head))
  }
  deep <- if (identical(head$format, "tiff")) {
    bapp_image_tiff_run(path)
  } else {
    bapp_image_deep(
      path,
      head$format,
      head$width,
      head$height,
      head$entropy %||% 0,
      BAPP_PICTURE_DECODE_PIXELS
    )
  }
  list(head = head, deep = deep)
}

#' What a picture file is
#'
#' `list(width, height, bytes, kind, error, reason)`: the size in pixels, the
#' size of the file, `rgb` (PNG, JPEG) or `tiled` (TIFF), and when the file
#' cannot be used the reason (`BAPP_PICTURE_REASONS`) and what it says in words
#' (`NULL`s for the others). With a workspace the answer is the cache's, by the
#' file's identity, and the look at the whole file is made in a process of its
#' own (a TIFF's width and height, and a fault only that look finds, come with
#' the answer); without one the look is made at once, here.
#' @noRd
bapp_image_facts <- function(path, ws = NULL) {
  out <- list(
    width = NULL,
    height = NULL,
    bytes = NULL,
    kind = NULL,
    error = NULL,
    reason = NULL
  )
  fail <- function(reason, detail) {
    out["error"] <- list(bapp_picture_text(path, reason, detail))
    out["reason"] <- list(reason)
    out
  }
  if (dir.exists(path) && !bapp_image_folder(path)) {
    return(fail("unsupported", "it is a folder, and a picture is one file"))
  }
  identity <- tryCatch(eng_identity(path), error = function(e) NULL)
  if (is.null(identity)) {
    return(fail("missing", "the file is not there"))
  }
  entry <- if (is.null(ws)) {
    bapp_picture_look(path)
  } else {
    bapp_picture_entry(ws, path, identity)
  }
  if (!is.null(entry$head$reason)) {
    return(fail(entry$head$reason, entry$head$detail))
  }
  if (!is.null(entry$deep$reason)) {
    return(fail(entry$deep$reason, entry$deep$detail))
  }
  info <- entry$deep$info
  out["width"] <- list(entry$head$width %||% info$width)
  out["height"] <- list(entry$head$height %||% info$height)
  out["bytes"] <- list(identity$bytes)
  out["kind"] <- list(unname(BAPP_PICTURE_KINDS[entry$head$format]))
  if (identical(out$kind, "tiled") && !is.null(info)) {
    out$microscopy <- list(
      picture = bapp_tile_key(bapp_picture_key(path, identity)),
      dtype = info$dtype,
      samples = info$samples,
      byte_order = info$byte_order,
      pyramid = cnx_tiled_levels(info),
      channels = unname(info$channels),
      size_z = info$size_z,
      size_t = info$size_t,
      levels = length(info$levels),
      physical_size = info$physical_size,
      rgb = info$rgb
    )
  }
  out
}

#' What the page is told of one picture of the recipe
#'
#' `list(section, label, width, height, bytes, kind, error, reason)`.
#' @param ref The recipe's `file`: `list(path, identity)`.
#' @noRd
bapp_picture_facts <- function(ws, section, label, ref) {
  c(
    list(section = section, label = label),
    bapp_image_facts(bapp_picture_path(ws, ref$path), ws)
  )
}

# The picture of a section the source brought: the first level of the picture
# in the staged manifest (`NULL` when the manifest has not got it).
bapp_picture_staged <- function(staged, section, label) {
  for (s in staged$manifest$spatial$sections) {
    if (!section %in% c(s$id, s$name)) {
      next
    }
    for (image in s$images) {
      if (!identical(image$label, label)) {
        next
      }
      level <- image$levels[[1L]]
      return(list(
        width = level$width %||% image$width,
        height = level$height %||% image$height,
        kind = image$kind
      ))
    }
  }
  NULL
}

#' The pictures of every data set, for `bld_state.datasets[].pictures`
#'
#' In the order of the recipe's `spatial.images`. The first time a file is seen
#' its head is read (a few small reads) and its check is started in a process of
#' its own; after that the answer is the cache's.
#' @return A list by data set id of lists of `bapp_picture_facts()`.
#' @noRd
bapp_ws_pictures <- function(ws) {
  held <- new.env(parent = emptyenv())
  out <- list()
  for (d in ws$recipe$datasets) {
    one <- list()
    for (img in d$spatial$images) {
      if (!is.null(img$file)) {
        facts <- bapp_picture_facts(
          ws,
          img$section,
          img$label,
          img$file
        )
        if (!is.null(facts$microscopy)) {
          if (is.null(held$staged)) held$staged <- bapp_ws_staged(ws)
          facts <- bapp_tile_place(facts, img, held$staged[[d$id]])
        }
        one[[length(one) + 1L]] <- facts
        next
      }
      if (is.null(held$staged)) {
        held$staged <- bapp_ws_staged(ws)
      }
      from <- bapp_picture_staged(held$staged[[d$id]], img$section, img$label)
      one[[length(one) + 1L]] <- list(
        section = img$section,
        label = img$label,
        width = from$width,
        height = from$height,
        bytes = NULL,
        kind = from$kind,
        error = NULL,
        reason = NULL
      )
    }
    out[[d$id]] <- one
  }
  out
}

#' What the problem list is told of the pictures: `staged[[id]]$pictures`
#' (`BI-P11` needs the size of each picture to place it)
#' @noRd
bapp_staged_with_pictures <- function(ws, staged) {
  pictures <- bapp_ws_pictures(ws)
  for (id in names(pictures)) {
    if (length(pictures[[id]])) {
      staged[[id]] <- c(staged[[id]], list(pictures = pictures[[id]]))
    }
  }
  staged
}

#' The pictures as the page sees them: the facts without the reason
#' @noRd
bapp_pictures_message <- function(pictures) {
  lapply(pictures, function(p) p[setdiff(names(p), "reason")])
}

#' The problems of the pictures: `BI-X03`, blocking, with the reason in it
#'
#' A data set that leaves the spatial content out of the build does not have
#' them.
#' @param issues The problems so far (`eng_issues()` and what the Builder
#'   adds), a data frame.
#' @noRd
bapp_picture_issues <- function(ws, issues) {
  rows <- list()
  pictures <- bapp_ws_pictures(ws)
  for (d in ws$recipe$datasets) {
    if ("spatial" %in% unlist(d$content$exclude)) {
      next
    }
    for (p in pictures[[d$id]]) {
      if (is.null(p$error)) {
        next
      }
      rows[[length(rows) + 1L]] <- eng_issue(
        "BI-X03",
        d$id,
        "spatial.images",
        sprintf(
          "Picture '%s' of section '%s': %s",
          p$label,
          p$section,
          p$error
        ),
        p$reason
      )
    }
  }
  if (!length(rows)) {
    return(issues)
  }
  rbind(issues, eng_issue_frame(rows))
}

# -- choosing a picture -----------------------------------------------------------------------

# One section and label, as text.
bapp_picture_text_of <- function(x, what) {
  if (!is.character(x) || length(x) != 1L || is.na(x) || !nzchar(trimws(x))) {
    bapp_refuse(sprintf("`%s` is a text that is not empty", what))
  }
  x
}

#' Put a picture file into the recipe
#'
#' A picture of the same section and label has its `file` replaced (its range,
#' alignment and region stay); a new one is added. The file is not read and not
#' copied: the recipe has its path and identity, and the page is told what it
#' is by `bapp_ws_pictures()`.
#' @param path A path from the system dialog or typed (`typed`: it must then be
#'   under a folder the Builder may read), or `sources/<name>` of an upload.
#' @return `list(ok, error)`.
#' @noRd
bapp_picture_set <- function(ws, dataset, section, label, path, typed = FALSE, folder = FALSE) {
  tryCatch(
    {
      ids <- vapply(ws$recipe$datasets, function(d) d$id, "")
      if (
        !is.character(dataset) || length(dataset) != 1L || !dataset %in% ids
      ) {
        bapp_refuse("there is no such data set")
      }
      section <- bapp_picture_text_of(section, "section")
      label <- bapp_picture_text_of(label, "label")
      if (
        !is.character(path) ||
          length(path) != 1L ||
          is.na(path) ||
          !nzchar(path)
      ) {
        bapp_refuse("a path is needed")
      }
      path <- trimws(path)
      upload <- grepl("^sources/[^/\\\\]+$", path) &&
        !is.null(ws$picture_uploads[[sub("^sources/", "", path)]])
      full <- if (upload) {
        bapp_picture_path(ws, path)
      } else {
        normalizePath(path.expand(path), winslash = "/", mustWork = FALSE)
      }
      if (typed && !upload) {
        roots <- bapp_read_roots(ws$recipe)
        if (!any(vapply(roots, function(r) bapp_path_under(full, r), NA))) {
          bapp_refuse(sprintf(
            "%s is outside the folders the Builder may read from (%s)",
            path,
            paste(roots, collapse = ", ")
          ))
        }
      }
      if (folder && (!dir.exists(full) || !bapp_image_folder(full))) {
        bapp_refuse("Choose a folder containing TIFF channels or an OME-Zarr image")
      }
      if (!folder && dir.exists(full)) {
        bapp_refuse(sprintf("%s is a folder: choose one picture file", path))
      }
      if (!file.exists(full)) {
        bapp_refuse(sprintf("%s is not there", path))
      }
      ref <- list(
        path = if (upload) path else full,
        identity = eng_identity(full)
      )
      images <- ws$recipe$datasets[[which(ids == dataset)]]$spatial$images
      at <- which(vapply(
        images,
        function(i) identical(i$section, section) && identical(i$label, label),
        NA
      ))
      if (length(at)) {
        images[[at[[1L]]]]$file <- ref
      } else {
        picture <- list(section = section, label = label, file = ref)
        # Match the original Builder only when adding a new RGB layer.
        # Replacing a file must preserve even an implicit alignment.
        if (bapp_image_format(full) %in% c("png", "jpeg")) {
          picture$align <- list(opacity = 0.8)
        }
        images[[length(images) + 1L]] <- picture
      }
      done <- bapp_ws_set(
        ws,
        c("datasets", dataset, "spatial", "images"),
        images
      )
      list(ok = done$ok, error = done$error)
    },
    bapp_refused = function(e) list(ok = FALSE, error = conditionMessage(e))
  )
}

#' `set_picture`: the picture of a section and label is this file
#' @noRd
bapp_action_set_picture <- function(ws, message, origin) {
  done <- bapp_picture_set(
    ws,
    message$dataset,
    message$section,
    message$label,
    message$path,
    typed = TRUE
  )
  list(ok = done$ok, error = done$error, scope = "all")
}

#' `pick_picture`: the system dialog chooses the file of a section and label
#' @noRd
bapp_action_pick_picture <- function(ws, message, origin) {
  checked <- tryCatch(
    {
      ids <- vapply(ws$recipe$datasets, function(d) d$id, "")
      if (
        !is.character(message$dataset) ||
          length(message$dataset) != 1L ||
          !message$dataset %in% ids
      ) {
        bapp_refuse("there is no such data set")
      }
      list(
        dataset = message$dataset,
        section = bapp_picture_text_of(message$section, "section"),
        label = bapp_picture_text_of(message$label, "label")
      )
    },
    bapp_refused = function(e) e
  )
  if (inherits(checked, "error")) {
    return(list(
      ok = FALSE,
      error = conditionMessage(checked),
      scope = "origin"
    ))
  }
  checked$folder <- isTRUE(message$folder)
  ws$picture_target <- checked
  kind <- if (checked$folder) "image_folder" else "image_file"
  done <- bapp_action_pick(ws, list(kind = kind), origin)
  if (!isTRUE(done$ok)) {
    ws$picture_target <- NULL
  }
  done
}

# What the dialog's answer does: the file is the picture it was asked for.
bapp_picked_picture <- function(ws, paths, error = NULL, pick = list()) {
  target <- ws$picture_target
  ws$picture_target <- NULL
  if (!length(paths)) {
    return(NULL)
  }
  if (is.null(target)) {
    return(bapp_reply(
      NULL,
      FALSE,
      "choose the file from the picture of a section (`pick_picture`)"
    ))
  }
  done <- bapp_picture_set(
    ws,
    target$dataset,
    target$section,
    target$label,
    paths[[1L]],
    folder = isTRUE(target$folder)
  )
  bapp_reply(NULL, done$ok, done$error)
}

# -- an uploaded picture ------------------------------------------------------------------------

#' An upload that is a picture is whole: it goes to `sources/` of the run's
#' folder and the page is told its name, to say with `set_picture`
#'
#' It is not a data set (the upload of data sets is `bapp_upload_finish()`). It
#' stays while the recipe refers to it and is let go of when it does not any
#' more (`bapp_pictures_sweep()`).
#' @noRd
bapp_picture_upload_finish <- function(ws, file, name) {
  if (is.na(bapp_image_format(name))) {
    unlink(dirname(file), recursive = TRUE)
    return(bapp_upload_reply(
      FALSE,
      sprintf("%s is not a PNG, JPEG or TIFF picture", name),
      422L
    ))
  }
  sources <- file.path(bapp_ws_home(ws), "sources")
  dir.create(sources, recursive = TRUE, showWarnings = FALSE)
  name <- bapp_unique_name(sources, name)
  target <- file.path(sources, name)
  if (!file.rename(file, target)) {
    file.copy(file, target)
    unlink(file)
  }
  unlink(dirname(file), recursive = TRUE)
  ws$picture_uploads[[name]] <- list(at = ws$clock(), seen = FALSE)
  bapp_upload_reply(
    TRUE,
    bytes = file.size(target),
    path = paste0("sources/", name)
  )
}

# Let go of the uploaded pictures the recipe no longer refers to (and of one
# that was never used, when it has been there for a long time).
bapp_pictures_sweep <- function(ws) {
  if (!length(ws$picture_uploads)) {
    return(invisible(NULL))
  }
  used <- as.character(unlist(lapply(ws$recipe$datasets, function(d) {
    lapply(d$spatial$images, function(i) i$file$path)
  })))
  # the queue may have written the whole path of an upload into the recipe
  home <- normalizePath(
    file.path(bapp_ws_home(ws), "sources"),
    winslash = "/",
    mustWork = FALSE
  )
  whole <- normalizePath(used, winslash = "/", mustWork = FALSE)
  used <- c(
    sub("^sources/", "", used[startsWith(used, "sources/")]),
    basename(whole[dirname(whole) == home])
  )
  for (name in names(ws$picture_uploads)) {
    up <- ws$picture_uploads[[name]]
    if (name %in% used) {
      ws$picture_uploads[[name]]$seen <- TRUE
    } else if (
      isTRUE(up$seen) || ws$clock() - up$at > BAPP_PICTURE_UPLOAD_GRACE
    ) {
      unlink(file.path(bapp_ws_home(ws), "sources", name))
      ws$picture_uploads[[name]] <- NULL
    }
  }
  invisible(NULL)
}

# What the engine is given for a picture that was uploaded: the whole path.
bapp_picture_engine_paths <- function(recipe, base) {
  for (i in seq_along(recipe$datasets)) {
    images <- recipe$datasets[[i]]$spatial$images
    for (k in seq_along(images)) {
      path <- images[[k]]$file$path
      if (is.character(path) && startsWith(path, "sources/")) {
        recipe$datasets[[i]]$spatial$images[[k]]$file$path <- file.path(
          base,
          path
        )
      }
    }
  }
  recipe
}
