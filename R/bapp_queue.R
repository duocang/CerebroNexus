# The workspace and the engine's queue of tasks (spec 6.9, 6.11).
#
# The workspace holds the recipe; the queue (`eng_jobs_*`) runs its steps in
# worker processes. This file is the join between them and nothing more: it
# says to the queue what the recipe needs (`eng_precompute()` decides what),
# takes the defaults the cache makes possible into the recipe, tells the
# problem list what the staging holds, and looks at the queue now and then
# (`bapp_ws_tick()`). The page keeps no list of tasks: what it shows is what
# `bld_state` and `bld_jobs` say, and both are made here from the queue.
#
# A step that failed or was stopped is remembered in `ws$ended` (and in the
# queue's own set of stopped keys, so the work done ahead leaves it alone),
# because the queue forgets a task nobody wants: without this the data set
# would fall back to "waiting" and nothing would say why.

#' The function a worker runs first
#'
#' The installed package is loaded, as a user's workers do. When this process
#' runs the package from its source (`pkgload`), the workers do the same, so a
#' development run does not use another version.
#' @noRd
bapp_worker_init <- function() {
  if (
    requireNamespace("pkgload", quietly = TRUE) &&
      isTRUE(tryCatch(
        pkgload::is_dev_package("CerebroNexus"),
        error = function(e) FALSE
      ))
  ) {
    root <- pkgload::pkg_path(system.file(package = "CerebroNexus"))
    init <- function() NULL
    body(init) <- bquote(
      suppressMessages(pkgload::load_all(.(root), quiet = TRUE))
    )
    environment(init) <- baseenv()
    return(init)
  }
  NULL
}

#' Give a workspace its queue
#'
#' The queue starts when it is first needed; no process runs before a task.
#' @param options `list(workers, init, tries, budget, estimate)`, each optional.
#' @noRd
bapp_ws_attach_queue <- function(ws, options = list()) {
  ws$engine <- TRUE
  ws$queue_options <- options
  ws$tasks <- function() bapp_ws_tasks(ws)
  invisible(ws)
}

# The queue, started on first use. `NULL` for a workspace that has none (its
# tasks were given, or it has nowhere to keep a cache).
bapp_ws_jobs <- function(ws) {
  if (!isTRUE(ws$engine)) {
    return(NULL)
  }
  if (is.null(ws$jobs)) {
    o <- ws$queue_options
    args <- list(
      cache = bapp_ws_cache_dir(ws),
      workers = o$workers %||% eng_workers_default(),
      init = o$init %||% bapp_worker_init(),
      tries = o$tries %||% 2L
    )
    if (!is.null(o$budget)) {
      args$budget <- o$budget
    }
    if (!is.null(o$estimate)) {
      args$estimate <- o$estimate
    }
    ws$jobs <- do.call(eng_jobs_start, args)
  }
  ws$jobs
}

#' Stop what the workspace runs
#' @noRd
bapp_ws_close <- function(ws) {
  # what is not written yet is, and the Project is let go of
  tryCatch(bapp_project_release(ws), error = function(e) NULL)
  ws$closed <- TRUE
  if (!is.null(ws$jobs)) {
    eng_jobs_stop(ws$jobs)
  }
  for (pick in ws$picks) {
    bapp_pick_kill(pick)
  }
  bapp_preview_stop(ws)
  bapp_pictures_stop(ws)
  publish <- ws$build_job$publish
  if (!is.null(publish)) {
    tryCatch(mirai::stop_mirai(publish), error = function(e) NULL)
  }
  bapp_app_stop(ws)
  invisible(NULL)
}

# -- what the engine is given ---------------------------------------------------

#' The recipe as the engine reads it
#'
#' An upload is a path under `sources/` of the run's folder; the engine opens
#' paths, so it is given the whole one, as a file.
#' @noRd
bapp_engine_recipe <- function(recipe, base) {
  recipe <- bapp_picture_engine_paths(recipe, base)
  for (i in seq_along(recipe$datasets)) {
    s <- recipe$datasets[[i]]$source
    if (identical(s$kind, "upload")) {
      s$kind <- "file"
      s$path <- file.path(base, s$path)
      recipe$datasets[[i]]$source <- s
    }
  }
  recipe
}

