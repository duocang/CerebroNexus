# The figures of the immune repertoire page (ST-07 to ST-09), as plotly
# objects made from the numbers `vapp_immune_compute.R` and
# `vapp_immune_stats.R` return. Spec 7.3 keeps plotly for this page and the
# Extra material page. No Shiny here; nothing is drawn until a session asks.

VAPP_IMMUNE_FONT <- "Arial, Helvetica, sans-serif"
# The old page's palettes: "Harmonic" (hcl.colors) for groups, Set2 for the
# lines of Abundance, the Viewer's own colours for the isotypes.
VAPP_IMMUNE_SET2 <- c(
  "#66C2A5",
  "#FC8D62",
  "#8DA0CB",
  "#E78AC3",
  "#A6D854",
  "#FFD92F",
  "#E5C494",
  "#B3B3B3"
)

# n colors that stay apart.
vapp_immune_colors <- function(n) {
  grDevices::hcl.colors(max(n, 1L), "Harmonic")
}

# Set2 as the old Abundance lines had it: the first max(n, 3) colours of it,
# stretched over the units when there are more than it has.
vapp_immune_set2 <- function(n) {
  palette <- VAPP_IMMUNE_SET2[seq_len(min(
    max(n, 3L),
    length(VAPP_IMMUNE_SET2)
  ))]
  if (n <= length(palette)) {
    palette[seq_len(n)]
  } else {
    grDevices::colorRampPalette(palette)(n)
  }
}

# The look every figure shares: a transparent background, sans-serif text, the
# toolbar without the plotly logo.
vapp_immune_finish <- function(
  fig,
  x_title = "",
  y_title = "",
  xaxis = list(),
  yaxis = list(),
  ...
) {
  fig <- plotly::layout(
    fig,
    xaxis = utils::modifyList(list(title = x_title, zeroline = FALSE), xaxis),
    yaxis = utils::modifyList(list(title = y_title, zeroline = FALSE), yaxis),
    font = list(family = VAPP_IMMUNE_FONT),
    paper_bgcolor = "rgba(0,0,0,0)",
    plot_bgcolor = "rgba(0,0,0,0)",
    hoverlabel = list(font = list(family = VAPP_IMMUNE_FONT)),
    ...
  )
  plotly::config(
    fig,
    displaylogo = FALSE,
    modeBarButtonsToRemove = c("lasso2d", "select2d", "toggleSpikelines")
  )
}

# A figure that says why there is none.
vapp_immune_message <- function(text) {
  fig <- plotly::plot_ly(type = "scatter", mode = "markers")
  fig <- plotly::layout(
    fig,
    xaxis = list(visible = FALSE),
    yaxis = list(visible = FALSE),
    annotations = list(list(
      text = text,
      showarrow = FALSE,
      xref = "paper",
      yref = "paper",
      x = 0.5,
      y = 0.5,
      font = list(family = VAPP_IMMUNE_FONT, size = 14, color = "#4b5563")
    ))
  )
  plotly::config(fig, displayModeBar = FALSE)
}

