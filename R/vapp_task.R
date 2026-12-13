# Long computations in the background (ST-16, spec 7.3). A computation that
# takes longer than a second does not run in the R process that serves the
# sessions, because that process then answers nobody else for as long: it runs
# in a worker process (a mirai daemon of the compute profile below, started
# when the first such computation is asked for) and the session gets its answer
# as a promise, which `shiny::ExtendedTask` turns into a result. The
# computation is a function of the package, named by a string, with arguments
# that are plain data; the worker loads the package first (`init`).
#
# `options(cerebro.viewer_task_workers = n)` sets the number of workers (the
# default is the physical cores less one, at most 2); with 0 the computation
# runs in this process, which is what the tests of the statistics do, and what
# a deployment without worker processes gets. `cerebro.viewer_task_init` is the
# function a worker runs before it works (the default loads the installed
# package; the tests of a source tree load that tree).

VAPP_TASK_PROFILE <- "cnx-viewer-tasks"
vapp_task_state <- new.env(parent = emptyenv())
vapp_task_state$running <- FALSE

vapp_task_workers <- function() {
  n <- getOption("cerebro.viewer_task_workers")
  if (is.null(n)) {
    cores <- suppressWarnings(parallel::detectCores(logical = FALSE))
    if (length(cores) != 1L || is.na(cores)) {
      cores <- 2L
    }
    n <- max(1L, min(2L, cores - 1L))
  }
  as.integer(n)
}

# What a worker runs before it works. It is made in the global environment, so
# that a worker can read it before the package is loaded.
vapp_task_init <- function() {
  init <- getOption("cerebro.viewer_task_init")
  if (is.null(init)) {
    init <- function() loadNamespace("CerebroNexus")
    environment(init) <- globalenv()
  }
  init
}

vapp_task_start_workers <- function() {
  if (isTRUE(vapp_task_state$running)) {
    return(invisible(NULL))
  }
  mirai::daemons(
    vapp_task_workers(),
    dispatcher = TRUE,
    .compute = VAPP_TASK_PROFILE
  )
  mirai::everywhere(
    {
      .libPaths(paths)
      init()
      NULL
    },
    paths = .libPaths(),
    init = vapp_task_init(),
    .compute = VAPP_TASK_PROFILE
  )
  vapp_task_state$running <- TRUE
  invisible(NULL)
}

# Stops the workers (the app does so when it ends).
vapp_task_stop <- function() {
  if (isTRUE(vapp_task_state$running)) {
    mirai::daemons(0, .compute = VAPP_TASK_PROFILE)
    vapp_task_state$running <- FALSE
  }
  invisible(NULL)
}

# Starts `name` (a function of the package, as a string) on `args` and returns
# a promise of its value; an error of the function rejects the promise.
vapp_task_run <- function(name, args = list()) {
  stopifnot(is.character(name), length(name) == 1L, is.list(args))
  if (vapp_task_workers() < 1L) {
    return(promises::promise(function(resolve, reject) {
      tryCatch(
        resolve(do.call(
          get(name, envir = environment(vapp_task_run), mode = "function"),
          args
        )),
        error = reject
      )
    }))
  }
  vapp_task_start_workers()
  mirai::mirai(
    do.call(
      get(name, envir = asNamespace("CerebroNexus"), mode = "function"),
      args
    ),
    name = name,
    args = args,
    .compute = VAPP_TASK_PROFILE
  )
}

# A computation that takes `seconds` and gives back the process that ran it;
# what the tests and the timing of the workers start.
vapp_task_wait <- function(seconds) {
  Sys.sleep(seconds)
  Sys.getpid()
}
