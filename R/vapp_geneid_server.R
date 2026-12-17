# Gene ID conversion: legacy R server entry (now served natively in browser
# by srcts/src/pages/stats/geneid/geneid.tsx with zero DT dependency).
vapp_geneid_datatable <- function(table) {
  vapp_table_payload(
    table,
    filter = FALSE,
    page_length = 50L,
    page_lengths = c(20L, 50L, 100L, 500L)
  )
}

vapp_geneid_widget <- function(organism) {
  shiny::req(length(organism) == 1L, organism %in% VAPP_GENEID_ORGANISMS)
  vapp_geneid_datatable(vapp_geneid_table(organism))
}

vapp_geneid_server <- function(id, dataset, selection, palette) {
  shiny::moduleServer(id, function(input, output, session) {
    output$table <- vapp_render_table(vapp_geneid_widget(input$organism))
    invisible(NULL)
  })
}