# Abundance: a line per unit over a log abundance axis; with `scale` the
# filled, scaled densities.
vapp_immune_abundance_plot <- function(
  counts,
  scale = FALSE,
  order_by = NULL,
  legend = "Samples"
) {
  if (!nrow(counts)) {
    return(vapp_immune_message(
      "No clonotypes are available for this selection."
    ))
  }
  units <- vapp_immune_order_units(counts$unit, order_by)
  colors <- vapp_immune_set2(length(units))
  curves <- if (scale) vapp_immune_density(counts, units)
  fig <- plotly::plot_ly()
  for (k in seq_along(units)) {
    if (scale) {
      x <- curves[[k]]$x
      y <- curves[[k]]$y
    } else {
      rows <- which(counts$unit == units[[k]])
      rows <- rows[order(counts$abundance[rows])]
      x <- counts$abundance[rows]
      y <- counts$n_clones[rows]
    }
    fig <- plotly::add_trace(
      fig,
      type = "scatter",
      mode = if (scale) "lines" else "lines+markers",
      marker = if (scale) NULL else list(size = 5, color = colors[[k]]),
      x = x,
      y = y,
      name = units[[k]],
      line = list(
        color = if (scale) "#000000" else colors[[k]],
        width = if (scale) 0.5 else 2
      ),
      fill = if (scale) "tozeroy" else "none",
      fillcolor = if (scale) paste0(colors[[k]], "80") else NULL,
      hovertemplate = paste0(
        "%{fullData.name}<br>Abundance: %{x}<br>",
        if (scale) "Scaled density" else "Clones",
        ": %{y}<extra></extra>"
      )
    )
  }
  vapp_immune_finish(
    fig,
    "Abundance",
    if (scale) "Density of clones" else "Number of clones",
    xaxis = list(type = "log", title = "Abundance", zeroline = FALSE),
    legend = list(title = list(text = legend))
  )
}

# Stacked bars of shares: one bar per unit, `values` has the series in rows and
# the units in columns. `counts` makes the hover show the cells as well.
vapp_immune_stack_plot <- function(
  values,
  units,
  series,
  colors,
  x_title,
  y_title,
  legend_title,
  counts = FALSE
) {
  totals <- colSums(values)
  share <- sweep(values, 2L, ifelse(totals > 0, totals, 1), "/")
  fig <- plotly::plot_ly()
  for (i in seq_along(series)) {
    fig <- plotly::add_trace(
      fig,
      type = "bar",
      x = units,
      y = share[i, ],
      name = series[[i]],
      marker = list(
        color = colors[[i]],
        line = list(color = "#ffffff", width = 0.5)
      ),
      hovertext = if (counts) {
        sprintf(
          "%s<br>%s<br>%s of %s",
          units,
          series[[i]],
          format(values[i, ], big.mark = ","),
          format(totals, big.mark = ",")
        )
      } else {
        sprintf("%s<br>%s<br>%s", units, series[[i]], signif(share[i, ], 3))
      },
      hoverinfo = "text"
    )
  }
  vapp_immune_finish(
    fig,
    x_title,
    y_title,
    barmode = "stack",
    xaxis = list(
      title = x_title,
      type = "category",
      categoryorder = "array",
      categoryarray = units
    ),
    yaxis = list(title = y_title, tickformat = ".0%", range = c(0, 1)),
    legend = list(title = list(text = legend_title))
  )
}

# Homeostasis: the share of each unit's clonal cells in clones of each size
# class.
vapp_immune_homeostasis_plot <- function(matrix, order_by = NULL) {
  if (!nrow(matrix)) {
    return(vapp_immune_message(
      "No clonotypes are available for this selection."
    ))
  }
  units <- vapp_immune_order_units(rownames(matrix), order_by)
  vapp_immune_stack_plot(
    t(matrix[units, , drop = FALSE]),
    units,
    colnames(matrix),
    grDevices::hcl.colors(ncol(matrix), "Harmonic"),
    "Samples",
    "Relative Abundance",
    "Clonal Group"
  )
}

# Isotype: the share of each heavy-chain isotype per unit.
vapp_immune_isotype_plot <- function(iso, unit_label) {
  if (is.null(iso)) {
    return(vapp_immune_message(
      "No BCR isotype data available. Requires BCR data with CTgene column."
    ))
  }
  units <- unique(iso$unit)
  series <- c(VAPP_IMMUNE_ISOTYPES, "NA")
  values <- matrix(0, length(series), length(units))
  values[cbind(match(iso$isotype, series), match(iso$unit, units))] <- iso$n
  # every isotype has its series and colour, also when no cell has it
  colors <- c(ENG_PALETTE_CEREBRO[seq_along(VAPP_IMMUNE_ISOTYPES)], "#CCCCCC")
  keep <- c(
    rep(TRUE, length(VAPP_IMMUNE_ISOTYPES)),
    sum(values[nrow(values), ]) > 0
  )
  vapp_immune_stack_plot(
    values[keep, , drop = FALSE],
    units,
    series[keep],
    colors[keep],
    unit_label,
    "Proportion",
    "Isotype",
    counts = TRUE
  )
}

