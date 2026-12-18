# The result pages' wiring (spec 7.3): two selectors, an optional subgroup, a
# table and its downloads. `dataset` and `palette` are reactives; `source` says
# what the page shows (`vapp_result_stored_source()`).
#
# What the page keeps is what its controls hold: the choices follow the data
# set, a table is read once for a (fingerprint, method, grouping) and cached.
vapp_result_server <- function(id, dataset, palette, source) {
  shiny::moduleServer(id, function(input, output, session) {
    table_cache <- new.env(parent = emptyenv())
    fingerprint <- shiny::reactive({
      ds <- dataset()
      if (is.null(ds)) NULL else ds$fingerprint
    })
    open_ds <- function() {
      ds <- dataset()
      shiny::req(ds)
      ds
    }
    # which data set the selectors were last filled for (a plain environment:
    # the value is not something that has to trigger anything)
    seen <- new.env(parent = emptyenv())

    first_choices <- shiny::reactive(source$first(open_ds()))
    shiny::observeEvent(first_choices(), {
      choices <- first_choices()
      shiny::updateSelectInput(
        session,
        "first",
        choices = choices,
        selected = vapp_first_choice(choices) %||% character()
      )
    })
    # What a control holds is what R uses when it is one of the choices; else
    # the first choice. The browser's copy of the control catches up with the
    # `update*` calls below, so the table never waits for the browser's echo.
    a <- shiny::reactive(vapp_pick(input$first, first_choices()))

    second_choices <- shiny::reactive({
      x <- a()
      shiny::req(x)
      source$second(open_ds(), x)
    })
    shiny::observeEvent(second_choices(), {
      choices <- second_choices()
      now <- input$second
      # a new data set starts on its first choice, not on the last one's
      fresh <- !identical(seen$second, fingerprint())
      seen$second <- fingerprint()
      keep <- !fresh && length(now) == 1L && !is.na(now) && now %in% choices
      shiny::updateSelectInput(
        session,
        "second",
        choices = choices,
        selected = if (keep) {
          now
        } else {
          vapp_first_choice(choices) %||% character()
        }
      )
    })
    b <- shiny::reactive(vapp_pick(input$second, second_choices()))

    # what is stored for the pair, read once
    stored <- shiny::bindCache(
      shiny::reactive({
        shiny::req(a(), b())
        source$read(open_ds(), a(), b())
      }),
      fingerprint(),
      a(),
      b()
    )
    group <- shiny::reactive(source$group_of(a(), b()))
    subgroups <- shiny::reactive(vapp_result_levels(stored(), group()))
    shiny::observeEvent(subgroups(), {
      choices <- subgroups()
      now <- input$subgroup
      keep <- length(now) == 1L && !is.na(now) && now %in% choices
      shiny::updateSelectInput(
        session,
        "subgroup",
        choices = choices %||% character(),
        selected = if (keep) {
          now
        } else {
          vapp_first_choice(choices) %||% character()
        }
      )
    })
    subgroup <- shiny::reactive(vapp_pick(input$subgroup, subgroups()))
    show_all <- shiny::reactive(isTRUE(input$show_all))

    # the page: a table, or a sentence that says why there is none
    view <- shiny::reactive({
      ds <- open_ds()
      if (!length(first_choices())) {
        return(list(text = source$messages$not_included))
      }
      shiny::req(a())
      if (!length(second_choices())) {
        return(list(text = source$messages$no_groups))
      }
      shiny::req(b())
      x <- stored()
      if (is.character(x) && length(x) == 1L) {
        return(list(
          text = source$statuses[[x]] %||% source$messages$no_results
        ))
      }
      if (is.null(x)) {
        return(list(text = source$messages$no_results))
      }
      levels <- subgroups()
      if (!is.null(levels) && !show_all()) {
        shiny::req(subgroup())
      }
      list(
        table = vapp_result_rows(
          x,
          group(),
          if (show_all()) NULL else subgroup()
        ),
        ds = ds
      )
    })
    table <- shiny::reactive(view()$table)

    output$message <- shiny::renderText(view()$text %||% "")
    # the toolbar says why it has no selectors when the data set has nothing
    output$choose_message <- shiny::renderText(
      if (length(first_choices())) "" else source$messages$no_methods %||% ""
    )
    output$has_choices <- shiny::renderText(
      if (length(first_choices())) "yes" else ""
    )
    output$note <- shiny::renderText(
      source$note(open_ds(), shiny::req(a()), shiny::req(b()))
    )
    output$formula <- shiny::renderText(
      source$formula(open_ds(), shiny::req(a()), shiny::req(b()))
    )
    # what the conditional panels of the page ask for, as "yes" or nothing
    output$has_table <- shiny::renderText(
      if (!is.null(view()$table)) "yes" else ""
    )
    output$has_subgroups <- shiny::renderText(
      if (!is.null(subgroups())) "yes" else ""
    )
    shiny::outputOptions(output, "message", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "choose_message", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "has_choices", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "note", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "formula", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "has_table", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "has_subgroups", suspendWhenHidden = FALSE)

    shown <- shiny::reactive({
      x <- table()
      if (is.data.frame(x)) {
        vapp_result_name_first(source$rename(x, a(), b()), group())
      } else {
        x
      }
    })
    output$table <- vapp_render_table({
      x <- shown()
      shiny::req(is.data.frame(x))
      ds <- open_ds()
      allowed <- source$format_allowed(ds, a(), b())
      format <- allowed && !isFALSE(input$format)
      highlight <- !isFALSE(input$highlight)
      make <- function() {
        vapp_result_datatable(
          x,
          format = format,
          highlight = highlight,
          hide = source$hide(x),
          hide_long = !isFALSE(source$hide_long),
          downloads = c(csv = session$ns("csv"), xlsx = session$ns("xlsx")),
          query = if (vapp_result_remote(x)) input$table_query,
          cache = table_cache,
          colors = if (vapp_result_grouped(x, group())) {
            vapp_result_level_colors(ds, group(), palette())
          } else {
            character()
          }
        )
      }
      if (is.null(source$progress)) {
        make()
      } else {
        shiny::withProgress(
          message = source$progress,
          value = 0,
          {
            shiny::incProgress(0.3, detail = "Filtering data...")
            shiny::incProgress(0.3, detail = "Rendering table...")
            make()
          }
        )
      }
    })

    # the rows the table shows after the user's filters, as stored
    download_frame <- function() {
      x <- shown()
      shiny::req(is.data.frame(x))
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
    stem <- function() source$stem(a(), b())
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
    invisible(NULL)
  })
}
