# Extra material: the static interface (spec 7.3). The controls are written here
# once and filled by `update*` from the server; `renderUI` makes none of them.
# The layout is the old page's (vapp_result_frame.R): the name of the page, a
# toolbar with the selectors of what to show, and a box with the switches and
# the table or the figure. The figure is one output whose host is a `uiOutput`,
# so that plotly's script is loaded with the first interactive figure and not
# with every page.

VAPP_EXTRA_INFO <- paste0(
  "Browse tables and ggplot2 plots included with this dataset.<br>",
  "<br>",
  "Ask the dataset author for details about this material."
)

vapp_extra_ui <- function(id) {
  ns <- shiny::NS(id)
  panel <- function(condition, ...) {
    shiny::conditionalPanel(condition, ..., ns = ns)
  }
  htmltools::tags$div(
    class = "cnx-result cnx-rpage cnx-extra",
    vapp_page_heading("Extra material"),
    vapp_toolbar(
      htmltools::tags$p(
        class = "cnx-result-message",
        shiny::textOutput(ns("choose_message"))
      ),
      panel(
        "output.has_extra === 'yes'",
        htmltools::tags$div(
          class = "cnx-rpage-choose",
          panel(
            "output.many_categories === 'yes'",
            htmltools::tags$div(vapp_select(ns("category"), "Material type:"))
          ),
          panel(
            "input.category === 'tables'",
            panel(
              "output.many_files === 'yes'",
              htmltools::tags$div(vapp_select(ns("file"), "File:"))
            ),
            htmltools::tags$div(vapp_select(ns("sheet"), "Table:"))
          ),
          panel(
            "input.category === 'plots'",
            htmltools::tags$div(vapp_select(ns("plot"), "Plot:"))
          )
        )
      )
    ),
    vapp_box(
      ns("box"),
      "Extra material",
      VAPP_EXTRA_INFO,
      htmltools::tags$p(
        class = "cnx-result-message",
        shiny::textOutput(ns("message"))
      ),
      panel(
        "output.has_extra === 'yes'",
        panel(
          "input.category === 'tables' && output.has_table === 'yes'",
          htmltools::tags$div(
            class = "cnx-rpage-switches",
            vapp_switch(ns("format"), "Automatically format numbers:", TRUE),
            vapp_switch(ns("highlight"), "Highlight values with colours:", TRUE)
          ),
          vapp_dt_output(ns("table")),
          vapp_result_downloads(ns)
        ),
        panel(
          "input.category === 'plots'",
          htmltools::tags$div(
            class = "cnx-rpage-switches",
            vapp_switch(ns("interactive"), "Make plot interactive:", TRUE)
          ),
          shiny::uiOutput(ns("plot_host"))
        )
      )
    )
  )
}
