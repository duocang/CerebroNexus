# Writer methods for spatial sections (spec 4.8): add_section() and
# set_spatial(). A section is a set of cells with positions. The positions are
# written in one frame for every section: x to the right, y downwards, so the
# Viewer never flips anything.

# Keys an author preset may hold (spec 4.8 `presets`). The Viewer applies them
# when the section is first shown; the user can change them without touching
# the data set. The first three turn the whole view, points and picture
# together; a Trekker picture's preset has only those (spec 4.14).
CNX_ORIENTATION_KEYS <- c("rotation_degrees", "flip_x", "flip_y")
CNX_SECTION_PRESET_KEYS <- c(
  CNX_ORIENTATION_KEYS,
  "point_size",
  "point_opacity",
  "rois"
)
# What one ROI of a section may preset; the ones it leaves out come from the
# section's.
CNX_ROI_PRESET_KEYS <- c("rotation_degrees", "point_size", "point_opacity")

# Rows of the section as 0-based row numbers of the data set. `rows` is either
# cell names or 1-based row numbers.
cnx_section_rows <- function(rows, cell_names, name) {
  bad <- function(why) {
    cnx_abort(
      sprintf("section %s: %s", deparse(name), why),
      class = "cnx_bad_section"
    )
  }
  if (is.character(rows)) {
    at <- match(rows, cell_names)
    if (anyNA(at)) {
      bad(
        sprintf(
          "%d of %d cells are not in the data set (%s ...)",
          sum(is.na(at)),
          length(rows),
          deparse(rows[is.na(at)][1])
        )
      )
    }
    rows <- at
  } else if (is.numeric(rows)) {
    if (
      anyNA(rows) ||
        any(rows != floor(rows)) ||
        any(rows < 1) ||
        any(rows > length(cell_names))
    ) {
      bad(
        sprintf(
          "row numbers must be whole numbers from 1 to %d",
          length(cell_names)
        )
      )
    }
    rows <- as.integer(rows)
  } else {
    bad("`rows` must be cell names or row numbers")
  }
  if (!length(rows)) {
    bad("a section needs at least one cell")
  }
  if (anyDuplicated(rows)) {
    bad("a cell appears twice in the section")
  }
  rows
}

# Positions as an n x 2 matrix in the standard frame (y downwards).
cnx_section_xy <- function(xy, n, y_axis, name) {
  bad <- function(why) {
    cnx_abort(
      sprintf("section %s: %s", deparse(name), why),
      class = "cnx_bad_section"
    )
  }
  if (is.data.frame(xy)) {
    xy <- as.matrix(xy)
  }
  if (!is.matrix(xy) || !is.numeric(xy) || ncol(xy) != 2L) {
    bad("`xy` must be a numeric matrix or data frame with 2 columns")
  }
  if (nrow(xy) != n) {
    bad(sprintf("there are %d positions for %d cells", nrow(xy), n))
  }
  if (!all(is.finite(xy))) {
    bad("positions must be finite; drop the cells that have none")
  }
  storage.mode(xy) <- "double"
  xy <- unname(xy)
  if (identical(y_axis, "up")) {
    xy[, 2L] <- -xy[, 2L]
  }
  xy
}

# The diameter points should have so that neighbours nearly touch: 0.8 times
# the median distance to the nearest neighbour, from up to 2,000 points spread
# evenly through the section. Points are binned in a grid of about one point per
# bin, so each look-up is nine bins, whatever the number of points.
cnx_default_point_size <- function(xy) {
  n <- nrow(xy)
  if (n < 2L) {
    return(1)
  }
  w <- diff(range(xy[, 1L]))
  h <- diff(range(xy[, 2L]))
  area <- w * h
  if (!is.finite(area) || area <= 0) {
    span <- max(w, h)
    return(if (span > 0) span / n else 1)
  }
  cell <- 2 * sqrt(area / n)
  bx <- floor((xy[, 1L] - min(xy[, 1L])) / cell)
  by <- floor((xy[, 2L] - min(xy[, 2L])) / cell)
  stride <- max(by) + 3
  key <- (bx + 1) * stride + (by + 1)
  ord <- order(key)
  sorted <- key[ord]
  pick <- unique(round(seq(1, n, length.out = min(n, 2000L))))
  nn <- vapply(
    pick,
    function(i) {
      best <- Inf
      for (dx in -1:1) {
        for (dy in -1:1) {
          k <- key[i] + dx * stride + dy
          lo <- findInterval(k - 0.5, sorted) + 1L
          hi <- findInterval(k + 0.5, sorted)
          if (hi >= lo) {
            j <- ord[lo:hi]
            j <- j[j != i]
            if (length(j)) {
              d <- sqrt((xy[j, 1L] - xy[i, 1L])^2 + (xy[j, 2L] - xy[i, 2L])^2)
              best <- min(best, d)
            }
          }
        }
      }
      best
    },
    0
  )
  nn <- nn[is.finite(nn) & nn > 0]
  if (!length(nn)) {
    return(sqrt(area / n))
  }
  0.8 * stats::median(nn)
}

