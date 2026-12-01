## The pending colour picker that color_management/server.R writes for each
## level (color_pickers_html()), built as tags, one picker at a time: the
## reference test-viewer-color-config.R compares the page's markup with, and
## that it compares with colourpicker::colourInput()'s.
viewer_test_color_picker <- function(input_id, label, value) {
  value <- shiny::restoreInput(id = input_id, default = value)
  shiny::div(
    class = "form-group shiny-input-container",
    `data-shiny-input-type` = "colour",
    shiny::tags$label(label, class = "control-label", `for` = input_id),
    shiny::tags$input(
      id = input_id,
      type = "button",
      class = "form-control cerebro-colour-pending",
      value = value,
      `data-init-value` = value,
      `data-show-colour` = "both",
      `data-palette` = "square"
    )
  )
}
