# The result pages' static interface (spec 7.3): the controls are written here
# and filled by `update*` from the server; `renderUI` makes none of them.
# A page of the Viewer moves this block onto its page when it is opened. The
# layout is the old pages' (vapp_result_frame.R): the name of the page, a
# toolbar with the selectors, a box with the table's controls and the table.

# `source` is the page's source (see `vapp_result_stored_source()`): its title,
# its Info text, the labels of the two selectors and which of them sit in the
# toolbar (`toolbar`: "first" and "second", or "first" only, the second then
# being in the box).
vapp_result_ui <- function(id, source) {
  ns <- shiny::NS(id)
  panel <- function(condition, ...) {
    shiny::conditionalPanel(condition, ..., ns = ns)
  }
  first <- vapp_select(ns("first"), source$labels[["first"]])
  second <- vapp_select(ns("second"), source$labels[["second"]])
  in_toolbar <- source$toolbar %||% c("first", "second")
  switches <- source$switches %||% c("show_all", "format", "highlight")
  htmltools::tags$div(
    class = "cnx-result cnx-rpage",
    vapp_page_heading(source$title),
    vapp_toolbar(
      panel(
        "output.has_choices === 'yes'",
        htmltools::tags$div(
          class = "cnx-rpage-choose",
          htmltools::tags$div(first),
          if ("second" %in% in_toolbar) htmltools::tags$div(second)
        )
      ),
      htmltools::tags$p(
        class = "cnx-result-message",
        shiny::textOutput(ns("choose_message"))
      )
    ),
    vapp_box(
      ns("box"),
      source$title,
      source$info,
      if (!"second" %in% in_toolbar) {
        panel("output.has_choices === 'yes'", second)
      },
      htmltools::tags$p(
        class = "cnx-result-note",
        shiny::textOutput(ns("note"))
      ),
      htmltools::tags$p(
        class = "cnx-result-formula",
        shiny::textOutput(ns("formula"))
      ),
      htmltools::tags$p(
        class = "cnx-result-message",
        shiny::textOutput(ns("message"))
      ),
      panel(
        "output.has_table === 'yes'",
        htmltools::tags$div(
          class = "cnx-rpage-switches",
          if ("show_all" %in% switches) {
            vapp_switch(
              ns("show_all"),
              "Show results for all subgroups (no pre-filtering):",
              VAPP_RESULT_DEFAULTS$show_all
            )
          },
          if ("format" %in% switches) {
            vapp_switch(
              ns("format"),
              "Automatically format numbers:",
              VAPP_RESULT_DEFAULTS$format
            )
          },
          if ("highlight" %in% switches) {
            vapp_switch(
              ns("highlight"),
              "Highlight values with colours:",
              VAPP_RESULT_DEFAULTS$highlight
            )
          }
        ),
        panel(
          "output.has_subgroups === 'yes' && !input.show_all",
          shiny::selectInput(
            ns("subgroup"),
            "Filter results for subgroup:",
            choices = character(),
            selectize = FALSE
          )
        ),
        vapp_dt_output(ns("table")),
        vapp_result_downloads(ns)
      )
    )
  )
}

# The two downloads. The buttons of the table ("Download", then "CSV" or
# "Excel") press these links, which are the ones that write the file in R, with
# the rows the table shows after its filters; the links stay out of sight.
vapp_result_downloads <- function(ns) {
  htmltools::tags$div(
    class = "cnx-result-downloads",
    hidden = NA,
    shiny::downloadButton(ns("csv"), "Download CSV"),
    shiny::downloadButton(ns("xlsx"), "Download Excel")
  )
}
