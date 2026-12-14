# Publishing: a finished directory becomes the product at its place (spec 6.7).
#
# The product is put together next to its place, checked, and moved in with two
# renames: the old product to `<target>.previous`, the new one to `<target>`.
# A build that is stopped between the two renames leaves `<target>.previous` and
# no `<target>`; the next run puts the old product back. There is no log, no
# control directory and no state machine: what is on the disk says what
# happened.

#' Publish a directory
#'
#' @param from The finished directory (not changed).
#' @param target Where it goes.
#' @param validate `NULL`, or `function(dir)` that returns `NULL` when the
#'   directory is fine and the reason when it is not; it looks at the copy next
#'   to the target, so a bad product never reaches the target.
#' @param link How the copy next to the target is made (`eng_link_tree()`:
#'   hard links where the volume allows, else copies).
#' @param after_backup `NULL`, or a function called between the two renames;
#'   for tests that stop the process there.
#' @return `target`, invisibly.
#' @noRd
eng_publish <- function(
  from,
  target,
  validate = NULL,
  link = eng_link_tree,
  after_backup = NULL
) {
  eng_publish_recover(target)
  eng_publish_busy(target)
  tmp <- paste0(target, ".tmp-", Sys.getpid())
  unlink(tmp, recursive = TRUE)
  ok <- FALSE
  on.exit(if (!ok) unlink(tmp, recursive = TRUE), add = TRUE)
  link(from, tmp)
  problem <- if (is.function(validate)) validate(tmp)
  if (!is.null(problem)) {
    eng_abort(
      sprintf("the product to publish is not valid (%s): %s", target, problem),
      class = "eng_write_failed"
    )
  }
  old <- paste0(target, ".previous")
  if (file.exists(target)) {
    unlink(old, recursive = TRUE)
    if (!file.rename(target, old)) {
      eng_abort(
        sprintf("cannot move the existing %s out of the way", target),
        class = "eng_write_failed"
      )
    }
  }
  if (is.function(after_backup)) {
    after_backup()
  }
  if (!file.rename(tmp, target)) {
    if (file.exists(old)) {
      file.rename(old, target)
    }
    eng_abort(sprintf("cannot publish %s", target), class = "eng_write_failed")
  }
  ok <- TRUE
  unlink(old, recursive = TRUE)
  invisible(target)
}

#' Put the old product back when the last publish was stopped between its renames
#'
#' @return `TRUE` when it did.
#' @noRd
eng_publish_recover <- function(target) {
  old <- paste0(target, ".previous")
  if (!file.exists(target) && file.exists(old)) {
    if (!file.rename(old, target)) {
      eng_abort(
        sprintf("cannot put %s back", target),
        class = "eng_write_failed"
      )
    }
    return(TRUE)
  }
  FALSE
}

# Refuses when another process is putting a product together at `target`;
# removes what a process that is gone left.
eng_publish_busy <- function(target) {
  parent <- dirname(target)
  mine <- paste0(basename(target), ".tmp-")
  found <- list.files(parent, pattern = paste0("^", eng_regex_escape(mine)))
  for (name in found) {
    pid <- suppressWarnings(as.integer(substring(name, nchar(mine) + 1L)))
    if (is.na(pid) || identical(pid, Sys.getpid())) {
      next
    }
    if (eng_pid_alive(pid)) {
      eng_abort(
        sprintf(
          "%s is being written by another build (process %d); wait for it, or choose another place",
          target,
          pid
        ),
        class = "eng_output_busy",
        pid = pid
      )
    }
    unlink(file.path(parent, name), recursive = TRUE)
  }
  invisible(NULL)
}

eng_regex_escape <- function(x) {
  gsub("([][{}()+*^$|\\\\?.])", "\\\\\\1", x)
}

