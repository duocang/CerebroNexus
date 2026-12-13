# Enriched pathways: the module (spec 7.3). The page ignores the selection.
vapp_pathways_server <- function(id, dataset, selection, palette) {
  vapp_result_server(id, dataset, palette, vapp_pathways_source())
}
