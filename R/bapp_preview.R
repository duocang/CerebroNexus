# The preview of a data set (spec 6.11): the browser draws the staged data set
# with the Viewer's own modules. For that the staged `ingest` fragment is put
# in the shape of a data set: `cnxAssemble()` on that one fragment, which only
# links its files (the same call `assemble` makes), into a folder that is
# served as a static path under a prefix nobody guesses. The page reads the
# arrays from there, once; what the user then changes (the projection, the
# column the points are coloured by, the colours) is applied in the page to
# what it has read, and no request is made for it.
#
# The data set is made again only when the fragment is another one (another
# key of `ingest`): editing the recipe does not make it.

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

#' Make or refresh the previews of the data sets whose `ingest` is done
#'
#' @return `TRUE` when something changed (a preview was made or dropped).
#' @noRd
bapp_ws_previews <- function(ws) {
  if (!isTRUE(ws$engine) || is.null(ws$jobs) || is.null(ws$scratch)) {
    return(invisible(FALSE))
  }
  recipe <- bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  plan <- tryCatch(eng_plan(recipe), error = function(e) NULL)
  changed <- FALSE
  now <- list()
  for (d in recipe$datasets) {
    done <- if (!is.null(plan)) bapp_ws_results(ws, plan, d$id)
    key <- done$ingest$key
    if (is.null(key)) {
      next
    }
    kept <- ws$previews[[d$id]]
    if (!is.null(kept) && identical(kept$key, key)) {
      now[[d$id]] <- kept
      next
    }
    now[[d$id]] <- bapp_preview_make(ws, d, done$ingest, done$probe)
    changed <- TRUE
  }
  if (!identical(names(now), names(ws$previews))) {
    changed <- TRUE
  }
  # what is not wanted any more goes (the links, not the files they point to)
  gone <- setdiff(names(ws$previews), names(now))
  for (id in intersect(names(now), names(ws$previews))) {
    if (!identical(now[[id]]$key, ws$previews[[id]]$key)) {
      gone <- c(gone, id)
    }
  }
  for (id in gone) {
    unlink(
      file.path(
        bapp_preview_root(ws),
        c(ws$previews[[id]]$name, ws$previews[[id]]$meta)
      ),
      recursive = TRUE
    )
  }
  ws$previews <- now
  invisible(changed)
}

# One preview: the data set of the ingest fragment alone, and the file of its
# columns (`bapp_meta.R`). The recipe's choices of columns (what is left out,
# renamed, grouped) are not applied: the page applies them to what it has read,
# so a column that is left out and then wanted again is there to be drawn.
bapp_preview_make <- function(ws, dataset, ingest, probe = NULL) {
  name <- sprintf("%s-%s.cnx", dataset$id, substr(ingest$key, 1L, 10L))
  dir <- bapp_preview_root(ws)
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  meta <- tryCatch(
    bapp_meta_write(ws, dataset$id, ingest$key, ingest$dir, probe$dir),
    error = function(e) e
  )
  dataset$meta <- NULL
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
        cells = frags$infos[[1L]]$n_cells,
        sections = length(manifest$spatial$sections)
      )
    },
    error = function(e) e
  )
  out <- list(key = ingest$key, name = name)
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
      sections = as.integer(made$sections)
    )
  )
}

#' Why the preview of a data set could not be made, or `NULL`
#'
#' The page shows this where the preview would be, so a data set that is read
#' but cannot be drawn says why instead of showing nothing.
#' @noRd
bapp_preview_error <- function(ws, id) {
  ws$previews[[id]]$error %||% ws$previews[[id]]$meta_error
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
    sections = p$sections
  )
}
