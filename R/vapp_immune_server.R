# Immune repertoire: the module (spec 7.3). `dataset`, `selection` and `palette`
# are reactives; the page works on samples and ignores the selection, as the
# page it replaces did. What the page keeps is what its controls hold: the
# choices follow the data set, the stacked rows are read once per data set.

# Runs `expr` with the random generator seeded, and puts the generator back as
# it was: the bootstrap of Diversity draws the same points for the same input
# without moving anyone else's random numbers.
vapp_immune_with_seed <- function(seed, expr) {
  had <- exists(".Random.seed", envir = globalenv(), inherits = FALSE)
  if (had) {
    saved <- get(".Random.seed", envir = globalenv(), inherits = FALSE)
  }
  on.exit(
    if (had) {
      assign(".Random.seed", saved, envir = globalenv())
    } else if (exists(".Random.seed", envir = globalenv(), inherits = FALSE)) {
      rm(".Random.seed", envir = globalenv())
    },
    add = TRUE
  )
  set.seed(seed)
  expr
}

VAPP_IMMUNE_SEED <- 1L

vapp_immune_server <- function(id, dataset, selection, palette) {
  shiny::moduleServer(id, function(input, output, session) {
    ns <- session$ns
    open_ds <- function() {
      ds <- dataset()
      shiny::req(ds)
      ds
    }
    fingerprint <- shiny::reactive(open_ds()$fingerprint)
    info <- shiny::reactive(vapp_immune_info(open_ds()))
    has_repertoire <- shiny::reactive(info()$available)
    # the stacked rows come from a worker process when this process has not
    # got them (ST-16); the controls do not wait for them
    loader <- vapp_immune_loader(
      open_ds,
      shiny::reactive(has_repertoire())
    )
    all_rows <- loader$rows

    # --- the choices follow the data set. The statistics count the rows of
    # every receptor together, as the old page did: "All chains" is all of
    # them, and each chain the data set has can be picked (IMR-005).
    chain_choices <- shiny::reactive({
      chains <- unique(unlist(lapply(info()$receptors, function(r) r$chains)))
      c("All chains" = "both", stats::setNames(chains, chains))
    })
    shiny::observeEvent(chain_choices(), {
      shiny::updateSelectInput(
        session,
        "chain",
        choices = chain_choices(),
        selected = if (isTRUE(input$chain %in% chain_choices())) {
          input$chain
        } else {
          "both"
        }
      )
    })
    chain <- shiny::reactive(vapp_pick(input$chain, chain_choices()))

    column_choices <- shiny::reactive(setdiff(info()$columns, "sample"))
    group_choices <- shiny::reactive(c(Sample = "", column_choices()))
    shiny::observeEvent(group_choices(), {
      shiny::updateSelectInput(
        session,
        "group",
        choices = group_choices(),
        selected = ""
      )
      shiny::updateSelectInput(
        session,
        "x_axis",
        choices = c("None" = "", column_choices()),
        selected = ""
      )
      shiny::updateSelectInput(
        session,
        "unit",
        choices = c("sample", column_choices()),
        selected = "sample"
      )
    })
    group <- shiny::reactive(vapp_pick(input$group, group_choices()))
    # the order of the groups: the one the reader dragged them into (IMR-006),
    # else the one the "Order groups" list says
    custom_order <- shiny::reactive(vapp_immune_custom_order(
      input$order_custom
    ))
    order_by <- shiny::reactive({
      custom <- custom_order()
      if (length(custom)) custom else input$order
    })
    x_axis <- shiny::reactive(
      vapp_pick(input$x_axis, c("", column_choices()))
    )
    unit_column <- shiny::reactive(
      vapp_pick(input$unit, c("sample", column_choices()))
    )

    # --- what the controls count
    x <- shiny::reactive(shiny::req(all_rows()))
    definition <- shiny::reactive(
      vapp_pick(input$definition, names(VAPP_IMMUNE_DEFINITIONS))
    )
    clone <- shiny::reactive(vapp_immune_clone(x(), definition(), chain()))
    group_values <- shiny::reactive(
      vapp_immune_group_values(open_ds(), x(), group())
    )
    # the unit of every row: the group's level, else the sample
    unit_values <- shiny::reactive(group_values() %||% x()$sample)
    units <- shiny::reactive({
      v <- unit_values()
      vapp_immune_order_units(v[!is.na(v)], order_by())
    })
    # the list the groups are dragged in: in the order of the list above it,
    # drawn again when that order or the groups change, not on every drag
    base_units <- shiny::reactive({
      v <- unit_values()
      vapp_immune_order_units(v[!is.na(v)], input$order)
    })
    shiny::observeEvent(list(base_units(), input$order_reset), {
      shiny::updateTextInput(session, "order_custom", value = "")
      shiny::updateSelectInput(session, "order_list", choices = unname(base_units()))
    })

    shiny::observeEvent(units(), {
      u <- units()
      keep <- intersect(input$compare_units, u)
      shiny::updateSelectInput(
        session,
        "compare_units",
        choices = u,
        selected = if (length(keep) >= 2L) keep else utils::head(u, 2L)
      )
      for (id in c("scatter_x", "scatter_y")) {
        now <- input[[id]]
        shiny::updateSelectInput(
          session,
          id,
          choices = u,
          selected = if (isTRUE(now %in% u)) {
            now
          } else if (identical(id, "scatter_x")) {
            u[[1L]]
          } else {
            u[[min(2L, length(u))]]
          }
        )
      }
    })
    has <- shiny::reactive(vapp_immune_clone_samples(x(), definition()))

    # --- the paired scatter by a property of the samples (IMR-018, IMR-019):
    # read only while its tab is open
    scatter_open <- shiny::reactive(identical(input$tab, "scatter"))
    sample_meta <- shiny::reactive({
      shiny::req(scatter_open())
      vapp_immune_sample_meta(open_ds(), x(), column_choices())
    })
    pair_choices <- shiny::reactive(vapp_immune_pair_choices(sample_meta()))
    shiny::observeEvent(pair_choices(), {
      choices <- pair_choices()
      shiny::updateSelectInput(
        session,
        "pair_by",
        choices = c("Manual group comparison" = "", choices$compare),
        selected = if (isTRUE(input$pair_by %in% choices$compare)) {
          input$pair_by
        } else {
          ""
        }
      )
    })
    pair_by <- shiny::reactive(
      vapp_pick(input$pair_by, c("", pair_choices()$compare))
    )
    shiny::observeEvent(list(pair_by(), pair_choices()), {
      choices <- pair_choices()
      shiny::updateSelectInput(
        session,
        "facet_by",
        choices = c("(none)" = "", choices$facet),
        selected = vapp_immune_default_facet(
          sample_meta(),
          pair_by(),
          choices$facet
        )
      )
    })
    facet_by <- shiny::reactive(
      vapp_pick(input$facet_by, c("", pair_choices()$facet))
    )

    # --- the page: the numbers of the tab that is open, and what is said
    tab <- shiny::reactive(vapp_pick(
      input$tab,
      vapply(vapp_immune_tabs(), function(t) t$id, "")
    ))
    key <- shiny::reactive(
      list(
        fingerprint(),
        tab(),
        definition(),
        chain(),
        group(),
        order_by(),
        input$scale,
        input$metric,
        x_axis(),
        input$n_boots,
        input$thresholds,
        input$scatter_x,
        input$scatter_y,
        if (scatter_open()) pair_by(),
        if (scatter_open()) facet_by(),
        input$graph,
        input$dot_size,
        unit_column(),
        input$compare_units,
        input$proportion,
        input$top_clones,
        input$method,
        input$threshold
      )
    )
    view <- shiny::bindCache(
      shiny::reactive(vapp_immune_view(
        tab(),
        open_ds(),
        x(),
        list(
          definition = definition(),
          chain = chain(),
          group = group(),
          group_values = group_values(),
          unit_values = unit_values(),
          order = order_by(),
          scale = isTRUE(input$scale),
          metric = vapp_pick(input$metric, names(vapp_immune_metrics)),
          x_axis = x_axis(),
          n_boots = input$n_boots,
          thresholds = input$thresholds,
          scatter_x = input$scatter_x,
          scatter_y = input$scatter_y,
          pair_by = if (scatter_open()) pair_by() else "",
          facet_by = if (scatter_open()) facet_by() else "",
          sample_meta = if (scatter_open()) sample_meta(),
          graph = input$graph %||% "proportion",
          dot_size = input$dot_size %||% "total",
          unit = unit_column(),
          compare_units = input$compare_units,
          proportion = !isFALSE(input$proportion),
          top_clones = input$top_clones,
          method = input$method %||% "ward.D2",
          threshold = input$threshold,
          has = has(),
          all_rows = all_rows()
        )
      )),
      key()
    )

    output$message <- shiny::renderText({
      if (!has_repertoire()) {
        "This data set has no immune repertoire."
      } else if (nzchar(loader$failed())) {
        loader$failed()
      } else if (loader$reading()) {
        "Reading the immune repertoire..."
      } else {
        ""
      }
    })
    output$note <- shiny::renderText({
      v <- view()
      v$note %||% ""
    })
    output$has_repertoire <- shiny::renderText(
      if (has_repertoire()) "yes" else ""
    )
    shiny::outputOptions(output, "message", suspendWhenHidden = FALSE)
    shiny::outputOptions(output, "has_repertoire", suspendWhenHidden = FALSE)
    # a faceted scatter is as tall as its rows of panels (420 px each)
    figure_height <- shiny::reactive({
      if (scatter_open() && nzchar(pair_by()) && nzchar(facet_by())) {
        meta <- sample_meta()
        n <- length(unique(meta[[facet_by()]][!is.na(meta[[facet_by()]])]))
        vapp_immune_facet_height(n)
      } else {
        520L
      }
    })
    output$figure_host <- shiny::renderUI(
      plotly::plotlyOutput(
        ns("figure"),
        height = paste0(figure_height(), "px")
      )
    )
    output$figure <- plotly::renderPlotly(vapp_immune_figure(view()$figure))
    invisible(NULL)
  })
}

