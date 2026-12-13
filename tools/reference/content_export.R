#!/usr/bin/env Rscript
# FP-09: export the specialist-content acceptance data sets to CNX and check
# each one: it has to pass the `full` validation and agree with its numeric
# reference (tests/reference/content/<name>.json).
#
# usage: Rscript tools/reference/content_export.R <checkout> <inputs> <out> [name ...]
#
#   <checkout>  the working copy to load (pkgload::load_all)
#   <inputs>    the folder content_inputs.R filled (<inputs>/<name>/...)
#   <out>       where <name>.cnx are written (the data sets do not go into the
#               repository); existing ones are replaced
#   name ...    only these data sets (default: all)
#
# One line per data set: seconds, validation, expectations, OK or FAILED.

args <- commandArgs(TRUE)
if (length(args) < 3L) {
  stop(
    "usage: Rscript tools/reference/content_export.R <checkout> <inputs> <out> [name ...]"
  )
}
checkout <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
inputs <- normalizePath(args[[2L]], winslash = "/", mustWork = TRUE)
out_dir <- normalizePath(args[[3L]], winslash = "/", mustWork = FALSE)
only <- args[-(1:3)]
dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)

suppressMessages(pkgload::load_all(checkout, quiet = TRUE))
suppressMessages(library(testthat))
source(file.path(checkout, "tests/testthat/helper-reference.R"))
source(file.path(checkout, "tests/testthat/helper-content.R"))

here <- normalizePath(
  dirname(sub(
    "^--file=",
    "",
    grep("^--file=", commandArgs(FALSE), value = TRUE)[[1L]]
  )),
  winslash = "/"
)
source(file.path(here, "content_specs.R"))
specs <- content_specs(inputs)

names_run <- if (length(only)) only else names(specs)
unknown <- setdiff(names_run, names(specs))
if (length(unknown)) {
  stop("no such data set: ", paste(unknown, collapse = ", "))
}

check <- function(path, name) {
  ref <- content_ref_read(checkout, name)
  reporter <- testthat::ListReporter$new()
  reporter$start_file(paste0("content-", name))
  testthat::with_reporter(
    reporter,
    testthat::test_that(paste("content", name), content_expect(path, ref))
  )
  reporter$end_file()
  rows <- as.data.frame(reporter$get_results())
  fails <- character()
  for (r in reporter$get_results()) {
    for (x in r$results) {
      if (!inherits(x, "expectation_success")) {
        fails <- c(fails, conditionMessage(x))
      }
    }
  }
  list(n = sum(rows$nb), fails = fails)
}

status <- character()
for (name in names_run) {
  out <- file.path(out_dir, paste0(name, ".cnx"))
  unlink(out, recursive = TRUE)
  t0 <- proc.time()[["elapsed"]]
  built <- tryCatch(
    content_build(name, specs, inputs, out_dir),
    error = function(e) conditionMessage(e)
  )
  secs <- proc.time()[["elapsed"]] - t0
  if (is.character(built)) {
    cat(sprintf("%-20s %7.1f s  BUILD FAILED: %s\n", name, secs, built))
    status[[name]] <- "failed"
    next
  }
  stopifnot(identical(
    normalizePath(built$datasets[[1L]]$path, winslash = "/"),
    normalizePath(out, winslash = "/")
  ))
  for (i in seq_len(nrow(built$issues))) {
    cat("    issue:", built$issues$code[[i]], built$issues$message[[i]], "\n")
  }
  v <- validateCerebro(out, "full")
  res <- if (
    file.exists(file.path(
      checkout,
      "tests/reference/content",
      paste0(name, ".json")
    ))
  ) {
    check(out, name)
  } else {
    list(n = 0L, fails = "no reference file")
  }
  ok <- isTRUE(v$ok) && !length(res$fails)
  cat(sprintf(
    "%-20s %7.1f s  full=%s  expectations=%d  %s\n",
    name,
    secs,
    if (isTRUE(v$ok)) "ok" else "FAILED",
    res$n,
    if (ok) "OK" else "FAILED"
  ))
  for (m in utils::head(res$fails, 8L)) {
    cat("    ", m, "\n")
  }
  status[[name]] <- if (ok) "ok" else "failed"
}
cat(sprintf(
  "%d of %d data sets pass\n",
  sum(status == "ok"),
  length(status)
))
quit(status = if (all(status == "ok")) 0L else 1L)