# Diversity: a box per x level (quartiles and 1.5 IQR whiskers) and the
# bootstrap values as points, jittered by a fixed sequence, so the same input
# draws the same points.
vapp_immune_diversity_plot <- function(table, metric, x_label, group_label) {
  if (!nrow(table)) {
    return(vapp_immune_message(
      "No diversity can be computed for this selection."
    ))
  }
  levels <- unique(table$x.axis)
  position <- match(table$x.axis, levels)
  value <- table$value
  boxes <- lapply(seq_along(levels), function(i) {
    v <- value[position == i & !is.na(value)]
    if (!length(v)) {
      return(NULL)
    }
    q <- stats::quantile(v, c(0.25, 0.5, 0.75), names = FALSE)
    reach <- 1.5 * (q[[3L]] - q[[1L]])
    c(
      x = i,
      q1 = q[[1L]],
      median = q[[2L]],
      q3 = q[[3L]],
      lower = min(v[v >= q[[1L]] - reach]),
      upper = max(v[v <= q[[3L]] + reach])
    )
  })
  boxes <- do.call(rbind, Filter(Negate(is.null), boxes))
  fig <- plotly::plot_ly()
  fig <- plotly::add_trace(
    fig,
    type = "box",
    x = boxes[, "x"],
    q1 = boxes[, "q1"],
    median = boxes[, "median"],
    q3 = boxes[, "q3"],
    lowerfence = boxes[, "lower"],
    upperfence = boxes[, "upper"],
    width = 0.75,
    boxpoints = FALSE,
    fillcolor = "rgba(255,255,255,0)",
    line = list(color = "#666666"),
    hoverinfo = "y",
    showlegend = FALSE
  )
  groups <- unique(table$group)
  colors <- vapp_immune_colors(length(groups))
  jitter <- ((seq_along(value) * 0.6180339887) %% 1 - 0.5) * 0.36
  for (k in seq_along(groups)) {
    at <- which(table$group == groups[[k]] & !is.na(value))
    fig <- plotly::add_trace(
      fig,
      type = "scatter",
      mode = "markers",
      x = position[at] + jitter[at],
      y = value[at],
      name = groups[[k]],
      marker = list(
        color = colors[[k]],
        size = 8,
        line = list(color = "#000000", width = 0.5)
      ),
      text = sprintf(
        "<b>%s</b><br>%s<br>%s: %s",
        groups[[k]],
        levels[position[at]],
        metric,
        formatC(value[at], format = "g", digits = 4)
      ),
      hoverinfo = "text"
    )
  }
  fig <- vapp_immune_finish(
    fig,
    x_label,
    metric,
    xaxis = list(
      title = x_label,
      tickvals = seq_along(levels),
      ticktext = levels,
      range = c(0.4, length(levels) + 0.6),
      zeroline = FALSE
    ),
    legend = list(title = list(text = group_label))
  )
  # plotly R lays a box that has x and no y down (orientation "h", whatever
  # was asked for), so the boxes are stood up after the figure is built
  fig <- plotly::plotly_build(fig)
  fig$x$data[[1L]]$orientation <- "v"
  fig
}

# Sharing: the number of clonotypes in each class, as bars with counts.
vapp_immune_sharing_labels <- function(unit_label) {
  noun <- trimws(gsub("[._]+", " ", unit_label))
  c(
    "Private" = paste0("Private (1 ", noun, ")"),
    "Public (within-group)" = "Shared within group",
    "Public (cross-group)" = "Shared across groups",
    "Public" = paste0("Shared (\u2265 2 ", noun, "s)")
  )
}

