# The Build button and what follows it (spec 6.7, 6.11).
#
# "Build" waits for the steps that are not done, then runs `assemble` and
# `package` through the same queue as everything else, and publishes. The work
# ahead is done by then, so what is left is short; the publishing itself is
# `buildCerebro()` on the same cache, in a process of its own (the copies of
# dozens of data sets must not hold up the page), where every step is found
# done. The keys of the steps the queue ran since the last build are given to
# it (`ran`), so the report says they were run and not taken from the cache.
# The state of the build is the workspace's (`ws$build`); the page
# is told its phase in `bld_state.build` and keeps nothing of its own.
#
# The folder is asked for once: a recipe that has an `output$dir` builds into
# it, and a second build does not ask. The login accounts live in this
# process's memory (`ws$accounts`) and nowhere else: not in the recipe, not on
# disk, not in a message to the page (it is told the user names only).

BAPP_BUILD_RUNNING <- c("locating", "waiting", "running", "publishing")

bapp_build_init <- function(ws) {
  ws$build <- list(phase = "idle", error = NULL, result = NULL)
  ws$build_job <- NULL
  ws$ran <- list()
  ws$spent <- list()
  ws$accounts <- list()
  ws$app <- NULL
  ws$pickers$output_folder <- bapp_picked_output
  invisible(ws)
}

bapp_build_running <- function(ws) {
  ws$build$phase %in% BAPP_BUILD_RUNNING
}

#' What `bld_state.build` says beyond what the problems say
#' @noRd
bapp_build_extra <- function(ws) {
  result <- ws$build$result
  list(
    phase = ws$build$phase,
    error = ws$build$error,
    # the user names; the passwords are not sent to anyone
    accounts = as.list(vapply(ws$accounts, function(a) a$username, "")),
    result = if (!is.null(result)) {
      list(
        # a demonstration shows no folder of the server: the name of the result
        path = if (is.null(ws$demo)) result$path else basename(result$path),
        kind = result$kind,
        datasets = result$datasets,
        url = ws$app$url,
        # why the app did not come up, when it did not
        app_error = ws$app$error,
        # what the report says of the build (spec 6.7.3): the warnings and the
        # files of the app that are not inside a data set
        notes = ws$build$details$warnings %||% list(),
        files = ws$build$details$members %||% list()
      )
    }
  )
}

# -- the actions --------------------------------------------------------------------------

#' `build`: build what the recipe describes
#' @noRd
bapp_action_build <- function(ws, message, origin) {
  refuse <- function(why) list(ok = FALSE, error = why, scope = "origin")
  if (is.null(bapp_ws_jobs(ws))) {
    return(refuse("this Builder has no engine to build with"))
  }
  if (bapp_build_running(ws)) {
    return(refuse("a build is running"))
  }
  # a data set that failed is also a blocking problem; the more exact words come first
  failed <- bapp_build_failed_datasets(ws)
  if (length(failed)) {
    return(refuse(sprintf(
      "%s could not be read; try again or take it out",
      paste(failed, collapse = ", ")
    )))
  }
  issues <- bapp_ws_issues(ws)
  blocking <- sum(issues$level == "blocking")
  if (blocking > 0L) {
    return(refuse(
      if (blocking == 1L) {
        "1 item needs attention before the build"
      } else {
        sprintf("%d items need attention before the build", blocking)
      }
    ))
  }
  if (isTRUE(ws$recipe$output$login) && !length(ws$accounts)) {
    return(refuse("the app asks for a login: add at least one account"))
  }
  ws$build <- list(phase = "idle", error = NULL, result = NULL)
  # a demonstration builds into the visitor's own folder and does not ask
  if (is.null(ws$demo) && is.null(ws$recipe$output$dir)) {
    if (length(ws$picks)) {
      return(refuse("a dialog is open already"))
    }
    ws$build$phase <- "locating"
    pick <- bapp_pick_start("output_folder")
    pick$origin <- origin
    ws$picks[["current"]] <- pick
    if (is.null(pick$process)) {
      bapp_ws_picks_tick(ws)
    }
  } else {
    bapp_build_begin(ws)
  }
  list(ok = TRUE, scope = "all")
}

# The names of the data sets that failed to be read.
bapp_build_failed_datasets <- function(ws) {
  state <- bapp_ws_state(ws)
  bad <- vapply(state$datasets, function(d) identical(d$status, "failed"), NA)
  vapply(state$datasets[bad], function(d) d$name, "")
}

