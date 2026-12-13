# The paired scatter of the immune repertoire page when it compares by a
# property of the samples (IMR-018, IMR-019): the samples have a table of their
# own (one row per sample, the columns that hold one value within every
# sample), "Pair by" names a column of it with two levels, and "Facet by" a
# column with more, so that each facet is one pair of samples. The old page drew
# the facets as a static ggplot; here they are the panels of one plotly figure.

# One row per sample with the columns of `columns` that hold a single value
# within every sample (a column that varies inside a sample says nothing about
# the sample). NULL when there are fewer than two samples or no such column.
vapp_immune_sample_meta <- function(ds, x, columns) {
  samples <- sort(unique(x$sample))
  if (length(samples) < 2L) {
    return(NULL)
  }
  first <- match(samples, x$sample)
  at <- match(x$sample, samples)
  values <- list()
  for (col in setdiff(columns, "sample")) {
    v <- vapp_immune_row_values(x, ds$meta(col))
    pair <- paste(at, match(v, unique(v)))
    distinct <- !duplicated(pair)
    if (all(tabulate(at[distinct], length(samples)) == 1L)) {
      values[[col]] <- v[first]
    }
  }
  if (!length(values)) {
    return(NULL)
  }
  data.frame(
    sample = samples,
    values,
    check.names = FALSE,
    stringsAsFactors = FALSE
  )
}

# What the two controls offer for a sample table: the columns with exactly two
# levels to pair by, the columns with two or more to facet by.
vapp_immune_pair_choices <- function(meta) {
  empty <- list(compare = character(), facet = character())
  if (is.null(meta) || nrow(meta) < 2L) {
    return(empty)
  }
  cols <- setdiff(names(meta), "sample")
  n_levels <- vapply(
    cols,
    function(col) length(unique(meta[[col]][!is.na(meta[[col]])])),
    1L
  )
  list(compare = cols[n_levels == 2L], facet = cols[n_levels >= 2L])
}

# The facet column that gives a pair in every one of its levels, else none.
vapp_immune_default_facet <- function(meta, compare, candidates) {
  if (is.null(meta) || !nzchar(compare) || !compare %in% names(meta)) {
    return("")
  }
  for (candidate in setdiff(candidates, compare)) {
    levels_ <- unique(meta[[candidate]][!is.na(meta[[candidate]])])
    ok <- vapply(
      levels_,
      function(level) {
        rows <- meta[!is.na(meta[[candidate]]) & meta[[candidate]] == level, ]
        length(unique(rows[[compare]][!is.na(rows[[compare]])])) >= 2L
      },
      NA
    )
    if (length(ok) && all(ok)) {
      return(candidate)
    }
  }
  ""
}

# The pairs to draw: for each level of `facet` (one pair, with no facet), the
# first sample of each of the two levels of `compare`, and the clones of the two.
# `title` names the pair. NULL when `compare` has not two levels.
vapp_immune_pair_panels <- function(
  clone,
  x,
  meta,
  compare,
  facet,
  has,
  dot_size
) {
  levels_ <- sort(unique(meta[[compare]][!is.na(meta[[compare]])]))
  if (length(levels_) != 2L) {
    return(NULL)
  }
  panel <- function(rows, title) {
    a <- rows$sample[!is.na(rows[[compare]]) & rows[[compare]] == levels_[[1L]]]
    b <- rows$sample[!is.na(rows[[compare]]) & rows[[compare]] == levels_[[2L]]]
    if (!length(a) || !length(b)) {
      return(NULL)
    }
    table <- vapp_immune_scatter(
      clone,
      x$sample,
      x$sample,
      a[[1L]],
      b[[1L]],
      has,
      dot_size
    )
    if (is.null(table)) {
      return(NULL)
    }
    list(title = title, table = table, x = a[[1L]], y = b[[1L]])
  }
  pair <- paste(levels_[[1L]], "vs", levels_[[2L]])
  if (!nzchar(facet) || !facet %in% names(meta)) {
    return(Filter(Negate(is.null), list(panel(meta, pair))))
  }
  facet_levels <- unique(meta[[facet]][!is.na(meta[[facet]])])
  Filter(
    Negate(is.null),
    lapply(facet_levels, function(level) {
      panel(
        meta[!is.na(meta[[facet]]) & meta[[facet]] == level, , drop = FALSE],
        paste0(level, ": ", pair)
      )
    })
  )
}

VAPP_IMMUNE_FACET_COLUMNS <- 4L

# The grid of the facets: at most four panels in a row.
vapp_immune_facet_grid <- function(n) {
  columns <- max(1L, min(VAPP_IMMUNE_FACET_COLUMNS, n))
  list(columns = columns, rows = ceiling(n / columns))
}

# The height of the figure in pixels: 420 for a row of panels, at least 450.
vapp_immune_facet_height <- function(n) {
  max(450L, as.integer(vapp_immune_facet_grid(n)$rows * 420L))
}

# The faceted paired scatter: one panel of `vapp_immune_scatter_plot` for every
# pair, each with its title, in one figure.
vapp_immune_scatter_facets <- function(panels, graph = "proportion") {
  if (!length(panels)) {
    return(vapp_immune_message(
      "No valid pairs found for the selected columns."
    ))
  }
  if (length(panels) == 1L) {
    p <- panels[[1L]]
    return(vapp_immune_scatter_plot(p$table, p$x, p$y, graph))
  }
  figures <- lapply(seq_along(panels), function(i) {
    p <- panels[[i]]
    plotly::layout(
      vapp_immune_scatter_plot(p$table, p$x, p$y, graph),
      showlegend = i == 1L,
      annotations = list(list(
        text = p$title,
        showarrow = FALSE,
        xref = "paper",
        yref = "paper",
        x = 0.5,
        y = 1,
        yanchor = "bottom",
        font = list(family = VAPP_IMMUNE_FONT, size = 12)
      ))
    )
  })
  grid <- vapp_immune_facet_grid(length(panels))
  fig <- plotly::subplot(
    figures,
    nrows = grid$rows,
    margin = c(0.04, 0.04, 0.1, 0.08),
    titleX = TRUE,
    titleY = TRUE
  )
  plotly::config(
    plotly::layout(
      fig,
      font = list(family = VAPP_IMMUNE_FONT),
      paper_bgcolor = "rgba(0,0,0,0)",
      plot_bgcolor = "rgba(0,0,0,0)"
    ),
    displaylogo = FALSE,
    modeBarButtonsToRemove = c("lasso2d", "select2d", "toggleSpikelines")
  )
}

# The list the groups are put in order in (IMR-006): one item for each group,
# which the page's script lets the reader drag (or move with Alt and the arrow
# keys); the order is kept as a JSON array in a hidden text, which R reads. The
# button puts the groups back in the order above it. Many groups scroll.
vapp_immune_order_list <- function(input_id, units) {
  if (length(units) < 2L) {
    return(NULL)
  }
  htmltools::tags$details(
    class = "cnx-order",
    htmltools::tags$summary("Order the groups by dragging"),
    htmltools::tags$ul(
      class = "cnx-order-list",
      `data-input` = input_id,
      lapply(units, function(u) {
        htmltools::tags$li(
          draggable = "true",
          tabindex = "0",
          `data-value` = u,
          u
        )
      })
    ),
    htmltools::tags$div(
      class = "cnx-order-actions",
      shiny::actionButton(
        sub("order_custom$", "order_reset", input_id),
        "Back to the order above"
      )
    ),
    htmltools::tags$div(
      hidden = NA,
      shiny::textInput(input_id, NULL, "")
    )
  )
}
