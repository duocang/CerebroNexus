# Worker processes and the queue of tasks (spec 6.9).

# Steps that leave a trace of what they did: an empty file in the directory
# `CNX_JOBS_LOG` for "<step> start" and "<step> end" (one file each, so two
# processes never write to the same file); `sleep` seconds go by between them.
# They are made in the base environment, so only what they need is sent to a
# worker.
jobs_step <- function(
  name,
  deps = character(),
  sleep = 0,
  extra = NULL,
  fields = character()
) {
  run <- function(ctx) {
    note <- function(what) {
      file.create(file.path(
        Sys.getenv("CNX_JOBS_LOG"),
        sprintf(
          "%.6f_%s_%s_%s",
          as.numeric(Sys.time()),
          ctx$name,
          what,
          Sys.getpid()
        )
      ))
    }
    note("start")
    EXTRA
    Sys.sleep(SLEEP)
    writeLines(ctx$name, file.path(ctx$dir, "out.txt"))
    note("end")
  }
  body(run) <- do.call(
    substitute,
    list(
      body(run),
      list(
        SLEEP = sleep,
        EXTRA = if (is.null(extra)) quote(NULL) else extra
      )
    )
  )
  environment(run) <- baseenv()
  eng_step(name, deps = deps, fields = fields, run = run)
}

jobs_recipe <- function(n = 1L) {
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  recipe
}

jobs_log <- function(dir) {
  x <- strsplit(sort(list.files(dir)), "_")
  data.frame(
    time = as.numeric(vapply(x, `[`, "", 1L)),
    step = vapply(x, `[`, "", 2L),
    what = vapply(x, `[`, "", 3L),
    pid = vapply(x, `[`, "", 4L)
  )
}

jobs_init <- function() {
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  init <- function() NULL
  body(init) <- bquote(suppressMessages(pkgload::load_all(
    .(root),
    quiet = TRUE
  )))
  environment(init) <- baseenv()
  init
}

# a started set of workers that is stopped when the test ends
jobs_start <- function(
  cache,
  workers = 2L,
  log,
  env = parent.frame(),
  estimate = function(task, cache) 0,
  ...
) {
  skip_if_not_installed("mirai")
  dir.create(log, showWarnings = FALSE)
  withr::local_envvar(CNX_JOBS_LOG = log, .local_envir = env)
  jobs <- eng_jobs_start(
    cache,
    workers,
    init = jobs_init(),
    estimate = estimate,
    ...
  )
  withr::defer(eng_jobs_stop(jobs), envir = env)
  jobs
}

test_that("a step runs on a worker and its result is in the cache", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 1L, log)
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("a"), jobs_step("b", deps = "a"))
  )
  eng_jobs_want(jobs, "x", plan, "d01/b")
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(status$step, c("a", "b"))
  expect_identical(status$state, c("done", "done"))
  expect_true(all(file.exists(file.path(
    cache,
    "res",
    status$key,
    "step.json"
  ))))
  entries <- jobs_log(log)
  # on another process than this one, a before b
  expect_false(any(entries$pid == Sys.getpid()))
  expect_identical(entries$what, c("start", "end", "start", "end"))
  expect_identical(entries$step, c("a", "a", "b", "b"))
})

test_that("a step already in the cache is not run, and one asked for twice runs once", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 2L, log)
  plan <- eng_plan(jobs_recipe(), list(jobs_step("a", sleep = 0.5)))
  eng_jobs_want(jobs, "one", plan)
  eng_jobs_want(jobs, "two", plan)
  eng_jobs_wait(jobs, timeout = 120)
  expect_identical(sum(jobs_log(log)$what == "start"), 1L)
  eng_jobs_want(jobs, "three", plan)
  expect_identical(eng_jobs_status(jobs, "three")$state, "done")
  expect_identical(sum(jobs_log(log)$what == "start"), 1L)
  # other workers on the same cache find it there
  other <- jobs_start(cache, 1L, log)
  eng_jobs_want(other, "x", plan)
  status <- eng_jobs_status(other, "x")
  expect_identical(status$state, "done")
  expect_true(status$reused)
})

test_that("what the user waits for goes first, then in the order asked", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 1L, log)
  steps <- list(
    jobs_step("hold", sleep = 1),
    jobs_step("bg1"),
    jobs_step("bg2"),
    jobs_step("fg")
  )
  plan <- eng_plan(jobs_recipe(), steps)
  eng_jobs_want(jobs, "hold", plan, "d01/hold")
  eng_jobs_want(jobs, "bg", plan, c("d01/bg1", "d01/bg2"), "background")
  eng_jobs_want(jobs, "fg", plan, "d01/fg", "wanted")
  eng_jobs_wait(jobs, timeout = 120)
  starts <- jobs_log(log)
  starts <- starts$step[starts$what == "start"]
  expect_identical(starts, c("hold", "fg", "bg1", "bg2"))
})