vapp_immune_sharing_plot <- function(counts, unit_label, note = NULL) {
  if (is.null(counts)) {
    return(vapp_immune_message(
      "No clonotypes are available for this selection."
    ))
  }
  labels <- vapp_immune_sharing_labels(unit_label)[counts$class]
  pct <- counts$n / max(sum(counts$n), 1) * 100
  fig <- plotly::plot_ly(
    x = unname(labels),
    y = counts$n,
    type = "bar",
    marker = list(color = vapp_immune_colors(nrow(counts))),
    text = sprintf("%d (%.1f%%)", counts$n, pct),
    textposition = "outside",
    hovertext = sprintf("%s<br>%d clonotypes (%.1f%%)", labels, counts$n, pct),
    hoverinfo = "text",
    cliponaxis = FALSE
  )
  vapp_immune_finish(
    fig,
    "",
    "Number of clonotypes",
    xaxis = list(
      type = "category",
      categoryorder = "array",
      categoryarray = unname(labels)
    ),
    yaxis = list(
      title = "Number of clonotypes",
      range = c(0, max(counts$n, 1) * 1.2)
    ),
    showlegend = FALSE,
    annotations = if (!is.null(note)) {
      list(list(
        text = note,
        showarrow = FALSE,
        xref = "paper",
        yref = "paper",
        x = 0,
        y = 1.12,
        xanchor = "left",
        font = list(size = 11, color = "#4b5563")
      ))
    }
  )
}

# Paired scatter: one point per clone (several clones on one spot are one
# point and the hover says how many), square-root axes for proportions and a
# dashed diagonal.
vapp_immune_scatter_plot <- function(table, x, y, graph = "proportion") {
  if (is.null(table) || !nrow(table)) {
    return(vapp_immune_message(
      "No clones to compare for the current selection."
    ))
  }
  proportion <- !identical(graph, "count")
  x_value <- if (proportion) table$x_fraction else table$x_n
  y_value <- if (proportion) table$y_fraction else table$y_n
  key <- paste(table$x_n, table$y_n, table$size)
  first <- !duplicated(key)
  points <- data.frame(
    x = x_value[first],
    y = y_value[first],
    x_n = table$x_n[first],
    y_n = table$y_n[first],
    class = table$class[first],
    size = table$size[first],
    clones = tabulate(match(key, key[first])),
    stringsAsFactors = FALSE
  )
  classes <- sort(unique(points$class))
  colors <- vapp_immune_colors(length(classes))
  axis_max <- max(points$x, points$y)
  scale <- if (proportion) sqrt else identity
  ticks <- pretty(c(0, axis_max))
  ticks <- ticks[ticks <= axis_max * 1.05]
  span <- range(points$size)
  diameter <- if (diff(span) > 0) {
    6 + 14 * sqrt((points$size - span[[1L]]) / diff(span))
  } else {
    rep(10, nrow(points))
  }
  fmt <- function(v) {
    if (proportion) formatC(v, format = "g", digits = 3) else format(v)
  }
  fig <- plotly::plot_ly()
  for (k in seq_along(classes)) {
    at <- which(points$class == classes[[k]])
    fig <- plotly::add_trace(
      fig,
      type = "scatter",
      mode = "markers",
      x = scale(points$x[at]),
      y = scale(points$y[at]),
      name = classes[[k]],
      marker = list(
        color = colors[[k]],
        size = diameter[at],
        line = list(color = "#000000", width = 0.5)
      ),
      text = sprintf(
        "<b>%s</b><br>%s: %s<br>%s: %s<br>Total n: %s<br>Clones: %d",
        classes[[k]],
        x,
        fmt(points$x[at]),
        y,
        fmt(points$y[at]),
        points$size[at],
        points$clones[at]
      ),
      hoverinfo = "text"
    )
  }
  axis <- function(title) {
    list(
      title = title,
      range = scale(c(0, axis_max * 1.05)),
      tickvals = scale(ticks),
      ticktext = fmt(ticks),
      zeroline = FALSE
    )
  }
  vapp_immune_finish(
    fig,
    x,
    y,
    xaxis = axis(x),
    yaxis = axis(y),
    legend = list(title = list(text = "Clone class")),
    shapes = if (proportion) {
      list(list(
        type = "line",
        x0 = 0,
        y0 = 0,
        x1 = scale(axis_max * 1.05),
        y1 = scale(axis_max * 1.05),
        line = list(color = "#9ca3af", dash = "dash", width = 1)
      ))
    }
  )
}

