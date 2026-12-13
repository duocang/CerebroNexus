# The frame the result pages share (Marker genes, Most expressed genes, Enriched
# pathways, Extra material), as the old Viewer laid it out (`cerebroResultPage`):
# the page's name as a heading, a bordered toolbar with the selectors, and a
# box with the title, a small "info" button and a fold button, holding the
# controls and the table. The old frame is shinydashboard and Bootstrap; this
# is the same arrangement in the Viewer's own classes (srcts/src/pages/style.css),
# written once and filled by `update*` from the server.
#
# Two buttons are made by the page that moves this block onto itself
# (srcts/src/pages/stats/rpage): the "info" button opens the text in the
# Viewer's dialog (`data-cnx-info`, the text is in the `<template>` beside it),
# and the fold button hides the box's body.

# The heading of a page: its name, as the old pages had (`cerebro-viz-page-heading`).
vapp_page_heading <- function(title) {
  htmltools::tags$div(class = "cnx-page-heading", htmltools::tags$h1(title))
}

# The "info" button of a box and the text it opens. `html` is the text with its
# markup; it sits in a `<template>`, from which the dialog copies it.
vapp_info_button <- function(id, title, html) {
  body <- paste0(id, "-info")
  htmltools::tagList(
    htmltools::tags$button(
      type = "button",
      class = "cnx-info-button",
      title = "Show additional information for this panel.",
      `aria-label` = paste("About", title),
      `aria-haspopup` = "dialog",
      `data-cnx-info` = NA,
      `data-cnx-title` = title,
      `data-cnx-body-id` = body,
      "info"
    ),
    htmltools::tags$template(id = body, htmltools::HTML(html))
  )
}

# A glyph of the Viewer's icon sprite.
vapp_icon <- function(name) {
  htmltools::tags$svg(
    class = "cnx-icon",
    `aria-hidden` = "true",
    focusable = "false",
    htmltools::tags$use(href = paste0("#cnx-icon-", name))
  )
}

# The old box: a white card whose header has the title, the "info" button and
# a fold button; `...` is the body.
vapp_box <- function(id, title, info, ...) {
  body <- paste0(id, "-body")
  htmltools::tags$section(
    class = "cnx-card cnx-box cnx-rpage-box",
    `aria-labelledby` = paste0(id, "-title"),
    htmltools::tags$header(
      htmltools::tags$div(
        class = "cnx-card-title",
        htmltools::tags$h3(id = paste0(id, "-title"), title),
        vapp_info_button(id, title, info)
      ),
      htmltools::tags$button(
        type = "button",
        class = "cnx-box-tool",
        `data-cnx-fold` = NA,
        `aria-expanded` = "true",
        `aria-controls` = body,
        `aria-label` = paste("Collapse", title),
        vapp_icon("minus")
      )
    ),
    htmltools::tags$div(id = body, ...)
  )
}

# A switch (the old `materialSwitch`): a checkbox that Shiny binds, drawn as
# a switch by the stylesheet. The label is written as the old pages wrote it,
# with its colon.
vapp_switch <- function(id, label, value = FALSE) {
  htmltools::tags$div(
    class = "cnx-switch cnx-rpage-switch",
    `data-switch` = label,
    htmltools::tags$span(
      class = "cnx-switch-text",
      htmltools::tags$label(`for` = id, label)
    ),
    htmltools::tags$input(
      id = id,
      type = "checkbox",
      role = "switch",
      checked = if (isTRUE(value)) NA
    )
  )
}

# A selector of the old pages: a label above a field the width of its column.
# The field is a native `<select>`: the page has no Bootstrap, and the styling
# of `selectize` is Bootstrap's.
vapp_select <- function(id, label) {
  shiny::selectInput(id, label, choices = character(), selectize = FALSE)
}

# The toolbar of a page: a bordered bar with its selectors side by side.
vapp_toolbar <- function(...) {
  htmltools::tags$div(class = "cnx-controls cnx-rpage-toolbar", ...)
}