# What a tab shows for the controls `p`: `figure` (a plotly object), `note`
# (a line under the controls), and the numbers the figure was made from in
# `data`, so a test can read them.
vapp_immune_view <- function(tab, ds, x, p) {
  clone <- vapp_immune_clone(x, p$definition, p$chain)
  sample <- x$sample
  switch(
    tab,
    abundance = {
      counts <- vapp_immune_abundance(clone, sample, p$group_values)
      list(
        data = counts,
        figure = vapp_immune_abundance_plot(
          counts,
          p$scale,
          p$order,
          if (nzchar(p$group)) p$group else "Samples"
        )
      )
    },
    homeostasis = {
      thresholds <- vapp_immune_thresholds(p$thresholds)
      counts <- vapp_immune_homeostasis_counts(
        clone,
        sample,
        sort(p$has),
        p$group_values
      )
      # The repertoire only contains cells with receptor records. Keep groups
      # present in the cell metadata even when none of their cells has a clone.
      if (
        !is.null(p$group_values) && !is.null(p$group) && nzchar(p$group) &&
          !identical(p$group, "sample")
      ) {
        observed <- unique(as.character(ds$meta(p$group)))
        missing <- setdiff(observed[!is.na(observed)], counts$unit)
        if (length(missing)) {
          counts <- rbind(
            counts,
            data.frame(unit = missing, abundance = 0L, n_clones = 0L)
          )
        }
      }
      shares <- vapp_immune_homeostasis(counts, thresholds)
      list(
        data = shares,
        figure = vapp_immune_homeostasis_plot(shares, p$order)
      )
    },
    isotype = {
      bcr <- p$all_rows[
        !is.na(p$all_rows$receptor) & p$all_rows$receptor == "BCR",
        ,
        drop = FALSE
      ]
      unit <- if (nrow(bcr)) {
        vapp_immune_group_values(ds, bcr, p$group) %||% bcr$sample
      }
      iso <- if (nrow(bcr)) vapp_immune_isotype_counts(bcr$CTgene, unit)
      list(
        data = iso,
        figure = vapp_immune_isotype_plot(
          iso,
          if (nzchar(p$group)) p$group else "sample"
        )
      )
    },
    diversity = vapp_immune_view_diversity(ds, x, p),
    sharing = vapp_immune_view_sharing(ds, x, p),
    compare = vapp_immune_view_compare(clone, x, p),
    scatter = vapp_immune_view_scatter(clone, x, p),
    sizes = vapp_immune_view_sizes(x, p),
    list(data = NULL, figure = vapp_immune_message("Nothing to show."))
  )
}

