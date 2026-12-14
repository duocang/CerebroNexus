# The Compare figure (IMR-021): an alluvial drawn as plotly polygons, one
# stacked bar per unit with smooth ribbons joining a clone in adjacent units.
# ggalluvial's output does not survive conversion to plotly, so the geometry is
# made here from the compare table (`vapp_immune_compare()`).

VAPP_IMMUNE_BAR_HALF_WIDTH <- 0.16
VAPP_IMMUNE_RIBBON_STEPS <- 40L
VAPP_IMMUNE_LEGEND_CHARS <- 46L

# The table as geometry: the clones in one stacking order (largest total at the
# bottom, ties by name), a rectangle per (clone, unit), and a ribbon per clone
# present in two adjacent units. `units` are the compared units in the order
# the user picked them.
vapp_immune_compare_prepare <- function(tab, units, proportion = TRUE) {
  empty <- function(text) list(ok = FALSE, message = text)
  if (is.null(tab) || !nrow(tab)) {
    return(empty("No clones to compare for the current selection."))
  }
  value_col <- if (isTRUE(proportion)) "Proportion" else "Count"
  tab <- tab[!is.na(tab[[value_col]]) & tab[[value_col]] > 0, , drop = FALSE]
  if (!nrow(tab)) {
    return(empty("All selected clones have zero abundance."))
  }
  units <- units[units %in% unique(tab$Sample)]
  if (length(units) < 2L) {
    return(empty("Select at least two groups to compare."))
  }
  totals <- tapply(tab[[value_col]], tab$clones, sum)
  clones <- names(totals)[order(
    -as.numeric(totals),
    names(totals),
    method = "radix"
  )]
  rects <- lapply(seq_along(units), function(i) {
    sub <- tab[tab$Sample == units[[i]], , drop = FALSE]
    value <- sub[[value_col]][match(clones, sub$clones)]
    present <- !is.na(value)
    ymax <- cumsum(value[present])
    data.frame(
      clone = clones[present],
      index = i,
      ymin = ymax - value[present],
      ymax = ymax,
      value = value[present],
      stringsAsFactors = FALSE
    )
  })
  rects <- do.call(rbind, rects)
  ribbons <- lapply(clones, function(cl) {
    r <- rects[rects$clone == cl, , drop = FALSE]
    r <- r[order(r$index), , drop = FALSE]
    if (nrow(r) < 2L) {
      return(NULL)
    }
    from <- r[-nrow(r), , drop = FALSE]
    to <- r[-1L, , drop = FALSE]
    adjacent <- to$index == from$index + 1L
    if (!any(adjacent)) {
      return(NULL)
    }
    data.frame(
      clone = cl,
      from = from$index[adjacent],
      to = to$index[adjacent],
      from_ymin = from$ymin[adjacent],
      from_ymax = from$ymax[adjacent],
      to_ymin = to$ymin[adjacent],
      to_ymax = to$ymax[adjacent],
      stringsAsFactors = FALSE
    )
  })
  ribbons <- do.call(rbind, Filter(Negate(is.null), ribbons))
  list(
    ok = TRUE,
    message = "",
    units = units,
    proportion = isTRUE(proportion),
    clones = clones,
    totals = as.numeric(totals[clones]),
    rects = rects,
    ribbons = ribbons
  )
}

vapp_immune_smoothstep <- function(from, to, t) {
  from + (to - from) * (3 * t^2 - 2 * t^3)
}

# NA-separated closed polygons as one path.
vapp_immune_path <- function(polygons) {
  if (!length(polygons)) {
    return(list(x = numeric(), y = numeric()))
  }
  glue <- function(axis) {
    unlist(lapply(seq_along(polygons), function(i) {
      c(if (i > 1L) NA_real_, polygons[[i]][[axis]])
    }))
  }
  list(x = glue("x"), y = glue("y"))
}

vapp_immune_legend_label <- function(clone, total, proportion) {
  name <- ifelse(
    nchar(clone) > VAPP_IMMUNE_LEGEND_CHARS,
    paste0(substr(clone, 1L, VAPP_IMMUNE_LEGEND_CHARS - 1L), "\u2026"),
    clone
  )
  shown <- if (proportion) {
    formatC(total, format = "g", digits = 3)
  } else {
    formatC(total, format = "d", big.mark = ",")
  }
  paste0(name, " (", trimws(shown), ")")
}

