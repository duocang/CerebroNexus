# Spatial sections in an assembly (spec 4.8, 6.6.8): which sections go in,
# the pictures put behind them (placed by the engine's formula, spec 4.8.2),
# the changes to the pictures a section already has, the author's presets, and
# the metadata columns that say which sample and which ROI a cell is in.
#
# Sections are named as the fragments name them; the same goes for the columns
# (`spatial`, `region`), which are renamed together with the metadata.

CNX_ASM_ALIGN_KEYS <- c(
  "dx",
  "dy",
  "scale_x",
  "scale_y",
  "rotation",
  "flip_x",
  "flip_y"
)
CNX_ASM_RANGE_MODES <- c("pixels", "units", "cell_box", "fit")
CNX_SPATIAL_COLUMNS <- c("sample_column", "roi_column")

cnx_asm_spatial <- function(asm, select, rename, new_name) {
  st <- asm$st
  items <- list()
  for (f in asm$frags) {
    for (e in f$m$spatial$sections) {
      items[[length(items) + 1L]] <- list(
        frag = f,
        entry = e,
        label = e$name,
        also = list()
      )
    }
  }
  want <- select$sections
  if (!is.null(want)) {
    have <- vapply(items, function(i) i$label, "")
    miss <- setdiff(want, have)
    if (length(miss)) {
      cnx_abort(
        sprintf(
          "`select$sections`: no section %s",
          paste(deparse(miss), collapse = "")
        ),
        class = "cnx_bad_assemble"
      )
    }
    items <- items[have %in% want]
  }
  labels <- vapply(items, function(i) i$label, "")
  if (anyDuplicated(labels)) {
    cnx_abort(
      sprintf(
        "two fragments have a section %s",
        deparse(labels[anyDuplicated(labels)])
      ),
      class = "cnx_inconsistent"
    )
  }
  pictures <- cnx_asm_pictures(asm$pictures, labels)
  edits <- cnx_asm_picture_edits(asm$pictures_source, labels)
  presets <- cnx_asm_presets(asm$presets, labels)
  columns <- cnx_asm_spatial_columns(asm, select)
  cnx_asm_check_regions(asm, pictures, presets, columns)
  expr_new <- function(old) {
    r <- rename$expression
    if (!is.null(r) && old %in% names(r)) unname(r[[old]]) else old
  }
  sections <- lapply(seq_along(items), function(i) {
    it <- items[[i]]
    id <- cnx_id(i - 1L)
    e <- cnx_asm_rewrite(
      asm,
      it$frag,
      it$entry,
      cnx_asm_prefix(
        sprintf("spatial/%s/", it$entry$id),
        sprintf("spatial/%s/", id)
      )
    )
    want_expr <- e[["expr_name"]]
    e[["expr_name"]] <- NULL
    e["expr"] <- list(if (is.null(want_expr)) NULL else expr_new(want_expr))
    e$source_y_axis <- NULL
    e$id <- id
    e$name <- new_name("sections", it$label)
    if (length(edits[[it$label]])) {
      e <- cnx_asm_edit_pictures(e, edits[[it$label]])
    }
    if (length(pictures[[it$label]])) {
      e <- cnx_asm_add_pictures(
        asm,
        it,
        e,
        pictures[[it$label]],
        columns$roi_column
      )
    }
    if (length(presets[[it$label]])) {
      e["presets"] <- list(cnx_section_presets(
        utils::modifyList(e$presets %||% list(), presets[[it$label]]),
        it$label
      ))
    }
    # the writer's order: id, name, n, expr, expr_id, rows, ...
    first <- c("id", "name", "n", "expr", "expr_id")
    c(e[first], e[setdiff(names(e), first)])
  })
  cnx_asm_unique(sections, "section")
  if (!length(sections)) {
    return(invisible(NULL))
  }
  st$parts$spatial <- list(
    sections = sections,
    sample_column = columns$sample_column,
    roi_column = columns$roi_column
  )
  invisible(NULL)
}

# -- the arguments ------------------------------------------------------------

cnx_asm_bad <- function(arg, why) {
  cnx_abort(sprintf("`%s`: %s", arg, why), class = "cnx_bad_assemble")
}

