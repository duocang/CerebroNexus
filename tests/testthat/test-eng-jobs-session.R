# The steps that open one source share a worker process (spec 6.9).
#
# `probe`, `ingest` and `expression` of a source read as one object (a Seurat or
# SingleCellExperiment file) run one after the other in one process, so the
# file is read once; each is still a task of its own, with its own key, result,
# progress and cancel request.

# A step that leaves "<time>_<step>_<start|end|read>_<pid>[_<address>]" in the
# directory `CNX_JOBS_LOG`; it is made in the base environment so a worker
# needs nothing else. `read` also reads the file `path` the way the engine
# does and logs the address of the object it got.
sess_step <- function(
  name,
  deps = character(),
  sleep = 0,
  opens_source = TRUE,
  read = NULL
) {
  run <- function(ctx) {
    note <- function(what, extra = NULL) {
      file.create(file.path(
        Sys.getenv("CNX_JOBS_LOG"),
        paste(
          c(
            sprintf("%.6f", as.numeric(Sys.time())),
            ctx$name,
            what,
            Sys.getpid(),
            extra
          ),
          collapse = "_"
        )
      ))
    }
    note("start")
    if (!is.null(READ)) {
      object <- asNamespace("CerebroNexus")$eng_read_object(READ, "rds")
      note("read", rlang::obj_address(object))
    }
    Sys.sleep(SLEEP)
    writeLines(ctx$name, file.path(ctx$dir, "out.txt"))
    note("end")
  }
  body(run) <- do.call(
    substitute,
    list(body(run), list(SLEEP = sleep, READ = read))
  )
  environment(run) <- baseenv()
  eng_step(name, deps = deps, opens_source = opens_source, run = run)
}

sess_recipe <- function(path = "D:/x/a.rds", format = "seurat_rds") {
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  eng_recipe_single(
    list(kind = "file", path = path, format = format, identity = id)
  )
}

sess_log <- function(dir) {
  x <- strsplit(sort(list.files(dir)), "_")
  data.frame(
    time = as.numeric(vapply(x, `[`, "", 1L)),
    step = vapply(x, `[`, "", 2L),
    what = vapply(x, `[`, "", 3L),
    pid = vapply(x, `[`, "", 4L),
    extra = vapply(x, function(p) p[5L] %||% NA_character_, "")
  )
}

sess_start <- function(
  cache,
  workers,
  log,
  env = parent.frame(),
  estimate = function(task, cache) 0,
  ...
) {
  skip_if_not_installed("mirai")
  dir.create(log, showWarnings = FALSE)
  withr::local_envvar(CNX_JOBS_LOG = log, .local_envir = env)
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  init <- function() NULL
  body(init) <- bquote(
    suppressMessages(pkgload::load_all(.(root), quiet = TRUE))
  )
  environment(init) <- baseenv()
  jobs <- eng_jobs_start(
    cache,
    workers,
    init = init,
    estimate = estimate,
    ...
  )
  withr::defer(eng_jobs_stop(jobs), envir = env)
  jobs
}

sess_alive <- function(pid) {
  tryCatch(ps::ps_is_running(ps::ps_handle(pid)), error = function(e) FALSE)
}

sess_wait_for <- function(jobs, test, timeout = 60) {
  until <- Sys.time() + timeout
  repeat {
    status <- eng_jobs_poll(jobs)
    if (test(status) || Sys.time() > until) {
      return(status)
    }
    Sys.sleep(0.05)
  }
}

test_that("the steps that open one source run in one process, the others in their own", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 2L, log)
  steps <- list(
    sess_step("probe"),
    sess_step("ingest"),
    sess_step("expression"),
    sess_step("after", deps = "expression", opens_source = FALSE)
  )
  plan <- eng_plan(sess_recipe(), steps)
  eng_jobs_want(jobs, "x", plan)
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_true(all(status$state == "done"))
  entries <- sess_log(log)
  pid <- function(step) unique(entries$pid[entries$step == step])
  expect_length(pid("probe"), 1L)
  expect_identical(pid("ingest"), pid("probe"))
  expect_identical(pid("expression"), pid("probe"))
  expect_false(identical(pid("after"), pid("probe")))
  expect_false(Sys.getpid() %in% as.integer(entries$pid))
  # one after the other, each with its own result in the cache
  one <- function(step, what) {
    entries$time[entries$step == step & entries$what == what]
  }
  expect_lt(one("probe", "end"), one("ingest", "start"))
  expect_lt(one("ingest", "end"), one("expression", "start"))
  expect_true(all(file.exists(file.path(
    cache,
    "res",
    status$key,
    "step.json"
  ))))
})

