# Worker processes and the queue of tasks (spec 6.9).
#
# Two kinds of process only: the one that asks (the interface, or a script) and
# the workers that run steps, each a new process for one step that ends with it
# (R keeps the memory a big step used, so a worker that stayed would hold it
# while the next step is counted against the budget). The one exception is
# the steps that open a source read as one object: those of one data set run
# in one process so the file is read once (`R/eng_jobs_session.R`). A task is
# one step of one data set with its input key; the key is what identifies it. A
# result is "registered" by being in
# the cache, so there is nothing else to keep in step with: a result that comes
# back after the recipe changed lands under its own key and changes nothing for
# the new recipe.
#
# `jobs` is an environment made by `eng_jobs_start()`; everything below takes it
# first. Nothing here blocks except `eng_jobs_wait()`.

ENG_PRIORITY <- c(background = 1L, wanted = 2L)

#' Start the queue
#'
#' @param cache The cache directory the workers write into.
#' @param workers How many steps run at the same time (each in a process of its
#'   own); `eng_workers_default()` when not given.
#' @param budget The memory the running tasks may need together, in bytes
#'   (`eng_memory_budget()`): a task that would take them over it waits.
#' @param estimate `function(task, cache)`: the memory a task will need, in
#'   bytes (`eng_memory_estimate()`).
#' @param init `NULL` (load the installed package in each worker), or a
#'   function that makes the engine available in a worker.
#' @param tries How often a task is run when the worker process ends before it
#'   finished (a crash, the process killed).
#' @noRd
eng_jobs_start <- function(
  cache,
  workers = eng_workers_default(),
  init = NULL,
  tries = 2L,
  budget = eng_memory_budget(),
  estimate = eng_memory_estimate
) {
  workers <- as.integer(workers)
  stopifnot(workers >= 1L)
  profile <- paste0("cerebro-jobs-", Sys.getpid(), "-", eng_jobs_counter())
  jobs <- new.env(parent = emptyenv())
  jobs$cache <- cache
  jobs$workers <- workers
  jobs$tries <- as.integer(tries)
  jobs$budget <- budget
  jobs$estimate <- estimate
  jobs$profile <- profile
  jobs$tasks <- list()
  jobs$wanted <- list()
  jobs$stopped_keys <- character()
  jobs$order <- 0L
  jobs$stopped <- FALSE
  jobs$sessions <- list()
  jobs$session_count <- 0L
  jobs$session_grace <- getOption("cerebro.session_grace", 10)
  dir.create(file.path(cache, "res"), recursive = TRUE, showWarnings = FALSE)
  jobs$init <- init %||% eng_jobs_load_package
  jobs
}

eng_jobs_counter <- local({
  n <- 0L
  function() {
    n <<- n + 1L
    n
  }
})

# What a worker does to be able to run steps from the installed package.
eng_jobs_load_package <- function() {
  loadNamespace("CerebroNexus")
  invisible(NULL)
}

#' Stop the queue: the steps that run are asked to stop, and no step starts
#' @noRd
eng_jobs_stop <- function(jobs) {
  if (!jobs$stopped) {
    jobs$stopped <- TRUE
    for (task in jobs$tasks) {
      if (identical(task$state, "running")) {
        eng_cancel_request(jobs$cache, task$key)
        mirai::stop_mirai(task$job)
      }
    }
    eng_session_close_all(jobs)
  }
  invisible(NULL)
}

