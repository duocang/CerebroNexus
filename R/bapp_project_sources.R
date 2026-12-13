# The source files and the cache of a Project (spec 6.10).
#
# A source is looked at, not hashed: its size, its modification time and its
# file id are the identity the recipe recorded (`eng_source_state()`). A source
# that is not what the recipe recorded is `changed`; it is never read again on
# its own. What the user can do about a source:
#
#   reread_source     take the file as it is now (the data set is read again)
#   relink_source     the file is somewhere else: point the data set at it
#   collect_sources   copy the source files into the Project's `sources/`, so
#                     that the folder can be moved
#
# Each of them gives the data set another `source`, and with it other input
# keys: what was read from the old one stays in the cache until it is cleaned
# up, and the queue reads the data set again from the new one.
#
# And the size of the cache, and clearing it.

BAPP_CLEAN_KEEP <- 5L

# The data set of a request, or a refusal.
bapp_dataset_of <- function(ws, id) {
  if (!is.character(id) || length(id) != 1L || is.na(id)) {
    bapp_refuse("`dataset` is the id of a data set")
  }
  for (d in ws$recipe$datasets) {
    if (identical(d$id, id)) {
      return(d)
    }
  }
  bapp_refuse(sprintf("there is no data set %s", id))
}

# The source as a path on disk (an upload is under the folder of the run or the
# Project), or a refusal for a source that is no file.
bapp_source_path <- function(ws, d) {
  s <- d$source
  if (!s$kind %in% c("file", "upload")) {
    bapp_refuse(sprintf("%s has no file of its own to read", d$name))
  }
  bapp_engine_recipe(
    list(datasets = list(d)),
    bapp_ws_home(ws) %||% ""
  )$datasets[[1L]]$source$path
}

# Give a data set another source: the same path of edit as the page's.
bapp_set_source <- function(ws, id, source) {
  done <- bapp_ws_set(ws, c("datasets", id, "source"), source)
  if (!isTRUE(done$ok)) {
    bapp_refuse(done$error)
  }
  invisible(NULL)
}

# -- reading it again -------------------------------------------------------------------------

#' `reread_source`: the file is taken as it is now
#'
#' The identity and the format of what is there are written into the recipe;
#' the data set is read again from it.
#' @noRd
bapp_action_reread_source <- function(ws, message, origin) {
  bapp_project_reply(function() {
    d <- bapp_dataset_of(ws, message$dataset)
    held <- bapp_project_guard(ws)
    if (!is.null(held)) {
      bapp_refuse(held)
    }
    path <- bapp_source_path(ws, d)
    if (!file.exists(path)) {
      bapp_refuse(sprintf(
        "%s is not there; point the data set at the file with \"Find the file\"",
        path
      ))
    }
    source <- d$source
    source$format <- bapp_sniff_format(path)
    source$identity <- eng_identity(path)
    bapp_set_source(ws, d$id, source)
  })
}

# -- finding it again --------------------------------------------------------------------------

#' Point a data set at a file
#' @noRd
bapp_ws_relink <- function(ws, id, path, typed = FALSE) {
  d <- bapp_dataset_of(ws, id)
  held <- bapp_project_guard(ws)
  if (!is.null(held)) {
    bapp_refuse(held)
  }
  bapp_source_path(ws, d)
  if (typed) {
    roots <- bapp_read_roots(ws$recipe)
    if (!any(vapply(roots, function(r) bapp_path_under(path, r), NA))) {
      bapp_refuse(sprintf(
        "%s is outside the folders the Builder may read from (%s)",
        path,
        paste(roots, collapse = ", ")
      ))
    }
  }
  bapp_set_source(ws, id, bapp_source_from_path(path))
  invisible(NULL)
}

#' `relink_source`: the data set's file is somewhere else (a dialog asks where
#' when the message has no `path`)
#' @noRd
bapp_action_relink_source <- function(ws, message, origin) {
  bapp_project_reply(function() {
    d <- bapp_dataset_of(ws, message$dataset)
    if (!is.null(message$path)) {
      bapp_ws_relink(ws, d$id, message$path, typed = TRUE)
      return(invisible(NULL))
    }
    bapp_source_path(ws, d)
    ws$relink_target <- d$id
    done <- bapp_action_pick(
      ws,
      list(
        kind = if (identical(d$source$format, "spatialdata")) {
          "relink_folder"
        } else {
          "relink_file"
        }
      ),
      origin
    )
    if (!isTRUE(done$ok)) {
      ws$relink_target <- NULL
      bapp_refuse(done$error)
    }
    invisible(NULL)
  })
}