# One value of a preset: a turn in degrees, a flip, a point size (1 to 20
# pixels, as `defaults.point_size`) or a point opacity (0.1 to 1).
cnx_preset_value <- function(key, v, bad) {
  one_number <- is.numeric(v) && length(v) == 1L && is.finite(v)
  switch(
    key,
    rotation_degrees = {
      if (!one_number) {
        bad("rotation_degrees must be one finite number")
      }
      as.numeric(v)
    },
    point_size = {
      if (!one_number || v < 1 || v > 20) {
        bad("point_size must be one number from 1 to 20")
      }
      as.numeric(v)
    },
    point_opacity = {
      if (!one_number || v < 0.1 || v > 1) {
        bad("point_opacity must be one number from 0.1 to 1")
      }
      as.numeric(v)
    },
    {
      if (!is.logical(v) || length(v) != 1L || is.na(v)) {
        bad(sprintf("%s must be TRUE or FALSE", key))
      }
      v
    }
  )
}

# The keys of `x` (a named list), checked against the ones allowed and taken in
# the order of `keys`, `NULL` when it has none.
cnx_preset_keys <- function(x, keys, bad, per = NULL) {
  if (!is.list(x) || is.null(names(x)) || anyDuplicated(names(x))) {
    bad("must be a named list")
  }
  unknown <- setdiff(names(x), keys)
  if (length(unknown)) {
    bad(
      sprintf(
        "unknown %s; the keys are %s",
        paste(unknown, collapse = ", "),
        paste(keys, collapse = ", ")
      )
    )
  }
  out <- list()
  for (key in keys) {
    v <- x[[key]]
    if (!is.null(v)) {
      out[[key]] <- if (!is.null(per) && key == "rois") {
        per(v)
      } else {
        cnx_preset_value(key, v, bad)
      }
    }
  }
  if (!length(out)) NULL else out
}

# `rois` of a section's presets, `list(<ROI value> = list(rotation_degrees,
# point_size, point_opacity))`, in the byte order of the values.
cnx_roi_presets <- function(rois, bad) {
  if (
    !is.list(rois) ||
      !length(rois) ||
      is.null(names(rois)) ||
      anyNA(names(rois)) ||
      any(!nzchar(names(rois))) ||
      anyDuplicated(names(rois))
  ) {
    bad("rois must be a named list, a name for each ROI value")
  }
  out <- lapply(names(rois), function(roi) {
    why <- function(msg) bad(sprintf("rois[%s]: %s", deparse(roi), msg))
    one <- cnx_preset_keys(rois[[roi]], CNX_ROI_PRESET_KEYS, why)
    if (is.null(one)) {
      why("has no setting")
    }
    one
  })
  names(out) <- names(rois)
  out[sort(names(out), method = "radix")]
}

cnx_section_presets <- function(
  presets,
  name,
  keys = CNX_SECTION_PRESET_KEYS
) {
  if (is.null(presets)) {
    return(NULL)
  }
  bad <- function(why) {
    cnx_abort(
      sprintf("section %s: presets: %s", deparse(name), why),
      class = "cnx_bad_section"
    )
  }
  cnx_preset_keys(
    presets,
    keys,
    bad,
    per = function(v) cnx_roi_presets(v, bad)
  )
}

# What the presets of a manifest's sections must obey beyond the schema: a ROI
# is a value of the ROI column the data set declared, so there must be one; the
# values are in byte order, and are values of the column when the manifest
# lists its levels (spec 4.8). Returns one message for each problem.
cnx_preset_problems <- function(manifest) {
  out <- character()
  spatial <- manifest[["spatial"]]
  column <- spatial[["roi_column"]]
  levels <- NULL
  for (m in manifest[["meta"]]) {
    if (identical(m[["name"]], column) && !is.null(m[["levels"]])) {
      levels <- unlist(m[["levels"]])
    }
  }
  for (i in seq_along(spatial[["sections"]])) {
    rois <- spatial[["sections"]][[i]][["presets"]][["rois"]]
    if (is.null(rois)) {
      next
    }
    at <- sprintf("spatial.sections[%d].presets.rois", i)
    keys <- names(rois)
    if (is.null(column)) {
      out <- c(
        out,
        sprintf(
          "%s: the data set has no ROI column; call set_spatial(roi_column = )",
          at
        )
      )
      next
    }
    if (!identical(keys, sort(keys, method = "radix"))) {
      out <- c(out, sprintf("%s: the ROI values are not in byte order", at))
    }
    unknown <- if (is.null(levels)) character() else setdiff(keys, levels)
    if (length(unknown)) {
      out <- c(
        out,
        sprintf(
          "%s: %s is not a value of the column %s",
          at,
          deparse(unknown[[1L]]),
          deparse(column)
        )
      )
    }
  }
  out
}