# The data sets the queue is asked about: the ones whose source can be read,
# and the ones whose source changed or moved but whose staging is all in the
# cache (nothing is run for those, so no source is opened, and the page can
# be configured from what was read). Nothing is asked of the queue for the
# others, so a missing file is a problem of the list and not a failed task.
bapp_ws_usable <- function(ws, recipe) {
  state <- function(d) ws$source_state[[d$id]]$state %||% "ok"
  keep <- vapply(recipe$datasets, function(d) identical(state(d), "ok"), NA)
  gone <- !keep &
    vapply(
      recipe$datasets,
      function(d) state(d) %in% c("changed", "moved"),
      NA
    )
  if (any(gone)) {
    plan <- tryCatch(
      eng_plan_with_cache(recipe, ws$jobs$cache),
      error = function(e) NULL
    )
    for (i in which(gone)) {
      done <- if (!is.null(plan)) {
        bapp_ws_results(ws, plan, recipe$datasets[[i]]$id)
      }
      keep[[i]] <- all(c("probe", "ingest", "expression") %in% names(done))
    }
  }
  recipe$datasets <- recipe$datasets[keep]
  recipe
}

# -- what the problem list is told ----------------------------------------------------

# The cache's results of a data set, by step name; `NULL` for a step not done.
bapp_ws_results <- function(ws, plan, id) {
  cache <- ws$jobs$cache
  out <- list()
  for (step in c("probe", "ingest", "expression")) {
    key <- plan$nodes[[paste0(id, "/", step)]]$key
    if (!is.null(key) && eng_result_exists(cache, key)) {
      out[[step]] <- list(key = key, dir = eng_result_dir(cache, key))
    }
  }
  out
}

#' What is known of each data set
#'
#' The state of its source file, and once `probe` and `ingest` are done, the
#' staging's manifest, its layers and (after `expression`) the feature names:
#' what `eng_issues()` is made from. What was read from the cache is kept until
#' the keys change.
#' @noRd
bapp_ws_staged <- function(ws) {
  out <- lapply(ws$source_state, function(state) list(source = state))
  # an analysis that ended without a result is a problem of the list
  problems <- bapp_analysis_problems(ws)
  for (id in names(problems)) {
    out[[id]]$problems <- problems[[id]]
  }
  if (!isTRUE(ws$engine) || is.null(ws$jobs) || !length(ws$recipe$datasets)) {
    return(out)
  }
  recipe <- bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  plan <- tryCatch(
    eng_plan_with_cache(recipe, ws$jobs$cache),
    error = function(e) NULL
  )
  if (is.null(plan)) {
    return(out)
  }
  for (d in recipe$datasets) {
    id <- d$id
    done <- bapp_ws_results(ws, plan, id)
    if (is.null(done$probe) || is.null(done$ingest)) {
      next
    }
    sig <- paste(done$probe$key, done$ingest$key, done$expression$key)
    hit <- ws$facts[[id]]
    if (is.null(hit) || !identical(hit$sig, sig)) {
      value <- tryCatch(
        eng_staged_from_cache(
          d,
          done$ingest$dir,
          done$probe$dir,
          done$expression$dir
        ),
        error = function(e) NULL
      )
      hit <- list(
        sig = sig,
        value = value,
        detected = bapp_detected_of(value$features)
      )
      ws$facts[[id]] <- hit
    }
    out[[id]] <- c(out[[id]], hit$value)
  }
  out
}

#' What `probe` found of each data set: its columns and projections
#'
#' This is what a data set can be configured from before `ingest` has written
#' the values (spec 6.11): the names and types of the metadata columns and the
#' names and sizes of the projections. What was read from the cache is kept
#' until the key changes. `NULL` for a data set whose `probe` is not done.
#' @return A list by data set id: `list(columns, reductions, assays)`,
#'   `columns` a list of `list(name, type)`, `reductions` a list of
#'   `list(name, dims)`, `assays` a list of `list(name, layers)`. A data set
#'   whose expression matrix is written (its feature names are known) also has
#'   `detected`, what the gene names say (`bapp_detected_of()`).
#' @noRd
bapp_ws_heads <- function(ws) {
  if (!is.null(ws$given_heads)) {
    return(ws$given_heads)
  }
  out <- list()
  nodes <- ws$plan_nodes
  if (is.null(ws$jobs) || is.null(nodes) || !nrow(nodes)) {
    return(out)
  }
  nodes <- nodes[nodes$step == "probe" & !is.na(nodes$dataset), , drop = FALSE]
  for (i in seq_len(nrow(nodes))) {
    key <- nodes$key[[i]]
    if (!eng_result_exists(ws$jobs$cache, key)) {
      next
    }
    hit <- ws$heads[[key]]
    if (is.null(hit)) {
      hit <- tryCatch(
        bapp_head_of(file.path(
          eng_result_dir(ws$jobs$cache, key),
          "probe.json"
        )),
        error = function(e) NULL
      )
      ws$heads[[key]] <- hit %||% list()
    }
    if (length(hit)) {
      id <- nodes$dataset[[i]]
      hit$detected <- ws$facts[[id]]$detected
      out[[id]] <- hit
    }
  }
  out
}

