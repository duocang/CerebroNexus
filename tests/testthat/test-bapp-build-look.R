# The build looks at its steps in the queue (spec 6.11): what it says when one
# of them was cancelled and what needed it failed after.

# `bapp_build_look()` on a hand-made queue: no worker runs, so the order in
# which the steps end is fixed by the test and not by timing.
look_ws <- function(tasks, ended = list()) {
  jobs <- new.env(parent = emptyenv())
  jobs$cache <- withr::local_tempdir(.local_envir = parent.frame())
  jobs$stopped_keys <- character()
  jobs$wanted <- list(build = names(tasks))
  jobs$tasks <- Map(
    function(key, step, state, error, order) {
      list(
        key = key,
        id = paste0("d01/", step),
        step = step,
        dataset = "d01",
        state = state,
        order = order,
        priority = 0L,
        tries = 1L,
        memory = 0,
        error = error,
        reused = FALSE
      )
    },
    names(tasks),
    vapply(tasks, function(t) t$step, ""),
    vapply(tasks, function(t) t$state, ""),
    vapply(tasks, function(t) t$error, ""),
    seq_along(tasks)
  )
  names(jobs$tasks) <- names(tasks)
  ws <- new.env(parent = emptyenv())
  ws$engine <- TRUE
  ws$jobs <- jobs
  ws$ended <- ended
  ws$build_job <- list(keys = names(tasks))
  ws$build <- list(phase = "running", error = NULL, result = NULL)
  ws
}

cancelled_step <- function(key, step) {
  stats::setNames(
    list(list(
      id = paste0("d01/", step),
      step = step,
      dataset = "d01",
      state = "cancelled",
      error = NA_character_
    )),
    key
  )
}

test_that("a build whose step was cancelled says so even when what needed it failed after", {
  # the order the queue produced in the race this guards: `expression` is
  # cancelled, `assemble` (which needs it) then ends as failed
  ws <- look_ws(
    list(
      k_expression = list(
        step = "expression",
        state = "cancelled",
        error = NA_character_
      ),
      k_assemble = list(
        step = "assemble",
        state = "failed",
        error = "a step it needs did not finish"
      )
    ),
    ended = cancelled_step("k_expression", "expression")
  )
  bapp_build_look(ws)
  expect_equal(ws$build$phase, "failed")
  expect_equal(ws$build$error, "the build was cancelled")
})

test_that("a step that failed without anything cancelled is reported as that failure", {
  ws <- look_ws(
    list(
      k_expression = list(
        step = "expression",
        state = "done",
        error = NA_character_
      ),
      k_assemble = list(step = "assemble", state = "failed", error = "boom")
    )
  )
  bapp_build_look(ws)
  expect_equal(ws$build$phase, "failed")
  expect_equal(ws$build$error, "assemble failed: boom")
})

test_that("a cancelled step alone ends the build as cancelled, and a build still going is left alone", {
  ws <- look_ws(
    list(
      k_expression = list(
        step = "expression",
        state = "cancelled",
        error = NA_character_
      )
    ),
    ended = cancelled_step("k_expression", "expression")
  )
  bapp_build_look(ws)
  expect_equal(ws$build$error, "the build was cancelled")
  going <- look_ws(
    list(
      k_expression = list(
        step = "expression",
        state = "running",
        error = NA_character_
      ),
      k_assemble = list(
        step = "assemble",
        state = "queued",
        error = NA_character_
      )
    )
  )
  bapp_build_look(going)
  expect_equal(going$build$phase, "running")
})
