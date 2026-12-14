# The preview of a data set (spec 6.11): the browser draws the staged data set
# with the Viewer's own modules. For that the staged `ingest` fragment is put
# in the shape of a data set: `cnxAssemble()` on that one fragment, which links
# its files and writes the added RGB pictures (the same call `assemble` makes), into a folder that is
# served as a static path under a prefix nobody guesses. The page reads the
# arrays from there, once; what the user then changes (the projection, the
# column the points are coloured by, the colours) is applied in the page to
# what it has read, and no request is made for it.
#
# Only the ingest key and the placement inputs of added RGB pictures
# determine this data set. Interactive edits stay on the page.

BAPP_PREVIEW_DIR <- "preview"

# A prefix for the static path, new for every Builder run.
bapp_preview_prefix <- function() {
  paste0(
    "bld-preview-",
    paste(sprintf("%02x", as.integer(openssl::rand_bytes(12L))), collapse = "")
  )
}

bapp_preview_root <- function(ws) {
  file.path(ws$scratch, BAPP_PREVIEW_DIR)
}

bapp_preview_inputs <- function(dataset, ingest) {
  images <- Filter(function(img) {
    !is.null(img$file) && bapp_image_format(img$file$path) %in% c("png", "jpeg")
  }, dataset$spatial$images)
  images <- unname(lapply(images, function(img) {
    list(
      section = img$section,
      label = img$label,
      file = img$file,
      range = img$range %||% list(mode = "fit")
    )
  }))
  key <- if (!length(images)) {
    ingest$key
  } else {
    eng_key_hash(eng_key_text(list(ingest = ingest$key, images = images)))
  }
  # The preview shows the entire staging, with no recipe filters or edits.
  d <- dataset[intersect(c("id", "name", "source"), names(dataset))]
  d$spatial <- list(images = images)
  list(key = key, dataset = d)
}

bapp_preview_finished <- function(ws) {
  any(vapply(ws$preview_jobs, function(j) !mirai::unresolved(j$job), NA))
}

bapp_preview_drop <- function(ws, p, keep = NULL) {
  gone <- setdiff(c(p$name, p$meta), c(keep$name, keep$meta))
  if (length(gone)) {
    unlink(file.path(bapp_preview_root(ws), gone), recursive = TRUE)
  }
}

bapp_preview_stop <- function(ws) {
  for (j in ws$preview_jobs) {
    tryCatch(mirai::stop_mirai(j$job), error = function(e) NULL)
  }
  ws$preview_jobs <- list()
}

# Poll on completion or an edit. A running job never replaces the picture
# with one for an earlier key, even if several edits arrived meanwhile.
bapp_ws_previews <- function(ws) {
  if (!isTRUE(ws$engine) || is.null(ws$jobs) || is.null(ws$scratch)) {
    return(invisible(FALSE))
  }
  ws$preview_dirty <- FALSE
  recipe <- bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  plan <- tryCatch(eng_plan(recipe), error = function(e) NULL)
  now <- list()
  active <- character()
  pending <- list()
  for (d in recipe$datasets) {
    id <- d$id
    done <- if (!is.null(plan)) bapp_ws_results(ws, plan, id)
    if (is.null(done$ingest)) next
    active <- c(active, id)
    wanted <- bapp_preview_inputs(d, done$ingest)
    old <- ws$previews[[id]]
    if (!identical(old$ingest_key, done$ingest$key)) old <- NULL
    j <- ws$preview_jobs[[id]]
    if (!is.null(j) && !mirai::unresolved(j$job)) {
      ws$preview_jobs[[id]] <- NULL
      result <- j$job$data
      if (mirai::is_error_value(result)) {
        result <- list(error = paste("preview worker:", as.character(result)))
      }
      if (!identical(j$key, wanted$key)) {
        bapp_preview_drop(ws, result, old)
      } else if (is.null(result$error) || is.null(old$name) || !is.null(old$error)) {
        old <- c(result, list(key = j$key, ingest_key = j$ingest))
      } else {
        bapp_preview_drop(ws, result, old)
        old$failed <- j$key
        old$failure <- result$error
      }
    }
    if (identical(old$key, wanted$key)) {
      old$failed <- old$failure <- NULL
    } else if (is.null(ws$preview_jobs[[id]]) && !identical(old$failed, wanted$key)) {
      pending[[id]] <- list(wanted = wanted, done = done)
    }
    if (!is.null(old)) now[[id]] <- old
  }
  # Drop completed jobs of removed data sets; running ones are collected
  # on the following tick and cannot publish without a matching input.
  for (id in names(ws$preview_jobs)) {
    j <- ws$preview_jobs[[id]]
    if (!mirai::unresolved(j$job) && !id %in% active) {
      result <- j$job$data
      if (!mirai::is_error_value(result)) bapp_preview_drop(ws, result)
      ws$preview_jobs[[id]] <- NULL
    }
  }
  for (id in names(pending)) {
    if (length(ws$preview_jobs) >= ws$jobs$workers) break
    item <- pending[[id]]
    ws$preview_jobs[[id]] <- bapp_preview_start(ws, item$wanted, item$done)
  }
  changed <- !identical(ws$previews, now)
  for (id in names(ws$previews)) bapp_preview_drop(ws, ws$previews[[id]], now[[id]])
  ws$previews <- now
  invisible(changed)
}

