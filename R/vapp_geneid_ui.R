# Gene ID conversion: the static interface (spec 7.3). The table is drawn when
# the page is first opened (the block is hidden until then, and Shiny does not
# draw an output that is hidden).

vapp_geneid_ui <- function(id) {
  ns <- shiny::NS(id)
  htmltools::tags$div(
    class = "cnx-result cnx-geneid",
    htmltools::tags$div(
      class = "cnx-result-head",
      htmltools::tags$h2("Gene ID / symbol conversion"),
      htmltools::tags$details(
        class = "cnx-result-info",
        htmltools::tags$summary("Info"),
        htmltools::HTML(vapp_geneid_info())
      )
    ),
    htmltools::tags$div(
      class = "cnx-result-choose",
      shiny::selectInput(
        ns("organism"),
        "Organism",
        choices = VAPP_GENEID_ORGANISMS,
        selected = "mouse",
        selectize = FALSE
      )
    ),
    DT::DTOutput(ns("table"))
  )
}
