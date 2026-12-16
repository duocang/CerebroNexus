# Writer method for the author's defaults (spec 4.14): set_defaults().
#
# What the Viewer opens with: the projection, the colouring column, the point
# size and opacity, the columns that carry the quality metrics, the display
# settings of each page and the sub-pages of the immune page. A value that is not
# given stays null, and the Viewer uses its own default. The colours of the
# levels of a column are not here: they are written with the column
# (`add_meta(colors =)`).

CNX_METRIC_ROLES <- c("nUMI", "nGene", "mito", "ribo", "ery")

CNX_IMMUNE_TABS <- c(
  "Clonal UMAP",
  "Abundance",
  "Diversity",
  "Homeostasis",
  "Isotype",
  "Paired Scatter",
  "Clone Sharing",
  "Compare",
  "SizeDist"
)

# The display settings and what each may be. The Viewer rejects a value that is
# outside the range or of another type (spec 4.14); so does the writer, and a
# bad value refuses the whole call.
CNX_DISPLAY_KEYS <- list(
  group_labels = list(type = "logical"),
  draw_border = list(type = "logical"),
  keep_square = list(type = "logical"),
  label_size = list(type = "range", min = 8, max = 24),
  font_family = list(
    type = "enum",
    values = c("system-ui", "Arial", "Georgia")
  ),
  color_clip = list(type = "enum", values = c(0, 0.01, 0.02, 0.05)),
  gene_palette = list(
    type = "enum",
    values = c("cerebro_orange", "blues", "greens", "viridis")
  ),
  gene_panel_mode = list(type = "enum", values = c("shared", "distinct")),
  gene_panel_palette = list(type = "enum", values = c("default", "soft")),
  cell_percent = list(type = "range", min = 10, max = 100),
  spatial_cell_percent = list(type = "range", min = 10, max = 100),
  projection_group_labels = list(type = "logical"),
  projection_draw_border = list(type = "logical"),
  projection_keep_square = list(type = "logical"),
  gene_draw_border = list(type = "logical"),
  gene_keep_square = list(type = "logical"),
  gene_plotting_order = list(
    type = "enum",
    values = c("Input order", "Highest expression on top")
  ),
  gene_show_trend_line = list(type = "logical"),
  gene_trend_line_width = list(type = "range", min = 1, max = 10),
  spatial_group_labels = list(type = "logical"),
  spatial_draw_border = list(type = "logical"),
  spatial_keep_square = list(type = "logical"),
  spatial_region_outlines = list(type = "logical"),
  spatial_picture_outline = list(type = "logical"),
  spatial_layout = list(type = "enum", values = c("single", "grid")),
  trajectory_group_labels = list(type = "logical"),
  trajectory_keep_square = list(type = "logical"),
  trajectory_draw_border = list(type = "logical"),
  trajectory_density_opacity = list(type = "range", min = 0, max = 1),
  trajectory_show_trend_line = list(type = "logical"),
  trajectory_trend_line_width = list(type = "range", min = 1, max = 10),
  ir_group_labels = list(type = "logical"),
  ir_draw_border = list(type = "logical"),
  ir_keep_square = list(type = "logical"),
  ir_scatter_point_size = list(type = "range", min = 0.1, max = 6),
  ir_scatter_opacity = list(type = "range", min = 0.1, max = 1),
  hla_legend_mode = list(type = "enum", values = c("auto", "always", "never")),
  hla_node_scale = list(type = "range", min = 0.3, max = 2.5)
)

cnx_defaults_bad <- function(why) {
  cnx_abort(paste("defaults:", why), class = "cnx_bad_defaults")
}

cnx_defaults_number <- function(x, what, lo, hi) {
  if (is.null(x)) {
    return(NULL)
  }
  if (!is.numeric(x) || length(x) != 1L || !is.finite(x) || x < lo || x > hi) {
    cnx_defaults_bad(sprintf(
      "`%s` must be one number from %s to %s",
      what,
      lo,
      hi
    ))
  }
  as.numeric(x)
}

# A column name that the writer has, optionally only a numeric one.
cnx_defaults_column <- function(st, x, what, kind = NULL) {
  if (is.null(x)) {
    return(NULL)
  }
  if (!is.character(x) || length(x) != 1L || is.na(x)) {
    cnx_defaults_bad(sprintf(
      "`%s` must be the name of a metadata column",
      what
    ))
  }
  cols <- st$parts$meta
  at <- match(x, vapply(cols, function(m) m$name, ""))
  if (is.na(at)) {
    cnx_defaults_bad(sprintf("`%s`: there is no column %s", what, deparse(x)))
  }
  if (!is.null(kind) && cols[[at]]$kind != kind) {
    cnx_defaults_bad(sprintf(
      "`%s`: column %s is %s, it must be %s",
      what,
      deparse(x),
      cols[[at]]$kind,
      kind
    ))
  }
  x
}

