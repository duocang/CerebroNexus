# Extra material: the module (spec 7.3). `dataset`, `selection` and `palette` are
# reactives; the page does not follow a selection of cells. A table is read when
# it is chosen, not when the page opens (EXM-006).

VAPP_EXTRA_MESSAGES <- list(
  none = "No extra material is included in this data set.",
  toolbar = "No extra material available.",
  no_tables = "No non-empty tables available."
)

vapp_extra_server <- function(id, dataset, selection, palette) {
  shiny::moduleServer(id, function(input, output, session) {
    table_cache <- new.env(parent = emptyenv())
    ns <- session$ns
    open_ds <- function() {
      ds <- dataset()
      shiny::req(ds)
      ds
    }
    entries <- shiny::reactive(vapp_extra_entries(open_ds()$manifest))
    categories <- shiny::reactive(vapp_extra_categories(entries()))
    groups <- shiny::reactive(vapp_extra_groups(entries()))
    plots <- shiny::reactive(
      entries()$name[entries()$kind == "extra_plot"]
    )

    # --- the choices follow the data set
    shiny::observeEvent(categories(), {
      shiny::updateSelectInput(
        session,
        "category",
        choices = categories(),
        selected = vapp_first_choice(categories()) %||% character()
      )
    })
    category <- shiny::reactive(vapp_pick(input$category, categories()))
    file <- shiny::reactive(vapp_extra_pick_group(groups(), input$file))
    shiny::observeEvent(groups(), {
      files <- unique(groups()$group)
      shiny::updateSelectInput(
        session,
        "file",
        choices = files,
        selected = vapp_first_choice(files) %||% character()
      )
    })
    sheets <- shiny::reactive({
      g <- groups()
      g[g$group == shiny::req(file()), , drop = FALSE]
    })
    shiny::observeEvent(sheets(), {
      s <- sheets()
      shiny::updateSelectInput(
        session,
        "sheet",
        choices = stats::setNames(s$name, s$label),
        selected = vapp_first_choice(s$name) %||% character()
      )
    })
    sheet <- shiny::reactive(vapp_pick(input$sheet, sheets()$name))
    shiny::observeEvent(plots(), {
      shiny::updateSelectInput(
        session,
        "plot",
        choices = plots(),
        selected = vapp_first_choice(plots()) %||% character()
      )
    })
    plot_name <- shiny::reactive(vapp_pick(input$plot, plots()))

    # --- the table
    table <- shiny::reactive({
      shiny::req(identical(category(), "tables"))
      x <- vapp_extra_read(open_ds(), "extra_table", shiny::req(sheet()))
      shiny::req(is.data.frame(x))
      vapp_extra_neutralize(x)
    })
    row <- shiny::reactive({
      s <- sheets()
      s[s$name == sheet(), , drop = FALSE]
    })
    output$table <- vapp_render_table({
      x <- table()
      vapp_result_datatable(
        x,
        format = !isFALSE(input$format),
        highlight = !isFALSE(input$highlight),
        filter = vapp_extra_filter(nrow(x), ncol(x)),
        downloads = c(csv = ns("csv"), xlsx = ns("xlsx")),
        query = if (vapp_result_remote(x)) input$table_query,
        cache = table_cache
      )
    })
    download_frame <- function() {
      x <- table()
      if (vapp_result_remote(x)) {
        finite <- if (identical(table_cache$source, x)) {
          table_cache$presentation$table
        } else {
          vapp_result_finite(x)
        }
        rows <- vapp_result_table_rows(finite, input$table_query, table_cache)
        return(x[rows, , drop = FALSE])
      }
      rows <- input$table_rows_all
      if (!is.null(rows)) {
        x <- x[
          rows[!is.na(rows) & rows >= 1L & rows <= nrow(x)],
          ,
          drop = FALSE
        ]
      }
      x
    }
    write <- function(format) {
      function(file) {
        x <- download_frame()
        if (identical(format, "xlsx") && nrow(x) > VAPP_XLSX_MAX_ROWS) {
          vapp_abort(
            sprintf(
              "Excel files hold %s rows at most; use csv",
              format(VAPP_XLSX_MAX_ROWS, big.mark = ",")
            ),
            class = "vapp_bad_download"
          )
        }
        vapp_table_write(x, file, format)
      }
    }
    stem <- function() vapp_extra_stem(row()$group, row()$label)
    output$csv <- shiny::downloadHandler(
      filename = function() paste0(stem(), ".csv"),
      content = write("csv")
    )
    output$xlsx <- shiny::downloadHandler(
      filename = function() paste0(stem(), ".xlsx"),
      content = write("xlsx")
    )
    # the links are out of sight (the table's "Download" button presses them), and a download
    # of a hidden output stays disabled unless it is kept running
    shiny::outputOptions(output, "csv", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "xlsx", suspendWhenHidden = FALSE)

    # --- the figure: a ggplot made interactive, or as it is; an object that
    # is no ggplot draws nothing and says nothing (EXM-010)
    figure <- shiny::reactive({
      shiny::req(identical(category(), "plots"))
      x <- vapp_extra_read(open_ds(), "extra_plot", shiny::req(plot_name()))
      shiny::req(inherits(x, "ggplot"))
      x
    })
    output$plot_host <- shiny::renderUI({
      shiny::req(identical(category(), "plots"))
      if (isFALSE(input$interactive)) {
        shiny::plotOutput(ns("plain"), height = "70vh")
      } else {
        plotly::plotlyOutput(ns("figure"), height = "70vh")
      }
    })
    output$figure <- plotly::renderPlotly(
      vapp_extra_toolbar(plotly::ggplotly(figure()))
    )
    output$plain <- shiny::renderPlot(figure())

    # --- what is said, and what the panels ask for
    output$message <- shiny::renderText({
      if (!length(categories())) {
        VAPP_EXTRA_MESSAGES$none
      } else if (identical(category(), "tables") && !nrow(groups())) {
        VAPP_EXTRA_MESSAGES$no_tables
      } else {
        ""
      }
    })
    output$choose_message <- shiny::renderText(
      if (length(categories())) "" else VAPP_EXTRA_MESSAGES$toolbar
    )
    shiny::outputOptions(output, "choose_message", suspendWhenHidden = FALSE)
    flag <- function(name, value) {
      output[[name]] <- shiny::renderText(if (isTRUE(value())) "yes" else "no")
      shiny::outputOptions(output, name, suspendWhenHidden = FALSE)
    }
    flag("has_extra", shiny::reactive(length(categories()) > 0L))
    flag("many_categories", shiny::reactive(length(categories()) > 1L))
    flag("many_files", shiny::reactive(length(unique(groups()$group)) > 1L))
    flag("has_table", shiny::reactive(nrow(groups()) > 0L))
    shiny::outputOptions(output, "message", suspendWhenHidden = FALSE)
    invisible(NULL)
  })
}