# Size distribution: the units clustered by their clone-size profiles, drawn
# as a horizontal dendrogram; a single unit is its clone-size histogram.
VAPP_IMMUNE_LINKAGES <- c(
  "ward.D2",
  "ward.D",
  "single",
  "complete",
  "average",
  "mcquitty",
  "median",
  "centroid"
)

vapp_immune_size_plot <- function(profiles, method = "ward.D2") {
  if (is.null(profiles)) {
    return(vapp_immune_message(
      "No clonotypes are available for this selection."
    ))
  }
  profile <- profiles$profile
  if (nrow(profile) == 1L) {
    fig <- plotly::plot_ly(
      x = 2^(seq_len(ncol(profile)) - 1L),
      y = as.numeric(profile[1L, ]),
      type = "bar",
      marker = list(color = vapp_immune_colors(1L)),
      hoverinfo = "x+y"
    )
    return(vapp_immune_finish(
      fig,
      "Clone size (log scale)",
      "Proportion of clonotypes",
      xaxis = list(
        type = "log",
        title = "Clone size (log scale)",
        zeroline = FALSE
      ),
      title = list(text = rownames(profile)[[1L]], font = list(size = 13))
    ))
  }
  if (!method %in% VAPP_IMMUNE_LINKAGES) {
    method <- "ward.D2"
  }
  if (!requireNamespace("ggdendro", quietly = TRUE)) {
    return(vapp_immune_message(
      "Install the ggdendro package to cluster clone-size profiles."
    ))
  }
  tree <- stats::hclust(stats::dist(profile), method = method)
  dendro <- ggdendro::dendro_data(tree, type = "rectangle")
  seg <- ggdendro::segment(dendro)
  lab <- ggdendro::label(dendro)
  # one trace for all segments: NA ends each line
  gap <- rep(NA_real_, nrow(seg))
  fig <- plotly::plot_ly()
  fig <- plotly::add_trace(
    fig,
    type = "scatter",
    mode = "lines",
    x = as.vector(rbind(seg$y, seg$yend, gap)),
    y = as.vector(rbind(seg$x, seg$xend, gap)),
    line = list(color = "#1f2937", width = 1),
    hoverinfo = "skip",
    showlegend = FALSE
  )
  fig <- plotly::add_trace(
    fig,
    type = "scatter",
    mode = "text",
    x = rep(0, nrow(lab)),
    y = lab$x,
    text = as.character(lab$label),
    textposition = "middle right",
    hoverinfo = "skip",
    showlegend = FALSE
  )
  vapp_immune_finish(
    fig,
    "",
    "",
    xaxis = list(
      autorange = "reversed",
      showticklabels = FALSE,
      zeroline = FALSE,
      showgrid = FALSE
    ),
    yaxis = list(showticklabels = FALSE, zeroline = FALSE, showgrid = FALSE),
    annotations = list(list(
      text = sprintf(
        "Exact empirical clone-size profiles; minimum clone size = %d.",
        profiles$threshold
      ),
      showarrow = FALSE,
      xref = "paper",
      yref = "paper",
      x = 0,
      y = 1.08,
      xanchor = "left",
      font = list(size = 11, color = "#4b5563")
    ))
  )
}
