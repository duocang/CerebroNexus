# Marker genes: the module (spec 7.3). `dataset`, `selection` and `palette` are
# reactives; the page ignores the selection, as the page it replaces did.
vapp_markers_server <- function(id, dataset, selection, palette) {
  vapp_result_server(id, dataset, palette, vapp_markers_source())
}