# The folder the user chose: it is the recipe's `output$dir` from now on, and
# when a build waited for it, the build goes on.
bapp_picked_output <- function(ws, paths, error = NULL, pick = list()) {
  waiting <- identical(ws$build$phase, "locating")
  if (!length(paths)) {
    if (waiting) {
      ws$build$phase <- "idle"
      ws$build$error <- error
    }
    return(NULL)
  }
  reply <- bapp_ws_set(ws, c("output", "dir"), paths[[1L]])
  if (waiting) {
    if (reply$ok) {
      bapp_build_begin(ws)
    } else {
      ws$build$phase <- "idle"
      ws$build$error <- reply$error
    }
  }
  reply
}

bapp_build_begin <- function(ws) {
  bapp_app_stop(ws)
  if (!is.null(ws$demo)) {
    bapp_demo_clear(ws)
  }
  ws$build <- list(phase = "waiting", error = NULL, result = NULL)
  ws$build_job <- NULL
  bapp_ws_build_tick(ws)
  invisible(NULL)
}

#' `add_account`: a login account, kept in memory for this run
#' @noRd
bapp_action_add_account <- function(ws, message, origin) {
  account <- list(
    username = message$username %||% "",
    password = message$password %||% ""
  )
  checked <- tryCatch(
    eng_login_accounts(list(account)),
    error = function(e) e
  )
  if (inherits(checked, "error")) {
    return(list(
      ok = FALSE,
      error = conditionMessage(checked),
      scope = "origin"
    ))
  }
  users <- vapply(ws$accounts, function(a) a$username, "")
  ws$accounts <- c(
    ws$accounts[!users %in% account$username],
    list(list(username = account$username, password = account$password))
  )
  if (length(ws$accounts) > ENG_LOGIN_MAX_ACCOUNTS) {
    ws$accounts <- ws$accounts[-length(ws$accounts)]
    return(list(
      ok = FALSE,
      error = sprintf("at most %d accounts", ENG_LOGIN_MAX_ACCOUNTS),
      scope = "origin"
    ))
  }
  list(ok = TRUE, scope = "all")
}

#' `remove_account`
#' @noRd
bapp_action_remove_account <- function(ws, message, origin) {
  users <- vapply(ws$accounts, function(a) a$username, "")
  ws$accounts <- ws$accounts[!users %in% message$username]
  list(ok = TRUE, scope = "all")
}

#' `reveal`: show the folder of the result in the system's file manager
#' @noRd
bapp_action_reveal <- function(ws, message, origin) {
  path <- ws$build$result$path
  if (is.null(path)) {
    return(list(ok = FALSE, error = "nothing has been built", scope = "origin"))
  }
  # the answer says when it did not work; nothing changed either way
  shown <- tryCatch(
    {
      getOption("cerebro.builder.reveal", bapp_reveal)(path)
      NULL
    },
    error = function(e) conditionMessage(e)
  )
  list(ok = is.null(shown), error = shown, scope = "origin")
}

#' `report`: the text of the report of the last build
#'
#' The page copies it. It is the report the build made (no absolute paths, no
#' machine names, no passwords), as the JSON text `eng_report_json()` gives.
#' @noRd
bapp_action_report <- function(ws, message, origin) {
  text <- ws$build$report
  if (is.null(text)) {
    return(list(ok = FALSE, error = "nothing has been built", scope = "origin"))
  }
  list(ok = TRUE, scope = "origin", text = text)
}

# -- looking at the build -----------------------------------------------------------------

# Called by `bapp_ws_tick()`: where is the build, and what is the next step.
bapp_ws_build_tick <- function(ws) {
  before <- ws$build$phase
  switch(
    ws$build$phase,
    waiting = bapp_build_wait(ws),
    running = bapp_build_look(ws),
    publishing = bapp_build_published(ws),
    NULL
  )
  bapp_app_tick(ws)
  if (!identical(before, ws$build$phase)) {
    bapp_ws_publish(ws)
  }
  invisible(NULL)
}

bapp_build_fail <- function(ws, why) {
  jobs <- bapp_ws_jobs(ws)
  if (!is.null(jobs)) {
    eng_jobs_release(jobs, "build")
  }
  ws$build <- list(phase = "failed", error = why, result = NULL)
  ws$build_job <- NULL
  invisible(NULL)
}

