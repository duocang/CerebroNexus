# The in-process executor and the cache of step results (spec 6.6).
#
# `<cache>/res/<key>/` holds what a step wrote and `step.json`, which says
# which step, which version and which keys it was made from. A result appears
# whole or not at all: the step writes into `<key>.tmp-<pid>` and the directory
# is renamed when it is finished. A directory without `step.json` is not a
# result and is made again.

eng_result_dir <- function(cache, key) {
  file.path(cache, "res", key)
}

# Whether the cache holds the result of `key`.
eng_result_exists <- function(cache, key) {
  file.exists(file.path(eng_result_dir(cache, key), "step.json"))
}

#' Run a plan
#'
#' Runs the steps of `plan` that `targets` need (all by default) one after the
#' other, in an order in which every step comes after the steps it needs. A
#' step whose key is in the cache is not run.
#'
#' @param plan A plan from `eng_plan()`.
#' @param cache The cache directory.
#' @param targets Ids of the steps wanted; `NULL` for all.
#' @param progress `NULL`, or `function(event)` called with
#'   `list(id, name, status)` where status is `"start"`, `"done"`, `"reused"`
#'   or `"failed"`.
#' @return For each step run or reused, by id: `list(id, key, dir, reused)`.
#' @noRd
eng_run <- function(plan, cache, targets = NULL, progress = NULL) {
  ids <- if (is.null(targets)) {
    names(plan$nodes)
  } else {
    eng_plan_needed(plan, targets)
  }
  dir.create(file.path(cache, "res"), recursive = TRUE, showWarnings = FALSE)
  results <- list()
  for (id in ids) {
    node <- plan$nodes[[id]]
    notify <- function(status) {
      if (is.function(progress)) {
        progress(list(id = id, name = node$name, status = status))
      }
    }
    dir <- eng_result_dir(cache, node$key)
    if (eng_result_exists(cache, node$key)) {
      results[[id]] <- list(id = id, key = node$key, dir = dir, reused = TRUE)
      eng_cache_touch(cache, node$key)
      notify("reused")
      next
    }
    if (is.null(node$step$run)) {
      eng_abort(
        sprintf("the step %s has no implementation yet", node$name),
        class = "eng_step_unimplemented",
        step = node$name
      )
    }
    notify("start")
    eng_run_step(plan, node, dir, results, notify, cache)
    results[[id]] <- list(id = id, key = node$key, dir = dir, reused = FALSE)
    eng_cache_touch(cache, node$key)
    notify("done")
  }
  results
}

eng_run_step <- function(plan, node, dir, results, notify, cache) {
  tmp <- paste0(dir, ".tmp-", Sys.getpid())
  unlink(tmp, recursive = TRUE)
  dir.create(tmp, recursive = TRUE)
  on.exit(unlink(tmp, recursive = TRUE), add = TRUE) # gone after a rename
  # a step of one data set sees the steps it needs by their own names; a step
  # of the whole recipe needs steps of several data sets, so it sees full ids
  deps <- stats::setNames(
    lapply(node$deps, function(id) results[[id]]$dir),
    if (identical(node$step$scope, "recipe")) {
      node$deps
    } else {
      sub("^[^/]*/", "", node$deps)
    }
  )
  dataset <- if (is.null(node$dataset)) {
    NULL
  } else {
    Find(function(d) identical(d$id, node$dataset), plan$recipe$datasets)
  }
  hooks <- eng_task_hooks(cache, node$key)
  on.exit(eng_task_clear(cache, node$key), add = TRUE)
  ctx <- list(
    name = node$name,
    key = node$key,
    dataset = dataset,
    recipe = plan$recipe,
    dir = tmp,
    deps = deps,
    input = if (isTRUE(node$step$input) && !is.null(node$dataset)) {
      plan$inputs[[node$dataset]][[node$name]]
    },
    progress = hooks$progress,
    check = hooks$check
  )
  cancelled <- FALSE
  started <- proc.time()[["elapsed"]]
  tryCatch(
    node$step$run(ctx),
    # (a handler's own errors would be met by the handlers after it)
    eng_cancelled = function(e) cancelled <<- TRUE,
    error = function(e) {
      notify("failed")
      eng_abort(
        sprintf("step %s failed: %s", node$name, conditionMessage(e)),
        class = "eng_step_failed",
        step = node$name,
        key = node$key,
        parent = e
      )
    }
  )
  if (cancelled) {
    notify("cancelled")
    eng_abort(
      sprintf("step %s was cancelled", node$name),
      class = "eng_cancelled",
      step = node$name,
      key = node$key
    )
  }
  description <- list(
    step = node$name,
    version = node$step$version,
    key = node$key,
    seconds = round(proc.time()[["elapsed"]] - started, 3),
    deps = stats::setNames(
      as.list(vapply(
        node$deps,
        function(id) plan$nodes[[id]]$key,
        character(1)
      )),
      sub("^[^/]*/", "", node$deps)
    )
  )
  writeBin(
    charToRaw(enc2utf8(paste0(cnx_to_json(description), "\n"))),
    file.path(tmp, "step.json")
  )
  eng_cache_store(tmp, dir)
  invisible(dir)
}