#' Ask for steps of a plan
#'
#' Wants the steps `targets` need and everything before them. `owner` is who
#' asks (one recipe, one button): each call replaces what that owner wanted
#' before, so a step nobody wants any more is dropped from the queue. A step
#' that is already running is left to finish, and its result stays in the cache.
#'
#' A step already in the cache is done at once; one that is queued or running
#' for someone else is not started twice, and takes the higher priority of the
#' two.
#'
#' @param priority `"wanted"` (the user waits for it) or `"background"`
#'   (computed ahead).
#' @return The keys of the steps wanted, invisibly.
#' @noRd
eng_jobs_want <- function(
  jobs,
  owner,
  plan,
  targets = NULL,
  priority = "wanted"
) {
  priority <- ENG_PRIORITY[[match.arg(priority, names(ENG_PRIORITY))]]
  ids <- if (is.null(targets)) {
    names(plan$nodes)
  } else {
    eng_plan_needed(plan, targets)
  }
  keys <- vapply(ids, function(id) plan$nodes[[id]]$key, "", USE.NAMES = FALSE)
  for (id in ids) {
    node <- plan$nodes[[id]]
    task <- jobs$tasks[[node$key]]
    if (is.null(task)) {
      jobs$order <- jobs$order + 1L
      task <- list(
        key = node$key,
        id = id,
        step = node$name,
        dataset = node$dataset %||% NA_character_,
        deps = vapply(
          node$deps,
          function(dep) plan$nodes[[dep]]$key,
          "",
          USE.NAMES = FALSE
        ),
        probe = plan$nodes[[paste0(node$dataset, "/probe")]]$key %||%
          NA_character_,
        shared = eng_task_shared(node, plan$recipe),
        recipe = plan$recipe,
        inputs = plan$inputs,
        steps = plan$steps,
        priority = priority,
        order = jobs$order,
        state = if (eng_result_exists(jobs$cache, node$key)) {
          "done"
        } else {
          "queued"
        },
        reused = eng_result_exists(jobs$cache, node$key),
        tries = 0L,
        memory = 0,
        error = NA_character_,
        job = NULL
      )
    } else if (identical(task$state, "queued")) {
      task$priority <- max(task$priority, priority)
    } else if (task$state %in% c("failed", "cancelled")) {
      # asked for again: another go
      task$state <- "queued"
      task$tries <- 0L
      task$error <- NA_character_
      task$priority <- priority
    }
    jobs$tasks[[node$key]] <- task
  }
  jobs$wanted[[owner]] <- unique(keys)
  jobs$stopped_keys <- setdiff(jobs$stopped_keys, keys)
  eng_jobs_drop_unwanted(jobs)
  eng_jobs_cancel_unwanted(jobs)
  eng_jobs_dispatch(jobs)
  invisible(keys)
}

# A queued step nobody wants is taken out of the queue; a finished one is
# forgotten too, since the cache has its result.
eng_jobs_drop_unwanted <- function(jobs) {
  wanted <- unique(unlist(jobs$wanted))
  for (key in setdiff(names(jobs$tasks), wanted)) {
    if (!jobs$tasks[[key]]$state %in% c("running")) {
      jobs$tasks[[key]] <- NULL
    }
  }
  invisible(NULL)
}

#' Stop wanting what an owner wanted
#' @noRd
eng_jobs_release <- function(jobs, owner) {
  jobs$wanted[[owner]] <- NULL
  eng_jobs_drop_unwanted(jobs)
  eng_jobs_cancel_unwanted(jobs)
  invisible(NULL)
}

# A step that runs for nobody now (the recipe changed under it): ask it to
# stop at its next check, so the worker is free for what is wanted.
eng_jobs_cancel_unwanted <- function(jobs) {
  for (key in names(jobs$tasks)) {
    task <- jobs$tasks[[key]]
    if (identical(task$state, "running") && !eng_jobs_is_wanted(jobs, key)) {
      eng_cancel_request(jobs$cache, key)
    }
  }
  invisible(NULL)
}

