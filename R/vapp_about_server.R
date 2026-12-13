# About: the module. The version is the one the app was started with.

# The version the configuration records, or "unknown".
vapp_about_version <- function(config) {
  version <- config[["package_version"]]
  if (
    is.null(version) ||
      !length(version) ||
      is.na(version[[1L]]) ||
      !nzchar(as.character(version[[1L]]))
  ) {
    "unknown"
  } else {
    as.character(version[[1L]])
  }
}

vapp_about_server <- function(
  id,
  dataset,
  selection,
  palette,
  config = list()
) {
  shiny::moduleServer(id, function(input, output, session) {
    version <- vapp_about_version(config)
    output$version <- shiny::renderText(version)
    output$citation_version <- shiny::renderText(version)
    invisible(NULL)
  })
}