#' What the gene names say of the species and of how genes are named
#'
#' From the feature names of the written expression matrix, by the rules of the
#' defaults (`eng_guess_organism()`, `eng_guess_nomenclature()`). `organism` is
#' `NULL` when the names do not tell human from mouse. `NULL` altogether while
#' there are no feature names, so the page can tell "not looked at yet" from
#' "looked at, nothing found".
#' @return `NULL`, or `list(organism, nomenclature)`.
#' @noRd
bapp_detected_of <- function(features) {
  if (is.null(features)) {
    return(NULL)
  }
  organism <- eng_guess_organism(features)
  list(
    organism = if (organism %in% ENG_ORGANISMS) organism,
    nomenclature = eng_guess_nomenclature(features)
  )
}

# The assays of a probe's `layers`, each with the layers that can be chosen:
# `data`, `counts` and `scale.data` first, the rest as the file has them
# (BI-E02), and the layer the expression step reads when the recipe names
# none (`eng_default_layer()`, the one rule for it). An assay with no layer
# that covers every cell is not listed.
bapp_assays_of <- function(layers) {
  if (is.null(layers)) {
    return(NULL)
  }
  first <- c("data", "counts", "scale.data")
  out <- lapply(names(layers$assays), function(name) {
    entry <- layers$assays[[name]]
    have <- as.character(unlist(entry$logical %||% entry$layers))
    list(
      name = name,
      layers = as.list(c(intersect(first, have), setdiff(have, first))),
      default_layer = if (length(have)) eng_default_layer(entry)
    )
  })
  Filter(function(a) length(a$layers) > 0L, out)
}

# The columns and projections of a `probe.json`.
bapp_head_of <- function(file) {
  info <- cnx_read_json(file)
  named <- function(x, field, make) {
    unname(lapply(names(x), function(name) make(name, x[[name]])))
  }
  list(
    columns = named(info$meta, "type", function(name, type) {
      list(name = name, type = as.character(type)[[1L]])
    }),
    reductions = named(info$embeddings, "dims", function(name, dims) {
      list(name = name, dims = as.integer(dims)[[1L]])
    }),
    assays = bapp_assays_of(info$layers)
  )
}

# -- the tasks the page is told about ---------------------------------------------------

#' The tasks of the queue, and the ones that ended without a result
#'
#' The shape `eng_jobs_status()` gives. A step that failed or was stopped stays
#' in the list (from `ws$ended`) while the recipe still needs it, so the data
#' set says so, and the user can ask for it again.
#' @noRd
bapp_ws_tasks <- function(ws) {
  if (is.null(ws$jobs)) {
    return(bapp_tasks_empty())
  }
  tasks <- eng_jobs_status(ws$jobs)
  # a step that was asked to stop and still runs is "cancelling" until it has
  asked <- tasks$state == "running" &
    file.exists(eng_cancel_file(ws$jobs$cache, tasks$key))
  tasks$state[asked] <- "cancelling"
  keep <- setdiff(intersect(names(ws$ended), ws$plan_nodes$key), tasks$key)
  keep <- keep[
    !vapply(keep, function(k) eng_result_exists(ws$jobs$cache, k), NA)
  ]
  for (key in keep) {
    e <- ws$ended[[key]]
    tasks <- rbind(
      tasks,
      data.frame(
        key = key,
        id = e$id,
        step = e$step,
        dataset = e$dataset,
        state = e$state,
        priority = NA_integer_,
        tries = NA_integer_,
        memory = NA_real_,
        done = NA_real_,
        total = NA_real_,
        phase = NA_character_,
        reused = FALSE,
        error = e$error,
        stringsAsFactors = FALSE
      )
    )
  }
  tasks
}