test_that("the file is read once for the steps of a session", {
  skip_if_not_installed("rlang")
  file <- withr::local_tempfile(fileext = ".rds")
  saveRDS(list(a = 1:10), file)
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 2L, log)
  steps <- list(
    sess_step("probe", read = file),
    sess_step("ingest", read = file),
    sess_step("expression", read = file)
  )
  plan <- eng_plan(sess_recipe(path = file), steps)
  eng_jobs_want(jobs, "x", plan)
  eng_jobs_wait(jobs, "x", timeout = 120)
  entries <- sess_log(log)
  read <- entries[entries$what == "read", ]
  expect_identical(nrow(read), 3L)
  # the very object the first step read
  expect_length(unique(read$extra), 1L)
})

test_that("`probe` and `ingest` of an h5ad file run in one process too", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 1L, log)
  steps <- list(sess_step("probe"), sess_step("ingest"))
  plan <- eng_plan(sess_recipe("D:/x/a.h5ad", "h5ad"), steps)
  eng_jobs_want(jobs, "x", plan)
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_true(all(status$state == "done"))
  expect_length(unique(sess_log(log)$pid), 1L)
})

test_that("a source that is not a file read as one object keeps a process for each step", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 1L, log)
  steps <- list(sess_step("probe"), sess_step("ingest"))
  plan <- eng_plan(sess_recipe("D:/x/a.zarr", "spatialdata"), steps)
  eng_jobs_want(jobs, "x", plan)
  eng_jobs_wait(jobs, "x", timeout = 120)
  entries <- sess_log(log)
  expect_length(unique(entries$pid), 2L)
})

test_that("a session ends with expression, and its process goes", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 1L, log)
  steps <- list(sess_step("probe"), sess_step("expression"))
  plan <- eng_plan(sess_recipe(), steps)
  eng_jobs_want(jobs, "x", plan)
  eng_jobs_wait(jobs, "x", timeout = 120)
  expect_length(jobs$sessions, 0L)
  pids <- as.integer(unique(sess_log(log)$pid))
  expect_length(pids, 1L)
  until <- Sys.time() + 20
  while (sess_alive(pids) && Sys.time() < until) {
    Sys.sleep(0.1)
  }
  expect_false(sess_alive(pids))
})

test_that("a session that waits for a step nobody asks for ends after the grace", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  withr::local_options(cerebro.session_grace = 0.5)
  jobs <- sess_start(cache, 1L, log)
  plan <- eng_plan(sess_recipe(), list(sess_step("probe")))
  eng_jobs_want(jobs, "x", plan)
  eng_jobs_wait(jobs, "x", timeout = 120)
  # the process waits for the next step for a moment
  expect_length(jobs$sessions, 1L)
  sess_wait_for(jobs, function(s) length(jobs$sessions) == 0L, timeout = 20)
  expect_length(jobs$sessions, 0L)
  pids <- as.integer(unique(sess_log(log)$pid))
  until <- Sys.time() + 20
  while (sess_alive(pids) && Sys.time() < until) {
    Sys.sleep(0.1)
  }
  expect_false(sess_alive(pids))
})

test_that("the grace is the option cerebro.session_grace, 10 seconds without it", {
  cache <- withr::local_tempdir()
  withr::local_options(cerebro.session_grace = NULL)
  expect_equal(eng_jobs_start(cache, 1L)$session_grace, 10)
  withr::local_options(cerebro.session_grace = 3)
  expect_equal(eng_jobs_start(cache, 1L)$session_grace, 3)
})

test_that("the sweep ends an idle session only once it has waited longer than the option says", {
  # no process: the session is a record whose age the test sets
  cache <- withr::local_tempdir()
  withr::local_options(cerebro.session_grace = 5)
  jobs <- eng_jobs_start(cache, 1L)
  idle <- function(age) {
    list(
      profile = "never-started",
      dataset = "d01",
      memory = 0,
      busy = NA_character_,
      since = Sys.time() - age
    )
  }
  jobs$sessions <- list(d01 = idle(4))
  eng_session_sweep(jobs)
  expect_named(jobs$sessions, "d01")
  jobs$sessions <- list(d01 = idle(6))
  eng_session_sweep(jobs)
  expect_length(jobs$sessions, 0L)
  # a longer grace keeps the same session
  withr::local_options(cerebro.session_grace = 600)
  jobs <- eng_jobs_start(cache, 1L)
  jobs$sessions <- list(d01 = idle(6))
  eng_session_sweep(jobs)
  expect_named(jobs$sessions, "d01")
  # a session that is working is not swept, however long it has been
  jobs$session_grace <- 0
  busy <- idle(60)
  busy$busy <- "d01/probe"
  jobs$sessions <- list(d01 = busy)
  eng_session_sweep(jobs)
  expect_named(jobs$sessions, "d01")
})

