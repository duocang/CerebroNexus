# What the Builder tells the page (spec 6.11, 6.12): the state of the workspace
# as plain lists. Everything here is a pure function of the recipe, the
# problems and the tasks; nothing sends anything (that is `bapp_sync.R`).

# The states a data set shows in the data set bar (spec 6.11), in the order the
# page lists them: the two that wait or read the file's head, the two that can
# be configured (`configurable` from when the head is read; whether the values
# of the metadata are written yet is `values`, not a state), and the four that
# need the user.
BAPP_STATUSES <- c(
  "queued",
  "probing",
  "configurable",
  "ready",
  "blocked",
  "failed",
  "changed",
  "relink"
)

# The steps that make a data set usable: its state follows them.
BAPP_PIPELINE <- c("probe", "ingest", "expression")

# The steps of the optional analyses are named `analysis:<name>`.
BAPP_ANALYSIS_PREFIX <- "analysis:"

# Problems of the source file itself: while one stands the data set is not read.
BAPP_SOURCE_CODES <- c("BI-S01", "BI-S02", "BI-S03", "BI-S04", "BI-S05")

#' No tasks: the shape `eng_jobs_status()` gives, with no rows
#' @noRd
bapp_tasks_empty <- function() {
  data.frame(
    key = character(),
    id = character(),
    step = character(),
    dataset = character(),
    state = character(),
    done = numeric(),
    total = numeric(),
    phase = character(),
    reused = logical(),
    error = character(),
    stringsAsFactors = FALSE
  )
}

# NA is JSON null.
bapp_null <- function(x) {
  if (length(x) == 1L && is.na(x)) NULL else x
}

#' The problems as a list of lists, one each
#'
#' The level is `blocking` or `warning`, as `eng_issues()` gives it. A problem
#' of the output and not of one data set has no `dataset`.
#' @noRd
bapp_issue_rows <- function(issues) {
  unname(lapply(seq_len(nrow(issues)), function(i) {
    list(
      code = issues$code[[i]],
      level = issues$level[[i]],
      dataset = bapp_null(issues$dataset[[i]]),
      field = issues$field[[i]],
      message = issues$message[[i]],
      fact = issues$fact[[i]],
      acknowledged = isTRUE(issues$acknowledged[[i]])
    )
  }))
}

# The state of one step of a data set, `NA` when there is no such task.
bapp_step_state <- function(mine, step) {
  state <- mine$state[mine$step == step]
  if (length(state)) state[[length(state)]] else NA_character_
}

# The code of the problem "this data set could not be read" (or a step of it
# failed, or was stopped). The engine lists problems of the recipe and of what
# was staged; a read that went wrong is neither, it is what the queue says, so
# the Builder adds it to the list (a data set that failed blocks the build like
# any other blocking problem, and the status bar counts it).
BAPP_READ_FAILED <- "BI-S11"

#' The problems with one more for each data set whose reading failed
#'
#' @param issues The problems of the recipe (`eng_issues()`).
#' @param recipe The recipe, for the order and the ids of its data sets.
#' @param tasks The tasks as the data sets see them.
#' @noRd
bapp_issues_with_failed <- function(issues, recipe, tasks) {
  rows <- list()
  for (d in recipe$datasets) {
    s <- bapp_dataset_status(d$id, issues, tasks)
    if (!identical(s$status, "failed")) {
      next
    }
    rows[[length(rows) + 1L]] <- data.frame(
      code = BAPP_READ_FAILED,
      level = "blocking",
      dataset = d$id,
      field = "source",
      message = s$detail %||% "the data set could not be read",
      fact = "failed",
      acknowledged = FALSE,
      stringsAsFactors = FALSE
    )
  }
  if (!length(rows)) {
    return(issues)
  }
  rbind(issues, do.call(rbind, rows))
}

