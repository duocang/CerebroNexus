# One export in its own R process (started by `measure.R` inside `iomon.py`):
#
#   Rscript child.R <old|new> <library> <data set> <data folder> <target> <result.json>
#
# `old` runs the export function of the baseline and then `buildViewerPack()`;
# `new` runs the same function of the new engine. What is written to
# <result.json> is the time of each part measured inside the process; bytes
# and memory are the monitor's, from outside.

args <- commandArgs(TRUE)
side <- args[[1L]]
lib <- args[[2L]]
name <- args[[3L]]
data_dir <- args[[4L]]
target <- args[[5L]]
result <- args[[6L]]

here <- dirname(sub(
  "^--file=",
  "",
  grep("^--file=", commandArgs(FALSE), value = TRUE)[[1L]]
))
source(file.path(here, "entries.R"))

stopifnot(side %in% c("old", "new"), name %in% names(perf_datasets))
.libPaths(c(lib, .libPaths()))
# the number of worker processes the writers use (both sides read this option);
# "1" keeps the bytes of the blocks from crossing a pipe between processes
workers <- Sys.getenv("CNX_PERF_WORKERS", "")
if (nzchar(workers)) {
  options(cerebro.h5ad_stream_workers = as.integer(workers))
}
spec <- perf_datasets[[name]]
now <- function() proc.time()[["elapsed"]]

t <- now()
suppressMessages(loadNamespace("CerebroNexus"))
times <- list(load = now() - t)
ns <- asNamespace("CerebroNexus")

# the new engine's report of the steps: the export function does not return it,
# so the call to `buildCerebro()` inside it is seen
caught <- new.env()
if (side == "new") {
  original <- get("buildCerebro", ns)
  unlockBinding("buildCerebro", ns)
  assign(
    "buildCerebro",
    function(...) {
      built <- original(...)
      caught$built <- built
      built
    },
    ns
  )
}

# CNX_PERF_TRACE=1: when each step, the publishing and the validation start and end (epoch ms, to
# <result>.steps.tsv), so that the monitor's series can be cut by step; CNX_PERF_PROFILE=1 also runs R's
# sampling profiler over the export (<result>.prof; with one worker the whole build is in this process).
trace_on <- side == "new" && identical(Sys.getenv("CNX_PERF_TRACE"), "1")
if (trace_on) {
  steplog <- sub("[.]json$", ".steps.tsv", result)
  stamp <- function(what, name) {
    cat(
      sprintf("%.0f\t%s\t%s\n", as.numeric(Sys.time()) * 1000, what, name),
      file = steplog,
      append = TRUE
    )
  }
  wrap_trace <- function(fname, label) {
    if (!exists(fname, ns, inherits = FALSE)) {
      return(invisible())
    }
    original <- get(fname, ns)
    unlockBinding(fname, ns)
    assign(
      fname,
      function(...) {
        name <- label(...)
        stamp("start", name)
        on.exit(stamp("end", name))
        original(...)
      },
      ns
    )
  }
  wrap_trace("eng_run_step", function(plan, node, ...) node$name)
  wrap_trace("eng_publish", function(...) "publish")
  wrap_trace("validateCerebro", function(...) "validate")
}
profile_file <- if (identical(Sys.getenv("CNX_PERF_PROFILE"), "1")) {
  sub("[.]json$", ".prof", result)
}

source_path <- file.path(data_dir, spec$file)
names_arg <- perf_arg_names(spec$fun, side)
call_args <- c(
  stats::setNames(list(source_path), names_arg$source),
  stats::setNames(list(target), names_arg$target),
  if (side == "old") spec$old else spec$new,
  list(verbose = FALSE)
)
if (side == "old") {
  call_args$expression_matrix_mode <- "h5"
}
dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)

fun <- get(spec$fun, ns)
t <- now()
if (!is.null(profile_file)) {
  Rprof(profile_file, interval = 0.02, filter.callframes = FALSE)
}
path <- do.call(fun, call_args)
if (!is.null(profile_file)) {
  Rprof(NULL)
}
times$export <- now() - t

if (side == "old") {
  t <- now()
  CerebroNexus::buildViewerPack(
    path,
    viewer_binary = "always",
    overwrite = TRUE
  )
  times$pack <- now() - t
}

out <- list(
  side = side,
  dataset = name,
  times = times,
  path = as.character(path)
)
if (side == "new" && !is.null(caught$built)) {
  steps <- caught$built$datasets[[1L]]$steps
  out$steps <- lapply(seq_len(nrow(steps)), function(i) {
    as.list(steps[i, , drop = FALSE])
  })
}
writeLines(jsonlite::toJSON(out, auto_unbox = TRUE, digits = 4), result)
cat("CHILD", jsonlite::toJSON(out$times, auto_unbox = TRUE), "\n")