# `spatial = list(sample_column, roi_column)`: each `NULL` or one name.
cnx_asm_check_spatial <- function(spatial) {
  if (is.null(spatial)) {
    return(NULL)
  }
  if (!is.list(spatial) || !all(names(spatial) %in% CNX_SPATIAL_COLUMNS)) {
    cnx_asm_bad("spatial", "must be list(sample_column, roi_column)")
  }
  for (what in names(spatial)) {
    v <- spatial[[what]]
    if (!is.null(v) && !(is.character(v) && length(v) == 1L && !is.na(v))) {
      cnx_asm_bad("spatial", sprintf("%s must be one column name", what))
    }
  }
  spatial
}

# The sample and ROI columns of the data set: what `spatial` says, or else
# what the fragments declare. A column that is named must be a metadata
# column that is kept and has categories.
cnx_asm_spatial_columns <- function(asm, select) {
  out <- list()
  for (what in CNX_SPATIAL_COLUMNS) {
    v <- asm$spatial[[what]]
    if (is.null(v)) {
      out[what] <- list(
        cnx_asm_first(asm, function(f) f$m$spatial[[what]], what)
      )
      next
    }
    hit <- cnx_asm_meta_entry(asm, v)
    if (is.null(hit)) {
      cnx_asm_bad(
        "spatial",
        sprintf("%s: no metadata column %s", what, deparse(v))
      )
    }
    if (!identical(hit$entry$kind, "categorical")) {
      cnx_asm_bad(
        "spatial",
        sprintf("%s: column %s is a number", what, deparse(v))
      )
    }
    if (!is.null(select$meta) && !v %in% select$meta) {
      cnx_asm_bad(
        "spatial",
        sprintf("%s: column %s is left out", what, deparse(v))
      )
    }
    out[what] <- list(v)
  }
  out
}

# The first fragment's entry of the metadata column `name`, with its fragment.
cnx_asm_meta_entry <- function(asm, name) {
  for (f in asm$frags) {
    for (e in f$m$meta) {
      if (identical(e$name, name)) {
        return(list(frag = f, entry = e))
      }
    }
  }
  NULL
}

# `align`: the keys of the recipe's `align` that move a picture, each checked
# by the placement itself when it is used.
cnx_asm_check_align <- function(align, arg) {
  if (is.null(align)) {
    return(NULL)
  }
  if (!is.list(align) || (length(align) && is.null(names(align)))) {
    cnx_asm_bad(arg, "`align` must be a named list")
  }
  extra <- setdiff(names(align), CNX_ASM_ALIGN_KEYS)
  if (length(extra)) {
    cnx_asm_bad(
      arg,
      sprintf(
        "`align` has no %s; the keys are %s",
        extra[[1L]],
        paste(CNX_ASM_ALIGN_KEYS, collapse = ", ")
      )
    )
  }
  if (length(align)) align else NULL
}

# The pictures asked for, by section, after a look at each: the section is
# there, the file is, the range and the alignment are well made.
cnx_asm_pictures <- function(pictures, labels) {
  out <- list()
  for (p in pictures) {
    bad <- function(why) cnx_asm_bad("pictures", why)
    if (!is.list(p) || !is.character(p$section) || (!is.character(p$file) && !is.character(p$url))) {
      bad("each is list(section, label, file, range, align, region, opacity)")
    }
    if (!p$section %in% labels) {
      bad(sprintf("no section %s", deparse(p$section)))
    }
    if (!is.character(p$label) || length(p$label) != 1L || !nzchar(p$label)) {
      bad("a picture needs a label")
    }
    if (is.null(p$url) && !file.exists(p$file)) {
      bad(sprintf("%s is not there", p$file))
    }
    mode <- p$range$mode %||% "fit"
    if (!mode %in% CNX_ASM_RANGE_MODES) {
      bad(sprintf(
        "range mode %s is not %s",
        mode,
        paste(CNX_ASM_RANGE_MODES, collapse = ", ")
      ))
    }
    if (
      identical(mode, "units") &&
        !(is.numeric(p$range$per_pixel) &&
          length(p$range$per_pixel) == 1L &&
          is.finite(p$range$per_pixel) &&
          p$range$per_pixel > 0)
    ) {
      bad("range units needs a positive per_pixel")
    }
    p["align"] <- list(cnx_asm_check_align(p$align, "pictures"))
    if (
      !is.null(p$region) &&
        !(is.character(p$region) && length(p$region) == 1L && !is.na(p$region))
    ) {
      bad("`region` must be one value of the ROI column")
    }
    cnx_image_opacity(p$opacity, p$label)
    out[[p$section]] <- c(out[[p$section]], list(p))
  }
  out
}