#' Stop tasks
#'
#' A queued task is taken out of the queue. A running one is asked to stop at its
#' next check (the worker then removes what it had written and takes the next
#' task); it is `cancelled` when it has. What is cancelled stops being wanted.
#' @param keys The keys of the tasks, or `NULL` for all. They are remembered
#'   as stopped: `eng_precompute()` does not ask for them again.
#' @noRd
eng_jobs_cancel <- function(jobs, keys = NULL) {
  keys <- keys %||% names(jobs$tasks)
  # what the user stopped is not started again by work ahead
  jobs$stopped_keys <- union(jobs$stopped_keys, keys)
  for (owner in names(jobs$wanted)) {
    jobs$wanted[[owner]] <- setdiff(jobs$wanted[[owner]], keys)
  }
  for (key in intersect(keys, names(jobs$tasks))) {
    if (identical(jobs$tasks[[key]]$state, "running")) {
      eng_cancel_request(jobs$cache, key)
    } else if (identical(jobs$tasks[[key]]$state, "queued")) {
      jobs$tasks[[key]] <- NULL
    }
  }
  invisible(NULL)
}

# The keys of steps that some owner still wants.
eng_jobs_is_wanted <- function(jobs, key) {
  any(vapply(jobs$wanted, function(keys) key %in% keys, NA))
}

# Takes in what the workers have finished and sends out what can start. Call it
# whenever convenient; it never waits.
eng_jobs_poll <- function(jobs) {
  for (key in names(jobs$tasks)) {
    task <- jobs$tasks[[key]]
    if (identical(task$state, "running") && !mirai::unresolved(task$job)) {
      jobs$tasks[[key]] <- eng_jobs_finish(jobs, task)
    }
  }
  eng_jobs_drop_unwanted(jobs)
  eng_jobs_dispatch(jobs)
  eng_session_sweep(jobs)
  invisible(eng_jobs_status(jobs))
}

# A worker answered, or its process ended.
eng_jobs_finish <- function(jobs, task) {
  answer <- task$job$data
  task$job <- NULL
  # an error value is the process itself ending: there is no answer then
  crashed <- mirai::is_error_value(answer)
  asked <- file.exists(eng_cancel_file(jobs$cache, task$key))
  eng_task_clear(jobs$cache, task$key)
  eng_jobs_session_free(jobs, task, crashed)
  reply <- if (crashed) list() else answer
  if (isTRUE(reply$cancelled) || asked && !isTRUE(reply$ok)) {
    task$state <- "cancelled"
    return(task)
  }
  if (crashed) {
    # the process itself went: the step may be fine, so try again, but only if
    # someone still wants it
    if (eng_jobs_is_wanted(jobs, task$key) && task$tries < jobs$tries) {
      task$state <- "queued"
    } else {
      task$state <- "failed"
      task$error <- sprintf(
        "the worker process ended while running %s (%s)",
        task$id,
        as.character(answer)
      )
    }
    return(task)
  }
  if (isTRUE(reply$ok) && eng_result_exists(jobs$cache, task$key)) {
    task$state <- "done"
  } else {
    task$state <- "failed"
    task$error <- reply$message %||% "the step wrote no result"
  }
  task
}

eng_jobs_dispatch <- function(jobs) {
  repeat {
    key <- eng_jobs_next(jobs)
    if (is.null(key)) {
      break
    }
    task <- jobs$tasks[[key]]
    # the steps that open a source go to the data set's session, a process that
    # has read the file already when it is there
    shared <- isTRUE(task$shared)
    session <- if (shared) jobs$sessions[[task$dataset]]
    need <- jobs$estimate(task, jobs$cache)
    counted <- max(need, session$memory %||% 0)
    # what the running tasks need together stays within the budget; a task that
    # does not fit waits, the ones behind it too (so it is not passed by
    # smaller ones for ever), unless nothing else runs: it then goes alone. A
    # session that waits for its next step gives its place when it must.
    fits <- function() {
      slots <- eng_jobs_running(jobs) + length(jobs$sessions)
      held <- eng_jobs_held(jobs, except = if (!is.null(session)) task$dataset)
      (!is.null(session) || slots < jobs$workers) &&
        (held == 0 || held + counted <= jobs$budget)
    }
    if (!eng_session_reclaim(jobs, fits, keep = if (shared) task$dataset)) {
      break
    }
    task$memory <- counted
    task$state <- "running"
    task$tries <- task$tries + 1L
    profile <- jobs$profile
    if (shared) {
      if (is.null(session)) {
        session <- eng_session_open(jobs, task$dataset)
      }
      session$memory <- counted
      session$busy <- key
      jobs$sessions[[task$dataset]] <- session
      profile <- session$profile
    }
    task$job <- mirai::mirai(
      {
        if (!isTRUE(.GlobalEnv$.cnx_worker_ready)) {
          init()
          assign(".cnx_worker_ready", TRUE, envir = .GlobalEnv)
        }
        # the function of the namespace the worker loaded, not a copy of this
        # process's: a worker that keeps its file in the engine's namespace
        # must run the steps in that one
        run <- getNamespace("CerebroNexus")$eng_jobs_run
        run(recipe, inputs, steps, id, cache, shared)
      },
      init = jobs$init,
      recipe = task$recipe,
      inputs = task$inputs,
      steps = task$steps,
      id = task$id,
      cache = jobs$cache,
      shared = shared,
      .compute = profile
    )
    jobs$tasks[[key]] <- task
  }
  invisible(NULL)
}

