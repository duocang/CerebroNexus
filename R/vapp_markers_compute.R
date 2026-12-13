# Marker genes (spec 7.3, features/marker-genes.md): the page's source. The
# markers are stored in the data set; nothing is computed here.

# The Info text, as the old page had it. Two slips of the original are
# mended: the missing full stop after "tests".
vapp_markers_info <- function() {
  paste0(
    "Shown here are the marker genes identified for each group - resembling ",
    "bulk RNA-seq. These genes should help to functionally interpret the role ",
    "of a given group of cells or find new markers to purify it.<br>",
    "CerebroNexus performs this analysis with the 'FindAllMarkers()' function ",
    "by Seurat, which compares each group to all other groups combined. Only ",
    "genes that pass thresholds for log-fold change, the percentage of cells ",
    "that express the gene, p-value, and adjusted p-values are reported. ",
    "Statistical analysis can be done using different tests. Finally, if data ",
    "is available, the last column reports for each gene whether its protein ",
    "sits on the cell surface, which could make it more interesting to purify ",
    "a given population. Data made with CerebroNexus 8.5.11 or later take this ",
    "from UniProt (membrane proteins with a part outside the cell; for mouse ",
    "also the orthologs of human ones); older data used the gene ontology term ",
    "GO:0009986, which misses many surface markers such as CD79A, CD19 or ",
    "CD3E.<br>",
    "Results from other methods and tools can be manually added to the Cerebro ",
    "object in which case the description above might not be applicable.",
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
      no_methods = "No marker-gene methods available.",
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
