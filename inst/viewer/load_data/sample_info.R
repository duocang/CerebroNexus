source(
  file.path(
    Cerebro.options[["cerebro_root"]],
    "viewer/load_data/overview_ui.R"
  ),
  local = TRUE
)

## The colour of every category as the other pages draw it, so a bar can be
## matched to its group at a glance. When the dataset summary carries the
## group's levels and stored colours, resolve the palette directly without
## waiting for data_set(), so the initial render is already coloured and the
## quiet background load does not repaint the page a second later.
viewerOverviewColors <- function(summary) {
  if (is.null(summary) || !is.character(summary$column)) {
    return(NULL)
  }
  if (is.character(summary$group_levels) && length(summary$group_levels) > 0L) {
    levels <- summary$group_levels
    defaults <- cerebro_group_colors(length(levels))
    names(defaults) <- levels
    if ("N/A" %in% levels) {
      defaults["N/A"] <- "#898989"
    }
    defaults <- apply_configured_colors(defaults, summary$stored_colors)
    return(resolve_reactive_palette(summary$column, levels, defaults))
  }
  tryCatch(reactive_group_colors(summary$column), error = function(e) NULL)
}

output$load_data_overview <- renderUI({
  info <- current_dataset_info()
  overview <- info$overview
  sample_colors <- if (!is.null(overview$sample)) {
    isolate(viewerOverviewColors(overview$sample))
  }
  annotation_colors <- if (length(overview$annotations)) {
    isolate(viewerOverviewColors(overview$annotations[[1L]]))
  }
  viewerOverviewUI(
    info,
    sample_colors = sample_colors,
    annotation_colors = annotation_colors
  )
})

output$load_data_sample_plot <- renderUI({
  sample <- current_dataset_info()$overview$sample
  if (is.null(sample)) {
    return(NULL)
  }
  viewerOverviewBars(sample, viewerOverviewColors(sample))
})

output$load_data_annotation_plot <- renderUI({
  annotations <- current_dataset_info()$overview$annotations
  if (!length(annotations)) {
    return(NULL)
  }
  selected <- input$load_data_annotation
  if (is.null(selected) || !selected %in% names(annotations)) {
    selected <- names(annotations)[1L]
  }
  viewerOverviewBars(
    annotations[[selected]],
    viewerOverviewColors(annotations[[selected]])
  )
})

for (destination in c(
  "overview",
  "geneExpression",
  "groups",
  "spatial",
  "trajectory",
  "immune_repertoire",
  "markerGenes",
  "enrichedPathways",
  "extra_material"
)) {
  local({
    target <- destination
    observeEvent(
      input[[paste0("dataset_open_", target)]],
      {
        updateTabItems(session, "sidebar", selected = target)
      },
      ignoreInit = TRUE
    )
  })
}
