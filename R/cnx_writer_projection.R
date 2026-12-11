# Writer method for projections (spec 4.5): add_projection(). The coordinates
# are written interleaved, one point after the other (x0, y0, x1, y1, ...), as
# the Viewer uploads them to the GPU as they are.

# The coordinates as a numeric matrix with one row per cell, in the writer's
# cell order. A matrix or data frame with row names is matched to the cell
# names; without row names it must already be in cell order.
cnx_projection_matrix <- function(coords, cell_names, name) {
  bad <- function(why) {
    cnx_abort(
      sprintf("projection %s: %s", deparse(name), why),
      class = "cnx_bad_projection"
    )
  }
  if (is.data.frame(coords)) {
    coords <- as.matrix(coords)
  }
  if (!is.matrix(coords) || !is.numeric(coords)) {
    bad("coordinates must be a numeric matrix or data frame")
  }
  if (!(ncol(coords) %in% 2:3)) {
    bad(sprintf("it has %d columns; a projection has 2 or 3", ncol(coords)))
  }
  rn <- rownames(coords)
  if (!is.null(rn)) {
    if (anyDuplicated(rn)) {
      bad("its row names are not unique")
    }
    if (!identical(rn, cell_names)) {
      at <- match(cell_names, rn)
      if (anyNA(at) || length(rn) != length(cell_names)) {
        missing <- sum(is.na(at))
        bad(
          sprintf(
            "its row names do not match the cells (%d of %d cells have no row)",
            missing,
            length(cell_names)
          )
        )
      }
      coords <- coords[at, , drop = FALSE]
    }
  } else if (nrow(coords) != length(cell_names)) {
    bad(
      sprintf(
        "it has %d rows but the data set has %d cells",
        nrow(coords),
        length(cell_names)
      )
    )
  }
  if (any(is.infinite(coords))) {
    bad("coordinates cannot be infinite; use NA for a cell without a position")
  }
  storage.mode(coords) <- "double"
  coords[is.nan(coords)] <- NA_real_
  coords
}

# Axis titles: as given, else the column names, else NAME_1, NAME_2, ...
cnx_projection_axes <- function(axes, coords, name) {
  dims <- ncol(coords)
  if (is.null(axes)) {
    axes <- colnames(coords)
    if (is.null(axes) || anyNA(axes) || any(!nzchar(axes))) {
      axes <- paste0(name, "_", seq_len(dims))
    }
  }
  if (!is.character(axes) || length(axes) != dims || anyNA(axes)) {
    cnx_abort(
      sprintf(
        "projection %s: `axes` must be %d axis titles, as text",
        deparse(name),
        dims
      ),
      class = "cnx_bad_projection"
    )
  }
  unname(enc2utf8(axes))
}

# Minimum and maximum of each axis as f32 values (see cnx_meta_numeric()).
cnx_projection_bounds <- function(coords) {
  lapply(seq_len(ncol(coords)), function(j) {
    col <- coords[, j]
    if (all(is.na(col))) {
      return(NULL)
    }
    I(signif(cnx_round_f32(range(col, na.rm = TRUE)), 9))
  })
}

cnx_w_add_projection <- function(st) {
  function(name, coords, axes = NULL) {
    cnx_guard(st, sprintf("add_projection(%s)", deparse(name)), {
      cnx_claim_name(st, "projection", name)
      id <- cnx_next_id(st, "projection")
      coords <- cnx_projection_matrix(coords, st$cell_names, name)
      axes <- cnx_projection_axes(axes, coords, name)
      res <- cnx_write_array(
        st$tmp,
        sprintf("proj/%s.f32", id),
        coords,
        "f32"
      )
      entry <- list(
        id = id,
        name = name,
        dims = ncol(coords),
        axes = I(axes),
        bounds = cnx_projection_bounds(coords),
        res = res
      )
      st$parts$projections[[length(st$parts$projections) + 1L]] <- entry
      invisible(id)
    })
  }
}
