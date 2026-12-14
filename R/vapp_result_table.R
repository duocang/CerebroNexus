# The result tables as DT widgets (TBL-001 to TBL-011): paging, a filter row, a
# column menu, column order by dragging, number formats and highlighting. What
# decides how a column is formatted is in `vapp_result_compute.R`.

VAPP_RESULT_PAGE_LENGTHS <- c(20, 50, 100)

# The colours of the highlighted tables, those of the old Viewer's chart theme
# (`cerebro_plotly_theme()`): the ramp ends in the accent, bars are the signal
# blue, a logical is a muted green or a muted brick.
VAPP_RESULT_ACCENT <- "#f97316"
VAPP_RESULT_SIGNAL <- "#2f6fd6"
VAPP_RESULT_UP <- "#4c9a6b"
VAPP_RESULT_DOWN <- "#c05b5b"

# 101 steps from white to the accent colour of the Viewer.
vapp_result_ramp <- function(n = 102L) {
  grDevices::colorRampPalette(c("white", VAPP_RESULT_ACCENT))(n)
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

# The class of the old tables: striped, bordered and condensed (Bootstrap's
# names; the Viewer's stylesheet draws them, the page has no Bootstrap).
VAPP_RESULT_TABLE_CLASS <- "stripe table-bordered table-condensed"

# The table of a page with nothing in it: the header only, as the old page had.
vapp_result_empty_table <- function(table) {
  DT::datatable(
    table[0, , drop = FALSE],
    rownames = FALSE,
    selection = "none",
    class = VAPP_RESULT_TABLE_CLASS,
    filter = "none",
    options = list(
      dom = "Brtip",
      lengthMenu = VAPP_RESULT_PAGE_LENGTHS,
      pageLength = VAPP_RESULT_PAGE_LENGTHS[[1L]],
      scrollX = TRUE
    )
  )
}

# The "Download" button of the table's toolbar, which opens "CSV" and "Excel".
# The files are written by R (the table is paged on the server, so the
# browser holds one page only): each entry presses the link of that download
# (`ids`, the ids of the two links), which writes the rows the table shows
# after its filters.
vapp_result_download_buttons <- function(ids) {
  press <- function(id) {
    DT::JS(sprintf(
      "function(e, dt, node, config) { var a = document.getElementById(%s); if (a) { a.click(); } }",
      jsonlite::toJSON(id, auto_unbox = TRUE)
    ))
  }
  list(
    "colvis",
    list(
      extend = "collection",
      text = "Download",
      buttons = list(
        # `extend` names the button the entry is made from (DT wants one);
        # `action` replaces what that button would do
        list(extend = "csv", text = "CSV", action = press(ids[["csv"]])),
        list(extend = "excel", text = "Excel", action = press(ids[["xlsx"]]))
      )
    )
  )
}

# Puts the name of each column into the label of its filter, so that a screen
# reader can say what the field filters.
VAPP_RESULT_FILTER_LABELS <- paste(
  "function() {",
  "  var api = this.api();",
  "  var table = $(api.table().container());",
  "  var headers = api.columns().header().toArray();",
  "  setTimeout(function() {",
  "    table.find('thead tr:last-child, tfoot tr:first-child').each(function() {",
  "      $(this).children('td').each(function(index) {",
  "        var label = 'Filter ' + $(headers[index]).text().trim();",
  "        $(this).find('input, select').attr('aria-label', label);",
  "      });",
  "    });",
  "  }, 0);",
  "}",
  sep = "\n"
)

# The widget for `table`. `hide` names columns that start hidden, `colors` is
# the colour of each level of the first column (a named vector, or empty);
# `filter = FALSE` leaves out the row of filters under the header (TBL-004: a
# very large table has none); `hide_long = FALSE` keeps a column with long text
# in view; `downloads` are the ids of the links the "Download" button presses
# (`c(csv =, xlsx =)`), none for a table without that button.
vapp_result_datatable <- function(
  table,
  format = TRUE,
  highlight = TRUE,
  hide = character(),
  colors = character(),
  filter = TRUE,
  hide_long = TRUE,
  downloads = NULL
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
    if (hide_long) vapp_result_long_columns(table)
  ))
  hidden <- hidden[!is.na(hidden)] - 1L
  widget <- DT::datatable(
    table,
    class = VAPP_RESULT_TABLE_CLASS,
    extensions = c("Buttons", "ColReorder"),
    filter = if (filter) list(position = "top", clear = TRUE) else "none",
    rownames = FALSE,
    selection = "none",
    options = list(
      dom = "Bfrtlip",
      buttons = if (is.null(downloads)) {
        list("colvis")
      } else {
        vapp_result_download_buttons(downloads)
      },
      columnDefs = c(
        list(list(targets = "_all", className = "dt-middle")),
        if (length(hidden)) list(list(targets = hidden, visible = FALSE))
      ),
      colReorder = list(realtime = FALSE),
      lengthMenu = VAPP_RESULT_PAGE_LENGTHS,
      pageLength = VAPP_RESULT_PAGE_LENGTHS[[1L]],
      scrollX = TRUE,
      initComplete = DT::JS(VAPP_RESULT_FILTER_LABELS)
    )
  )
  # barcodes in a monospace face
  barcode <- match("cell_barcode", names(table))
  if (!is.na(barcode)) {
    widget <- DT::formatStyle(
      widget,
      columns = barcode,
      target = "cell",
      fontFamily = "courier"
    )
  }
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

# Pick the more legible ink on a fixed group colour in either theme.
vapp_result_ink <- function(colors) {
  rgb <- grDevices::col2rgb(colors) / 255
  linear <- ifelse(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055)^2.4)
  luminance <- colSums(linear * c(0.2126, 0.7152, 0.0722))
  unname(ifelse((luminance + 0.05)^2 > 0.0525, "#000000", "#FFFFFF"))
}

# The colours of TBL-008: a ramp over each number column's own range, bars for
# p-values (1 to 0) and percentages (0 to 1), a colour for each logical, and
# the levels of the first column in their own colours.
vapp_result_highlight <- function(widget, original, kinds, colors) {
  # Interpolate against the current theme without recomputing the table.
  # At 100% the light theme reaches the original accent. Dark mode limits
  # its intensity so white digits remain legible on the highest values.
  ramp <- sprintf(
    "color-mix(in srgb, var(--cnx-color-surface), var(--cnx-color-result-high) %.6f%%)",
    seq(0, 100, length.out = length(vapp_result_ramp()))
  )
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
      background = DT::styleColorBar(range, VAPP_RESULT_SIGNAL),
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
      color = DT::styleEqual(
        c(TRUE, FALSE),
        c(VAPP_RESULT_UP, VAPP_RESULT_DOWN)
      ),
      fontWeight = DT::styleEqual(c(TRUE, FALSE), c("bold", "normal"))
    )
  }
  first <- as.character(original[[1L]])
  if (length(colors) && all(unique(first) %in% names(colors))) {
    widget <- DT::formatStyle(
      widget,
      1L,
      backgroundColor = DT::styleEqual(names(colors), unname(colors)),
      color = DT::styleEqual(names(colors), vapp_result_ink(colors)),
      fontWeight = "bold"
    )
  }
  widget
}
