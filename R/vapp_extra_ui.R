# Extra material: the static interface (spec 7.3). The controls are written here
# once and filled by `update*` from the server; `renderUI` makes none of them.
# The figure is one output whose host is a `uiOutput`, so that plotly's script is
# loaded with the first interactive figure and not with every page.

VAPP_EXTRA_INFO <- paste0(
  "<p>The tables and ggplot2 figures the author of the data set put into it. ",
  "Ask the author for details about this material.</p>"
)

vapp_extra_ui <- function(id) {
  ns <- shiny::NS(id)
  panel <- function(condition, ...) {
    shiny::conditionalPanel(condition, ..., ns = ns)
  }
  htmltools::tags$div(
    class = "cnx-result cnx-extra",
    htmltools::tags$div(
      class = "cnx-result-head",
      htmltools::tags$h2("Extra material"),
      htmltools::tags$details(
        class = "cnx-result-info",
        htmltools::tags$summary("Info"),
        htmltools::HTML(VAPP_EXTRA_INFO)
      )
    ),
    htmltools::tags$p(
      class = "cnx-result-message",
      shiny::textOutput(ns("message"))
    ),
    panel(
      "output.has_extra === 'yes'",
      htmltools::tags$div(
        class = "cnx-result-choose",
        panel(
          "output.many_categories === 'yes'",
          shiny::selectInput(
            ns("category"),
            "Material type",
            choices = character(),
            selectize = FALSE
          )
        ),
        panel(
          "input.category === 'tables'",
          panel(
            "output.many_files === 'yes'",
            shiny::selectInput(
              ns("file"),
              "File",
              choices = character(),
              selectize = FALSE
            )
          ),
          shiny::selectInput(
            ns("sheet"),
            "Table",
            choices = character(),
            selectize = FALSE
          )
        ),
        panel(
          "input.category === 'plots'",
          shiny::selectInput(
            ns("plot"),
            "Plot",
            choices = character(),
            selectize = FALSE
          )
        )
      ),
      panel(
        "input.category === 'tables' && output.has_table === 'yes'",
        htmltools::tags$div(
          class = "cnx-result-controls",
          shiny::checkboxInput(
            ns("format"),
            "Automatically format numbers",
            TRUE
          ),
          shiny::checkboxInput(
            ns("highlight"),
            "Highlight values with colors",
            TRUE
          )
        ),
        DT::DTOutput(ns("table")),
        htmltools::tags$div(
          class = "cnx-result-downloads",
          shiny::downloadButton(ns("csv"), "Download CSV"),
          shiny::downloadButton(ns("xlsx"), "Download Excel")
        )
      ),
      panel(
        "input.category === 'plots'",
        shiny::checkboxInput(ns("interactive"), "Make plot interactive", TRUE),
        shiny::uiOutput(ns("plot_host"))
      )
    )
  )
}
