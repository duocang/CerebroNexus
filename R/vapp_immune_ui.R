# Immune repertoire: the static interface (spec 7.3). The controls are written
# here once and filled by `update*` from the server; `renderUI` makes none of
# them. The figure is one plotly output that the server draws for the tab that
# is open, so only that tab's numbers are worked out; its host is a `uiOutput`
# so that plotly's script is loaded when the first figure is drawn, not with
# every page of every data set.

# The tabs of the page (IMR-002): id, label, and the hint on hover. Clonal UMAP
# is a cell view and belongs to the Projection page.
vapp_immune_tabs <- function() {
  list(
    list(
      id = "abundance",
      label = "Abundance",
      tip = "How many clones there are of each size"
    ),
    list(
      id = "diversity",
      label = "Diversity",
      tip = "A diversity measure per sample, resampled"
    ),
    list(
      id = "homeostasis",
      label = "Homeostasis",
      tip = "The share of cells in rare to hyperexpanded clones"
    ),
    list(
      id = "isotype",
      label = "Isotype",
      tip = "The heavy-chain isotypes of the B cells (BCR only)"
    ),
    list(
      id = "scatter",
      label = "Paired Scatter",
      tip = "Each clone's abundance in two groups"
    ),
    list(
      id = "sharing",
      label = "Clone Sharing",
      tip = "Clones private to one unit, or shared"
    ),
    list(
      id = "compare",
      label = "Compare",
      tip = "The top clones followed from group to group"
    ),
    list(
      id = "sizes",
      label = "SizeDist",
      tip = "Samples clustered by their clone-size profiles"
    )
  )
}

VAPP_IMMUNE_INFO <- paste0(
  "<p>The clones of the T-cell and B-cell receptors, counted from the tables ",
  "the data set keeps for every sample. <b>Clone definition</b> says what makes ",
  "two cells one clone: the same V and J genes (gene), the same nucleotide or ",
  "amino-acid sequence of the CDR3 (nt, aa), or both genes and sequence (strict). ",
  "<b>Chain</b> counts the clone of one chain only. <b>Group by</b> counts per ",
  "level of a column of the cells instead of per sample.</p>",
  "<p>The page counts the clones of the data set's samples; it does not follow ",
  "a selection of cells.</p>"
)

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
    htmltools::tags$div(
      class = "cnx-result-head",
      htmltools::tags$h2("Immune repertoire"),
      htmltools::tags$details(
        class = "cnx-result-info",
        htmltools::tags$summary("Info"),
        htmltools::HTML(VAPP_IMMUNE_INFO)
      )
    ),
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
          "Clone definition",
          choices = c(
            "Gene" = "gene",
            "Nucleotide" = "nt",
            "Amino acid" = "aa",
            "Strict" = "strict"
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
          "Group by",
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
          "Measure",
          choices = names(vapp_immune_metrics),
          selected = "shannon",
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("x_axis"),
          "X axis",
          choices = character(),
          selectize = FALSE
        ),
        shiny::numericInput(ns("n_boots"), "Bootstrap runs", 20, 3, 100, 1)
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
          ns("scatter_x"),
          "X",
          choices = character(),
          selectize = FALSE
        ),
        shiny::selectInput(
          ns("scatter_y"),
          "Y",
          choices = character(),
          selectize = FALSE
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
          "Sharing unit",
          choices = character(),
          selectize = FALSE
        )
      ),
      panel(
        "compare",
        shiny::selectInput(
          ns("compare_units"),
          "Groups to compare",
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