# The recipe the build runs: the engine's, and in a demonstration the folder of
# the visitor as its output (the recipe the page sees names none).
bapp_build_recipe <- function(ws) {
  recipe <- bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  if (!is.null(ws$demo)) {
    recipe$output$dir <- bapp_demo_out(ws)
  }
  recipe
}

# How far the result is checked before it is published: a public demonstration
# checks every file, not only that the files are there (spec 6.13).
bapp_build_validation <- function(ws) {
  if (is.null(ws$demo)) "manifest" else "full"
}

# The steps before `assemble` are the work ahead's; when the plan has the
# whole build in it (every data set has the inputs of its `assemble`), the
# steps that are left are asked for.
bapp_build_wait <- function(ws) {
  jobs <- bapp_ws_jobs(ws)
  failed <- bapp_build_failed_datasets(ws)
  if (length(failed)) {
    return(bapp_build_fail(
      ws,
      sprintf("%s could not be read", paste(failed, collapse = ", "))
    ))
  }
  issues <- bapp_ws_issues(ws)
  if (any(issues$level == "blocking")) {
    return(bapp_build_fail(
      ws,
      "a problem that needs attention came up while the build waited"
    ))
  }
  # a data set is ready when its expression is written: only then the plan
  # holds the inputs of its `assemble` (and so the keys the build will use)
  state <- bapp_ws_state(ws)
  if (
    !all(vapply(state$datasets, function(d) identical(d$status, "ready"), NA))
  ) {
    return(invisible(NULL))
  }
  bapp_ws_refresh(ws)
  plan <- ws$plan
  # an analysis that ended without a result is left out (unless the user asked
  # that the analyses must succeed: then it is a blocking problem and the
  # build did not start); the report says so
  left <- bapp_analyses_left_out(ws)
  recipe <- bapp_build_recipe(ws)
  if (length(left) && !is.null(plan)) {
    recipe <- bapp_analyses_strip(recipe, left)
    plan <- eng_plan(recipe, inputs = plan$inputs)
  }
  ids <- vapply(recipe$datasets, function(d) d$id, "")
  app <- !is.null(recipe$output$dir) &&
    !identical(recipe$output$kind %||% "app", "datasets")
  targets <- c(paste0(ids, "/assemble"), if (app) "package")
  if (is.null(plan) || !all(targets %in% names(plan$nodes))) {
    return(invisible(NULL))
  }
  needed <- eng_plan_needed(plan, targets)
  keys <- vapply(needed, function(id) plan$nodes[[id]]$key, "")
  forget <- keys[keys %in% c(jobs$stopped_keys, names(ws$ended))]
  bapp_ws_forget(ws, forget)
  ws$build_job <- list(
    recipe = recipe,
    keys = keys,
    started = ws$clock(),
    left_out = bapp_analyses_report_notes(left)
  )
  eng_jobs_want(jobs, "build", plan, targets)
  ws$build$phase <- "running"
  invisible(NULL)
}

# The steps of the build are in the queue: done, or stopped, or failed.
bapp_build_look <- function(ws) {
  jobs <- bapp_ws_jobs(ws)
  job <- ws$build_job
  keys <- job$keys
  done <- vapply(keys, function(k) eng_result_exists(jobs$cache, k), NA)
  if (all(done)) {
    return(bapp_build_publish(ws))
  }
  # a step that was cancelled is what the user asked for; the steps that needed
  # it end as failed too, and must not hide that
  cancelled <- vapply(
    keys,
    function(k) identical(ws$ended[[k]]$state, "cancelled"),
    NA
  )
  if (any(cancelled)) {
    return(bapp_build_fail(ws, "the build was cancelled"))
  }
  tasks <- eng_jobs_status(jobs)
  failed <- tasks[tasks$key %in% keys & tasks$state == "failed", ]
  if (nrow(failed)) {
    # the queue may have failed an analysis since the workspace last looked;
    # what is left out is told from what it remembers
    bapp_ws_note_ended(
      ws,
      failed[startsWith(failed$step, BAPP_ANALYSIS_PREFIX), , drop = FALSE]
    )
  }
  if (nrow(failed) && bapp_build_may_leave_out(ws, failed)) {
    # analyses that ended while the build waited: the build goes on without
    # them, from the plan that has none of them
    eng_jobs_release(jobs, "build")
    ws$build_job <- NULL
    # the steps that failed because they needed an analysis (`assemble`) are
    # not the data set's: the plan without the analysis has others
    bapp_ws_forget(
      ws,
      failed$key[!startsWith(failed$step, BAPP_ANALYSIS_PREFIX)]
    )
    ws$build$phase <- "waiting"
    return(invisible(NULL))
  }
  if (nrow(failed)) {
    return(bapp_build_fail(
      ws,
      sprintf(
        "%s failed: %s",
        failed$step[[1L]],
        if (is.na(failed$error[[1L]])) "no reason given" else failed$error[[1L]]
      )
    ))
  }
  if (any(keys %in% names(ws$ended))) {
    return(bapp_build_fail(ws, "the build was cancelled"))
  }
  invisible(NULL)
}