vapp_immune_view_diversity <- function(ds, x, p) {
  clone <- vapp_immune_clone(x, p$definition, p$chain)
  n_boots <- suppressWarnings(as.integer(p$n_boots))
  if (length(n_boots) != 1L || is.na(n_boots)) {
    n_boots <- 20L
  }
  n_boots <- max(3L, min(100L, n_boots))
  x_values <- if (nzchar(p$x_axis)) {
    vapp_immune_row_values(x, ds$meta(p$x_axis))
  }
  table <- vapp_immune_with_seed(
    VAPP_IMMUNE_SEED,
    vapp_immune_diversity(
      clone,
      x$sample,
      p$has,
      vapp_immune_other(as.character(x$CTgene), p$chain),
      p$group_values,
      x_values,
      p$metric,
      n_boots
    )
  )
  list(
    data = table,
    figure = vapp_immune_diversity_plot(
      table,
      p$metric,
      if (nzchar(p$x_axis)) p$x_axis else "",
      if (nzchar(p$group)) p$group else "Group"
    )
  )
}

vapp_immune_view_sharing <- function(ds, x, p) {
  # a clonotype is V, J and CDR3 of one chain: with "All chains" the old page
  # took TRB, else the first chain the data set has
  if (identical(p$chain, "both")) {
    chains <- vapp_immune_chains_of(x)
    if (!length(chains)) {
      return(list(
        data = NULL,
        figure = vapp_immune_message("No chain can be read from these rows.")
      ))
    }
    p$chain <- if ("TRB" %in% chains) "TRB" else chains[[1L]]
  }
  unit <- if (identical(p$unit, "sample")) {
    x$sample
  } else {
    vapp_immune_row_values(x, ds$meta(p$unit))
  }
  counts <- vapp_immune_sharing(
    vapp_immune_clonotype(x, p$chain),
    unit,
    p$group_values
  )
  note <- if (is.null(p$group_values)) {
    "No group selected: showing Private / Shared only."
  } else if (identical(p$group, p$unit)) {
    "Group and sharing unit are the same column; within and across groups cannot be told apart."
  } else {
    ""
  }
  if (any(startsWith(p$chain, c("IGH", "IGK", "IGL")))) {
    note <- trimws(paste(
      note,
      "BCR: CDR3 not collapsed by somatic hypermutation; clones may be split."
    ))
  }
  list(
    data = counts,
    note = note,
    figure = vapp_immune_sharing_plot(counts, p$unit)
  )
}

