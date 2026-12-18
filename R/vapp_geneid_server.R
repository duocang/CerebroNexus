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
    class = "stripe nowrap",
    extensions = c("Buttons", "Select"),
    options = list(
      scrollX = TRUE,
      deferRender = TRUE,
      autoWidth = FALSE,
      dom = "Bfrtip",
      buttons = c("copy", "excel", "csv", "print"),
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

# The two shipped references never depend on a session. Read only the
# requested species. Never cache widget state, user choices or callbacks.
vapp_geneid_widget <- function(organism) {
  shiny::req(length(organism) == 1L, organism %in% VAPP_GENEID_ORGANISMS)
  key <- paste0("payload-", organism)
  data <- vapp_geneid_store[[key]]
  if (is.null(data)) {
    path <- system.file(
      "extdata", VAPP_GENEID_FILES[[organism]], package = "CerebroNexus"
    )
    file <- paste0(path, ".dt.rds")
    if (!nzchar(path) || !file.exists(file)) {
      return(vapp_geneid_datatable(vapp_geneid_table(organism)))
    }
    cached <- readRDS(file)
    if (!identical(cached$source, unname(tools::md5sum(path)))) {
      return(vapp_geneid_datatable(vapp_geneid_table(organism)))
    }
    data <- cached$data
    vapp_geneid_store[[key]] <- data
  }
  empty <- data.frame(
    gencode = character(), ensembl = character(), havana = character(),
    symbol = character(), type = character()
  )
  widget <- vapp_geneid_datatable(empty)
  draw <- widget$preRenderHook
  widget$preRenderHook <- function(instance) {
    instance <- draw(instance)
    instance$x$data <- data
    instance
  }
  widget
}

vapp_geneid_server <- function(id, dataset, selection, palette) {
  shiny::moduleServer(id, function(input, output, session) {
    output$table <- DT::renderDT(
      vapp_geneid_widget(input$organism),
      server = FALSE
    )
    invisible(NULL)
  })
}
