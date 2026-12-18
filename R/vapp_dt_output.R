# The DataTables output a result page draws. The markup and the client
# resources are the ones DT::DTOutput() writes, but this helper does not load
# the DT package: the first page a session serves must not wait for a package
# that only the statistics pages need. DT::renderDT() still writes the table,
# and the page already has its binding.
vapp_dt_dependencies <- local({
  state <- new.env(parent = emptyenv())
  state$checked <- FALSE
  function() {
    if (state$checked) {
      return(state$deps)
    }
    state$checked <- TRUE
    dep <- function(name, package, src, script = NULL,
                    stylesheet = NULL, version = NULL, all_files = TRUE) {
      src_dir <- system.file(src, package = package)
      if (!nzchar(src_dir) || !dir.exists(src_dir)) {
        return(NULL)
      }
      assets <- c(script, stylesheet)
      if (length(assets) > 0L && !all(file.exists(file.path(src_dir, assets)))) {
        return(NULL)
      }
      d <- htmltools::htmlDependency(
        name = name,
        version = if (is.null(version)) {
          as.character(utils::packageVersion(package))
        } else {
          version
        },
        src = src_dir,
        script = script,
        stylesheet = stylesheet,
        all_files = all_files
      )
      d$package <- NULL
      d
    }
    deps <- list(
      dep("htmltools-fill", "htmltools", "fill", stylesheet = "fill.css"),
      dep("htmlwidgets", "htmlwidgets", "www", script = "htmlwidgets.js"),
      # DT's own dependency says version 0.0.0 for its stylesheet
      dep("datatables-css", "DT", "htmlwidgets/css",
          stylesheet = "datatables-crosstalk.css", version = "0.0.0"),
      dep("datatables-binding", "DT", "htmlwidgets", script = "datatables.js",
          all_files = FALSE),
      # crosstalk bundles this jQuery version; its own dependency says 3.5.1
      dep("jquery", "crosstalk", "lib/jquery", script = "jquery.min.js",
          version = "3.5.1"),
      dep("crosstalk", "crosstalk", "www", script = "js/crosstalk.min.js",
          stylesheet = "css/crosstalk.min.css")
    )
    if (any(vapply(deps, is.null, logical(1L)))) {
      state$deps <- NULL
      return(NULL)
    }
    state$deps <- deps
    deps
  }
})

vapp_dt_output <- function(id) {
  deps <- vapp_dt_dependencies()
  if (is.null(deps)) {
    return(DT::DTOutput(id))
  }
  htmltools::attachDependencies(
    htmltools::tags$div(
      class = paste(
        "datatables", "html-widget", "html-widget-output",
        "shiny-report-size", "html-fill-item"
      ),
      id = id,
      style = "width:100%;height:auto;"
    ),
    deps
  )
}
