# Gene ID conversion: the static interface (spec 7.3). The table is drawn when
# the page is first opened (the block is hidden until then, and Shiny does not
# draw an output that is hidden).

vapp_geneid_ui <- function(id) {
  ns <- shiny::NS(id)
  title <- "Convert gene ID <-> gene symbol"
  htmltools::tags$div(
    class = "cnx-result cnx-geneid",
    htmltools::tags$section(
      class = "cnx-card cnx-box",
      `aria-label` = title,
      htmltools::tags$header(
        htmltools::tags$div(
          class = "cnx-card-title",
          htmltools::tags$h3(title),
          # the shell's info hook opens the text in the dialog of the other pages
          htmltools::tags$button(
            type = "button",
            class = "cnx-info-button",
            title = "Show additional information for this panel.",
            `aria-label` = paste("About", title),
            `aria-haspopup` = "dialog",
            `data-cnx-info` = "",
            `data-cnx-title` = "Gene ID/symbol conversion",
            `data-cnx-body-id` = ns("info"),
            "info"
          )
        )
      ),
      htmltools::tags$div(
        id = ns("info"),
        hidden = NA,
        htmltools::HTML(vapp_geneid_info())
      ),
      htmltools::tags$div(
        class = "cnx-result-choose",
        shiny::selectInput(
          ns("organism"),
          "Organism:",
          choices = VAPP_GENEID_ORGANISMS,
          selected = "mouse",
          width = "100%",
          selectize = FALSE
        )
      ),
      vapp_dt_output(ns("table"))
    )
  )
}