# Whether the build can go on without what failed: every analysis that failed
# is one the queue has told the workspace about and the data set does not need
# to succeed, and the other steps that failed (the ones that needed the
# analysis, `assemble` first) are not in the plan the build would have without
# those analyses.
bapp_build_may_leave_out <- function(ws, failed) {
  is_analysis <- startsWith(failed$step, BAPP_ANALYSIS_PREFIX)
  if (!any(is_analysis)) {
    return(FALSE)
  }
  left <- bapp_analyses_left_out(ws)
  analysis <- bapp_analysis_name(failed$step[is_analysis])
  covered <- vapply(
    seq_along(analysis),
    function(i) {
      !is.null(left[[failed$dataset[is_analysis][[i]]]][[analysis[[i]]]])
    },
    NA
  )
  if (!all(covered)) {
    return(FALSE)
  }
  if (all(is_analysis) || is.null(ws$plan)) {
    return(all(is_analysis))
  }
  recipe <- bapp_analyses_strip(
    bapp_engine_recipe(ws$recipe, bapp_ws_home(ws)),
    left
  )
  plan <- eng_plan(recipe, inputs = ws$plan$inputs)
  keys <- vapply(plan$nodes, function(n) n$key %||% "", "")
  !any(failed$key[!is_analysis] %in% keys)
}

# What the process that publishes runs: `buildCerebro()` on the cache the queue
# filled. The answer is small (the report as text, not the build object).
bapp_publish_run <- function(
  recipe,
  cache,
  accounts,
  ran,
  left_out = list(),
  validation = "manifest"
) {
  tryCatch(
    {
      built <- buildCerebro(
        recipe,
        cache = cache,
        accounts = accounts,
        progress = FALSE,
        ran = ran,
        validation = validation
      )
      report <- built$report
      # what the build left out of a data set is told in its entry
      for (i in seq_along(report$datasets)) {
        notes <- left_out[[report$datasets[[i]]$id]]
        if (length(notes)) {
          report$datasets[[i]]$left_out <- c(
            report$datasets[[i]]$left_out,
            as.list(notes)
          )
        }
      }
      list(
        ok = TRUE,
        app = built$app,
        datasets = length(built$datasets),
        report = eng_report_json(report)
      )
    },
    error = function(e) list(ok = FALSE, error = conditionMessage(e))
  )
}

# Everything is in the cache: the build is `buildCerebro()` finding it there,
# and publishing. That is started in a process of its own and looked at by the
# timer (`bapp_build_published()`), so this process goes on serving the page.
bapp_build_publish <- function(ws) {
  ws$build$phase <- "publishing"
  jobs <- bapp_ws_jobs(ws)
  job <- ws$build_job
  accounts <- if (isTRUE(job$recipe$output$login)) ws$accounts
  ws$build_job$publish <- mirai::mirai(
    {
      init()
      run(recipe, cache, accounts, ran, left_out, validation)
    },
    init = jobs$init,
    run = bapp_publish_run,
    recipe = job$recipe,
    cache = jobs$cache,
    accounts = accounts,
    ran = names(ws$ran) %||% character(),
    left_out = job$left_out,
    validation = bapp_build_validation(ws),
    .compute = paste0(jobs$profile, "-publish")
  )
  invisible(NULL)
}