bapp_picked_relink <- function(ws, paths, error = NULL) {
  id <- ws$relink_target
  ws$relink_target <- NULL
  if (!length(paths) || is.null(id)) {
    return(NULL)
  }
  done <- bapp_project_reply(function() bapp_ws_relink(ws, id, paths[[1L]]))
  bapp_reply(NULL, done$ok, done$error)
}

# -- collecting them into the Project -----------------------------------------------------------

# A name that is neither in `dir` nor in `taken` (names chosen for the same copy).
bapp_free_name <- function(dir, name, taken) {
  stem <- tools::file_path_sans_ext(name)
  ext <- tools::file_ext(name)
  candidate <- name
  n <- 2L
  while (candidate %in% taken || file.exists(file.path(dir, candidate))) {
    candidate <- sprintf(
      "%s-%d%s",
      stem,
      n,
      if (nzchar(ext)) paste0(".", ext) else ""
    )
    n <- n + 1L
  }
  candidate
}

# What the process that copies runs: each file or folder into a folder of its
# own first, then to its name in one rename, so a copy that is cut short leaves
# no half of a source under a name the recipe may use.
BAPP_COPY_CODE <- paste(
  "a <- commandArgs(TRUE)",
  "from <- a[c(TRUE, FALSE)]; to <- a[c(FALSE, TRUE)]",
  "for (i in seq_along(from)) {",
  "  hold <- paste0(to[i], '.copying')",
  "  unlink(hold, recursive = TRUE)",
  "  dir.create(hold, recursive = TRUE)",
  "  if (!all(file.copy(from[i], hold, recursive = TRUE, copy.date = TRUE))) q(status = 2L)",
  "  if (!file.rename(file.path(hold, basename(from[i])), to[i])) q(status = 3L)",
  "  unlink(hold, recursive = TRUE)",
  "}",
  sep = "\n"
)

#' `collect_sources`: copy the source files into the Project's `sources/`
#'
#' One data set (`dataset`) or every data set that reads a file. The copy is
#' made by a process of its own (a source can be several GB); when it is done
#' each data set reads its copy, by the path `sources/<name>` that stays right
#' when the Project folder is moved.
#' @noRd
bapp_action_collect_sources <- function(ws, message, origin) {
  bapp_project_reply(function() {
    p <- ws$project
    if (is.null(p)) {
      bapp_refuse(
        "Save the data sets as a Project first; the files are copied into it"
      )
    }
    held <- bapp_project_guard(ws)
    if (!is.null(held)) {
      bapp_refuse(held)
    }
    bapp_project_busy(ws)
    one <- !is.null(message$dataset)
    sets <- if (one) {
      list(bapp_dataset_of(ws, message$dataset))
    } else {
      ws$recipe$datasets
    }
    dest <- file.path(p$dir, "sources")
    taken <- character()
    targets <- list()
    for (d in sets) {
      s <- d$source
      if (!identical(s$kind, "file")) {
        if (one) {
          bapp_refuse(sprintf(
            "%s is in the Project already, or has no file",
            d$name
          ))
        }
        next
      }
      if (!file.exists(s$path)) {
        if (one) {
          bapp_refuse(sprintf("%s is not there", s$path))
        }
        next
      }
      name <- bapp_free_name(dest, basename(s$path), taken)
      taken <- c(taken, name)
      targets[[length(targets) + 1L]] <- list(
        id = d$id,
        from = s$path,
        name = name,
        format = s$format
      )
    }
    if (!length(targets)) {
      bapp_refuse(
        "There is no source file to copy: they are in the Project already, or they are not there"
      )
    }
    dir.create(dest, recursive = TRUE, showWarnings = FALSE)
    args <- unlist(lapply(targets, function(t) {
      c(t$from, file.path(dest, t$name))
    }))
    process <- processx::process$new(
      file.path(R.home("bin"), "Rscript"),
      c("-e", BAPP_COPY_CODE, args),
      stdout = "|",
      stderr = "|",
      cleanup = TRUE,
      cleanup_tree = TRUE,
      windows_hide_window = TRUE
    )
    p$error <- NULL
    p$collect <- list(process = process, targets = targets, dest = dest)
  })
}

