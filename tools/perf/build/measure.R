# Time one export of each sample data set, old code or new engine, and count
# what its processes read and wrote (S-11, E-26).
#
#   Rscript tools/perf/build/measure.R --entry old|new --lib <library with the package>
#       --data <large-examples folder> --out <folder for the runs> --datasets a,b,c
#       [--label <name of this series>] [--run <number>] [--python python] [--keep] [--workers n]
#
# Every data set runs in a fresh R process (`child.R`) inside the monitor
# `iomon.py`, which counts the bytes read and written by that process and
# everything it starts (a Windows Job Object; /proc on Linux), and the memory
# (the working sets of all its processes added, taken every quarter second).
# Nothing else is measured here: the caller makes the machine quiet before and
# keeps it so; the state of the machine is written down with every row.
#
# One row per run is appended to <out>/<label>/results.tsv; the series of the
# counters and the summary of every run are kept in <out>/<label>/<name>-<run>/.
# What the run made (the product) is deleted after its size is taken, unless
# `--keep`. Another entry (a different `child.R`) is the way to measure
# something else with the same monitor.

args <- commandArgs(TRUE)
opt <- function(name, default = NULL) {
  i <- match(paste0("--", name), args)
  if (is.na(i)) default else args[[i + 1L]]
}
flag <- function(name) paste0("--", name) %in% args
need <- function(name) {
  value <- opt(name)
  if (is.null(value)) {
    stop("missing --", name, call. = FALSE)
  }
  value
}

side <- need("entry")
lib <- normalizePath(need("lib"), winslash = "/", mustWork = TRUE)
data_dir <- normalizePath(need("data"), winslash = "/", mustWork = TRUE)
out_root <- normalizePath(need("out"), winslash = "/", mustWork = FALSE)
names_run <- strsplit(need("datasets"), ",", fixed = TRUE)[[1L]]
label <- opt("label", side)
run <- as.integer(opt("run", "1"))
python <- opt("python", "python")
keep <- flag("keep")
workers <- opt("workers", "")

here <- normalizePath(
  dirname(sub(
    "^--file=",
    "",
    grep("^--file=", commandArgs(FALSE), value = TRUE)[[1L]]
  )),
  winslash = "/"
)
source(file.path(here, "entries.R"))
stopifnot(side %in% c("old", "new"), all(names_run %in% names(perf_datasets)))

series_dir <- file.path(out_root, label)
dir.create(series_dir, recursive = TRUE, showWarnings = FALSE)
results <- file.path(series_dir, "results.tsv")

dir_stats <- function(path) {
  files <- list.files(
    path,
    recursive = TRUE,
    all.files = TRUE,
    full.names = TRUE
  )
  files <- files[!file.info(files)$isdir]
  list(bytes = sum(file.size(files)), files = length(files))
}

machine_state <- function() {
  if (.Platform$OS.type != "windows") {
    return(list(cpu_pct = NA, free_mb = NA, procs = list()))
  }
  text <- suppressWarnings(system2(
    "powershell",
    c(
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      file.path(here, "state.ps1")
    ),
    stdout = TRUE
  ))
  jsonlite::fromJSON(text[[length(text)]])
}

for (name in names_run) {
  spec <- perf_datasets[[name]]
  run_dir <- file.path(series_dir, sprintf("%s-%02d", name, run))
  unlink(run_dir, recursive = TRUE)
  dir.create(run_dir, recursive = TRUE)
  product <- file.path(run_dir, "product")
  target <- if (side == "old") {
    product
  } else {
    file.path(product, paste0(name, ".cnx"))
  }
  scratch <- file.path(run_dir, "tmp")
  dir.create(scratch)
  src_file <- file.path(data_dir, spec$file)
  src_bytes <- file.size(src_file)
  state <- machine_state()
  cat(sprintf(
    "[%s] %s %s run %d: cpu %.1f%%, free %d MB, R %d, chrome %d, node %d\n",
    format(Sys.time(), "%H:%M:%S"),
    side,
    name,
    run,
    state$cpu_pct,
    state$free_mb,
    state$procs$R + state$procs$Rscript,
    state$procs$chrome,
    state$procs$node
  ))
  rscript <- file.path(R.home("bin"), "Rscript")
  status <- system2(
    python,
    c(
      file.path(here, "iomon.py"),
      "--series",
      file.path(run_dir, "series.tsv"),
      "--summary",
      file.path(run_dir, "summary.json"),
      "--env",
      paste0("TMPDIR=", scratch),
      "--env",
      paste0("TEMP=", scratch),
      "--env",
      paste0("TMP=", scratch),
      "--env",
      paste0("CNX_PERF_WORKERS=", workers),
      "--",
      rscript,
      file.path(here, "child.R"),
      side,
      lib,
      name,
      data_dir,
      target,
      file.path(run_dir, "child.json")
    ),
    stdout = file.path(run_dir, "log.txt"),
    stderr = file.path(run_dir, "log.txt")
  )
  mon <- jsonlite::fromJSON(file.path(run_dir, "summary.json"))
  child <- if (file.exists(file.path(run_dir, "child.json"))) {
    jsonlite::fromJSON(file.path(run_dir, "child.json"), simplifyVector = FALSE)
  } else {
    NULL
  }
  made <- if (dir.exists(product)) {
    dir_stats(product)
  } else {
    list(bytes = NA, files = NA)
  }
  row <- data.frame(
    label = label,
    side = side,
    dataset = name,
    tier = spec$tier,
    run = run,
    started = format(Sys.time(), "%Y-%m-%d %H:%M:%S"),
    exit_code = mon$exit_code,
    wall_s = mon$wall_s,
    load_s = child$times$load %||% NA,
    export_s = child$times$export %||% NA,
    pack_s = child$times$pack %||% NA,
    read_bytes = mon$read_bytes,
    write_bytes = mon$write_bytes,
    source_bytes = src_bytes,
    product_bytes = made$bytes,
    product_files = made$files,
    read_x_source = mon$read_bytes / src_bytes,
    write_x_product = mon$write_bytes / made$bytes,
    peak_rss_sum = mon$peak_rss_sum,
    job_peak_commit = mon$job_peak_commit %||% NA,
    peak_processes = mon$peak_processes,
    total_processes = mon$total_processes,
    workers = if (nzchar(workers)) workers else NA,
    cpu_s = mon$cpu_s,
    cpu_pct_before = state$cpu_pct,
    free_mb_before = state$free_mb,
    stringsAsFactors = FALSE
  )
  utils::write.table(
    row,
    results,
    sep = "\t",
    quote = FALSE,
    row.names = FALSE,
    col.names = !file.exists(results),
    append = file.exists(results)
  )
  cat(sprintf(
    "  exit %s, %.1f s (export %.1f, pack %.1f), read %.2f GB (%.2fx source), wrote %.2f GB (%.2fx product), peak %.2f GB, product %.2f GB in %d files\n",
    status,
    mon$wall_s,
    child$times$export %||% NA,
    child$times$pack %||% NA,
    mon$read_bytes / 1e9,
    mon$read_bytes / src_bytes,
    mon$write_bytes / 1e9,
    mon$write_bytes / made$bytes,
    mon$peak_rss_sum / 1e9,
    made$bytes / 1e9,
    made$files
  ))
  if (!keep) {
    unlink(product, recursive = TRUE)
  }
  unlink(scratch, recursive = TRUE)
}
