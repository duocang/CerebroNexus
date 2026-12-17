# The DataTables output a result page draws. The markup and the client
# resources are the ones DT::DTOutput() writes, but this helper does not load
# the DT package: the first page a session serves must not wait for a package
# that only the statistics pages need. DT::renderDT() still writes the table,
# and the page already has its binding.
vapp_dt_dependencies <- local({
  cache <- NULL
  function() {
    if (!is.null(cache)) {
      return(cache)
    }
    dep <- function(name, package, src, script = character(),
                    stylesheet = character(), version = NULL) {
      htmltools::htmlDependency(
        name = name,
        version = if (is.null(version)) {
          as.character(utils::packageVersion(package))
        } else {
          version
        },
        src = system.file(src, package = package),
        script = script,
        stylesheet = stylesheet
      )
    }
    cache <<- list(
      dep("htmltools-fill", "htmltools", "fill", stylesheet = "fill.css"),
      dep("htmlwidgets", "htmlwidgets", "www", script = "htmlwidgets.js"),
      # DT's own dependency says version 0.0.0 for its stylesheet
      dep("datatables-css", "DT", "htmlwidgets/css",
          stylesheet = "datatables-crosstalk.css", version = "0.0.0"),
      dep("datatables-binding", "DT", "htmlwidgets", script = "datatables.js"),
      # crosstalk bundles this jQuery version; its own dependency says 3.5.1
      dep("jquery", "crosstalk", "lib/jquery", script = "jquery.min.js",
          version = "3.5.1"),
      dep("crosstalk", "crosstalk", "www", script = "js/crosstalk.min.js",
          stylesheet = "css/crosstalk.min.css")
    )
    cache
  }
})

vapp_dt_output <- function(id) {
  htmltools::attachDependencies(
    htmltools::tags$div(
      class = paste(
        "datatables", "html-widget", "html-widget-output",
        "shiny-report-size", "html-fill-item"
      ),
      id = id,
      style = "width:100%;height:auto;"
    ),
    vapp_dt_dependencies()
  )
}
