# One worker process for the steps that open one source (spec 6.9).
#
# `probe`, `ingest` and `expression` each open the source file. For a source
# that is read as one object (a Seurat or SingleCellExperiment `.rds` or
# `.qs2`), that is the whole file each time; for an h5ad or h5mu file it is the
# cell and gene data (the slow part of opening one). So the steps of one data
# set that open its source run one after the other in the same worker process,
# and what the first step read is what the next steps use (`eng_read_cache`):
# the file is read once. The tasks stay what they were: one step, one key, one
# result in the cache each, and a step's progress and its cancel request are
# its own. What is shared is the process.
#
# A session is made when the first of these tasks of a data set starts and
# lives until the data set needs the source no more: when `expression` has
# ended, when the queue needs the room, or when nobody has asked for the next
# step in a while (the grace, option `cerebro.session_grace`, 10 seconds). It
# is counted as one worker and, for the memory budget, as the biggest of the
# tasks it has run (R keeps what a step used).

# The containers whose files are read once for the steps of a data set: an object
# read from an `.rds` or `.qs2`, the cell and gene data of an h5ad or h5mu file.
ENG_SESSION_CONTAINERS <- c("rds", "qs2", "h5ad", "h5mu")

# Whether the steps that open this source (a recipe's `source`) share one
# worker process.
eng_source_shares_process <- function(source) {
  path <- switch(
    source$kind %||% "",
    file = ,
    upload = source$path,
    example = tryCatch(eng_example_path(source$id), error = function(e) NULL),
    NULL
  )
  is.character(path) &&
    length(path) == 1L &&
    tolower(tools::file_ext(path)) %in% ENG_SESSION_CONTAINERS
}

# Whether a task of the queue runs in its data set's session.
eng_task_shared <- function(node, recipe) {
  if (!isTRUE(node$step$opens_source) || is.null(node$dataset)) {
    return(FALSE)
  }
  dataset <- Find(function(d) identical(d$id, node$dataset), recipe$datasets)
  !is.null(dataset) && eng_source_shares_process(dataset$source)
}

# The session of a data set: a compute profile with one daemon that stays
# between tasks.
eng_session_open <- function(jobs, dataset) {
  jobs$session_count <- jobs$session_count + 1L
  profile <- paste0(jobs$profile, "-s", jobs$session_count)
  # nothing is reset between tasks (the default clears the global environment):
  # the package the first task loaded stays loaded, with what it has read
  mirai::daemons(
    1L,
    dispatcher = FALSE,
    cleanup = FALSE,
    .compute = profile
  )
  session <- list(
    profile = profile,
    dataset = dataset,
    memory = 0,
    busy = NA_character_,
    since = Sys.time()
  )
  jobs$sessions[[dataset]] <- session
  session
}

eng_session_close <- function(jobs, dataset) {
  session <- jobs$sessions[[dataset]]
  if (is.null(session)) {
    return(invisible(NULL))
  }
  jobs$sessions[[dataset]] <- NULL
  tryCatch(
    mirai::daemons(0L, .compute = session$profile),
    error = function(e) NULL
  )
  invisible(NULL)
}

eng_session_close_all <- function(jobs) {
  for (dataset in names(jobs$sessions)) {
    eng_session_close(jobs, dataset)
  }
  invisible(NULL)
}

# A session that is idle: its process waits for the next task.
eng_session_idle <- function(session) {
  !is.null(session) && is.na(session$busy)
}

# Whether a task that has not ended wants the data set's session (`but`: not
# counting the task with this key).
eng_session_needed <- function(jobs, dataset, but = "") {
  any(vapply(
    jobs$tasks,
    function(task) {
      isTRUE(task$shared) &&
        identical(task$dataset, dataset) &&
        !identical(task$key, but) &&
        task$state %in% c("queued", "running")
    },
    NA
  ))
}

# What the live sessions are counted as, in bytes, leaving one data set's out.
eng_session_held <- function(jobs, except = NULL) {
  sum(vapply(
    jobs$sessions[setdiff(names(jobs$sessions), except)],
    function(session) session$memory,
    0
  ))
}

# Closes the idle sessions nothing asks for, oldest first, until `fits()`;
# `keep` is the data set the room is made for. Says whether it fits.
eng_session_reclaim <- function(jobs, fits, keep = NULL) {
  repeat {
    if (fits()) {
      return(TRUE)
    }
    names <- setdiff(names(jobs$sessions), keep)
    names <- Filter(
      function(name) {
        eng_session_idle(jobs$sessions[[name]]) &&
          !eng_session_needed(jobs, name)
      },
      names
    )
    if (!length(names)) {
      return(FALSE)
    }
    since <- vapply(
      jobs$sessions[names],
      function(session) as.numeric(session$since),
      0
    )
    eng_session_close(jobs, names[[which.min(since)]])
  }
}

# Closes the idle sessions that nothing asks for and that have waited longer
# than the grace.
eng_session_sweep <- function(jobs) {
  for (name in names(jobs$sessions)) {
    session <- jobs$sessions[[name]]
    waited <- as.numeric(difftime(Sys.time(), session$since, units = "secs"))
    if (
      eng_session_idle(session) &&
        !eng_session_needed(jobs, name) &&
        waited > jobs$session_grace
    ) {
      eng_session_close(jobs, name)
    }
  }
  invisible(NULL)
}
