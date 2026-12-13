# Immune repertoire: the static interface (spec 7.3). The controls are written
# here once and filled by `update*` from the server; `renderUI` makes none of
# them. The figure is one plotly output that the server draws for the tab that
# is open, so only that tab's numbers are worked out; its host is a `uiOutput`
# so that plotly's script is loaded when the first figure is drawn, not with
# every page of every data set.

# The tabs of the page (IMR-002): id, label, and the hint on hover. The row of
# tabs the reader sees is the page's own (`immunepage.tsx`, which also holds the
# Clonal projection); the radio here is what that row sets, and it is hidden.
vapp_immune_tabs <- function() {
  list(
    list(
      id = "abundance",
      label = "Abundance",
      tip = "Clonal abundance distribution"
    ),
    list(
      id = "diversity",
      label = "Diversity",
      tip = "Repertoire diversity"
    ),
    list(
      id = "homeostasis",
      label = "Homeostasis",
      tip = "Clonal homeostasis"
    ),
    list(
      id = "isotype",
      label = "Isotype",
      tip = "BCR isotype distribution"
    ),
    list(
      id = "scatter",
      label = "Paired Scatter",
      tip = "Paired or manual clone scatter"
    ),
    list(
      id = "sharing",
      label = "Clone Sharing",
      tip = "Cross-group clonotype sharing"
    ),
    list(
      id = "compare",
      label = "Compare",
      tip = "Clonotype tracking"
    ),
    list(
      id = "sizes",
      label = "SizeDist",
      tip = "Clone size distribution clustering"
    )
  )
}

vapp_immune_ui <- function(id) {
  ns <- shiny::NS(id)
  panel <- function(tab, ...) {
    shiny::conditionalPanel(
      sprintf("input.tab === '%s'", tab),
      htmltools::tags$div(class = "cnx-result-controls", ...),
      ns = ns
    )
  }
  tabs <- vapp_immune_tabs()
  htmltools::tags$div(
    class = "cnx-result cnx-immune",
    htmltools::tags$p(
      class = "cnx-result-message",
      shiny::textOutput(ns("message"))
    ),
    shiny::conditionalPanel(
      "output.has_repertoire === 'yes'",
      ns = ns,
      htmltools::tags$div(
        class = "cnx-result-choose",
        shiny::selectInput(
          ns("receptor"),
          "Receptor",
          choices = character(),
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("definition"),
          "Clone call:",
          choices = c(
            "gene" = "gene",
            "nt" = "nt",
            "aa" = "aa",
            "strict" = "strict"
          ),
          selected = "gene",
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("chain"),
          "Chain",
          choices = character(),
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("group"),
          "Group results by",
          choices = character(),
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("order"),
          "Order groups",
          choices = c("Data order" = "data", "Alphanumeric" = "alphanumeric"),
          selectize = FALSE
        )
      ),
      shiny::uiOutput(ns("order_list")),
      htmltools::tags$div(
        class = "cnx-immune-tabs",
        shiny::radioButtons(
          ns("tab"),
          NULL,
          choices = stats::setNames(
            vapply(tabs, function(t) t$id, ""),
            vapply(tabs, function(t) t$label, "")
          ),
          inline = TRUE
        )
      ),
      panel(
        "abundance",
        shiny::checkboxInput(ns("scale"), "Scale (proportion)", FALSE)
      ),
      panel(
        "diversity",
        shiny::selectInput(
          ns("metric"),
          "Metric",
          choices = names(vapp_immune_metrics),
          selected = "shannon",
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("x_axis"),
          "X axis (metadata)",
          choices = character(),
          selectize = FALSE
        ),
        shiny::numericInput(
          ns("n_boots"),
          "Bootstrap iterations",
          20,
          3,
          100,
          1
        )
      ),
      panel(
        "homeostasis",
        shiny::textInput(
          ns("thresholds"),
          "Clone size thresholds",
          paste(VAPP_IMMUNE_HOMEOSTASIS_DEFAULT, collapse = ", ")
        )
      ),
      panel(
        "scatter",
        shiny::selectInput(
          ns("pair_by"),
          "Pair by:",
          choices = c("Manual group comparison" = ""),
          selectize = FALSE
        ),
        shiny::conditionalPanel(
          "input.pair_by === ''",
          ns = ns,
          htmltools::tags$div(
            class = "cnx-result-controls",
            shiny::selectInput(
              ns("scatter_x"),
              "X group:",
              choices = character(),
              selectize = FALSE
            ),
            shiny::selectInput(
              ns("scatter_y"),
              "Y group:",
              choices = character(),
              selectize = FALSE
            )
          )
        ),
        shiny::conditionalPanel(
          "input.pair_by !== ''",
          ns = ns,
          shiny::selectInput(
            ns("facet_by"),
            "Facet by:",
            choices = c("(none)" = ""),
            selectize = FALSE
          )
        ),
        shiny::selectInput(
          ns("graph"),
          "Graph",
          choices = c("Proportion" = "proportion", "Count" = "count"),
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("dot_size"),
          "Dot size",
          choices = c("Total" = "total", "X" = "x", "Y" = "y"),
          selectize = FALSE
        )
      ),
      panel(
        "sharing",
        shiny::selectInput(
          ns("unit"),
          "Sharing unit:",
          choices = character(),
          selectize = FALSE
        )
      ),
      panel(
        "compare",
        shiny::selectInput(
          ns("compare_units"),
          "Groups to compare (select \u2265 2):",
          choices = character(),
          multiple = TRUE,
          selectize = FALSE,
          size = 5
        ),
        shiny::checkboxInput(ns("proportion"), "Proportion (vs counts)", TRUE),
        shiny::numericInput(ns("top_clones"), "Top clones", 10, 1, 1000, 1)
      ),
      panel(
        "sizes",
        shiny::selectInput(
          ns("method"),
          "Clustering method",
          choices = VAPP_IMMUNE_LINKAGES,
          selectize = FALSE
        ),
        shiny::numericInput(ns("threshold"), "Threshold", 1, 1, 20, 1)
      ),
      htmltools::tags$p(
        class = "cnx-result-note",
        shiny::textOutput(ns("note"))
      ),
      shiny::uiOutput(ns("figure_host"))
    )
  )
}
