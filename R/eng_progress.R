# Progress and cancelling of a task (spec 6.9.3).
#
# A running step says how far it is in `<cache>/progress/<key>.json`, and looks
# for `<cache>/cancel/<key>` at the places where it can stop cleanly. Both are
# plain files, so the process that asks needs no connection to the worker.

eng_progress_file <- function(cache, key) {
  file.path(cache, "progress", paste0(key, ".json"))
}

eng_cancel_file <- function(cache, key) {
  file.path(cache, "cancel", key)
}

#' The hooks a step gets in its context
#'
#' `progress(done, total, phase)` writes the progress file, at most five times
#' a second (the last report of a phase always goes through). `check()` stops
#' the step with an `eng_cancelled` error when cancelling was asked for.
#' @noRd
eng_task_hooks <- function(cache, key) {
  last <- 0
  list(
    progress = function(done, total, phase = NULL) {
      now <- as.numeric(Sys.time())
      if (done < total && now - last < 0.2) {
        return(invisible(NULL))
      }
      last <<- now
      eng_cache_write_atomic(
        eng_progress_file(cache, key),
        paste0(
          cnx_to_json(list(
            done = done,
            total = total,
            phase = phase %||% "",
            time = format(Sys.time(), "%Y-%m-%dT%H:%M:%OS3%z")
          )),
          "\n"
        )
      )
      invisible(NULL)
    },
    check = function() {
      if (file.exists(eng_cancel_file(cache, key))) {
        eng_abort(
          "the step was cancelled",
          class = "eng_cancelled",
          key = key
        )
      }
      invisible(NULL)
    }
  )
}

# Hooks that do nothing, for a step run on its own.
eng_hooks_none <- function() {
  list(
    progress = function(done, total, phase = NULL) invisible(NULL),
    check = function() invisible(NULL)
  )
}

# `list(done, total, phase)`, or `NULL` when the step reported nothing.
eng_progress_read <- function(cache, key) {
  file <- eng_progress_file(cache, key)
  if (!file.exists(file)) {
    return(NULL)
  }
  # (the worker may be replacing the file just now: that is a read to repeat)
  suppressWarnings(tryCatch(cnx_read_json(file), error = function(e) NULL))
}

# Ask the worker that runs `key` to stop at its next check.
eng_cancel_request <- function(cache, key) {
  dir.create(
    dirname(eng_cancel_file(cache, key)),
    showWarnings = FALSE,
    recursive = TRUE
  )
  file.create(eng_cancel_file(cache, key), showWarnings = FALSE)
  invisible(NULL)
}

# Forget the progress and the cancel request of a key (when its task is over).
eng_task_clear <- function(cache, key) {
  unlink(c(eng_progress_file(cache, key), eng_cancel_file(cache, key)))
  invisible(NULL)
}

# A cell source that carries the hooks to the writer: it reports how far it
# is (in thousandths, the read and the write together) and looks for a cancel
# request at every block it reads and every group of genes it writes, so a long
# `expression` step does both.
eng_watch_source <- function(source, hooks, phase = "expression") {
  inner <- source$read
  source$read <- function(from, to) {
    hooks$check()
    inner(from, to)
  }
  source$check <- hooks$check
  source$report <- function(fraction) {
    hooks$progress(round(1000 * fraction), 1000, phase)
  }
  source
}