# `pictures_source`: changes to a picture the source brought, by section.
cnx_asm_picture_edits <- function(edits, labels) {
  out <- list()
  for (p in edits) {
    bad <- function(why) cnx_asm_bad("pictures_source", why)
    if (!is.list(p) || !is.character(p$section) || !is.character(p$label)) {
      bad("each is list(section, label, align, opacity)")
    }
    if (!p$section %in% labels) {
      bad(sprintf("no section %s", deparse(p$section)))
    }
    p["align"] <- list(cnx_asm_check_align(p$align, "pictures_source"))
    cnx_image_opacity(p$opacity, p$label)
    out[[p$section]] <- c(out[[p$section]], list(p))
  }
  out
}

# `presets`: by section, what `add_section(presets = )` takes.
cnx_asm_presets <- function(presets, labels) {
  if (is.null(presets)) {
    return(list())
  }
  if (!is.list(presets) || (length(presets) && is.null(names(presets)))) {
    cnx_asm_bad("presets", "must be a named list, a name for each section")
  }
  miss <- setdiff(names(presets), labels)
  if (length(miss)) {
    cnx_asm_bad("presets", sprintf("no section %s", deparse(miss[[1L]])))
  }
  presets[vapply(presets, length, 1L) > 0L]
}

# A ROI is a value of the ROI column: what the pictures' `region` and the
# presets' `rois` name must be values of the column the data set declares.
cnx_asm_check_regions <- function(asm, pictures, presets, columns) {
  roi_column <- columns$roi_column
  values <- c(
    unlist(lapply(pictures, function(ps) {
      vapply(ps, function(p) p$region %||% NA_character_, "")
    })),
    unlist(lapply(presets, function(p) names(p$rois)))
  )
  values <- values[!is.na(values)]
  if (!length(values)) {
    return(invisible(NULL))
  }
  if (is.null(roi_column)) {
    cnx_asm_bad(
      "pictures",
      "a ROI (`region`, `presets$rois`) needs a ROI column: give `spatial$roi_column`"
    )
  }
  hit <- cnx_asm_meta_entry(asm, roi_column)
  have <- cnx_asm_levels(hit$frag, hit$entry)
  miss <- setdiff(values, have)
  if (length(miss)) {
    cnx_asm_bad(
      "pictures",
      sprintf(
        "%s is not a value of the ROI column %s",
        deparse(miss[[1L]]),
        deparse(roi_column)
      )
    )
  }
  invisible(NULL)
}

# -- pictures -----------------------------------------------------------------

# The placement of one picture, by the engine's formula (R/eng_spatial_place.R);
# a refusal of the formula is a refusal of the assembly.
cnx_asm_place <- function(range, w, h, box, align, halvings, name, axis) {
  tryCatch(
    eng_spatial_affine(
      range, w, h, box, align, halvings = halvings, source_y_axis = axis
    ),
    eng_error = function(e) {
      cnx_asm_bad(
        "pictures",
        sprintf("picture %s: %s", deparse(name), conditionMessage(e))
      )
    }
  )
}

# The box (xmin, xmax, ymin, ymax) of the points of a section that are in the
# ROI `value`: the cells of the section whose ROI-column value it is.
cnx_asm_roi_box <- function(asm, it, column, value, label) {
  hit <- cnx_asm_meta_entry(asm, column)
  have <- cnx_asm_levels(hit$frag, hit$entry)
  read <- function(frag, res) {
    cnx_read_array(
      file.path(frag$dir, res$path),
      res$dtype,
      unlist(res$shape),
      res$codec
    )
  }
  codes <- read(hit$frag, hit$entry$res)
  rows <- read(it$frag, it$entry$rows)
  xy <- read(it$frag, it$entry$xy)
  inside <- codes[rows + 1L] == match(value, have) - 1L
  if (sum(inside) < 2L) {
    cnx_asm_bad(
      "pictures",
      sprintf(
        "picture %s: the ROI %s has fewer than two cells in section %s",
        deparse(label),
        deparse(value),
        deparse(it$label)
      )
    )
  }
  xy <- xy[inside, , drop = FALSE]
  box <- c(range(xy[, 1L]), range(xy[, 2L]))
  if (box[[1L]] >= box[[2L]] || box[[3L]] >= box[[4L]]) {
    cnx_asm_bad(
      "pictures",
      sprintf(
        "picture %s: the cells of the ROI %s do not span an area",
        deparse(label),
        deparse(value)
      )
    )
  }
  box
}

