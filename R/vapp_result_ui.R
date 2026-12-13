# The result pages' static interface (spec 7.3): the controls are written here
# and filled by `update*` from the server; `renderUI` makes none of them.
# A page of the Viewer moves this block onto its page when it is opened.

# `source` is the page's source (see `vapp_result_stored_source()`): its title,
# its Info text and the labels of the two selectors.
vapp_result_ui <- function(id, source) {
  ns <- shiny::NS(id)
  panel <- function(condition, ...) {
    shiny::conditionalPanel(condition, ..., ns = ns)
  }
  htmltools::tags$div(
    class = "cnx-result",
    htmltools::tags$div(
      class = "cnx-result-head",
      htmltools::tags$h2(source$title),
      htmltools::tags$details(
        class = "cnx-result-info",
        htmltools::tags$summary("Info"),
        htmltools::HTML(source$info)
      )
    ),
    htmltools::tags$div(
      class = "cnx-result-choose",
      shiny::selectInput(
        ns("first"),
        source$labels[["first"]],
        choices = character(),
        selectize = FALSE
      ),
      shiny::selectInput(
        ns("second"),
        source$labels[["second"]],
        choices = character(),
        selectize = FALSE
      )
    ),
    htmltools::tags$p(class = "cnx-result-note", shiny::textOutput(ns("note"))),
    htmltools::tags$p(
      class = "cnx-result-message",
      shiny::textOutput(ns("message"))
    ),
    panel(
      "output.has_table === 'yes'",
      htmltools::tags$div(
        class = "cnx-result-controls",
        panel(
          "output.has_subgroups === 'yes'",
          shiny::checkboxInput(
            ns("show_all"),
            "Show results for all subgroups (no pre-filtering)",
            VAPP_RESULT_DEFAULTS$show_all
          )
        ),
        panel(
          "output.has_subgroups === 'yes' && !input.show_all",
          shiny::selectInput(
            ns("subgroup"),
            "Subgroup",
            choices = character(),
            selectize = FALSE
          )
        ),
        shiny::checkboxInput(
          ns("format"),
          "Automatically format numbers",
          VAPP_RESULT_DEFAULTS$format
        ),
        shiny::checkboxInput(
          ns("highlight"),
          "Highlight values with colors",
          VAPP_RESULT_DEFAULTS$highlight
        )
      ),
      DT::DTOutput(ns("table")),
      htmltools::tags$div(
        class = "cnx-result-downloads",
        shiny::downloadButton(ns("csv"), "Download CSV"),
        shiny::downloadButton(ns("xlsx"), "Download Excel")
      )
    )
  )
}