# The process that publishes has answered, or has not yet.
bapp_build_published <- function(ws) {
  job <- ws$build_job$publish
  if (is.null(job) || mirai::unresolved(job)) {
    return(invisible(NULL))
  }
  answer <- job$data
  jobs <- bapp_ws_jobs(ws)
  eng_jobs_release(jobs, "build")
  output <- ws$build_job$recipe$output
  ws$build_job <- NULL
  if (mirai::is_error_value(answer) || !isTRUE(answer$ok)) {
    ws$build <- list(
      phase = "failed",
      error = if (mirai::is_error_value(answer)) {
        paste("the process that writes the result ended:", as.character(answer))
      } else {
        answer$error %||% "the result could not be written"
      },
      result = NULL
    )
    return(invisible(NULL))
  }
  ws$build <- list(
    phase = "done",
    error = NULL,
    result = list(
      path = answer$app %||%
        file.path(output$dir, paste0(output$name %||% "cerebro", ".cnx")),
      kind = output$kind %||% "app",
      datasets = answer$datasets
    ),
    report = answer$report,
    details = bapp_report_details(answer$report)
  )
  # the next build starts again from what the queue runs after this one: the
  # steps this build reported stay done in the queue's table, and are not
  # noted again
  for (key in names(ws$ran)) {
    ws$spent[[key]] <- TRUE
  }
  ws$ran <- list()
  # a demonstration starts nothing on the server: the visitor downloads
  if (!is.null(answer$app) && is.null(ws$demo)) {
    bapp_app_start(ws, answer$app, output$host, output$port)
  }
  invisible(NULL)
}

# -- the app that was built ----------------------------------------------------------------

# A way to start the app: `cerebro.builder.launcher` is `function(dir, port, log)`
# returning the process; the default starts R on the app's folder, on the host
# the recipe gives (the app's own setting: `config.json`).
bapp_app_launch <- function(dir, port, log, host = "127.0.0.1") {
  code <- sprintf(
    "shiny::runApp(%s, host = %s, port = %dL, launch.browser = FALSE)",
    deparse(dir),
    deparse(host),
    port
  )
  processx::process$new(
    file.path(R.home("bin"), "Rscript"),
    c("-e", code),
    stdout = log,
    stderr = "2>&1",
    cleanup = TRUE,
    cleanup_tree = TRUE,
    windows_hide_window = TRUE
  )
}

# The app starts when the build is done, so that "Open App" is a link: a click
# that has to ask the server first is not let through by a browser's pop-up
# blocker.
bapp_app_start <- function(ws, dir, host = NULL, port = NULL) {
  bapp_app_stop(ws)
  host <- host %||% BAPP_APP_HOST
  # the port the recipe gives, or the usual one, when it is free; else a free one
  port <- bapp_free_port(host, port %||% BAPP_APP_PORT)
  log <- file.path(ws$scratch %||% tempdir(), "app.log")
  launcher <- getOption("cerebro.builder.launcher")
  process <- tryCatch(
    if (is.null(launcher)) {
      bapp_app_launch(dir, port, log, host)
    } else {
      launcher(dir, port, log)
    },
    error = function(e) e
  )
  if (inherits(process, "error")) {
    ws$app <- list(error = conditionMessage(process))
    return(invisible(NULL))
  }
  ws$app <- list(
    process = process,
    port = port,
    host = host,
    dir = dir,
    log = log
  )
  invisible(NULL)
}

bapp_app_stop <- function(ws) {
  process <- ws$app$process
  if (!is.null(process) && isTRUE(process$is_alive())) {
    tryCatch(process$kill(), error = function(e) NULL)
  }
  ws$app <- NULL
  invisible(NULL)
}

# When the app answers on its port, the page gets its address.
bapp_app_tick <- function(ws) {
  app <- ws$app
  if (is.null(app$process) || !is.null(app$url)) {
    return(invisible(NULL))
  }
  if (!app$process$is_alive()) {
    tail <- tryCatch(
      utils::tail(readLines(app$log, warn = FALSE), 3L),
      error = function(e) ""
    )
    ws$app$error <- paste(c("the app stopped:", tail), collapse = " ")
    ws$app$process <- NULL
    bapp_ws_publish(ws)
    return(invisible(NULL))
  }
  # an app that listens on every address is reached on this machine's own
  where <- bapp_app_address(app$host)
  up <- suppressWarnings(tryCatch(
    {
      con <- socketConnection(
        where,
        app$port,
        open = "r+b",
        blocking = TRUE,
        timeout = 1
      )
      close(con)
      TRUE
    },
    error = function(e) FALSE
  ))
  if (up) {
    ws$app$url <- sprintf("http://%s:%d/", bapp_url_host(where), app$port)
    bapp_ws_publish(ws)
  }
  invisible(NULL)
}
