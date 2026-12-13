# Enriched pathways (spec 7.3, features/enriched-pathways.md): the page's
# source. The enrichments are stored in the data set.

# The Info text, as the old page had it. One slip of the original is mended:
# the comma inside the GSVA link's opening tag, which made the link fail.
vapp_pathways_info <- function() {
  paste0(
    "At the moment, CerebroNexus supports two different ways to perform ",
    "pathway enrichment analysis (Enrichr, GSVA). However, in principle ",
    "results from any method or tool can be added to the Cerebro object.<br>",
    "<br>",
    "<b>Enrichr</b><br>",
    "Using all marker genes identified for a respective group of cells, gene ",
    "list enrichment analysis is performed using the Enrichr API, including ",
    "gene ontology terms, KEGG and Wiki Pathways, BioCarta and many others. ",
    "Terms are sorted based on the combined score. By default, the genes that ",
    "overlap between the marker gene list and a term are not shown (for ",
    "better visibility) but the column can be added using the 'Column ",
    "visibility' button. For the details on the combined score is calculated, ",
    "please refer to the <a target='_blank' href='https://maayanlab.cloud/Enrichr/'>",
    "Enrichr website</a> and publication.<br>",
    "<br>",
    "<b>GSVA</b><br>",
    "GSVA (Gene Set Variation Analysis) is a method to perform gene set ",
    "enrichment analysis. Diaz-Mejia and colleagues found GSVA to perform ",
    "well compared to other tools ('Evaluation of methods to assign cell type ",
    "labels to cell clusters from single-cell RNA-sequencing data' ",
    "F1000Research, 2019). Statistics (p-value and adj. p-value) are ",
    "calculated as done by Diaz-Mejia et al. Columns with the gene lists for ",
    "each term and the enrichment score are hidden by default but can be made ",
    "visible through the 'Column visibility' button. More details about GSVA ",
    "can be found on the <a target='_blank' ",
    "href='https://bioconductor.org/packages/release/bioc/html/GSVA.html'>",
    "GSVA Bioconductor page</a>.",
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
      no_methods = "No pathway-enrichment methods available.",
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
    hide = vapp_pathways_hidden,
    progress = "Processing enriched pathways table..."
  )
}
