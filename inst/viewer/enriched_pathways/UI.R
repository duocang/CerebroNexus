##----------------------------------------------------------------------------##
## Tab: Enriched pathways
##----------------------------------------------------------------------------##

tab_enriched_pathways <- tabItem(
  tabName = "enrichedPathways",
  cerebroTableHeaderCSS("enriched_pathways_table"),
  cerebroResultPage(
    "Enriched pathways",
    "enriched_pathways_select_method_and_table_UI",
    "enriched_pathways_table_or_text_UI",
    "enriched_pathways_info"
  )
)