bapp_preview_start <- function(ws, wanted, done) {
  init <- ws$queue_options$init %||% bapp_worker_init()
  if (is.null(init)) {
    init <- function() loadNamespace("CerebroNexus")
    environment(init) <- baseenv()
  }
  run <- function(task) {
    make <- get("bapp_preview_make", envir = asNamespace("CerebroNexus"))
    do.call(make, task)
  }
  environment(run) <- baseenv()
  job <- mirai::mirai(
    {
      init()
      run(task)
    },
    init = init,
    run = run,
    task = list(
      scratch = ws$scratch, dataset = wanted$dataset, key = wanted$key,
      ingest = done$ingest, probe = done$probe
    ),
    .compute = paste0(ws$jobs$profile, "-preview")
  )
  list(job = job, key = wanted$key, ingest = done$ingest$key)
}

bapp_preview_pictures <- function(manifest, build) {
  out <- list()
  for (s in manifest$spatial$sections) {
    for (p in s$images) {
      first <- p$levels[[1L]]
      halves <- 0L
      for (r in build$image_downscaled) {
        if (identical(r$section, s$id) && identical(r$picture, p$id)) {
          halves <- r$halvings
        }
      }
      out[[length(out) + 1L]] <- list(
        section = s$name, label = p$label,
        width = first$width, height = first$height,
        halvings = halves, error = NULL
      )
    }
  }
  out
}

bapp_preview_make <- function(scratch, dataset, key, ingest, probe = NULL) {
  name <- sprintf("%s-%s.cnx", dataset$id, substr(key, 1L, 10L))
  ws <- list(scratch = scratch)
  dir <- bapp_preview_root(ws)
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  meta <- tryCatch({
    path <- sprintf("%s-%s.meta.json", dataset$id, substr(ingest$key, 1L, 10L))
    if (file.exists(file.path(dir, path))) path else {
      bapp_meta_write(ws, dataset$id, ingest$key, ingest$dir, probe$dir)
    }
  }, error = function(e) e)
  made <- tryCatch(
    {
      frags <- eng_assemble_infos(list(ingest = ingest$dir))
      eff <- eng_assemble_effective(dataset, frags)
      args <- eng_assemble_args(eff, frags)$args
      do.call(
        cnxAssemble,
        c(
          list(
            path = file.path(dir, name),
            fragments = unname(frags$dirs),
            overwrite = TRUE
          ),
          args
        )
      )
      manifest <- cnx_read_json(file.path(dir, name, "manifest.json"))
      list(
        pictures = bapp_preview_pictures(
          manifest, cnx_read_json(file.path(dir, name, "build.json"))
        ),
        cells = frags$infos[[1L]]$n_cells,
        sections = length(manifest$spatial$sections)
      )
    },
    error = function(e) e
  )
  out <- list(name = name, worker = Sys.getpid())
  if (inherits(meta, "error")) {
    out$meta_error <- paste(
      "the columns could not be listed:",
      conditionMessage(meta)
    )
  } else {
    out$meta <- meta
  }
  if (inherits(made, "error")) {
    out$error <- conditionMessage(made)
    return(out)
  }
  c(
    out,
    list(
      cells = as.integer(made$cells),
      sections = as.integer(made$sections),
      pictures = made$pictures
    )
  )
}

#' Why the preview of a data set could not be made, or `NULL`
#'
#' The page shows this where the preview would be, so a data set that is read
#' but cannot be drawn says why instead of showing nothing.
#' @noRd
bapp_preview_error <- function(ws, id) {
  p <- ws$previews[[id]]
  p$failure %||% p$error %||% p$meta_error
}

#' What `bld_state.datasets[].preview` says of a data set
#' @noRd
bapp_preview_entry <- function(ws, id) {
  p <- ws$previews[[id]]
  if (is.null(p) || !is.null(p$error)) {
    return(NULL)
  }
  list(
    base_url = paste0(ws$preview_prefix, "/", p$name),
    fingerprint = p$key,
    cells = p$cells,
    # the spatial sections the data set has: the page offers the spatial view
    # (drawn by the Viewer's Spatial module) when there are any
    sections = p$sections,
    pictures = p$pictures
  )
}