vapp_immune_view_compare <- function(clone, x, p) {
  chosen <- intersect(p$compare_units, unique(p$unit_values))
  if (length(chosen) < 2L) {
    return(list(
      data = NULL,
      figure = vapp_immune_message("Select at least two groups to compare.")
    ))
  }
  top <- suppressWarnings(as.numeric(p$top_clones))
  tab <- vapp_immune_compare(
    clone,
    x$sample,
    p$unit_values,
    chosen,
    p$has,
    if (length(top) == 1L && !is.na(top)) top else 10,
    p$proportion
  )
  list(
    data = tab,
    figure = vapp_immune_compare_plot(
      vapp_immune_compare_prepare(tab, chosen, p$proportion)
    )
  )
}

vapp_immune_view_scatter <- function(clone, x, p) {
  if (nzchar(p$pair_by %||% "")) {
    panels <- vapp_immune_pair_panels(
      clone,
      x,
      p$sample_meta,
      p$pair_by,
      p$facet_by %||% "",
      p$has,
      p$dot_size
    )
    return(list(
      data = panels,
      figure = vapp_immune_scatter_facets(panels, p$graph)
    ))
  }
  u <- unique(p$unit_values[!is.na(p$unit_values)])
  a <- p$scatter_x
  b <- p$scatter_y
  if (!isTRUE(a %in% u) || !isTRUE(b %in% u)) {
    return(list(
      data = NULL,
      figure = vapp_immune_message("Select two groups.")
    ))
  }
  if (identical(a, b)) {
    return(list(
      data = NULL,
      figure = vapp_immune_message("Select two different groups.")
    ))
  }
  table <- vapp_immune_scatter(
    clone,
    x$sample,
    p$unit_values,
    a,
    b,
    p$has,
    p$dot_size
  )
  list(
    data = table,
    figure = vapp_immune_scatter_plot(table, a, b, p$graph)
  )
}

vapp_immune_view_sizes <- function(x, p) {
  clone <- vapp_immune_clone(x, "strict", p$chain)
  profiles <- vapp_immune_size_profiles(
    clone,
    x$sample,
    p$group_values,
    p$threshold
  )
  list(
    data = profiles,
    figure = vapp_immune_size_plot(profiles, p$method)
  )
}
