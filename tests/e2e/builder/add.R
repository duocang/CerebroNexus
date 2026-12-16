# A Builder that starts empty, with the queue of the engine, for the tests that
# add data sets and build. The paths typed may be anywhere under the package
# root. The system dialogs are stand-ins:
#   - files and folders of data sets: a process that waits two seconds, like a
#     person choosing, and prints the paths in CNX_E2E_PICK (separated by "|");
#   - a picture of a section (`image_file`): a process that waits a second, then
#     prints the lines of the file CNX_E2E_PICK_IMAGE_FILE (a test writes the
#     answer there before it asks; an empty file is a cancelled dialog);
#   - the output folder: answers CNX_E2E_OUT at once, and writes a line to the
#     file CNX_E2E_PICKLOG each time it is asked (so a test can count them).
# The app a build makes is started by a stand-in that only answers "ok".
options(cerebro.builder.read_roots = c(root, dirname(scratch)))
# two workers whatever the machine's cores say (the default is one fewer than
# the physical cores, at most two), so a test that counts tasks running at once
# means the same everywhere
options(cerebro.workers = 2L)
options(
  cerebro.builder.picker = function(kind) {
    if (identical(kind, "output_folder")) {
      log <- Sys.getenv("CNX_E2E_PICKLOG")
      if (nzchar(log)) {
        cat("output_folder\n", file = log, append = TRUE)
      }
      return(list(paths = Sys.getenv("CNX_E2E_OUT")))
    }
    paths <- strsplit(Sys.getenv("CNX_E2E_PICK"), "|", fixed = TRUE)[[1]]
    # a script file: quotes in a command line are not safe on Windows
    script <- tempfile(fileext = ".R")
    if (kind %in% c("image_file", "image_folder")) {
      answer <- Sys.getenv("CNX_E2E_PICK_IMAGE_FILE")
      writeLines(
        c(
          "Sys.sleep(1)",
          sprintf(
            "cat(readLines(%s), sep = '\\n')",
            paste(deparse(answer, width.cutoff = 500L), collapse = "")
          )
        ),
        script
      )
      return(list(
        command = file.path(R.home("bin"), "Rscript"),
        args = script
      ))
    }
    writeLines(
      c(
        "Sys.sleep(2)",
        sprintf(
          "cat(%s, sep = '\\n')",
          paste(deparse(paths, width.cutoff = 500L), collapse = "")
        )
      ),
      script
    )
    list(
      command = file.path(R.home("bin"), "Rscript"),
      args = script
    )
  },
  cerebro.builder.launcher = function(dir, port, log) {
    code <- sprintf(
      "s <- httpuv::startServer('127.0.0.1', %dL, list(call = function(req) list(status = 200L, headers = list(`Content-Type` = 'text/plain'), body = 'ok'))); parent <- ps::ps_handle(%dL); while (ps::ps_is_running(parent)) httpuv::service(50)",
      port, Sys.getpid()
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
  cerebro.builder.reveal = function(path) {
    cat(path, "\n", file = Sys.getenv("CNX_E2E_REVEALLOG"), append = TRUE)
  }
)
bapp_app_object(access_key, scratch, host = "127.0.0.1", port = port)
