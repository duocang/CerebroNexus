# What the page is told about the work in the background, and how it stops it
# (spec 6.9.3, 6.12.1).
#
# `bld_jobs` carries the tasks of the queue and how far each is. The queue's
# progress files change several times a second; the page needs a few updates a
# second, so the message is sent only when it differs from the last one and at
# most every `ws$jobs_interval` seconds. A message that was held back goes out
# at the next look, so the page ends on the last state. Cancelling asks the
# queue to stop; the state the page shows is the queue's (a step that has been
# asked to stop and still runs is `cancelling`), and nothing is kept on the
# page.

BAPP_JOBS_INTERVAL <- 0.25

#' Tell the pages how far the tasks are, when it is time to
#'
#' @param force Send even if the last message was a moment ago (a task began or
#'   ended).
#' @noRd
bapp_ws_publish_progress <- function(ws, force = FALSE) {
  payload <- bapp_jobs_message(ws$tasks())
  now <- ws$clock()
  if (identical(payload, ws$jobs_sent)) {
    return(invisible(FALSE))
  }
  if (!force && now - ws$jobs_sent_at < ws$jobs_interval) {
    return(invisible(FALSE))
  }
  ws$jobs_sent <- payload
  ws$jobs_sent_at <- now
  bapp_ws_publish_jobs(ws)
  invisible(TRUE)
}

# -- cancelling and asking again -------------------------------------------------------------

# The steps of a data set (all data sets when `dataset` is `NULL`) that have not
# finished and are wanted: the tasks that are queued or running, and the steps
# that read the source, which the queue has not been asked for yet because
# the one before is still running (`ingest` is only wanted once `probe` is
# done). Stopping the first must stop them all.
bapp_ws_cancellable <- function(ws, dataset = NULL) {
  nodes <- ws$plan_nodes
  tasks <- eng_jobs_status(ws$jobs)
  live <- tasks$key[tasks$state %in% c("queued", "running")]
  wanted <- nodes$step %in% BAPP_PIPELINE | nodes$key %in% live
  nodes <- nodes[wanted & !is.na(nodes$dataset), , drop = FALSE]
  if (!is.null(dataset)) {
    nodes <- nodes[nodes$dataset %in% dataset, , drop = FALSE]
  }
  nodes[
    !vapply(nodes$key, function(k) eng_result_exists(ws$jobs$cache, k), NA),
    ,
    drop = FALSE
  ]
}

#' Stop the tasks of a data set, or all of them
#'
#' A queued task leaves the queue; a running one is asked to stop at its next
#' check and ends as cancelled (the worker removes what it had written).
#' Whatever stopped is not started again until the user asks (`retry`) or the
#' recipe gives it another key.
#' @noRd
bapp_action_cancel <- function(ws, message, origin) {
  jobs <- bapp_ws_jobs(ws)
  if (is.null(jobs)) {
    return(list(ok = FALSE, error = "there is nothing running"))
  }
  dataset <- message$dataset
  if (!is.null(dataset) && !(is.character(dataset) && length(dataset) == 1L)) {
    return(list(ok = FALSE, error = "`dataset` is the id of a data set"))
  }
  nodes <- bapp_ws_cancellable(ws, dataset)
  if (!nrow(nodes)) {
    return(list(ok = TRUE, scope = "origin"))
  }
  for (i in seq_len(nrow(nodes))) {
    ws$ended[[nodes$key[[i]]]] <- list(
      id = nodes$id[[i]],
      step = nodes$step[[i]],
      dataset = nodes$dataset[[i]],
      state = "cancelled",
      error = NA_character_
    )
  }
  eng_jobs_cancel(jobs, nodes$key)
  # the page is told the tasks now, not at the next look: the bar and the task
  # list change together
  bapp_ws_publish_progress(ws, force = TRUE)
  list(ok = TRUE, scope = "all")
}

#' Ask again for what failed or was stopped
#'
#' `step` asks for one step again (an analysis, `analysis:markers`), with the
#' steps that could not be had without it.
#' @noRd
bapp_action_retry <- function(ws, message, origin) {
  jobs <- bapp_ws_jobs(ws)
  if (is.null(jobs)) {
    return(list(ok = FALSE, error = "there is nothing to ask for again"))
  }
  dataset <- message$dataset
  if (!is.null(dataset) && !(is.character(dataset) && length(dataset) == 1L)) {
    return(list(ok = FALSE, error = "`dataset` is the id of a data set"))
  }
  step <- message$step
  if (
    !is.null(step) &&
      !(is.character(step) && length(step) == 1L && !is.na(step))
  ) {
    return(list(ok = FALSE, error = "`step` is the name of a step"))
  }
  live <- eng_jobs_status(jobs)$key
  keys <- names(ws$ended)
  if (!is.null(dataset)) {
    keys <- keys[vapply(
      keys,
      function(k) identical(ws$ended[[k]]$dataset, dataset),
      NA
    )]
  }
  if (!is.null(step)) {
    # one step, and what cannot be had without it
    asked <- bapp_step_with_dependents(step)
    keys <- keys[vapply(
      keys,
      function(k) ws$ended[[k]]$step %in% asked,
      NA
    )]
  }
  running <- live[vapply(
    live,
    function(k) identical(jobs$tasks[[k]]$state, "running"),
    NA
  )]
  bapp_ws_forget(ws, setdiff(keys, running))
  bapp_ws_publish_progress(ws, force = TRUE)
  list(ok = TRUE, scope = "all")
}

# Whatever is known of these steps having failed or been stopped is dropped:
# the next look asks for them again.
bapp_ws_forget <- function(ws, keys) {
  jobs <- bapp_ws_jobs(ws)
  if (is.null(jobs) || !length(keys)) {
    return(invisible(NULL))
  }
  for (key in keys) {
    ws$ended[[key]] <- NULL
    jobs$tasks[[key]] <- NULL
  }
  jobs$stopped_keys <- setdiff(jobs$stopped_keys, keys)
  bapp_ws_refresh(ws)
  invisible(NULL)
}

# -- the timer ------------------------------------------------------------------------------

#' Look at the queue every `interval` seconds while the Builder runs
#'
#' One timer for the workspace, not one per page: a build goes on when the page
#' is closed. It orders nothing; each look is `bapp_ws_tick()`, which is the same
#' whenever it is called.
#' @noRd
bapp_ws_start_ticker <- function(ws, interval = 0.25) {
  if (isTRUE(ws$ticking)) {
    return(invisible(NULL))
  }
  ws$ticking <- TRUE
  step <- function() {
    if (isTRUE(ws$closed)) {
      ws$ticking <- FALSE
      return(invisible(NULL))
    }
    tryCatch(
      {
        # the queue is set up on the first look, not on the first data set
        # the user adds (which would hold up the page for a moment)
        bapp_ws_jobs(ws)
        bapp_ws_tick(ws)
      },
      error = function(e) message("builder: ", conditionMessage(e))
    )
    # cnx-rules: allow no-later-order (a fixed timer: it orders nothing)
    later::later(step, interval)
  }
  # cnx-rules: allow no-later-order (a fixed timer: it orders nothing)
  later::later(step, interval)
  invisible(NULL)
}