#' The status of a data set, and what to say about it
#'
#' From the problems of the recipe and the tasks of the queue; both are looked
#' at again whenever either changes, so nothing is remembered between calls.
#' The order decides which of several true things is shown: an error, a source
#' that cannot be read, the head being read or waiting, a source that has
#' changed, a problem that blocks the build, and last how far the data set is:
#' configurable from when `probe` is done (the columns and the projections are
#' known), then ready when the expression is written. Whether `ingest` has
#' written the values of the metadata is `values`; the page offers what needs
#' them (colours, the preview, the defaults) when it has. A data set that has
#' no task yet is queued.
#' @return `list(status, detail, values)`; `detail` is text for the page or
#'   `NULL`, `values` is `TRUE` when `ingest` is done.
#' @noRd
bapp_dataset_status <- function(id, issues, tasks) {
  mine_issues <- issues[issues$dataset %in% id, , drop = FALSE]
  blocking <- mine_issues[mine_issues$level == "blocking", , drop = FALSE]
  mine <- tasks[tasks$dataset %in% id, , drop = FALSE]
  # a step asked to stop that still runs is still working on the data set
  mine$state[mine$state == "cancelling"] <- "running"
  pipeline <- mine[mine$step %in% BAPP_PIPELINE, , drop = FALSE]
  values <- identical(bapp_step_state(pipeline, "ingest"), "done")
  say <- function(status, detail = NULL) {
    list(status = status, detail = detail, values = values)
  }

  # an analysis that failed is the analysis's: the data set is as usable as it
  # was, and the page says which analysis failed (B-15)
  failed <- mine[
    mine$state == "failed" & !startsWith(mine$step, BAPP_ANALYSIS_PREFIX),
    ,
    drop = FALSE
  ]
  if (nrow(failed)) {
    text <- failed$error[!is.na(failed$error) & nzchar(failed$error)]
    return(say(
      "failed",
      if (length(text)) text[[1L]] else sprintf("%s failed", failed$step[[1L]])
    ))
  }
  if (any(pipeline$state == "cancelled")) {
    step <- pipeline$step[pipeline$state == "cancelled"][[1L]]
    return(say(
      "failed",
      if (identical(step, "expression")) {
        "Writing the expression matrix was cancelled"
      } else {
        "Reading the file was cancelled"
      }
    ))
  }
  if ("BI-S07" %in% blocking$code) {
    return(say("relink", blocking$message[blocking$code == "BI-S07"][[1L]]))
  }
  at_source <- blocking$code %in% c(BAPP_SOURCE_CODES, "BI-S10")
  if (any(at_source)) {
    return(say("blocked", blocking$message[at_source][[1L]]))
  }

  # the head is read: `probe` is done, or a step that comes after it is
  probe <- bapp_step_state(pipeline, "probe")
  head <- identical(probe, "done") || values
  if (!head) {
    if (identical(probe, "running")) {
      return(say("probing"))
    }
    return(say("queued"))
  }
  changed <- mine_issues[
    mine_issues$code == "BI-S06" & !mine_issues$acknowledged,
    ,
    drop = FALSE
  ]
  if (nrow(changed)) {
    return(say("changed", changed$message[[1L]]))
  }
  if (nrow(blocking)) {
    return(say("blocked", blocking$message[[1L]]))
  }
  if (identical(bapp_step_state(pipeline, "expression"), "done")) {
    say("ready")
  } else {
    say("configurable")
  }
}

#' What the build button may do
#'
#' It is offered when no problem blocks the build, no build is running (BC-06)
#' and the values of the metadata of every data set are written (spec 6.11:
#' `ingest` has no status of its own, so the button waits for it instead). That
#' wait is not a problem of the recipe, so `blocking` does not count it.
#' `warnings` are the warnings the user has not acknowledged.
#' @param values_pending `TRUE` when some data set's `values` is still pending.
#' @noRd
bapp_build_state <- function(
  issues,
  running = FALSE,
  extra = list(),
  values_pending = FALSE
) {
  blocking <- sum(issues$level == "blocking")
  c(
    list(
      enabled = blocking == 0L && !isTRUE(running) && !isTRUE(values_pending),
      blocking = blocking,
      warnings = sum(issues$level == "warning" & !issues$acknowledged),
      running = isTRUE(running)
    ),
    extra
  )
}

#' The `bld_state` message
#'
#' `recipe` is the recipe as the JSON text that goes to `recipe.json`, so the
#' page and the file cannot differ; `version` counts the changes made to it.
#' @noRd
bapp_state_message <- function(
  recipe,
  version,
  issues,
  tasks = bapp_tasks_empty(),
  running = FALSE,
  build = list(),
  previews = list(),
  preview_errors = list(),
  heads = list(),
  pictures = list(),
  contents = list(),
  attached = list(),
  files = list(),
  metas = list()
) {
  datasets <- unname(lapply(recipe$datasets, function(d) {
    s <- bapp_dataset_status(d$id, issues, tasks)
    list(
      id = d$id,
      name = d$name,
      status = s$status,
      detail = s$detail,
      values = if (s$values) "ready" else "pending",
      columns = heads[[d$id]]$columns,
      reductions = heads[[d$id]]$reductions,
      assays = heads[[d$id]]$assays,
      detected = heads[[d$id]]$detected,
      pictures = unname(pictures[[d$id]] %||% list()),
      preview = previews[[d$id]],
      preview_error = preview_errors[[d$id]],
      content = contents[[d$id]],
      attached = attached[[d$id]],
      files = unname(files[[d$id]] %||% list()),
      meta = metas[[d$id]]
    )
  }))
  values_pending <- any(vapply(
    datasets,
    function(d) identical(d$values, "pending"),
    NA
  ))
  list(
    version = version,
    recipe = eng_recipe_json(recipe),
    issues = bapp_issue_rows(issues),
    datasets = datasets,
    build = bapp_build_state(issues, running, build, values_pending)
  )
}

# The text of what a step is doing; none when it said nothing.
bapp_phase <- function(x) {
  if (length(x) != 1L || is.na(x) || !nzchar(x)) NULL else x
}

#' The `bld_jobs` message: the tasks and how far they are
#'
#' `progress` is the share done, `NULL` while a task has not said.
#' @noRd
bapp_jobs_message <- function(tasks) {
  list(
    jobs = unname(lapply(seq_len(nrow(tasks)), function(i) {
      done <- tasks$done[[i]]
      total <- tasks$total[[i]]
      list(
        id = tasks$key[[i]],
        step = tasks$step[[i]],
        dataset = bapp_null(tasks$dataset[[i]]),
        state = tasks$state[[i]],
        cached = isTRUE(tasks$reused[[i]]),
        # a thousandth is finer than a page can show; a rounded number is
        # also the same from one look to the next while little changes
        progress = if (is.na(done) || is.na(total) || total <= 0) {
          NULL
        } else {
          round(min(1, done / total), 3)
        },
        phase = bapp_phase(tasks$phase[[i]]),
        error = if (!is.na(tasks$error[[i]]) && nzchar(tasks$error[[i]])) {
          tasks$error[[i]]
        }
      )
    }))
  )
}
