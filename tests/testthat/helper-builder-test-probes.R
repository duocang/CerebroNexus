## Test-side constructors and probes for the Builder runtime. The Builder
## itself never calls these; tests use them to build fixtures for, or to
## observe, other Builder code. Runtime functions are looked up in the
## environment the Builder files were sourced into (`.runtime`).

## A typed successful Build result, as the worker returns it.
builder_result_success <- function(
  published = FALSE,
  built = character(),
  warnings = character(),
  app_dir = NULL,
  app_verified = FALSE,
  report_path = NULL,
  auth_enabled = FALSE,
  auth_env_file = NULL,
  ...,
  .runtime = parent.frame()
) {
  make_result <- get(".builder_result", envir = .runtime, mode = "function")
  make_result(
    "success",
    fields = c(
      list(
        published = isTRUE(published),
        built = built,
        warnings = as.character(warnings),
        app_dir = app_dir,
        app_verified = isTRUE(app_verified),
        report_path = report_path,
        auth_enabled = auth_enabled,
        auth_env_file = auth_env_file
      ),
      list(...)
    )
  )
}

## A typed Build result that waits for a user decision.
builder_result_needs_decision <- function(
  message,
  ...,
  .runtime = parent.frame()
) {
  make_result <- get(".builder_result", envir = .runtime, mode = "function")
  make_result("needs_decision", message, list(...))
}

## Queued request ids of a worker protocol, in dispatch order.
builder_pending_ids <- function(protocol, .runtime = parent.frame()) {
  assert_protocol <- get(
    ".builder_protocol_assert",
    envir = .runtime,
    mode = "function"
  )
  assert_protocol(protocol)
  vapply(protocol$queue, `[[`, character(1), "id")
}

## Count the cells of one restored worker object without returning it.
builder_worker_cell_count <- function(worker, id, .runtime = parent.frame()) {
  assert_worker <- get(
    ".builder_worker_assert",
    envir = .runtime,
    mode = "function"
  )
  assert_worker(worker)
  worker$process$run(
    function(id) {
      object <- .builder_worker_object(id)
      as.integer(ncol(object))
    },
    args = list(id = id)
  )
}

## TRUE when every staged table asset answers exactly one job.
builder_project_table_asset_results_match <- function(jobs, results) {
  key <- function(value) {
    paste(value$entry_id %||% "", value$source %||% "", sep = "\r")
  }
  expected <- vapply(jobs %||% list(), key, character(1))
  actual <- vapply(results %||% list(), key, character(1))
  length(expected) == length(actual) &&
    !anyDuplicated(actual) &&
    setequal(expected, actual) &&
    all(vapply(
      results %||% list(),
      function(result) is.list(result$asset),
      logical(1)
    ))
}

## TRUE when the Project configuration at `path` exists, parses, and passes
## the full integrity check, including the previous revisions it references.
builder_project_integrity_valid <- function(runtime, path) {
  if (!file.exists(path) || dir.exists(path)) {
    return(FALSE)
  }
  manifest <- tryCatch(
    runtime$builder_project_read_manifest_payload(path),
    error = identity
  )
  if (inherits(manifest, "condition")) {
    return(FALSE)
  }
  integrity <- runtime$builder_project_manifest_integrity(
    manifest,
    dirname(path),
    scan_previous = TRUE
  )
  isTRUE(integrity$valid)
}
