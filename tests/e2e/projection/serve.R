# Starts the Viewer on an app folder for the end-to-end tests:
#   Rscript serve.R <package root> <config.json> <port>
args <- commandArgs(TRUE)
installed <- Sys.getenv("CNX_E2E_LIB")
if (nzchar(installed)) {
  .libPaths(c(installed, .libPaths()))
  vapp_app <- getFromNamespace("vapp_app", "CerebroNexus")
} else {
  pkgload::load_all(args[[1]], quiet = TRUE)
  # the worker processes of the long computations load this source tree (ST-16)
  options(
    cerebro.viewer_task_init = eval(
      bquote(function() pkgload::load_all(.(args[[1]]), quiet = TRUE)),
      globalenv()
    )
  )
}
# CNX_TASK_WORKERS sets the number of workers (0: the computations run in the
# process that serves the sessions), for the timing of ST-16
workers <- Sys.getenv("CNX_TASK_WORKERS", "")
if (nzchar(workers)) {
  options(cerebro.viewer_task_workers = as.integer(workers))
}
# CNX_IDLE_SECONDS sets the seconds of no use after which a session ends (F-23)
idle <- Sys.getenv("CNX_IDLE_SECONDS", "")
if (nzchar(idle)) {
  options(cerebro.viewer_idle_seconds = as.numeric(idle))
}
# CNX_HEARTBEAT=1 writes a line for every stretch longer than half a second in
# which this process answered nobody (ST-16)
if (nzchar(Sys.getenv("CNX_HEARTBEAT", ""))) {
  last <- Sys.time()
  beat <- function() {
    now <- Sys.time()
    gap <- as.numeric(difftime(now, last, units = "secs"))
    if (gap > 0.5) {
      message(sprintf("[heartbeat] the process was busy for %.2f s", gap))
    }
    last <<- now
    later::later(beat, 0.1) # cnx-rules: allow no-later-order
  }
  beat()
}
shiny::runApp(
  vapp_app(args[[2]]),
  host = "127.0.0.1",
  port = as.integer(args[[3]]),
  launch.browser = FALSE
)
