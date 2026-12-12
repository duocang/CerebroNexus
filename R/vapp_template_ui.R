# The page template, part 1: the static interface. Controls are written here
# and filled by `update*` from the server; `renderUI` never makes an input
# (spec 7.3).
vapp_template_ui <- function(id) {
  ns <- shiny::NS(id)
  shiny::tagList(
    shiny::h3(shiny::textOutput(ns("title"), inline = TRUE)),
    shiny::textOutput(ns("summary"))
  )
}