# How many tasks run in a process of their own (not in a session).
eng_jobs_running <- function(jobs) {
  sum(vapply(
    jobs$tasks,
    function(task) identical(task$state, "running") && !isTRUE(task$shared),
    NA
  ))
}

# What the running tasks and the live sessions are counted as, in bytes; the
# session of `except` is left out.
eng_jobs_held <- function(jobs, except = NULL) {
  tasks <- sum(vapply(
    jobs$tasks,
    function(task) {
      if (identical(task$state, "running") && !isTRUE(task$shared)) {
        task$memory
      } else {
        0
      }
    },
    0
  ))
  tasks + eng_session_held(jobs, except)
}

# A task of a session ended: the session waits for the next step, or goes when
# its process did, or when the last step that opens the source ended and no
# other asks for it.
eng_jobs_session_free <- function(jobs, task, crashed) {
  session <- jobs$sessions[[task$dataset]]
  if (!isTRUE(task$shared) || is.null(session)) {
    return(invisible(NULL))
  }
  session$busy <- NA_character_
  session$since <- Sys.time()
  jobs$sessions[[task$dataset]] <- session
  if (
    crashed ||
      identical(task$step, "expression") &&
        !eng_session_needed(jobs, task$dataset, but = task$key)
  ) {
    eng_session_close(jobs, task$dataset)
  }
  invisible(NULL)
}

# The queued step to start next: the ones whose dependencies are in the cache,
# those the user waits for first, then in the order they were asked for. A step
# that needs one that failed fails with it.
eng_jobs_next <- function(jobs) {
  ready <- list()
  for (key in names(jobs$tasks)) {
    task <- jobs$tasks[[key]]
    if (!identical(task$state, "queued")) {
      next
    }
    if (eng_result_exists(jobs$cache, key)) {
      jobs$tasks[[key]]$state <- "done"
      jobs$tasks[[key]]$reused <- TRUE
      next
    }
    states <- vapply(
      task$deps,
      function(dep) {
        if (eng_result_exists(jobs$cache, dep)) {
          "done"
        } else {
          jobs$tasks[[dep]]$state %||% "missing"
        }
      },
      ""
    )
    if (any(states %in% c("failed", "missing"))) {
      jobs$tasks[[key]]$state <- "failed"
      jobs$tasks[[key]]$error <- "a step it needs did not finish"
    } else if (all(states == "done")) {
      # its data set's session is busy with another step: it goes after it
      session <- if (isTRUE(task$shared)) jobs$sessions[[task$dataset]]
      if (is.null(session) || eng_session_idle(session)) {
        ready[[key]] <- task
      }
    }
  }
  if (!length(ready)) {
    return(NULL)
  }
  # a step whose session waits for it goes first: it costs no new process
  warm <- vapply(
    ready,
    function(task) {
      isTRUE(task$shared) && eng_session_idle(jobs$sessions[[task$dataset]])
    },
    NA
  )
  rank <- order(
    -warm,
    -vapply(ready, function(task) task$priority, 1L),
    vapply(ready, function(task) task$order, 1L)
  )
  names(ready)[rank[[1L]]]
}

