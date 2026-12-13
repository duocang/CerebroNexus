# Gene ID conversion: the module (spec 7.3). The page has nothing to do with the
# data set that is open, so it takes no data set.

# The table as the page shows it. It is sent to the browser whole, so that the
# buttons copy, save and print every row (the rows picked, when some are), and
# a row-by-row draw keeps it light.
vapp_geneid_datatable <- function(table) {
  widget <- DT::datatable(
    table,
    rownames = FALSE,
    filter = "none",
    selection = "none",
    class = "stripe compact nowrap",
    extensions = c("Buttons", "Select"),
    options = list(
      scrollX = TRUE,
      deferRender = TRUE,
      autoWidth = FALSE,
      dom = "Bfrtlip",
      buttons = c("copy", "excel", "csv", "print"),
      lengthMenu = c(15, 30, 50, 100),
      pageLength = 50,
      select = list(style = "multi")
    )
  )
  # DT advises server-side paging for a table this long; the buttons could then
  # only export a page, so the advice is turned off for this table. It is given
  # when the widget is drawn, so the hook is wrapped
  draw <- widget$preRenderHook
  widget$preRenderHook <- function(instance) {
    old <- options(DT.warn.size = FALSE)
    on.exit(options(old), add = TRUE)
    draw(instance)
  }
  widget
}

vapp_geneid_server <- function(id, dataset, selection, palette) {
  shiny::moduleServer(id, function(input, output, session) {
    output$table <- DT::renderDT(
      {
        table <- vapp_geneid_table(input$organism)
        shiny::req(table)
        vapp_geneid_datatable(table)
      },
      server = FALSE
    )
    invisible(NULL)
  })
}
