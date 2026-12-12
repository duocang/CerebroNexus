# The page template, part 2: the wiring (spec 7.3).

# The three inputs every statistics page gets, decoded from the browser's
# `cnx_view` input: `dataset()` is the data set handle (`NULL` before the page
# has said which), `selection()` the decoded selection or `NULL`, `palette()` the
# colours in use. Nothing is kept here: all three follow the input.
vapp_view_inputs <- function(input, registry) {
  view <- shiny::reactive(input$cnx_view)
  dataset <- shiny::reactive({
    fingerprint <- view()$fingerprint
    if (is.null(fingerprint)) {
      return(NULL)
    }
    registry$open_fingerprint(fingerprint)
  })
  selection <- shiny::reactive({
    sel <- vapp_selection_decode(view()$selection)
    ds <- dataset()
    if (!is.null(sel) && !is.null(ds) && sel$n != ds$n_cells) {
      vapp_abort(
        sprintf(
          "the selection is over %d cells, the data set has %d",
          sel$n,
          ds$n_cells
        ),
        class = "vapp_bad_selection"
      )
    }
    sel
  })
  palette <- shiny::reactive(vapp_palette_decode(view()$palette))
  list(
    page = shiny::reactive(view()$page),
    dataset = dataset,
    selection = selection,
    palette = palette
  )
}

# The module of a page; `dataset`, `selection` and `palette` are reactives.
vapp_template_server <- function(id, dataset, selection, palette) {
  shiny::moduleServer(id, function(input, output, session) {
    output$title <- shiny::renderText({
      ds <- dataset()
      shiny::req(ds)
      ds$manifest$name %||% "data set"
    })
    # a value that is dear to compute is cached on (fingerprint, parameters,
    # selection hash), as in spec 7.3
    output$summary <- shiny::renderText({
      ds <- dataset()
      shiny::req(ds)
      vapp_template_summary(ds, selection())
    })
  })
}