#' What is happening
#'
#' @param owner `NULL` for all tasks, or one owner's.
#' @return A data frame in the order the tasks were asked for: `key`, `id`,
#'   `step`, `dataset`, `state` (`queued`, `running`, `done`, `failed`, `cancelled`),
#'   `priority`, `tries`, `memory` (what the task was
#'   counted as when it started, in bytes), `done` and `total` (how far a running
#'   step says it is; `NA` when it has not said), `phase`, `reused` (it was in the cache when asked for), `error`.
#' @noRd
eng_jobs_status <- function(jobs, owner = NULL) {
  tasks <- jobs$tasks
  if (!is.null(owner)) {
    tasks <- tasks[intersect(names(tasks), jobs$wanted[[owner]])]
  }
  tasks <- tasks[order(vapply(tasks, function(task) task$order, 1L))]
  progress <- lapply(tasks, function(task) {
    if (identical(task$state, "running")) {
      eng_progress_read(jobs$cache, task$key)
    }
  })
  data.frame(
    key = vapply(tasks, function(task) task$key, ""),
    id = vapply(tasks, function(task) task$id, ""),
    step = vapply(tasks, function(task) task$step, ""),
    dataset = vapply(tasks, function(task) task$dataset, ""),
    state = vapply(tasks, function(task) task$state, ""),
    priority = vapply(tasks, function(task) task$priority, 1L),
    tries = vapply(tasks, function(task) task$tries, 1L),
    memory = vapply(tasks, function(task) task$memory, 0),
    done = vapply(progress, function(p) as.numeric(p$done %||% NA), 0),
    total = vapply(progress, function(p) as.numeric(p$total %||% NA), 0),
    phase = vapply(progress, function(p) as.character(p$phase %||% NA), ""),
    reused = vapply(tasks, function(task) isTRUE(task$reused), NA),
    error = vapply(tasks, function(task) task$error, ""),
    row.names = NULL,
    stringsAsFactors = FALSE
  )
}

#' Wait until what an owner wanted is finished
#'
#' @return The status of that owner's tasks; `eng_jobs_wait` stops after
#'   `timeout` seconds, with whatever state things are in.
#' @noRd
eng_jobs_wait <- function(jobs, owner = NULL, timeout = Inf) {
  start <- Sys.time()
  repeat {
    status <- eng_jobs_poll(jobs)
    mine <- if (is.null(owner)) {
      status
    } else {
      status[status$key %in% jobs$wanted[[owner]], , drop = FALSE]
    }
    if (!any(mine$state %in% c("queued", "running"))) {
      return(mine)
    }
    if (as.numeric(difftime(Sys.time(), start, units = "secs")) > timeout) {
      return(mine)
    }
    Sys.sleep(0.02)
  }
}

# What a worker runs for a task: the plan made again from the recipe and the
# inputs, then the one step with whatever it needs that is not in the cache.
# The answer is small; errors of the step come back as an answer, so a mirai
# error value always means the process itself went.
eng_jobs_run <- function(recipe, inputs, steps, id, cache, shared = FALSE) {
  tryCatch(
    {
      # a process that stays for the next steps keeps the file it has read
      if (shared) {
        eng_read_cache_begin()
      }
      plan <- if (is.null(steps)) {
        eng_plan(recipe, inputs = inputs)
      } else {
        eng_plan(recipe, steps, inputs = inputs)
      }
      eng_run(plan, cache, targets = id)
      list(ok = TRUE)
    },
    eng_cancelled = function(e) list(ok = FALSE, cancelled = TRUE),
    error = function(e) list(ok = FALSE, message = conditionMessage(e))
  )
}
