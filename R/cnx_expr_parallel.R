# Compressing expression chunks in worker processes (spec 6.3).
#
# A chunk is gzip-compressed and hashed; that is the slow part of writing an
# expression matrix, and every chunk is independent of the others. The chunker
# hands each sealed chunk to a compressor. With one worker the chunk is written
# at once in this process; with more, it goes to a mirai daemon of a compute
# profile of its own (so the daemons the caller or the Viewer runs are left
# alone), and at most twice as many chunks as workers are in flight, so memory
# stays bounded. The same function writes the file either way, so the bytes do
# not depend on the number of workers.

# Number of R processes for `n_tasks` independent pieces of work: the option
# `cerebro.h5ad_stream_workers`, else all physical cores but one, at most 4.
cnx_expr_workers <- function(n_tasks = Inf) {
  workers <- getOption("cerebro.h5ad_stream_workers")
  if (is.null(workers)) {
    cores <- parallel::detectCores(logical = FALSE)
    workers <- min(4L, max(1L, if (is.na(cores)) 1L else cores - 1L))
  }
  if (!is.numeric(workers) || length(workers) != 1L || is.na(workers)) {
    cnx_abort(
      "option cerebro.h5ad_stream_workers must be a number",
      class = "cnx_bad_option"
    )
  }
  max(1L, as.integer(min(workers, n_tasks)))
}

# What a worker runs: write `item$bytes` as the gzip file `item$file` and
# return its size and checksum. Base R only: it is sent to the workers with
# the global environment as its own, so they do not need this package. The
# header byte that says which system wrote the file is set to "unknown" so the
# bytes are the same on every platform (see cnx_finish_write()).
cnx_gz_task <- function(item) {
  dir.create(dirname(item$file), recursive = TRUE, showWarnings = FALSE)
  con <- gzfile(item$file, "wb", compression = 6L)
  writeBin(item$bytes, con)
  close(con)
  f <- file(item$file, "r+b")
  seek(f, where = 9, rw = "write")
  writeBin(as.raw(255L), f)
  close(f)
  list(
    bytes = file.size(item$file),
    hash = unname(tools::md5sum(item$file))
  )
}

#' Where the chunker sends its sealed chunks.
#' @param root Directory of the data set (or its temporary twin).
#' @param workers Number of processes; 1 writes in this process.
#' @return `submit(k, path, bytes)`, `finish()` (the sizes and hashes of all
#'   chunks in order, once they are all written) and `close()` (ends the
#'   workers; safe to call twice).
#' @noRd
cnx_expr_compressor <- function(root, workers = 1L) {
  st <- new.env(parent = emptyenv())
  st$results <- list()
  st$pending <- list()
  st$profile <- NULL
  task <- cnx_gz_task
  environment(task) <- globalenv()

  start <- function() {
    st$profile <- paste0(
      "cerebro-cnx-gz-",
      Sys.getpid(),
      "-",
      sample.int(1e9, 1L)
    )
    mirai::daemons(workers, dispatcher = TRUE, .compute = st$profile)
    mirai::everywhere(
      {
        .libPaths(paths)
        NULL
      },
      paths = .libPaths(),
      task = task,
      .compute = st$profile
    )
  }

  take <- function(entry) {
    value <- mirai::call_mirai(entry$task)$data
    if (mirai::is_error_value(value)) {
      cnx_abort(
        paste(
          "a worker failed while compressing an expression block:",
          paste(as.character(value), collapse = " ")
        ),
        class = "cnx_worker_failed"
      )
    }
    st$results[[entry$k + 1]] <- value
  }

  submit <- function(k, path, bytes) {
    item <- list(file = file.path(root, path), bytes = bytes)
    if (workers <= 1L) {
      st$results[[k + 1]] <- task(item)
      return(invisible(NULL))
    }
    if (is.null(st$profile)) {
      start()
    }
    while (length(st$pending) >= 2L * workers) {
      take(st$pending[[1L]])
      st$pending <- st$pending[-1L]
    }
    t <- mirai::mirai(
      task(item),
      .args = list(item = item),
      .compute = st$profile
    )
    st$pending[[length(st$pending) + 1L]] <- list(k = k, task = t)
    invisible(NULL)
  }

  close <- function() {
    if (!is.null(st$profile)) {
      mirai::daemons(0, .compute = st$profile)
      st$profile <- NULL
    }
    st$pending <- list()
    invisible(NULL)
  }

  finish <- function() {
    on.exit(close())
    for (entry in st$pending) {
      take(entry)
    }
    st$pending <- list()
    list(
      sizes = vapply(st$results, function(r) as.numeric(r$bytes), 0),
      hashes = vapply(st$results, function(r) r$hash, "")
    )
  }

  # A CSR worker can seal an entire chunk during its merge. Only chunks
  # spanning jobs still have to be written in the caller.
  register <- function(k, info) {
    st$results[[k + 1L]] <- info
  }
  serial <- function() {
    stopifnot(is.null(st$profile))
    workers <<- 1L
  }
  list(submit = submit, finish = finish, close = close, register = register, serial = serial)
}
