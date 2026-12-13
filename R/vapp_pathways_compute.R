# Enriched pathways (spec 7.3, features/enriched-pathways.md): the page's
# source. The enrichments are stored in the data set.

vapp_pathways_info <- function() {
  paste0(
    "Pathway enrichment for each group, by one or more methods. Other methods ",
    "may have been added to the data set.<br><br>",
    "<b>Enrichr</b><br>",
    "The marker genes of a group were looked up in the Enrichr gene-list ",
    "libraries (gene ontology, KEGG, WikiPathways, BioCarta and others). Terms ",
    "are sorted by the combined score. The genes that overlap a term are not ",
    "shown at first, for readability; the column can be added with the column ",
    "visibility button. The columns with the older p-values are hidden the same ",
    "way. How the combined score is calculated is on the ",
    "<a target='_blank' rel='noopener' href='https://maayanlab.cloud/Enrichr/'>",
    "Enrichr website</a>.<br><br>",
    "<b>GSVA</b><br>",
    "Gene set variation analysis. The p-value and the adjusted p-value are ",
    "calculated as in Diaz-Mejia et al. (F1000Research, 2019). Columns with long ",
    "text, such as the gene lists, are hidden at first and can be shown with the ",
    "column visibility button. More about GSVA is on the ",
    "<a target='_blank' rel='noopener' href='https://bioconductor.org/packages/release/bioc/html/GSVA.html'>",
    "Bioconductor page</a>.",
    vapp_result_options_info()
  )
}

# The columns of an Enrichr table that start hidden: the two older p-value
# columns, when the table has the term column as well.
vapp_pathways_hidden <- function(table) {
  columns <- names(table)
  if (
    any(grepl("Term", columns, fixed = TRUE)) &&
      any(grepl("Old.P.value", columns, fixed = TRUE)) &&
      any(grepl("Old.Adjusted.P.value", columns, fixed = TRUE))
  ) {
    columns[grepl("Old.P.value|Old.Adjusted.P.value", columns)]
  } else {
    character()
  }
}

vapp_pathways_source <- function() {
  vapp_result_stored_source(
    kind = "enriched_pathways",
    prefix = "enriched_pathways",
    title = "Enriched pathways",
    info = vapp_pathways_info(),
    messages = list(
      not_included = "Pathway-enrichment results are not included in this data set.",
      no_groups = "No enrichment results. Choose another method.",
      no_results = paste(
        "No enrichment results for this grouping.",
        "Choose another method or grouping."
      )
    ),
    statuses = list(
      no_markers_found = paste(
        "Enrichr needs saved marker genes.",
        "Choose another method or grouping."
      ),
      no_pathways_found = paste(
        "Enrichr found no enriched pathways for this grouping variable.",
        "Choose another method or grouping variable."
      ),
      no_gene_sets_enriched = paste(
        "No gene sets meet the saved GSVA thresholds.",
        "Choose another method or grouping."
      )
    ),
    hide = vapp_pathways_hidden
  )
}
