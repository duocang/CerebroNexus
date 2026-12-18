# HLA and TCR motifs: the static interface (spec 7.3). The controls are written
# here once and filled by `update*` from the server; `renderUI` makes none of
# them. The page has the tabs that R works out (HLA Associations, Data & QC) and
# the analysis package (ST-12); the motif network and its table are views of the
# browser (T-03, ST-12).

VAPP_HLA_SUBTITLE <- paste0(
  "Exploratory HLA context and association ",
  "\u2014 not inferred restriction."
)

VAPP_HLA_TABS <- list(
  list(id = "associations", label = "HLA Associations"),
  list(id = "data_qc", label = "Data & QC")
)

# A label with the small circled i the old page put after it: the hint is the
# text of the title the pointer shows.
vapp_hla_label <- function(text, hint) {
  htmltools::tags$span(
    text,
    htmltools::tags$span(class = "cnx-hla-hint", title = hint, "\u24d8")
  )
}

vapp_hla_ui <- function(id) {
  ns <- shiny::NS(id)
  panel <- function(condition, ...) {
    shiny::conditionalPanel(condition, ..., ns = ns)
  }
  section <- function(title, ..., hint = NULL) {
    htmltools::tags$div(
      class = "cnx-hla-section",
      htmltools::tags$h3(
        if (is.null(hint)) title else vapp_hla_label(title, hint)
      ),
      ...
    )
  }
  note <- function(output, class = "cnx-result-note") {
    htmltools::tags$p(class = class, shiny::textOutput(ns(output)))
  }
  table <- function(name) vapp_dt_output(ns(paste0(name, "-table")))
  associations <- panel(
    "input.tab === 'associations'",
    panel(
      "output.has_typing === 'no'",
      note("no_typing", "cnx-result-message")
    ),
    htmltools::tags$div(
      class = "cnx-result-choose",
      shiny::selectInput(
        ns("chain"),
        "Chain",
        choices = character(),
        selectize = FALSE
      )
    ),
    panel(
      "output.has_typing === 'yes'",
      panel(
        "output.has_selection === 'yes'",
        htmltools::tags$p(
          class = "cnx-hla-warning",
          htmltools::tags$b(shiny::textOutput(
            ns("selection_headline"),
            inline = TRUE
          )),
          " ",
          shiny::textOutput(ns("selection_body"), inline = TRUE)
        )
      ),
      htmltools::tags$p(
        class = "cnx-hla-notice",
        htmltools::tags$b("Descriptive overlap only. "),
        paste(
          "The selected node/motif is locked to the Hamming-1 graph over ALL",
          "cells, whatever the network scope. Counts are donor-level only with",
          "complete donor mapping, otherwise sample-level. No p-value or",
          "restriction claim is produced."
        )
      ),
      htmltools::tags$div(
        class = "cnx-result-choose",
        shiny::selectInput(
          ns("allele"),
          "HLA allele:",
          choices = character(),
          selectize = FALSE
        ),
        shiny::radioButtons(
          ns("feature_type"),
          vapp_hla_label(
            "Feature type:",
            paste(
              "What the HLA comparison is run on: a whole motif family (a group",
              "of near-identical CDR3s that cluster together), or one single",
              "CDR3 sequence on its own."
            )
          ),
          choices = c("Motif component" = "motif", "CDR3 node" = "node"),
          selected = "motif",
          inline = FALSE
        ),
        shiny::textInput(ns("search"), "Search the features", value = ""),
        shiny::selectInput(
          ns("feature"),
          vapp_hla_label(
            "Locked feature:",
            paste(
              "The one motif family or CDR3 that the tables below compare",
              "between carriers and non-carriers of the chosen HLA allele."
            )
          ),
          choices = character(),
          selectize = FALSE
        )
      ),
      note("feature_note"),
      section(
        "Observed overlap summary",
        table("summary"),
        hint = paste(
          "Carriers vs non-carriers of the selected allele, and the share of",
          "each group whose repertoire contains the locked feature."
        )
      ),
      section(
        shiny::textOutput(ns("breadth_title"), inline = TRUE),
        note("breadth_note"),
        table("breadth")
      ),
      section(
        "Analysis-unit \u00d7 HLA allele matrix",
        htmltools::tags$p(
          class = "cnx-result-note",
          "1 = carrier, 0 = locus-typed non-carrier, blank = locus untyped."
        ),
        table("matrix")
      )
    ),
    section(
      "Analysis package",
      htmltools::tags$p(
        class = "cnx-result-note",
        paste(
          "This package uses the stored network for this chain, which may",
          "start with a subset of samples. It applies the size and isolated",
          "node settings below. For your current filters and grouping, use",
          "Download CSV on Network data. The package also includes the",
          "manifest and, when available, typing and locked feature overlap."
        )
      ),
      htmltools::tags$div(
        class = "cnx-result-choose",
        shiny::numericInput(
          ns("pkg_min"),
          "Minimum motif size of the package",
          value = 2L,
          min = VAPP_HLA_MIN_NODES[[1L]],
          max = VAPP_HLA_MIN_NODES[[2L]],
          step = 1L
        ),
        shiny::checkboxInput(
          ns("pkg_isolated"),
          "Include unconnected CDR3s in the package",
          value = FALSE
        )
      ),
      htmltools::tags$div(
        class = "cnx-result-downloads",
        shiny::downloadButton(
          ns("package"),
          "Download analysis (tables + manifest)"
        )
      )
    )
  )
  data_qc <- panel(
    "input.tab === 'data_qc'",
    panel(
      "output.uploads === 'yes'",
      section(
        "Provide HLA typing",
        htmltools::tags$p(
          class = "cnx-result-note",
          paste(
            "Upload a CSV/TSV: a long table (sample, locus, allele) or a wide",
            "table (a 'sample' column plus HLA-*_1 / HLA-*_2 columns). An upload",
            "is kept for this session only and never changes the data set."
          )
        ),
        shiny::selectInput(
          ns("source_type"),
          "Data provenance",
          choices = VAPP_HLA_SOURCES,
          selected = "unknown",
          selectize = FALSE
        ),
        shiny::fileInput(
          ns("upload"),
          NULL,
          accept = c(".csv", ".tsv", "text/csv", "text/tab-separated-values")
        ),
        shiny::actionButton(ns("clear"), "Clear session override"),
        shiny::downloadButton(ns("template"), "Download CSV template"),
        note("upload_message"),
        htmltools::tags$div(
          hidden = NA,
          shiny::textOutput(ns("network_override"))
        )
      )
    ),
    section(
      "Coverage",
      note("source"),
      note("sample_count"),
      table("coverage"),
      panel(
        "output.has_untyped === 'yes'",
        note("untyped_note", "cnx-hla-warning")
      ),
      panel(
        "output.has_unmatched === 'yes'",
        note("unmatched_note", "cnx-hla-warning")
      )
    ),
    section(
      "Normalized active typing preview",
      table("preview"),
      htmltools::tags$div(
        class = "cnx-result-downloads",
        shiny::downloadButton(ns("normalized"), "Download normalized CSV")
      )
    ),
    section(
      "Sample \u2192 analysis-unit mapping",
      table("mapping")
    ),
    section(
      "Quality control",
      note("qc_message"),
      table("qc")
    )
  )
  htmltools::tags$div(
    class = "cnx-result cnx-hla",
    htmltools::tags$p(
      class = "cnx-result-message",
      shiny::textOutput(ns("message"))
    ),
    panel(
      "output.has_hla === 'yes'",
      htmltools::tags$div(
        class = "cnx-immune-tabs",
        shiny::textInput(ns("network_settings"), NULL, value = ""),
        shiny::radioButtons(
          ns("tab"),
          NULL,
          choices = stats::setNames(
            vapply(VAPP_HLA_TABS, function(t) t$id, ""),
            vapply(VAPP_HLA_TABS, function(t) t$label, "")
          ),
          selected = "associations",
          inline = TRUE
        )
      ),
      associations,
      data_qc
    )
  )
}
