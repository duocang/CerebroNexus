# Setup code for the new Builder in the measurement (`new.mjs` gives it to tests/e2e/builder/serve.R).
# It runs inside the package namespace and sees `root`, `scratch`, `access_key` and `port`.
#
# The system dialogs are stand-ins that do what `PickStandIn.cs` does for the old Builder, so that both
# Builders leave the same log (`CNX_PICK_LOG`: epoch_ms, "ask"|"answer", kind) and wait the same time
# (`CNX_PICK_DELAY_MS`) like a person choosing:
#   - the files of the data set: CNX_PICK_DATASET (paths separated by "|");
#   - the output folder: CNX_PICK_OUTPUT.
# The app a build makes is not started: its launcher only answers "ok".
options(
  cerebro.builder.read_roots = c(
    root,
    dirname(scratch),
    Sys.getenv("CNX_PICK_ROOTS") |> strsplit("|", fixed = TRUE) |> unlist()
  )
)
perf_log <- function(what, kind) {
  file <- Sys.getenv("CNX_PICK_LOG")
  if (nzchar(file)) {
    cat(
      sprintf("%.0f\t%s\t%s\n", as.numeric(Sys.time()) * 1000, what, kind),
      file = file,
      append = TRUE
    )
  }
}
perf_delay <- as.numeric(Sys.getenv("CNX_PICK_DELAY_MS", "500")) / 1000
options(
  cerebro.builder.picker = function(kind) {
    if (identical(kind, "output_folder")) {
      perf_log("ask", "output_directory")
      Sys.sleep(perf_delay)
      perf_log("answer", "output_directory")
      return(list(paths = Sys.getenv("CNX_PICK_OUTPUT")))
    }
    paths <- strsplit(Sys.getenv("CNX_PICK_DATASET"), "|", fixed = TRUE)[[1]]
    script <- tempfile(fileext = ".R")
    writeLines(
      c(
        sprintf(
          "log <- function(what) cat(sprintf('%%.0f\\t%%s\\tdataset_files\\n', as.numeric(Sys.time()) * 1000, what), file = %s, append = TRUE)",
          deparse(Sys.getenv("CNX_PICK_LOG"))
        ),
        "log('ask')",
        sprintf("Sys.sleep(%s)", format(perf_delay)),
        "log('answer')",
        sprintf(
          "cat(%s, sep = '\\n')",
          paste(deparse(paths, width.cutoff = 500L), collapse = "")
        )
      ),
      script
    )
    list(command = file.path(R.home("bin"), "Rscript"), args = script)
  },
  cerebro.builder.launcher = function(dir, port, log) {
    code <- sprintf(
      "s <- httpuv::startServer('127.0.0.1', %dL, list(call = function(req) list(status = 200L, headers = list(`Content-Type` = 'text/plain'), body = 'ok'))); repeat httpuv::service(50)",
      port
    )
    script <- tempfile(fileext = ".R")
    writeLines(code, script)
    processx::process$new(
      file.path(R.home("bin"), "Rscript"),
      script,
      stdout = log,
      stderr = "2>&1",
      cleanup = TRUE,
      windows_hide_window = TRUE
    )
  },
  cerebro.builder.reveal = function(path) invisible(path)
)
bapp_app_object(access_key, scratch, host = "127.0.0.1", port = port)