cnx_w_add_section <- function(st) {
  function(
    name,
    rows,
    xy,
    expr = NULL,
    y_axis = c("down", "up"),
    point_size = NULL,
    presets = NULL,
    images = list(),
    boundaries = NULL,
    molecules = NULL
  ) {
    cnx_guard(st, sprintf("add_section(%s)", deparse(name)), {
      y_axis <- match.arg(y_axis)
      cnx_claim_name(st, "section", name)
      sid <- cnx_next_id(st, "section")
      if (
        !is.null(expr) &&
          (!is.character(expr) || length(expr) != 1L || is.na(expr))
      ) {
        cnx_abort(
          "`expr` must be the name of a feature space",
          class = "cnx_bad_section"
        )
      }
      rows <- cnx_section_rows(rows, st$cell_names, name)
      xy <- cnx_section_xy(xy, length(rows), y_axis, name)
      # rows ascend in the file (spec 4.8); the positions follow them
      ord <- order(rows)
      rows <- rows[ord]
      xy <- xy[ord, , drop = FALSE]
      if (is.null(point_size)) {
        point_size <- cnx_default_point_size(xy)
      } else if (
        !is.numeric(point_size) ||
          length(point_size) != 1L ||
          !is.finite(point_size) ||
          point_size <= 0
      ) {
        cnx_abort(
          sprintf(
            "section %s: point_size must be one positive number",
            deparse(name)
          ),
          class = "cnx_bad_section"
        )
      }
      presets <- cnx_section_presets(presets, name)
      if (!is.null(images$file)) {
        images <- list(images)
      }
      boundary_entry <- cnx_section_boundaries(
        st,
        sid,
        boundaries,
        rows,
        y_axis,
        name
      )
      molecule_entry <- cnx_section_molecules(st, sid, molecules, y_axis, name)
      picture_entries <- unname(lapply(images, function(spec) {
        cnx_section_image(st, sid, spec)
      }))
      rows_res <- cnx_write_array(
        st$tmp,
        sprintf("spatial/%s/rows.u32", sid),
        rows - 1L,
        "u32"
      )
      xy_res <- cnx_write_array(
        st$tmp,
        sprintf("spatial/%s/xy.f32", sid),
        xy,
        "f32"
      )
      entry <- list(
        id = sid,
        name = name,
        n = length(rows),
        expr = expr,
        expr_id = NULL,
        rows = rows_res,
        xy = xy_res,
        bounds = cnx_projection_bounds(xy),
        point_size = signif(cnx_round_f32(point_size), 9),
        images = picture_entries,
        boundaries = boundary_entry,
        molecules = molecule_entry,
        presets = presets
      )
      if (st$fragment) {
        entry$source_y_axis <- y_axis
      }
      sp <- st$parts$spatial %||% list(sections = list())
      sp$sections[[length(sp$sections) + 1L]] <- entry
      st$parts$spatial <- sp
      invisible(sid)
    })
  }
}

# Which metadata columns say which sample and which region of interest a cell
# belongs to (spec 4.14). Both must be categorical columns already added.
cnx_w_set_spatial <- function(st) {
  function(sample_column = NULL, roi_column = NULL) {
    cnx_guard(st, "set_spatial()", {
      cols <- vapply(st$parts$meta, function(e) e$name, "")
      kinds <- vapply(st$parts$meta, function(e) e$kind, "")
      for (what in c("sample_column", "roi_column")) {
        v <- switch(
          what,
          sample_column = sample_column,
          roi_column = roi_column
        )
        if (is.null(v)) {
          next
        }
        if (!is.character(v) || length(v) != 1L || is.na(v)) {
          cnx_abort(
            sprintf("%s must be the name of one column", what),
            class = "cnx_bad_section"
          )
        }
        at <- match(v, cols)
        if (is.na(at) || kinds[at] != "categorical") {
          cnx_abort(
            sprintf(
              "%s %s is not a categorical column that was added",
              what,
              deparse(v)
            ),
            class = "cnx_bad_section"
          )
        }
      }
      sp <- st$parts$spatial %||% list(sections = list())
      sp["sample_column"] <- list(sample_column)
      sp["roi_column"] <- list(roi_column)
      st$parts$spatial <- sp
      invisible(NULL)
    })
  }
}

# The manifest's `spatial` object, with each section's feature space resolved
# to its id (the first feature space when none was named). NULL when the data
# set has no section.
cnx_spatial_entry <- function(spatial, expression, fragment = FALSE) {
  if (is.null(spatial) || !length(spatial$sections)) {
    return(NULL)
  }
  ids <- vapply(expression, function(e) e$id, "")
  names_ <- vapply(expression, function(e) e$name, "")
  sections <- lapply(spatial$sections, function(s) {
    want <- s[["expr"]]
    if (fragment) {
      # the feature space may be in another fragment: the assembly resolves it
      names(s)[names(s) == "expr"] <- "expr_name"
      return(s)
    }
    id <- if (is.null(want)) {
      if (length(ids)) ids[[1L]] else NULL
    } else {
      at <- match(want, names_)
      if (is.na(at)) {
        cnx_abort(
          sprintf(
            "section %s uses the feature space %s, which was never written",
            deparse(s$name),
            deparse(want)
          ),
          class = "cnx_bad_section"
        )
      }
      ids[[at]]
    }
    s[["expr"]] <- NULL
    s["expr_id"] <- list(id)
    s
  })
  out <- list(sections = sections)
  out["sample_column"] <- list(spatial$sample_column)
  out["roi_column"] <- list(spatial$roi_column)
  out
}
