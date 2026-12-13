# The result tables as DT widgets (TBL-001 to TBL-011): paging, a filter row, a
# column menu, column order by dragging, number formats and highlighting. What
# decides how a column is formatted is in `vapp_result_compute.R`.

VAPP_RESULT_PAGE_LENGTHS <- c(20, 50, 100)

# 101 steps from white to the accent colour of the Viewer.
vapp_result_ramp <- function(n = 102L) {
  grDevices::colorRampPalette(c("#ffffff", "#e69f00"))(n)
}

# A background colour for each value, by steps over the column's own range.
vapp_result_style_steps <- function(range, colors) {
  cuts <- seq(range[[1L]], range[[2L]], length.out = length(colors) - 1L)
  quoted <- paste0("\"", colors, "\"")
  # 15 significant digits: every cut point stays its own
  DT::JS(paste0(
    "isNaN(parseFloat(value)) ? '' : ",
    paste0(
      "value <= ",
      sprintf("%.15g", cuts),
      " ? ",
      quoted[-length(quoted)],
      " : ",
      collapse = ""
    ),
    quoted[[length(quoted)]]
  ))
}

# The table of a page with nothing in it: the header and a line saying so.
vapp_result_empty_table <- function(table) {
  DT::datatable(
    table[0, , drop = FALSE],
    rownames = FALSE,
    selection = "none",
    class = "stripe compact",
    options = list(
      dom = "t",
      ordering = FALSE,
      language = list(emptyTable = "No rows to show.")
    )
  )
}

# The widget for `table`. `hide` names columns that start hidden, `colors` is
# the colour of each level of the first column (a named vector, or empty);
# `filter = FALSE` leaves out the row of filters under the header (TBL-004: a
# very large table has none).
vapp_result_datatable <- function(
  table,
  format = TRUE,
  highlight = TRUE,
  hide = character(),
  colors = character(),
  filter = TRUE
) {
  table <- as.data.frame(table, stringsAsFactors = FALSE)
  if (!nrow(table)) {
    return(vapp_result_empty_table(table))
  }
  table <- vapp_result_finite(table)
  original <- table
  kinds <- vapp_result_kinds(table)
  if (format) {
    table <- vapp_result_scale_percent(table, kinds$percent)
  }
  hidden <- unique(c(
    match(hide, names(table)),
    vapp_result_long_columns(table)
  ))
  hidden <- hidden[!is.na(hidden)] - 1L
  widget <- DT::datatable(
    table,
    class = "stripe compact",
    extensions = c("Buttons", "ColReorder"),
    filter = if (filter) list(position = "top", clear = TRUE) else "none",
    rownames = FALSE,
    selection = "none",
    options = list(
      dom = "Bfrtlip",
      buttons = list("colvis"),
      columnDefs = c(
        list(list(targets = "_all", className = "dt-middle")),
        if (length(hidden)) list(list(targets = hidden, visible = FALSE))
      ),
      colReorder = list(realtime = FALSE),
      lengthMenu = VAPP_RESULT_PAGE_LENGTHS,
      pageLength = VAPP_RESULT_PAGE_LENGTHS[[1L]],
      scrollX = TRUE
    )
  )
  align <- function(widget, columns, side) {
    if (!length(columns)) {
      return(widget)
    }
    DT::formatStyle(
      widget,
      columns = columns,
      textAlign = side,
      "white-space" = "nowrap"
    )
  }
  widget <- align(widget, kinds$character, "left")
  widget <- align(widget, c(kinds$factor, kinds$logical), "center")
  widget <- align(widget, c(kinds$numeric, kinds$p_value), "right")
  if (format) {
    if (length(kinds$integer)) {
      widget <- DT::formatRound(
        widget,
        kinds$integer,
        digits = 0,
        interval = 3,
        mark = ","
      )
    }
    if (length(kinds$p_value)) {
      widget <- DT::formatSignif(widget, kinds$p_value, digits = 3)
    }
    if (length(kinds$log_fc)) {
      widget <- DT::formatRound(widget, kinds$log_fc, digits = 3)
    }
    if (length(kinds$percent)) {
      widget <- DT::formatPercentage(widget, kinds$percent, digits = 2)
    }
    if (length(kinds$plain)) {
      widget <- DT::formatSignif(widget, kinds$plain, digits = 3)
    }
  }
  if (highlight) {
    widget <- vapp_result_highlight(widget, original, kinds, colors)
  }
  widget
}

# The colours of TBL-008: a ramp over each number column's own range, bars for
# p-values (1 to 0) and percentages (0 to 1), a colour for each logical, and
# the levels of the first column in their own colours.
vapp_result_highlight <- function(widget, original, kinds, colors) {
  ramp <- vapp_result_ramp()
  steps <- function(widget, columns) {
    for (i in columns) {
      x <- original[[i]]
      x <- x[is.finite(x)]
      if (length(x) >= 2L && min(x) != max(x)) {
        widget <- DT::formatStyle(
          widget,
          columns = i,
          backgroundColor = vapp_result_style_steps(range(x), ramp)
        )
      }
    }
    widget
  }
  bars <- function(widget, columns, range) {
    if (!length(columns)) {
      return(widget)
    }
    DT::formatStyle(
      widget,
      columns = columns,
      background = DT::styleColorBar(range, "#56b4e9"),
      backgroundSize = "98% 88%",
      backgroundRepeat = "no-repeat",
      backgroundPosition = "center"
    )
  }
  widget <- steps(widget, kinds$integer)
  widget <- bars(widget, kinds$p_value, c(1, 0))
  widget <- steps(widget, kinds$log_fc)
  widget <- bars(widget, kinds$percent, c(0, 1))
  widget <- steps(widget, kinds$plain)
  if (length(kinds$logical)) {
    widget <- DT::formatStyle(
      widget,
      kinds$logical,
      color = DT::styleEqual(c(TRUE, FALSE), c("#009e73", "#d55e00")),
      fontWeight = DT::styleEqual(c(TRUE, FALSE), c("bold", "normal"))
    )
  }
  first <- as.character(original[[1L]])
  if (length(colors) && all(unique(first) %in% names(colors))) {
    widget <- DT::formatStyle(
      widget,
      1L,
      backgroundColor = DT::styleEqual(names(colors), unname(colors)),
      fontWeight = "bold"
    )
  }
  widget
}
