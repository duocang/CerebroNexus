# What the page can do with a finished build (spec 6.11; `features/builder-output.md`
# BOU-601 to BOU-605): open the app, show its folder in the system's file
# manager, copy its path, and look at (or copy) the report. The report is the
# one `buildCerebro()` made (spec 6.7.3, no absolute path, no machine name, no
# password); the page only asks for its text.

BAPP_APP_HOST <- "127.0.0.1"
# The port an app is opened on when the recipe names none.
BAPP_APP_PORT <- 8080L

# -- the app ------------------------------------------------------------------------------------

# Whether nothing listens on `port` of `host` (and one could). Quiet: a busy
# port must not print an error to the console.
bapp_port_free <- function(host, port) {
  server <- tryCatch(
    suppressWarnings(httpuv::startServer(host, port, list(), quiet = TRUE)),
    error = function(e) NULL
  )
  if (is.null(server)) {
    return(FALSE)
  }
  httpuv::stopServer(server)
  TRUE
}

#' The port an app is opened on: the one asked for when it is free, else a free one
#' @noRd
bapp_free_port <- function(host, port) {
  if (bapp_port_free(host, port)) {
    return(as.integer(port))
  }
  as.integer(httpuv::randomPort(host = host))
}

# Where this machine reaches an app that listens on `host`: an app that listens
# on every address is reached on this machine's own.
bapp_app_address <- function(host) {
  if (is.null(host) || host %in% c("", "0.0.0.0", "::")) BAPP_APP_HOST else host
}

# The host as it is written in an address.
bapp_url_host <- function(host) {
  if (grepl(":", host, fixed = TRUE) && !startsWith(host, "[")) {
    paste0("[", host, "]")
  } else {
    host
  }
}

# -- the folder -----------------------------------------------------------------------------------

# The command that shows `path` in the file manager, for each system: where the
# manager can select the folder in its parent it does, else it opens the folder.
bapp_reveal_command <- function(path, os = bapp_os(), wsl_path = NULL) {
  switch(
    os,
    windows = list(
      command = "explorer.exe",
      args = paste0("/select,", gsub("/", "\\\\", path))
    ),
    macos = list(command = "open", args = c("-R", path)),
    wsl = list(
      command = "explorer.exe",
      args = paste0("/select,", wsl_path %||% bapp_wsl_windows_path(path))
    ),
    list(command = "xdg-open", args = path)
  )
}

bapp_os <- function() {
  if (identical(.Platform$OS.type, "windows")) {
    "windows"
  } else if (identical(Sys.info()[["sysname"]], "Darwin")) {
    "macos"
  } else if (bapp_is_wsl()) {
    "wsl"
  } else {
    "linux"
  }
}

bapp_wsl_windows_path <- function(path) {
  out <- suppressWarnings(system2(
    "wslpath",
    c("-w", shQuote(path)),
    stdout = TRUE
  ))
  if (!length(out) || !nzchar(out[[1L]])) {
    stop("the folder could not be turned into a Windows path", call. = FALSE)
  }
  out[[1L]]
}

#' Show a folder in the system's file manager
#' @noRd
bapp_reveal <- function(path) {
  if (!is.character(path) || length(path) != 1L || !dir.exists(path)) {
    stop("the folder is not there any more", call. = FALSE)
  }
  path <- normalizePath(path, winslash = "/", mustWork = TRUE)
  run <- bapp_reveal_command(path)
  if (!nzchar(Sys.which(run$command))) {
    stop(
      sprintf(
        "there is no file manager to show the folder in (%s)",
        run$command
      ),
      call. = FALSE
    )
  }
  # the file manager runs on its own: it is not waited for, and its exit status
  # says nothing (the Windows one is 1 when it worked)
  processx::process$new(
    run$command,
    run$args,
    stdout = NULL,
    stderr = NULL,
    cleanup = FALSE
  )
  invisible(path)
}

# -- the report ----------------------------------------------------------------------------------------

#' What the page shows of a report: the warnings and the files of the app
#'
#' `warnings` are the warnings of the recipe with whether the user had
#' acknowledged each; `members` are the files and folders of the output that are
#' not inside a data set.
#' @param text The report as JSON (`eng_report_json()`).
#' @noRd
bapp_report_details <- function(text) {
  report <- jsonlite::fromJSON(text, simplifyVector = FALSE)
  list(
    warnings = unname(lapply(report$warnings, function(w) {
      list(
        code = w$code,
        dataset = w$dataset,
        message = w$message,
        acknowledged = isTRUE(w$acknowledged)
      )
    })),
    members = as.list(as.character(unlist(report$output_members)))
  )
}