#' The copy is finished, or it is not
#' @noRd
bapp_collect_tick <- function(ws) {
  p <- ws$project
  job <- p$collect
  if (is.null(job) || isTRUE(job$process$is_alive())) {
    return(invisible(NULL))
  }
  p$collect <- NULL
  status <- job$process$get_exit_status()
  if (!identical(status, 0L)) {
    unlink(
      file.path(
        job$dest,
        paste0(vapply(job$targets, function(t) t$name, ""), ".copying")
      ),
      recursive = TRUE
    )
    p$error <- sprintf(
      "The source files could not be copied into the Project (the copy ended with status %s)",
      status
    )
    bapp_ws_publish(ws)
    return(invisible(NULL))
  }
  recipe <- ws$recipe
  for (t in job$targets) {
    at <- match(t$id, vapply(recipe$datasets, function(d) d$id, ""))
    # a data set that was taken out, or pointed elsewhere, meanwhile is left
    if (is.na(at) || !identical(recipe$datasets[[at]]$source$path, t$from)) {
      next
    }
    copy <- file.path(job$dest, t$name)
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", t$id, "source"),
      list(
        kind = "upload",
        path = paste0("sources/", t$name),
        format = t$format,
        identity = eng_identity(copy)
      )
    )
  }
  bapp_ws_replace(ws, recipe)
  bapp_ws_publish(ws)
  invisible(NULL)
}

# -- the cache ----------------------------------------------------------------------------------

#' `cache_info`: how big the cache is (the page asks when it shows it)
#' @noRd
bapp_action_cache_info <- function(ws, message, origin) {
  home <- bapp_ws_home(ws)
  if (is.null(home)) {
    return(list(
      ok = FALSE,
      error = "this Builder has no cache",
      scope = "origin"
    ))
  }
  cache <- bapp_ws_cache_dir(ws)
  ws$cache_bytes <- if (dir.exists(cache)) eng_cache_dir_bytes(cache) else 0
  list(ok = TRUE, scope = "all")
}

# The text of what clearing removed.
bapp_clean_text <- function(removed, before, after) {
  sprintf(
    "Cleared %d result%s from the cache (%s)",
    nrow(removed),
    if (nrow(removed) == 1L) "" else "s",
    format(structure(before - after, class = "object_size"), units = "auto")
  )
}

#' `clean_cache`: `mode` `"unused"` removes the results the recipe does not need
#' (and keeps the last few that were used); `"all"` removes the cache, and the
#' data sets whose source is there are read again
#' @noRd
bapp_action_clean_cache <- function(ws, message, origin) {
  mode <- message$mode
  bapp_project_reply(function() {
    if (!identical(mode, "unused") && !identical(mode, "all")) {
      bapp_refuse("`mode` is \"unused\" or \"all\"")
    }
    if (is.null(bapp_ws_home(ws))) {
      bapp_refuse("this Builder has no cache")
    }
    bapp_project_busy(ws)
    cache <- bapp_ws_cache_dir(ws)
    before <- if (dir.exists(cache)) eng_cache_dir_bytes(cache) else 0
    if (identical(mode, "all")) {
      bapp_ws_stop_queue(ws)
      ws$ended <- list()
      eng_cache_remove(cache)
      bapp_ws_refresh(ws)
      ws$cache_bytes <- 0
      return(invisible(NULL))
    }
    # what the recipe needs stays: the steps of its plan, and the ones of the last build
    keys <- unique(c(ws$plan_nodes$key, ws$build_job$keys))
    eng_cache_reference(cache, "builder", keys)
    removed <- eng_cache_clean(cache, keep_recent = BAPP_CLEAN_KEEP)
    after <- eng_cache_dir_bytes(cache)
    ws$cache_bytes <- after
    bapp_note(bapp_clean_text(removed, before, after))
  })
}
