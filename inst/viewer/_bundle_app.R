library(shiny)
source("viewer/staged_start.R", local = TRUE)

cerebro_root <- "."

if (file.exists("cerebro_config.rds")) {
  Cerebro.options <<- readRDS("cerebro_config.rds")
} else {
  stop("cerebro_config.rds not found!")
}

if (!is.null(Cerebro.options$colors)) {
  colors <- Cerebro.options$colors
}

bundle_run_options <- Cerebro.options$.bundle_run_options
shiny_options <- bundle_run_options$shiny_app_options
embedded_options <- shiny_options
embedded_options[c(
  "port",
  "host",
  "launch.browser",
  "quiet",
  "display.mode"
)] <- NULL

viewer_app_environment <- environment()
viewer_start <- viewerStagedStart(
  packages = c(
    "dplyr",
    "DT",
    "plotly",
    "shinydashboard",
    "shinyWidgets",
    "shinyjs"
  ),
  load_server = function() {
    source(
      file.path(cerebro_root, "viewer/shiny_server.R"),
      local = viewer_app_environment
    )
    get("server", envir = viewer_app_environment, inherits = FALSE)
  }
)

source(file.path(cerebro_root, "viewer/shiny_UI.R"), local = TRUE)
source(file.path(cerebro_root, "viewer/auth.R"), local = TRUE)
source(file.path(cerebro_root, "viewer/transport_compat.R"), local = TRUE)
source(file.path(cerebro_root, "viewer/core/shared_resources.R"), local = TRUE)

viewer_auth_config <- Cerebro.options[[".viewer_auth"]]
viewer_document <- list(directory = NULL, on_start = function() invisible())
if (is.null(viewer_auth_config) && !isTRUE(viewerSockjsCompatEnabled())) {
  source(file.path(cerebro_root, "viewer/core/kept_document.R"), local = TRUE)
  viewer_document <- viewerStagedDocument(
    viewer_start,
    viewerUiCacheKey(
      file.path(cerebro_root, "viewer"),
      c(
        version = as.character(Cerebro.options[["cerebro_version"]] %||% ""),
        www_prefix = as.character(cerebro_www_prefix %||% ""),
        transport = viewerDocumentTransport(FALSE)
      )
    ),
    start_tab = viewerStartTab(Cerebro.options),
    installed_root = cerebro_root,
    version = Cerebro.options[["cerebro_version"]]
  )
}
if (is.null(viewer_auth_config)) {
  try(viewerFirstViewPublishKept(Cerebro.options), silent = TRUE)
}

## Shiny Server cannot carry binary WebSocket frames; wrap them there only.
## Decided when the App starts, so a build copied to a Shiny Server works.
transport <- viewerApplyTransportCompat(
  viewer_start$ui(ui),
  viewer_start$server,
  cerebro_root
)

viewer_app <- viewer_auth_apply(
  transport$ui,
  transport$server,
  viewer_auth_config,
  Cerebro.options[["cerebro_root"]]
)

app <- shiny::shinyApp(
  ui = viewer_app$ui,
  server = viewer_app$server,
  uiPattern = viewerDatasetUiPattern(
    names(Cerebro.options[["crb_file_to_load"]])
  ),
  onStart = function() {
    previous <- options(
      shiny.maxRequestSize = bundle_run_options$max_request_size_bytes
    )
    shiny::onStop(function() {
      options(previous)
    })
    viewer_start$on_start(if (is.null(viewer_document$directory)) 1 else 0.05)
    viewer_document$on_start()
    ## Viewer Pack files a page may ask for before its session exists get
    ## their headers as soon as the web server runs.
    later::later(viewerSharedResourceHeaders, 0)
  },
  options = embedded_options
)

if (sys.nframe() == 0L) {
  direct_options <- shiny_options
  direct_options$quiet <- FALSE
  do.call(shiny::runApp, c(list(appDir = app), direct_options))
} else {
  app
}