cnx_defaults_display <- function(display) {
  if (is.null(display)) {
    return(NULL)
  }
  if (
    !is.list(display) ||
      is.null(names(display)) ||
      anyDuplicated(names(display))
  ) {
    cnx_defaults_bad("`display` must be a named list")
  }
  unknown <- setdiff(names(display), names(CNX_DISPLAY_KEYS))
  if (length(unknown)) {
    cnx_defaults_bad(sprintf(
      "`display` has unknown settings: %s",
      paste(unknown, collapse = ", ")
    ))
  }
  out <- list()
  for (key in names(CNX_DISPLAY_KEYS)) {
    v <- display[[key]]
    if (is.null(v)) {
      next
    }
    rule <- CNX_DISPLAY_KEYS[[key]]
    ok <- switch(
      rule$type,
      logical = is.logical(v) && length(v) == 1L && !is.na(v),
      range = is.numeric(v) &&
        length(v) == 1L &&
        is.finite(v) &&
        v >= rule$min &&
        v <= rule$max,
      enum = length(v) == 1L && !is.na(v) && v %in% rule$values
    )
    if (!isTRUE(ok)) {
      cnx_defaults_bad(sprintf("`display$%s` is not an allowed value", key))
    }
    out[[key]] <- if (is.numeric(v)) as.numeric(v) else v
  }
  if (length(out)) out else NULL
}

cnx_w_set_defaults <- function(st) {
  function(
    projection = NULL,
    color_by = NULL,
    point_size = NULL,
    point_opacity = NULL,
    variable_to_compare = NULL,
    metrics = NULL,
    display = NULL,
    immune_tabs = NULL
  ) {
    cnx_guard(st, "set_defaults()", {
      cnx_not_in_fragment(st, "the author's defaults")
      if (!is.null(st$parts$defaults)) {
        cnx_defaults_bad("the defaults were already set")
      }
      if (!is.null(projection)) {
        if (
          !is.character(projection) ||
            length(projection) != 1L ||
            is.na(projection)
        ) {
          cnx_defaults_bad("`projection` must be the name of a projection")
        }
        names_p <- vapply(st$parts$projections, function(p) p$name, "")
        if (!(projection %in% names_p)) {
          cnx_defaults_bad(sprintf(
            "there is no projection %s",
            deparse(projection)
          ))
        }
      }
      m <- NULL
      if (!is.null(metrics)) {
        if (!is.list(metrics) || is.null(names(metrics))) {
          cnx_defaults_bad("`metrics` must be a named list")
        }
        unknown <- setdiff(names(metrics), CNX_METRIC_ROLES)
        if (length(unknown)) {
          cnx_defaults_bad(sprintf(
            "`metrics` has unknown roles: %s (the roles are %s)",
            paste(unknown, collapse = ", "),
            paste(CNX_METRIC_ROLES, collapse = ", ")
          ))
        }
        m <- list()
        for (role in CNX_METRIC_ROLES) {
          m[role] <- list(cnx_defaults_column(
            st,
            metrics[[role]],
            sprintf("metrics$%s", role),
            "numeric"
          ))
        }
      }
      tabs <- NULL
      if (!is.null(immune_tabs)) {
        if (
          !is.character(immune_tabs) ||
            !length(immune_tabs) ||
            anyNA(immune_tabs) ||
            anyDuplicated(immune_tabs) ||
            !all(immune_tabs %in% CNX_IMMUNE_TABS)
        ) {
          cnx_defaults_bad(sprintf(
            "`immune_tabs` must be some of %s, each once",
            paste(CNX_IMMUNE_TABS, collapse = ", ")
          ))
        }
        tabs <- I(CNX_IMMUNE_TABS[CNX_IMMUNE_TABS %in% immune_tabs])
      }
      out <- list()
      out["projection"] <- list(projection)
      out["color_by"] <- list(cnx_defaults_column(st, color_by, "color_by"))
      out["point_size"] <- list(cnx_defaults_number(
        point_size,
        "point_size",
        1,
        20
      ))
      out["point_opacity"] <- list(
        cnx_defaults_number(point_opacity, "point_opacity", 0.1, 1)
      )
      out["variable_to_compare"] <- list(
        cnx_defaults_column(st, variable_to_compare, "variable_to_compare")
      )
      out["metrics"] <- list(m)
      out["display"] <- list(cnx_defaults_display(display))
      out["immune_tabs"] <- list(tabs)
      st$parts$defaults <- out
      invisible(NULL)
    })
  }
}
