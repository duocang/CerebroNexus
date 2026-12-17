# The statistics pages R serves (spec 7.3): the pages whose tables are stored in
# the data set as R objects, and the pages that count from them (the immune
# repertoire). Each has a static block in the page, which the
# Viewer moves onto the page when it is opened, and a module in the session.
# The pages that the browser makes from the data set's columns (Data info,
# Groups) are not here.

# `page` is the id of the page in the Viewer's page list.
vapp_stat_pages <- function(config = list()) {
  pages <- list(
    list(
      page = "marker_genes",
      ui = vapp_markers_ui,
      server = vapp_markers_server
    ),
    list(
      page = "most_expressed_genes",
      ui = vapp_mostexpr_ui,
      server = vapp_mostexpr_server
    ),
    list(
      page = "enriched_pathways",
      ui = vapp_pathways_ui,
      server = vapp_pathways_server
    ),
    list(
      page = "immune_repertoire",
      ui = vapp_immune_ui,
      server = vapp_immune_server
    ),
    list(
      page = "hla_tcr_motifs",
      ui = vapp_hla_ui,
      server = vapp_hla_server
    ),
    list(
      page = "extra_material",
      ui = vapp_extra_ui,
      server = vapp_extra_server
    ),
    list(
      page = "gene_id_conversion",
      ui = vapp_geneid_ui,
      server = vapp_geneid_server
    ),
    list(
      page = "about",
      ui = vapp_about_ui,
      server = vapp_about_server
    )
  )
  # Match the sidebar's manifest keys across all configured datasets.
  # Uploads can introduce any page after the browser has received its UI.
  available <- attr(config, "available_pages", exact = TRUE)
  if (is.null(available) || !identical(config$upload_ui, FALSE)) return(pages)
  keys <- list(
    marker_genes = "markers", most_expressed_genes = "most_expressed",
    enriched_pathways = "pathways", extra_material = "extra",
    immune_repertoire = "immune", hla_tcr_motifs = "hla"
  )
  Filter(function(p) {
    key <- keys[[p$page]]
    is.null(key) || key %in% available
  }, pages)
}

# The blocks of the pages, hidden until their page is opened.
vapp_stat_pages_ui <- function(config = list()) {
  lapply(vapp_stat_pages(config), function(p) {
    htmltools::tags$div(
      id = paste0("cnx-stat-", p$page),
      class = "cnx-stat-block",
      hidden = NA,
      p$ui(p$page)
    )
  })
}

# The inputs the pages share, as `vapp_view_inputs()` decodes them but telling a
# page only when its own part changed: the data set when the fingerprint
# changes, the palette when the colors do (every selection the browser sends
# would otherwise redraw every table).
vapp_stat_inputs <- function(input, registry) {
  inputs <- vapp_view_inputs(input, registry)
  fingerprint <- shiny::reactiveVal(NULL)
  colors <- shiny::reactiveVal(NULL)
  page <- shiny::reactiveVal(NULL)
  shiny::observe({
    view <- input$cnx_view
    if (!identical(view$page, shiny::isolate(page()))) {
      page(view$page)
    }
    if (!identical(view$fingerprint, shiny::isolate(fingerprint()))) {
      fingerprint(view$fingerprint)
    }
    palette <- vapp_palette_decode(view$palette)
    if (!identical(palette, shiny::isolate(colors()))) {
      colors(palette)
    }
  })
  list(
    page = shiny::reactive(page()),
    dataset = shiny::reactive({
      fp <- fingerprint()
      if (is.null(fp)) NULL else registry$open_fingerprint(fp)
    }),
    selection = inputs$selection,
    palette = shiny::reactive(colors())
  )
}

# The data set a page works on: the one the browser shows while that page is
# open, and the last one it showed there while another page is. A page that is
# not open does no work.
vapp_stat_page_dataset <- function(inputs, page) {
  held <- shiny::reactiveVal(NULL)
  shiny::observe({
    if (identical(inputs$page(), page)) {
      ds <- inputs$dataset()
      if (!identical(ds$fingerprint, shiny::isolate(held())$fingerprint)) {
        held(ds)
      }
    }
  })
  shiny::reactive(held())
}

# One session's pages.
vapp_stat_pages_session <- function(input, registry, config = list()) {
  inputs <- vapp_stat_inputs(input, registry)
  start <- function(p) {
    force(p)
    args <- list(
      p$page,
      vapp_stat_page_dataset(inputs, p$page),
      inputs$selection,
      inputs$palette
    )
    # a page that depends on how the app was set up (uploads) asks for it
    if ("config" %in% names(formals(p$server))) {
      args$config <- config
    }
    do.call(p$server, args)
    if (p$page %in% c("marker_genes", "most_expressed_genes", "enriched_pathways", "gene_id_conversion")) {
      # The initial table and its conditional panel can arrive together.
      # Keep normal Shiny suspension when the user has left this page.
      output <- shiny::getDefaultReactiveDomain()$output
      shiny::observe({
        shiny::outputOptions(
          output, paste0(p$page, "-table"),
          suspendWhenHidden = !identical(inputs$page(), p$page)
        )
      })
    }
  }
  # Register these observers only on first visit. Keep each module alive
  # for the rest of the session so its controls and uploads survive navigation.
  pending <- new.env(parent = emptyenv())
  for (p in vapp_stat_pages(config)) {
    if (p$page %in% c("immune_repertoire", "hla_tcr_motifs", "extra_material", "about")) {
      pending[[p$page]] <- p
    } else {
      start(p)
    }
  }
  shiny::observeEvent(inputs$page(), {
    id <- inputs$page()
    if (is.character(id) && length(id) == 1L && !is.na(id) && nzchar(id)) {
      module <- pending[[id]]
      if (!is.null(module)) {
        start(module)
        pending[[id]] <- NULL
      }
    }
  })
  invisible(NULL)
}