#' The tasks as each data set sees them
#'
#' A task belongs to the data set that asked for it first; a second data set
#' with the same input (the same file added twice) shares the task, and must
#' find its steps in its own list, or it would wait for ever. `tasks` gets a row
#' for every data set whose step has the key of a task listed for another one.
#' @noRd
bapp_ws_tasks_by_dataset <- function(ws, tasks) {
  nodes <- ws$plan_nodes
  if (!nrow(tasks) || is.null(nodes) || !nrow(nodes)) {
    return(tasks)
  }
  nodes <- nodes[!is.na(nodes$dataset), , drop = FALSE]
  out <- tasks
  for (i in seq_len(nrow(nodes))) {
    rows <- tasks[tasks$key == nodes$key[[i]], , drop = FALSE]
    if (nrow(rows) && !any(rows$dataset %in% nodes$dataset[[i]])) {
      copy <- rows[1L, , drop = FALSE]
      copy$dataset <- nodes$dataset[[i]]
      copy$id <- nodes$id[[i]]
      out <- rbind(out, copy)
    }
  }
  out
}

# Remember the tasks that ended without a result, and tell the queue to leave
# them alone.
bapp_ws_note_ended <- function(ws, tasks) {
  bad <- tasks[tasks$state %in% c("failed", "cancelled"), , drop = FALSE]
  for (i in seq_len(nrow(bad))) {
    key <- bad$key[[i]]
    # a step the recipe no longer needs (it was changed under it) is not a loss
    if (!key %in% ws$plan_nodes$key) {
      next
    }
    if (is.null(ws$ended[[key]])) {
      ws$ended[[key]] <- list(
        id = bad$id[[i]],
        step = bad$step[[i]],
        dataset = bad$dataset[[i]],
        state = bad$state[[i]],
        error = bad$error[[i]]
      )
    }
    ws$jobs$stopped_keys <- union(ws$jobs$stopped_keys, key)
  }
  invisible(NULL)
}

# The steps this queue computed (a task that was not in the cache when it was
# asked for, and is done). The build tells the report about them, so a step
# that was run for this build is not reported as taken from the cache.
bapp_ws_note_ran <- function(ws, tasks) {
  # a step the queue runs again (it is not done any more) counts anew
  for (key in tasks$key[tasks$state != "done"]) {
    ws$spent[[key]] <- NULL
  }
  fresh <- tasks$key[tasks$state == "done" & !tasks$reused]
  for (key in setdiff(fresh, names(ws$spent))) {
    ws$ran[[key]] <- TRUE
  }
  invisible(NULL)
}

# The steps of a plan as a table: key, id, step, data set.
bapp_plan_nodes <- function(plan) {
  nodes <- plan$nodes
  data.frame(
    key = vapply(nodes, function(n) n$key, "", USE.NAMES = FALSE),
    id = vapply(nodes, function(n) n$id, "", USE.NAMES = FALSE),
    step = vapply(nodes, function(n) n$name, "", USE.NAMES = FALSE),
    dataset = vapply(
      nodes,
      function(n) n$dataset %||% NA_character_,
      "",
      USE.NAMES = FALSE
    ),
    stringsAsFactors = FALSE
  )
}

# -- keeping the queue in step with the recipe ---------------------------------------------

#' Tell the queue what the recipe needs, and take back what it can fill in
#'
#' `eng_precompute()` decides which steps are wanted; the defaults it can now
#' work out (the assay and layer, the species, the groups, the projections)
#' are written into the recipe. Nothing is run here.
#' @return `TRUE` when the recipe changed.
#' @noRd
bapp_ws_refresh <- function(ws) {
  ws$refresh_pending <- FALSE
  jobs <- bapp_ws_jobs(ws)
  if (is.null(jobs)) {
    return(invisible(FALSE))
  }
  recipe <- bapp_ws_usable(
    ws,
    bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  )
  ids <- vapply(recipe$datasets, function(d) d$id, "")
  if (!length(ids)) {
    eng_jobs_release(jobs, "builder/now")
    eng_jobs_release(jobs, "builder/ahead")
    ws$plan_nodes <- bapp_plan_nodes(NULL)
    ws$plan <- NULL
    bapp_ws_forget_left_analyses(ws)
    return(invisible(FALSE))
  }
  current <- if (!is.null(ws$current) && ws$current %in% ids) {
    ws$current
  } else {
    ids[[1L]]
  }
  pre <- tryCatch(
    eng_precompute(jobs, "builder", recipe, current = current),
    error = function(e) {
      message("builder: ", conditionMessage(e))
      NULL
    }
  )
  if (is.null(pre)) {
    return(invisible(FALSE))
  }
  ws$plan_nodes <- bapp_plan_nodes(pre$plan)
  ws$plan <- pre$plan
  # an analysis the recipe no longer asks for starts afresh when it does again
  bapp_ws_forget_left_analyses(ws)
  invisible(bapp_ws_adopt(ws, pre$recipe))
}

