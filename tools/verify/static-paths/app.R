# S-12: does a hosted Shiny app serve static files from httpuv static paths?
#
# Run:  Rscript tools/verify/static-paths/app.R [port]
# Then open http://127.0.0.1:<port>/ (or drive it with run_browser.R).
#
# What it checks (results are in window.__results of the page):
#  1. a startup static path with custom headers (Cache-Control, a custom header)
#  2. a 10 MB file fetched from the page
#  3. a Range request (does the server answer 206, or 200 with the whole file?)
#  4. a conditional request (If-Modified-Since / If-None-Match -> 304?)
#  5. a pre-gzipped file served with Content-Encoding: gzip
#  6. a path with a per-session token prefix, registered when the session
#     starts and removed when it ends (or on request)
args <- commandArgs(trailingOnly = TRUE)
port <- if (length(args)) as.integer(args[1]) else 8765L

root <- file.path(tempdir(), "cnx-static-verify")
dir.create(file.path(root, "plain"), recursive = TRUE, showWarnings = FALSE)
dir.create(file.path(root, "gz"), recursive = TRUE, showWarnings = FALSE)
dir.create(file.path(root, "session"), recursive = TRUE, showWarnings = FALSE)
set.seed(1)
writeBin(
  as.raw(sample.int(256L, 10 * 1024 * 1024, replace = TRUE) - 1L),
  file.path(root, "plain", "big.bin")
)
writeBin(
  as.raw(rep(0:255, length.out = 4096)),
  file.path(root, "plain", "small.bin")
)
con <- gzfile(file.path(root, "gz", "arr.bin.gz"), "wb")
writeBin(as.raw(rep(c(1L, 2L, 3L, 4L), 250000)), con)
close(con)
writeBin(as.raw(1:100), file.path(root, "session", "token.bin"))

immutable <- list(
  `Cache-Control` = "public, max-age=31536000, immutable",
  `X-Cnx-Test` = "custom-header-ok"
)

# Registered before the app runs: reachable at once (the old Viewer does the
# same with shiny::addResourcePath and then replaces it with staticPath).
shiny::addResourcePath("plain", file.path(root, "plain"))

here <- local({
  f <- grep("^--file=", commandArgs(FALSE), value = TRUE)
  if (length(f)) dirname(sub("^--file=", "", f[1])) else "tools/verify/static-paths"
})
check_js <- paste(readLines(file.path(here, "check.js"), warn = FALSE), collapse = "\n")

ui <- function(req) {
  shiny::fluidPage(
    htmltools::tags$h3("static path check"),
    htmltools::tags$pre(id = "out", "running ..."),
    htmltools::tags$script(htmltools::HTML(check_js))
  )
}

server <- function(input, output, session) {
  httpd <- shiny::getShinyOption("server")
  # (a) startup paths with headers (replaces the plain addResourcePath entry)
  if (!is.null(httpd)) {
    httpd$setStaticPath(
      plain = httpuv::staticPath(file.path(root, "plain"), headers = immutable),
      ident = httpuv::staticPath(
        file.path(root, "plain"),
        headers = c(immutable, list(`Content-Encoding` = "identity"))
      ),
      gz = httpuv::staticPath(
        file.path(root, "gz"),
        headers = c(immutable, list(`Content-Encoding` = "gzip"))
      )
    )
  }
  # (b) a path with a session token in its prefix, removed when the session ends
  token <- paste(sample(c(letters, 0:9), 16, replace = TRUE), collapse = "")
  prefix <- paste0("s-", token)
  registered <- FALSE
  if (!is.null(httpd)) {
    httpd$setStaticPath(.list =
      stats::setNames(
        list(httpuv::staticPath(file.path(root, "session"), headers = immutable)),
        prefix
      )
    )
    registered <- TRUE
  }
  session$sendCustomMessage("cnx_session_prefix", list(prefix = prefix, registered = registered))
  shiny::observeEvent(input$unregister, {
    if (!is.null(httpd)) {
      httpd$removeStaticPath(paste0("/", prefix))
    }
    session$sendCustomMessage("cnx_unregistered", list(prefix = prefix))
  })
  session$onSessionEnded(function() {
    if (!is.null(httpd)) {
      try(httpd$removeStaticPath(paste0("/", prefix)), silent = TRUE)
    }
    message("session ended; removed ", prefix)
  })
  shiny::observeEvent(input$results, {
    cat("RESULTS ", jsonlite::toJSON(input$results, auto_unbox = TRUE, null = "null"), "\n", sep = "")
    utils::flush.console()
  })
}

# Headers before any session: the server object is not there during onStart,
# but is one event-loop turn later (the old Viewer does the same, see
# viewerSharedResourceHeaders()).
early_headers <- function() {
  httpd <- shiny::getShinyOption("server")
  message("early headers: server is ", if (is.null(httpd)) "NULL" else "present")
  if (!is.null(httpd)) {
    httpd$setStaticPath(.list = list(
      plain = httpuv::staticPath(file.path(root, "plain"), headers = immutable)
    ))
  }
}
app <- shiny::shinyApp(ui, server, onStart = function() later::later(early_headers, 0))
shiny::runApp(app, port = port, launch.browser = FALSE)