test_that("a session that waits gives its place to another step", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  withr::local_options(cerebro.session_grace = 600)
  jobs <- sess_start(cache, 1L, log)
  plan <- eng_plan(
    sess_recipe(),
    list(sess_step("probe"), sess_step("other", opens_source = FALSE))
  )
  eng_jobs_want(jobs, "x", plan, "d01/probe")
  eng_jobs_wait(jobs, "x", timeout = 120)
  expect_length(jobs$sessions, 1L)
  eng_jobs_want(jobs, "y", plan, "d01/other")
  status <- eng_jobs_wait(jobs, "y", timeout = 120)
  expect_identical(status$state, "done")
  expect_length(jobs$sessions, 0L)
})

# --- progress and cancel, stage by stage ------------------------------------------

# A step that counts to 200 and looks for a cancel request each time.
sess_long <- function(name, opens_source = TRUE) {
  run <- function(ctx) {
    file.create(file.path(
      Sys.getenv("CNX_JOBS_LOG"),
      sprintf(
        "%.6f_%s_start_%s",
        as.numeric(Sys.time()),
        ctx$name,
        Sys.getpid()
      )
    ))
    for (i in 1:200) {
      ctx$progress(i, 200, "counting")
      ctx$check()
      Sys.sleep(0.05)
    }
    writeLines("x", file.path(ctx$dir, "out.txt"))
  }
  environment(run) <- baseenv()
  eng_step(name, opens_source = opens_source, run = run)
}

test_that("each step of a session reports its own progress", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 1L, log)
  plan <- eng_plan(
    sess_recipe(),
    list(sess_step("probe"), sess_long("expression"))
  )
  eng_jobs_want(jobs, "x", plan)
  status <- sess_wait_for(jobs, function(s) {
    isTRUE(s$done[s$step == "expression"] > 5)
  })
  expect_identical(status$state[status$step == "probe"], "done")
  expect_identical(status$state[status$step == "expression"], "running")
  expect_identical(status$phase[status$step == "expression"], "counting")
  expect_identical(status$total[status$step == "expression"], 200)
  expect_identical(status$done[status$step == "probe"], NA_real_)
})

test_that("a step of a session that is cancelled leaves the process for the next step", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 1L, log)
  plan <- eng_plan(
    sess_recipe(),
    list(sess_long("ingest"), sess_step("expression"))
  )
  eng_jobs_want(jobs, "x", plan, "d01/ingest")
  status <- sess_wait_for(jobs, function(s) isTRUE(s$done > 5))
  expect_identical(status$state, "running")
  eng_jobs_cancel(jobs, status$key)
  status <- sess_wait_for(jobs, function(s) nrow(s) == 0L)
  expect_identical(nrow(status), 0L)
  expect_false(eng_result_exists(cache, plan$nodes[["d01/ingest"]]$key))
  expect_identical(list.files(file.path(cache, "progress")), character())
  expect_identical(list.files(file.path(cache, "cancel")), character())
  # the next step goes to the process that is there
  eng_jobs_want(jobs, "y", plan, "d01/expression")
  status <- eng_jobs_wait(jobs, "y", timeout = 60)
  expect_identical(status$state, "done")
  pids <- unique(sess_log(log)$pid)
  expect_length(pids, 1L)
})

test_that("a session whose process is killed starts again for the same step", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- sess_start(cache, 1L, log)
  plan <- eng_plan(sess_recipe(), list(sess_step("ingest", sleep = 4)))
  eng_jobs_want(jobs, "x", plan)
  until <- Sys.time() + 120
  repeat {
    eng_jobs_poll(jobs)
    entries <- sess_log(log)
    if (nrow(entries)) {
      break
    }
    expect_lt(Sys.time(), until)
    Sys.sleep(0.05)
  }
  tools::pskill(as.integer(entries$pid[[1L]]), 9L)
  status <- eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(status$state, "done")
  expect_identical(status$tries, 2L)
  runs <- sess_log(log)$pid[sess_log(log)$what == "start"]
  expect_length(unique(runs), 2L)
})

test_that("the memory a session holds counts against the budget", {
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  withr::local_options(cerebro.session_grace = 600)
  jobs <- sess_start(
    cache,
    2L,
    log,
    budget = 100,
    estimate = function(task, cache) if (task$step == "expression") 70 else 30
  )
  plan <- eng_plan(
    sess_recipe(),
    list(
      sess_step("ingest"),
      sess_step("expression", sleep = 1),
      sess_step("other", opens_source = FALSE)
    )
  )
  eng_jobs_want(jobs, "x", plan, "d01/ingest")
  eng_jobs_wait(jobs, "x", timeout = 120)
  expect_identical(jobs$sessions[[1L]]$memory, 30)
  # the session is counted as the biggest step it ran: 70 while expression runs
  eng_jobs_want(jobs, "x", plan, c("d01/ingest", "d01/expression", "d01/other"))
  status <- eng_jobs_status(jobs)
  expect_identical(status$state[status$step == "expression"], "running")
  expect_identical(status$memory[status$step == "expression"], 70)
  eng_jobs_wait(jobs, "x", timeout = 120)
})