test_that("two workers run two steps at the same time", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 2L, log)
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("p1", sleep = 2), jobs_step("p2", sleep = 2))
  )
  eng_jobs_want(jobs, "par", plan)
  eng_jobs_wait(jobs, "par", timeout = 120)
  entries <- jobs_log(log)
  expect_length(unique(entries$pid), 2L)
  # (each starts after loading the package, so the times are the steps' own)
  start <- function(step) {
    entries$time[entries$step == step & entries$what == "start"]
  }
  end <- function(step) {
    entries$time[entries$step == step & entries$what == "end"]
  }
  expect_lt(max(start("p1"), start("p2")), min(end("p1"), end("p2")))
})

test_that("each step runs in a process of its own, which ends with it", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 1L, log)
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("a"), jobs_step("b", deps = "a"))
  )
  eng_jobs_want(jobs, "x", plan)
  eng_jobs_wait(jobs, "x", timeout = 120)
  entries <- jobs_log(log)
  pids <- unique(entries$pid)
  expect_length(pids, 2L)
  expect_false(Sys.getpid() %in% as.integer(pids))
  # nothing of them is left running
  running <- function(pid) {
    tryCatch(ps::ps_is_running(ps::ps_handle(pid)), error = function(e) FALSE)
  }
  Sys.sleep(1)
  expect_false(any(vapply(as.integer(pids), running, NA)))
})

test_that("a step that fails is reported, and what needs it fails with it", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 1L, log)
  plan <- eng_plan(
    jobs_recipe(),
    list(
      jobs_step("bad", extra = quote(stop("no good"))),
      jobs_step("after", deps = "bad")
    )
  )
  eng_jobs_want(jobs, "x", plan, "d01/after")
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(status$state, c("failed", "failed"))
  expect_match(status$error[[1L]], "no good")
  expect_identical(status$tries, c(1L, 0L))
  expect_identical(list.files(file.path(cache, "res")), character())
})

test_that("a worker that is killed does not stop the caller, and the step runs again once", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 2L, log)
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("long", sleep = 3), jobs_step("short"))
  )
  eng_jobs_want(jobs, "x", plan)
  # wait until "long" has started somewhere, then kill that process
  until <- Sys.time() + 120
  repeat {
    eng_jobs_poll(jobs)
    entries <- jobs_log(log)
    if (any(entries$step == "long" & entries$what == "start")) {
      break
    }
    expect_lt(Sys.time(), until)
    Sys.sleep(0.05)
  }
  victim <- entries$pid[entries$step == "long" & entries$what == "start"][[1L]]
  tools::pskill(as.integer(victim), 9L)
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(status$state, c("done", "done"))
  expect_identical(status$tries[status$step == "long"], 2L)
  entries <- jobs_log(log)
  expect_identical(sum(entries$step == "long" & entries$what == "start"), 2L)
  expect_identical(sum(entries$step == "long" & entries$what == "end"), 1L)
  # the second run was on another process
  runs <- entries$pid[entries$step == "long" & entries$what == "start"]
  expect_false(identical(runs[[1L]], runs[[2L]]))
  expect_true(file.exists(file.path(
    cache,
    "res",
    status$key[status$step == "long"],
    "step.json"
  )))
})

test_that("a worker that dies is not run again when nobody wants its step any more", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 1L, log)
  plan <- eng_plan(jobs_recipe(), list(jobs_step("long", sleep = 5)))
  eng_jobs_want(jobs, "x", plan)
  until <- Sys.time() + 120
  repeat {
    eng_jobs_poll(jobs)
    entries <- jobs_log(log)
    if (nrow(entries)) {
      break
    }
    expect_lt(Sys.time(), until)
    Sys.sleep(0.05)
  }
  eng_jobs_release(jobs, "x")
  tools::pskill(as.integer(entries$pid[[1L]]), 9L)
  Sys.sleep(1)
  eng_jobs_poll(jobs)
  expect_identical(nrow(eng_jobs_status(jobs)), 0L)
  Sys.sleep(1)
  expect_identical(sum(jobs_log(log)$what == "start"), 1L)
})

test_that("a result that comes after the recipe changed does not touch the new recipe", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(cache, 2L, log)
  steps <- list(jobs_step("slow", sleep = 2, fields = "organism"))
  old <- eng_plan(jobs_recipe(), steps)
  eng_jobs_want(jobs, "recipe", old)
  # the recipe is edited while the step runs
  new_recipe <- eng_recipe_edit(
    jobs_recipe(),
    c("datasets", "d01", "organism"),
    "hg"
  )
  new_steps <- list(
    jobs_step("slow", sleep = 2, fields = "organism"),
    jobs_step("later", deps = "slow")
  )
  new <- eng_plan(new_recipe, new_steps)
  eng_jobs_want(jobs, "recipe", new)
  expect_false(identical(
    old$nodes[["d01/slow"]]$key,
    new$nodes[["d01/slow"]]$key
  ))
  status <- eng_jobs_wait(jobs, "recipe", timeout = 120)
  expect_setequal(status$key, vapply(new$nodes, function(n) n$key, ""))
  expect_true(all(status$state == "done"))
  # the old result is in the cache under its own key, and in nobody's status
  expect_true(eng_result_exists(cache, old$nodes[["d01/slow"]]$key))
  expect_false(old$nodes[["d01/slow"]]$key %in% eng_jobs_status(jobs)$key)
})

