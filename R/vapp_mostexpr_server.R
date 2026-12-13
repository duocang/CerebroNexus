# Most expressed genes: the module (spec 7.3). The page ignores the selection.
vapp_mostexpr_server <- function(id, dataset, selection, palette) {
  vapp_result_server(id, dataset, palette, vapp_mostexpr_source())
}