# The data sets whose `ingest` is done have been read once: a file that is gone
# afterwards has been moved.
bapp_ws_note_read <- function(ws) {
  if (is.null(ws$jobs) || !length(ws$recipe$datasets)) {
    return(invisible(NULL))
  }
  plan <- tryCatch(
    eng_plan(bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))),
    error = function(e) NULL
  )
  if (is.null(plan)) {
    return(invisible(NULL))
  }
  for (d in ws$recipe$datasets) {
    key <- plan$nodes[[paste0(d$id, "/ingest")]]$key
    if (!is.null(key) && eng_result_exists(ws$jobs$cache, key)) {
      ws$read_before <- union(ws$read_before, d$id)
    }
  }
  invisible(NULL)
}

#' Take the engine's resolved data sets into the recipe
#'
#' What the engine filled in (defaults, the assay and layer, the format an
#' `.rds` turned out to have) is written into the recipe; the source keeps its
#' kind, its path and its identity. A change counts as a change of the recipe.
#' @param resolved The engine's recipe (of the data sets that could be read).
#' @return `TRUE` when the recipe changed.
#' @noRd
bapp_ws_adopt <- function(ws, resolved) {
  recipe <- ws$recipe
  changed <- FALSE
  for (d in resolved$datasets) {
    at <- match(d$id, vapply(recipe$datasets, function(x) x$id, ""))
    if (is.na(at)) {
      next
    }
    mine <- recipe$datasets[[at]]
    d$source <- utils::modifyList(mine$source, list(format = d$source$format))
    if (!identical(d, mine)) {
      recipe$datasets[[at]] <- d
      changed <- TRUE
    }
  }
  if (changed) {
    recipe <- eng_recipe_canon(recipe)
    if (!identical(recipe, ws$recipe)) {
      ws$recipe <- recipe
      ws$version <- ws$version + 1L
    } else {
      changed <- FALSE
    }
  }
  changed
}

# -- looking at the queue ----------------------------------------------------------------------

# What changes how the page looks: which tasks there are and the state of each.
bapp_task_signature <- function(tasks) {
  paste(tasks$key, tasks$state, tasks$tries, collapse = "|")
}

#' Look at the queue once
#'
#' Takes in what the workers finished, starts what can start, and tells the
#' pages what changed: `bld_state` when a task began or ended, `bld_jobs` as
#' far as it moved (at most every `ws$jobs_interval` seconds). Called by a
#' timer while the Builder runs, and by tests.
#' @return `TRUE` when the state changed.
#' @noRd
bapp_ws_tick <- function(ws) {
  bapp_ws_project_tick(ws)
  bapp_demo_idle_tick(ws)
  # what the checks of the pictures found is told to the pages at once
  if (bapp_ws_pictures_tick(ws)) {
    bapp_ws_publish(ws)
  }
  jobs <- ws$jobs
  if (is.null(jobs) || isTRUE(ws$closed)) {
    return(invisible(FALSE))
  }
  pending <- isTRUE(ws$refresh_pending)
  if (pending) bapp_ws_refresh(ws)
  tasks <- eng_jobs_poll(jobs)
  bapp_ws_note_ended(ws, tasks)
  bapp_ws_note_ran(ws, tasks)
  changed <- !identical(bapp_task_signature(tasks), ws$signature)
  if (changed) {
    bapp_ws_note_read(ws)
    bapp_ws_refresh(ws)
    ws$signature <- bapp_task_signature(eng_jobs_status(jobs))
  }
  changed <- changed || pending
  if (changed || ws$preview_dirty || bapp_preview_finished(ws)) {
    changed <- bapp_ws_previews(ws) || changed
  }
  if (changed) {
    bapp_ws_publish(ws)
  }
  bapp_ws_publish_progress(ws, force = changed)
  bapp_ws_picks_tick(ws)
  bapp_ws_build_tick(ws)
  invisible(changed)
}