test_that("workers load the package themselves, and the engine has no Shiny", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("callr")
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  attached <- callr::r(
    function(root) {
      suppressMessages(pkgload::load_all(root, quiet = TRUE))
      cache <- tempfile()
      init <- function() NULL
      body(init) <- bquote(suppressMessages(pkgload::load_all(
        .(root),
        quiet = TRUE
      )))
      environment(init) <- baseenv()
      jobs <- eng_jobs_start(cache, 1L, init = init)
      on.exit(eng_jobs_stop(jobs))
      m <- mirai::mirai(
        c("package:shiny", "package:shinydashboard") %in% search(),
        .compute = jobs$profile
      )
      mirai::call_mirai(m)
      m$data
    },
    list(root)
  )
  expect_false(any(attached))
})

# What the steps need, for a test: the number is in the step's name.
jobs_estimate <- function(sizes) {
  force(sizes)
  function(task, cache) sizes[[task$step]]
}

jobs_spans <- function(entries) {
  steps <- unique(entries$step)
  data.frame(
    step = steps,
    from = vapply(
      steps,
      function(s) {
        entries$time[entries$step == s & entries$what == "start"][[1L]]
      },
      0
    ),
    to = vapply(
      steps,
      function(s) entries$time[entries$step == s & entries$what == "end"][[1L]],
      0
    ),
    row.names = NULL
  )
}

jobs_overlap <- function(spans, a, b) {
  x <- spans[spans$step == a, ]
  y <- spans[spans$step == b, ]
  x$from < y$to && y$from < x$to
}

test_that("tasks that need more than the budget together do not run together", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(
    cache,
    2L,
    log,
    budget = 100,
    estimate = jobs_estimate(c(a = 60, b = 60))
  )
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("a", sleep = 1), jobs_step("b", sleep = 1))
  )
  eng_jobs_want(jobs, "x", plan)
  status <- eng_jobs_status(jobs)
  expect_identical(status$state, c("running", "queued"))
  expect_identical(status$memory, c(60, 0))
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(status$state, c("done", "done"))
  spans <- jobs_spans(jobs_log(log))
  expect_false(jobs_overlap(spans, "a", "b"))
})

test_that("tasks that fit together run together", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(
    cache,
    2L,
    log,
    budget = 100,
    estimate = jobs_estimate(c(a = 40, b = 40))
  )
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("a", sleep = 2), jobs_step("b", sleep = 2))
  )
  eng_jobs_want(jobs, "x", plan)
  expect_identical(eng_jobs_status(jobs)$state, c("running", "running"))
  eng_jobs_wait(jobs, "x", timeout = 120)
  expect_true(jobs_overlap(jobs_spans(jobs_log(log)), "a", "b"))
})

test_that("a task bigger than the whole budget still runs, alone", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(
    cache,
    2L,
    log,
    budget = 100,
    estimate = jobs_estimate(c(big = 500, small = 1))
  )
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("big", sleep = 1), jobs_step("small"))
  )
  eng_jobs_want(jobs, "x", plan)
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(status$state, c("done", "done"))
  expect_false(jobs_overlap(jobs_spans(jobs_log(log)), "big", "small"))
})

test_that("a task that waits for memory is not passed by smaller ones behind it", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log.txt")
  jobs <- jobs_start(
    cache,
    3L,
    log,
    budget = 100,
    estimate = jobs_estimate(c(a = 60, b = 60, c = 10))
  )
  plan <- eng_plan(
    jobs_recipe(),
    list(jobs_step("a", sleep = 1), jobs_step("b"), jobs_step("c"))
  )
  eng_jobs_want(jobs, "x", plan)
  status <- eng_jobs_status(jobs)
  expect_identical(status$state, c("running", "queued", "queued"))
  eng_jobs_wait(jobs, "x", timeout = 120)
  spans <- jobs_spans(jobs_log(log))
  expect_gte(spans$from[spans$step == "c"], spans$to[spans$step == "a"])
})

test_that("the budget and the number of workers have rules", {
  withr::local_options(cerebro.memory_budget = 123456, cerebro.workers = 3)
  expect_identical(eng_memory_budget(), 123456)
  expect_identical(eng_workers_default(), 3L)
  withr::local_options(cerebro.memory_budget = NULL, cerebro.workers = NULL)
  total <- eng_memory_total()
  expect_true(is.na(total) || total > 2^28)
  expect_equal(eng_memory_budget(), if (is.na(total)) 4 * 2^30 else total / 4)
  expect_true(eng_workers_default() %in% 1:2)
})
