# Memory budget and the number of workers (spec 6.9.2).
#
# `ingest` and `expression` are the steps that read a source, and a source can
# be larger than one process should hold, let alone two. Before one of them
# starts, the queue (`R/eng_jobs.R`) counts what it expects to need and starts
# it only when what the running ones need, together with this, stays inside the
# budget.

# The physical memory of the machine in bytes, or `NA`. Read once per session.
eng_memory_total <- local({
  total <- NULL
  function() {
    if (is.null(total)) {
      total <<- eng_memory_read()
    }
    total
  }
})

eng_memory_read <- function() {
  read <- function(command, args) {
    out <- tryCatch(
      suppressWarnings(system2(command, args, stdout = TRUE, stderr = FALSE)),
      error = function(e) character()
    )
    out
  }
  if (file.exists("/proc/meminfo")) {
    line <- grep("^MemTotal:", readLines("/proc/meminfo"), value = TRUE)
    return(as.numeric(gsub("[^0-9]", "", line[[1L]])) * 1024)
  }
  if (identical(.Platform$OS.type, "windows")) {
    out <- read(
      "powershell",
      c(
        "-NoProfile",
        "-Command",
        "(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory"
      )
    )
    return(suppressWarnings(as.numeric(trimws(out[[1L]]))))
  }
  out <- read("sysctl", c("-n", "hw.memsize"))
  suppressWarnings(as.numeric(trimws(out[[1L]])))
}

#' How much the running tasks may need together
#'
#' The option `cerebro.memory_budget` (bytes), else a quarter of the physical
#' memory, else 4 GB when that cannot be read.
#' @noRd
eng_memory_budget <- function() {
  budget <- getOption("cerebro.memory_budget")
  if (!is.null(budget)) {
    return(as.numeric(budget))
  }
  total <- eng_memory_total()
  if (is.na(total)) 4 * 2^30 else total / 4
}

#' How many worker processes to start
#'
#' The option `cerebro.workers`, else 2, but not more than the physical cores
#' leave: one core stays for the process that asks.
#' @noRd
eng_workers_default <- function() {
  workers <- getOption("cerebro.workers")
  if (!is.null(workers)) {
    return(max(1L, as.integer(workers)))
  }
  cores <- parallel::detectCores(logical = FALSE)
  if (is.na(cores)) {
    return(1L)
  }
  as.integer(min(2L, max(1L, cores - 1L)))
}

# What a step is expected to need, in bytes, from what is known before it runs:
# the size of the source file (the recipe's identity of it), and what `probe`
# found (cells, how many values the matrix keeps). The factors are the upper
# edge of what was measured on the sample data sets
# (docs/rebuild/measure-budget.md) and are meant to be a little too big: a task
# that is counted too big only waits for another to finish, one that is counted
# too small could run the machine out of memory.
ENG_MEMORY <- list(
  # an R process with the package loaded, and what every step holds besides the
  # data
  base = 1 * 2^30,
  # `ingest`: bytes of memory per byte of the source file
  ingest_object = 8,
  ingest_h5ad = 1.3,
  # `expression` of a source that is read as one object (Seurat, SCE,
  # SpatialData): bytes of memory per byte of the source file
  expression_object = 24,
  # `expression` of an h5ad file whose matrix is read into memory: bytes per
  # stored value and per cell
  expression_h5ad_value = 170,
  expression_h5ad_cell = 1500,
  # `expression` of an h5ad file read in blocks: a fixed part (the blocks, and
  # the processes that compress them) and bytes per cell
  expression_stream = 3.7 * 2^30,
  expression_stream_cell = 600
)

#' The memory a task is expected to need
#'
#' Only `ingest` and `expression` are counted: they are the steps that hold a
#' source; the others work on blocks and tables the cache already has.
#'
#' @param task A task of `eng_jobs_want()`.
#' @param cache The cache directory (`probe`'s result is read from it).
#' @return Bytes, or 0 for a step that is not counted.
#' @noRd
eng_memory_estimate <- function(task, cache) {
  if (!task$step %in% c("ingest", "expression")) {
    return(0)
  }
  m <- ENG_MEMORY
  dataset <- Find(
    function(d) identical(d$id, task$dataset),
    task$recipe$datasets
  )
  bytes <- dataset$source$identity$bytes %||% 0
  probe <- eng_memory_probe(task, cache)
  h5ad <- (probe$format %||% dataset$source$format %||% "") %in%
    c("h5ad", "h5mu")
  if (identical(task$step, "ingest")) {
    return(m$base + bytes * if (h5ad) m$ingest_h5ad else m$ingest_object)
  }
  if (!h5ad) {
    return(m$base + bytes * m$expression_object)
  }
  cells <- probe$n_cells %||% 0
  stored <- eng_memory_stored(dataset, probe)
  if (stored > getOption("cerebro.eng_stream_nnz", 2^26)) {
    m$expression_stream + cells * m$expression_stream_cell
  } else {
    m$base + stored * m$expression_h5ad_value + cells * m$expression_h5ad_cell
  }
}

# How many values the matrix an `expression` step reads keeps: the layer the
# recipe names, else the one the step reads by default.
eng_memory_stored <- function(dataset, probe) {
  assay <- dataset$expression$assay %||% probe$layers$default_assay
  entry <- probe$layers$assays[[assay %||% ""]]
  if (is.null(entry) || !length(entry$stored)) {
    return(0)
  }
  layer <- dataset$expression$layer %||% eng_default_layer(entry)
  as.numeric(entry$stored[[layer]] %||% max(unlist(entry$stored)))
}

# What `probe` found, or an empty list when it has not run (or not for this
# source).
eng_memory_probe <- function(task, cache) {
  if (is.na(task$probe) || !eng_result_exists(cache, task$probe)) {
    return(list())
  }
  tryCatch(
    cnx_read_json(file.path(eng_result_dir(cache, task$probe), "probe.json")),
    error = function(e) list()
  )
}
