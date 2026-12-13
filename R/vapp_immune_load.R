# The stacked repertoire rows of the open data set, for the pages that count
# from them (Immune repertoire, HLA): read in a worker process when this process
# has not got them yet (ST-16). Reading and stacking the tables of 187 samples
# takes seconds, so the session that asks for it must not hold the others up.

# What a worker computes: the rows of the data set at `path`.
vapp_immune_job_rows <- function(path) {
  ds <- cnx_open_dataset(path)
  list(fingerprint = ds$fingerprint, rows = vapp_immune_read(ds))
}

# The rows the process holds for the data set, or NULL.
vapp_immune_cached <- function(ds) {
  vapp_immune_store$rows[[ds$fingerprint]]
}

# Keeps the rows of a data set for the next session (the last few).
vapp_immune_keep <- function(fingerprint, rows) {
  held <- vapp_immune_store$rows
  held[[fingerprint]] <- NULL
  kept <- utils::tail(names(held), VAPP_IMMUNE_KEEP - 1L)
  vapp_immune_store$rows <- c(
    held[kept],
    stats::setNames(list(rows), fingerprint)
  )
  invisible(rows)
}

# The reading of a data set's rows that is going on in this process, if any: the
# promise of it. Two sessions that open the same data set for the first time at
# the same moment share one reading instead of each starting their own (ST-16).
vapp_immune_read_once <- function(path, fingerprint) {
  going <- vapp_immune_store$reading[[fingerprint]]
  if (!is.null(going)) {
    return(going)
  }
  job <- vapp_task_run("vapp_immune_job_rows", list(path = path))
  vapp_immune_store$reading[[fingerprint]] <- job
  done <- function() {
    vapp_immune_store$reading[[fingerprint]] <- NULL
  }
  # the reading is over, whatever came of it: the next ask starts a new one
  promises::catch(
    promises::finally(promises::as.promise(job), done),
    function(e) NULL
  )
  job
}

# A figure of many traces takes seconds for plotly to build (187 samples: 3.3 s
# for Abundance, 2.6 s for Diversity), so it is built in a worker; a figure of
# a few traces is built where it is drawn. Returns the figure or a promise of
# it, which `plotly::renderPlotly` takes either way.
VAPP_IMMUNE_BUILD_TRACES <- 30L

vapp_immune_build_figure <- function(figure) {
  plotly::plotly_build(figure)
}

vapp_immune_figure <- function(figure) {
  if (is.null(figure) || length(figure$x$attrs) < VAPP_IMMUNE_BUILD_TRACES) {
    return(figure)
  }
  vapp_task_run("vapp_immune_build_figure", list(figure = figure))
}

# The loader of one module. `open_ds` gives the data set, `needed` says whether
# the page wants the rows now (a page that is not open, or a tab that does not
# count from them, does not ask). Returns `rows` (the rows once they are there;
# the reactive waits until then), `reading` (TRUE while they are being read),
# `failed` (the sentence that says why they could not be) and `ready` (the
# fingerprint of the data set whose rows are there, "" before any).
vapp_immune_loader <- function(open_ds, needed) {
  ready <- shiny::reactiveVal("")
  failed <- shiny::reactiveVal("")
  asked <- new.env(parent = emptyenv())
  asked$fingerprint <- ""
  task <- shiny::ExtendedTask$new(function(path, fingerprint) {
    vapp_immune_read_once(path, fingerprint)
  })
  shiny::observe({
    if (!isTRUE(needed())) {
      return()
    }
    ds <- open_ds()
    fingerprint <- ds$fingerprint
    if (!is.null(vapp_immune_cached(ds))) {
      ready(fingerprint)
    } else if (!identical(asked$fingerprint, fingerprint)) {
      asked$fingerprint <- fingerprint
      failed("")
      task$invoke(ds$path, fingerprint)
    }
  })
  shiny::observe({
    status <- task$status()
    if (identical(status, "error")) {
      failed("The immune repertoire could not be read.")
      asked$fingerprint <- ""
    } else if (identical(status, "success")) {
      done <- task$result()
      if (!is.null(done$rows)) {
        vapp_immune_keep(done$fingerprint, done$rows)
        ready(done$fingerprint)
      }
    }
  })
  rows <- shiny::reactive({
    ds <- open_ds()
    shiny::req(identical(ready(), ds$fingerprint))
    held <- vapp_immune_cached(ds)
    shiny::req(held)
    held
  })
  reading <- shiny::reactive({
    ds <- open_ds()
    isTRUE(needed()) &&
      !identical(ready(), ds$fingerprint) &&
      !nzchar(failed())
  })
  list(rows = rows, reading = reading, failed = failed, ready = ready)
}
