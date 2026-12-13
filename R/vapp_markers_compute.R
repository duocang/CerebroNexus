# Marker genes (spec 7.3, features/marker-genes.md): the page's source. The
# markers are stored in the data set; nothing is computed here.

vapp_markers_info <- function() {
  paste0(
    "Marker genes found for each group, resembling bulk RNA-seq: genes that help ",
    "to interpret a group of cells or to find new markers to purify it. ",
    "They were computed when the data set was made, by comparing each group with ",
    "all other groups together; only genes that pass the thresholds for the ",
    "log-fold change, the share of cells that express the gene, the p-value and ",
    "the adjusted p-value are kept, and the statistical test depends on the ",
    "method. When the data set knows its species, the last column tells whether ",
    "the gene's protein sits on the cell surface (from UniProt), which could make ",
    "it more interesting for purifying a population. Results from other methods ",
    "may have been added to the data set, in which case this description may not ",
    "apply.",
    vapp_result_options_info()
  )
}

vapp_markers_source <- function() {
  vapp_result_stored_source(
    kind = "marker_genes",
    prefix = "marker_genes",
    title = "Marker genes",
    info = vapp_markers_info(),
    messages = list(
      not_included = paste(
        "Marker-gene results are not included in this data set.",
        "Choose a data set that includes marker-gene results."
      ),
      no_groups = "No marker results. Choose another method.",
      no_results = paste(
        "No marker results for this grouping.",
        "Choose another method or grouping."
      )
    ),
    statuses = list(
      no_markers_found = paste(
        "No marker genes meet the saved thresholds.",
        "Choose another method or grouping."
      )
    )
  )
}