# Whether a process with this number is running.
eng_pid_alive <- function(pid) {
  if (identical(.Platform$OS.type, "windows")) {
    out <- tryCatch(
      suppressWarnings(system2(
        "tasklist",
        c("/FI", shQuote(paste("PID eq", pid)), "/NH", "/FO", "CSV"),
        stdout = TRUE,
        stderr = FALSE
      )),
      error = function(e) character()
    )
    return(any(grepl(sprintf("\"%d\"", pid), out, fixed = TRUE)))
  }
  if (file.exists("/proc")) {
    return(file.exists(file.path("/proc", pid)))
  }
  isTRUE(tools::pskill(pid, 0L))
}

# A copy of a directory tree whose files are hard links where the volume
# allows, else copies.
eng_link_tree <- function(from, to) {
  files <- list.files(from, recursive = TRUE, all.files = TRUE)
  dir.create(to, recursive = TRUE)
  for (parent in unique(dirname(files))) {
    if (parent != ".") {
      dir.create(file.path(to, parent), recursive = TRUE, showWarnings = FALSE)
    }
  }
  for (f in files) {
    dest <- file.path(to, f)
    linked <- isTRUE(suppressWarnings(tryCatch(
      file.link(file.path(from, f), dest),
      error = function(e) FALSE
    )))
    if (!linked && !file.copy(file.path(from, f), dest, copy.date = FALSE)) {
      eng_abort(
        sprintf("cannot copy %s", file.path(from, f)),
        class = "eng_write_failed"
      )
    }
  }
  invisible(to)
}

# `validate` of `eng_publish()` for a data set: the manifest and the files it
# lists are there.
eng_validate_cnx <- function(dir, level = "manifest", fresh = NULL, inventory = NULL) {
  check <- if (is.null(fresh) && is.null(inventory)) {
    validateCerebro(dir, level = level)
  } else {
    cnx_validate_dir(dir, level, fresh, inventory)
  }
  if (isTRUE(check$ok)) NULL else "the data set does not pass validateCerebro()"
}

# A name as a file name: no character Windows does not allow, none of the
# trailing dots and spaces it drops.
eng_safe_name <- function(names) {
  safe <- gsub("[\\\\/:*?\"<>|]", "_", names)
  sub("[. ]+$", "", safe)
}

# The longest path inside an app (spec 4.1: 64 characters inside a data set),
# for the Windows check of where the product goes.
eng_app_longest_inside <- function(names) {
  max(
    nchar(paste0("datasets/", names, ".cnx/")) + 64L,
    nchar("viewer-auth.env")
  )
}

#' Check once, when the place of the product is chosen, that its longest path
#' fits in what Windows allows
#'
#' @param dir The output directory.
#' @param name The product's name (the app's, or the data set's).
#' @param names The data sets' file names inside it (none for a data set alone).
#' @param kind `"app"` or `"datasets"`.
#' @param limit The longest path Windows takes; 259 characters.
#' @return `NULL` when it fits (and always off Windows, unless `limit` is
#'   given); an error of class `eng_path_too_long` when it does not.
#' @noRd
eng_output_precheck <- function(
  dir,
  name,
  names = character(),
  kind = "app",
  limit = if (identical(.Platform$OS.type, "windows")) 259L
) {
  if (is.null(limit)) {
    return(invisible(NULL))
  }
  base <- normalizePath(dir, winslash = "/", mustWork = FALSE)
  # the temporary directory next to the target has the longest name:
  # `.tmp-` and a process number of up to ten digits
  root <- nchar(file.path(base, eng_safe_name(name))) + nchar(".tmp-") + 10L
  inside <- if (identical(kind, "app")) {
    1L + eng_app_longest_inside(eng_safe_name(names))
  } else {
    # `<name>.cnx/` and a path inside it
    nchar(".cnx/") + 64L
  }
  longest <- root + inside
  if (longest > limit) {
    eng_abort(
      sprintf(
        "the longest path in %s would be %d characters, and Windows allows %d; choose a shorter place or a shorter name",
        file.path(base, name),
        longest,
        limit
      ),
      class = "eng_path_too_long",
      longest = longest,
      limit = limit
    )
  }
  invisible(NULL)
}