# Puts pictures behind a section that is already in the assembly. The ones it
# has keep their names, so a new picture cannot take one of them. The picture
# is placed where `range` says and moved by `align` (spec 4.8.2); the writer
# multiplies the first four numbers of the affine by 2^halvings, so it is given
# the affine of the pixels of the file.
cnx_asm_add_pictures <- function(asm, it, e, mine, roi_column) {
  st <- asm$st
  key <- paste0("image:", e$id)
  for (img in e$images) {
    cnx_claim_name(st, key, img$label)
  }
  box <- c(unlist(e$bounds[[1L]]), unlist(e$bounds[[2L]]))
  for (p in mine) {
    if (p$label %in% vapply(e$images, function(i) i$label, "")) {
      cnx_abort(
        sprintf(
          "`pictures`: section %s already has a picture %s",
          deparse(e$name),
          deparse(p$label)
        ),
        class = "cnx_bad_assemble"
      )
    }
    if (cnx_image_is_tiled(p)) {
      p$roi <- if (!is.null(p$region)) {
        cnx_asm_roi_box(asm, it, roi_column, p$region, p$label)
      }
      p$placement <- list(
        box = p$roi %||% box, axis = it$entry$source_y_axis,
        range = p$range, align = p$align, registration = p$registration
      )
      e$images <- c(e$images, list(cnx_section_image(st, e$id, p)))
      next
    }
    cnx_check_rgb_spec(p[c("channels", "link", "url")], p$label)
    if (!is.null(p$registration)) {
      cnx_asm_bad("pictures", "registration requires a tiled picture")
    }
    info <- cnx_image_info(p$file)
    halvings <- eng_spatial_halvings(info$width, info$height)
    placed <- cnx_asm_place(
      p$range,
      info$width,
      info$height,
      box,
      p$align,
      halvings,
      p$label,
      it$entry$source_y_axis
    )
    affine <- placed$affine
    affine[1:4] <- affine[1:4] / 2^halvings
    roi <- if (!is.null(p$region)) {
      cnx_asm_roi_box(asm, it, roi_column, p$region, p$label)
    }
    e$images <- c(
      e$images,
      list(cnx_section_image(
        st,
        e$id,
        list(
          file = p$file,
          label = p$label,
          affine = affine,
          roi = roi,
          opacity = p$opacity
        )
      ))
    )
  }
  e
}

# Moves the pictures a section already has: `align` is laid over the picture's
# own affine, about its own middle (the same formula as for a new picture),
# and `opacity` replaces its starting opacity. What is not asked is not touched.
cnx_asm_edit_pictures <- function(e, mine) {
  for (p in mine) {
    at <- match(p$label, vapply(e$images, function(i) i$label, ""))
    if (is.na(at)) {
      cnx_asm_bad(
        "pictures_source",
        sprintf(
          "section %s has no picture %s",
          deparse(e$name),
          deparse(p$label)
        )
      )
    }
    img <- e$images[[at]]
    if (length(p$align)) {
      top <- img$levels[[1L]]
      moved <- tryCatch(
        eng_spatial_align(
          as.numeric(unlist(img$affine)),
          top$width,
          top$height,
          p$align
        ),
        eng_error = function(err) {
          cnx_asm_bad(
            "pictures_source",
            sprintf("picture %s: %s", deparse(p$label), conditionMessage(err))
          )
        }
      )
      img$affine <- I(moved)
    }
    if (!is.null(p$opacity)) {
      img$opacity <- as.numeric(p$opacity)
    }
    e$images[[at]] <- img
  }
  e
}