vapp_immune_compare_plot <- function(prep) {
  if (!isTRUE(prep$ok)) {
    return(vapp_immune_message(prep$message))
  }
  half <- VAPP_IMMUNE_BAR_HALF_WIDTH
  colors <- stats::setNames(
    grDevices::hcl.colors(length(prep$clones), "Dark 3"),
    prep$clones
  )
  t <- seq(0, 1, length.out = VAPP_IMMUNE_RIBBON_STEPS)
  fig <- plotly::plot_ly()
  for (k in seq_along(prep$clones)) {
    cl <- prep$clones[[k]]
    rb <- prep$ribbons[prep$ribbons$clone == cl, , drop = FALSE]
    if (NROW(rb)) {
      path <- vapp_immune_path(lapply(seq_len(nrow(rb)), function(i) {
        x <- rb$from[[i]] + half + (rb$to[[i]] - rb$from[[i]] - 2 * half) * t
        lower <- vapp_immune_smoothstep(rb$from_ymin[[i]], rb$to_ymin[[i]], t)
        upper <- vapp_immune_smoothstep(rb$from_ymax[[i]], rb$to_ymax[[i]], t)
        list(x = c(x, rev(x), x[[1L]]), y = c(lower, rev(upper), lower[[1L]]))
      }))
      fig <- plotly::add_trace(
        fig,
        x = path$x,
        y = path$y,
        type = "scatter",
        mode = "lines",
        fill = "toself",
        fillcolor = colors[[cl]],
        line = list(color = colors[[cl]], width = 0),
        legendgroup = cl,
        showlegend = FALSE,
        hoverinfo = "skip",
        opacity = 0.55
      )
    }
    r <- prep$rects[prep$rects$clone == cl, , drop = FALSE]
    path <- vapp_immune_path(lapply(seq_len(nrow(r)), function(i) {
      xl <- r$index[[i]] - half
      xr <- r$index[[i]] + half
      list(
        x = c(xl, xr, xr, xl, xl),
        y = c(r$ymin[[i]], r$ymin[[i]], r$ymax[[i]], r$ymax[[i]], r$ymin[[i]])
      )
    }))
    fig <- plotly::add_trace(
      fig,
      x = path$x,
      y = path$y,
      type = "scatter",
      mode = "lines",
      fill = "toself",
      fillcolor = colors[[cl]],
      line = list(color = "#333333", width = 1),
      name = vapp_immune_legend_label(cl, prep$totals[[k]], prep$proportion),
      legendgroup = cl,
      hoverinfo = "skip"
    )
    # one hover point at the middle of each rectangle: a filled polygon would
    # repeat its text at every vertex
    fig <- plotly::add_trace(
      fig,
      x = r$index,
      y = (r$ymin + r$ymax) / 2,
      type = "scatter",
      mode = "markers",
      marker = list(size = 14, color = colors[[cl]], opacity = 0),
      legendgroup = cl,
      showlegend = FALSE,
      hoverinfo = "text",
      text = sprintf(
        "%s<br>Group: %s<br>%s: %s",
        cl,
        prep$units[r$index],
        if (prep$proportion) "Proportion" else "Count",
        if (prep$proportion) {
          formatC(r$value, format = "g", digits = 3)
        } else {
          formatC(r$value, format = "d", big.mark = ",")
        }
      )
    )
  }
  vapp_immune_finish(
    fig,
    "",
    if (prep$proportion) {
      "Proportion of repertoire (block height)"
    } else {
      "Clone count (block height)"
    },
    xaxis = list(
      title = "",
      tickmode = "array",
      tickvals = seq_along(prep$units),
      ticktext = prep$units,
      zeroline = FALSE,
      showgrid = FALSE
    ),
    yaxis = list(
      title = if (prep$proportion) {
        "Proportion of repertoire (block height)"
      } else {
        "Clone count (block height)"
      },
      rangemode = "tozero",
      zeroline = FALSE
    ),
    hovermode = "closest",
    showlegend = TRUE
  )
}
