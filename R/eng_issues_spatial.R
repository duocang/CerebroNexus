# The problems of the spatial part of a recipe (capability list
# `features/builder-input.md` 3.5): `BI-P02`, `BI-P11`, `BI-P12`, `BI-P14` and
# `BI-P15`. `eng_issues()` calls `eng_spatial_issues()` for a data set that has
# the spatial content.
#
# `BI-P13` (a picture that cannot be read) is not produced here: it is the same
# condition as `BI-X03`, and a picture's reason is looked up where the picture
# is looked at (`bapp_picture_issues()`), so there is one problem for it, with
# the code `BI-X03`. The code `BI-P13` is kept in the list of codes and is not
# reused. `BI-P17` (a picture halved by the writer) is a note, not a problem:
# it goes in the build report (`eng_assemble_halved()`).
#
# What the staging brings: `st$manifest$spatial$sections` (the sections that can
# be used), `st$invalid_sections` (those that cannot, with the reason),
# `st$pictures` (the size of each picture of the recipe, by section and label:
# the Builder looked at the files) and `st$points(section)` (the points of a
# section as a matrix of x and y). A fact that is not there leaves out the
# problem that rests on it.

# The words of a reason `eng_ingest_section_flaw()` gives.
ENG_SECTION_REASONS <- c(
  empty_section = "it has no points",
  missing_coordinates = "it has no two coordinates for each point",
  no_canonical_barcode_overlap = "none of its points is a cell of the data set",
  duplicate_barcodes = "a cell has more than one point",
  non_finite_coordinates = "a coordinate is not a finite number"
)

# How far, in pixels of the first level, a point may be off the edge of a
# picture and still be taken as covered.
ENG_INSIDE_TOLERANCE <- 1e-6

eng_spatial_issues <- function(id, eff, st) {
  sp <- eff$spatial
  if ((!length(sp) && !length(st$invalid_sections)) || "spatial" %in% unlist(eff$content$exclude)) {
    return(list())
  }
  manifest <- st$manifest
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  sections <- manifest$spatial$sections
  have <- unlist(lapply(sections, function(s) c(s$id, s$name)))
  invalid <- eng_spatial_invalid(st$invalid_sections)
  asked <- unlist(sp[["sections"]])
  eng_spatial_section_issues(add, sp, asked, have, invalid)
  eng_spatial_column_issues(add, sp, eff, manifest)
  eng_spatial_label_issues(add, sp[["images"]])
  eng_spatial_picture_issues(add, sp, sections, st)
  rows
}

# The sections that cannot be used, by name, each `list(reason, detail)`.
eng_spatial_invalid <- function(invalid) {
  out <- list()
  for (x in invalid) {
    out[[x$section]] <- list(reason = x$reason, detail = x$detail)
  }
  out
}

# -- sections ------------------------------------------------------------------

# BI-P02: a section that is used and cannot be. BI-P15: a section the recipe
# names twice, or that is not in the file, or a choice about a section that is
# not one the build keeps.
eng_spatial_section_issues <- function(add, sp, asked, have, invalid) {
  bad <- names(invalid)
  exists <- c(have, bad)
  known <- if (length(asked)) asked else exists
  for (s in if (length(asked)) intersect(asked, bad) else bad) {
    add(
      "BI-P02",
      "spatial.sections",
      sprintf(
        "section '%s' cannot be used: %s; leave it out, or leave the spatial content out",
        s,
        invalid[[s]]$detail %||% ENG_SECTION_REASONS[[invalid[[s]]$reason]]
      ),
      sprintf("section:%s:%s", s, invalid[[s]]$reason)
    )
  }
  for (s in unique(asked[duplicated(asked)])) {
    add(
      "BI-P15",
      "spatial.sections",
      sprintf("the section '%s' is named twice", s),
      paste0("duplicate:", s)
    )
  }
  for (s in setdiff(asked, exists)) {
    add(
      "BI-P15",
      "spatial.sections",
      sprintf("the file has no section '%s'", s),
      paste0("section:", s)
    )
  }
  refs <- c(
    stats::setNames(
      lapply(sp[["images"]], function(i) i$section),
      rep("spatial.images", length(sp[["images"]]))
    ),
    stats::setNames(
      as.list(names(sp[["coordinate_scale"]])),
      rep("spatial.coordinate_scale", length(sp[["coordinate_scale"]]))
    ),
    stats::setNames(
      as.list(names(sp[["transform"]])),
      rep("spatial.transform", length(sp[["transform"]]))
    ),
    stats::setNames(
      as.list(names(sp[["point"]])),
      rep("spatial.point", length(sp[["point"]]))
    ),
    stats::setNames(as.list(names(sp[["roi"]])), rep("spatial.roi", length(sp[["roi"]])))
  )
  for (k in seq_along(refs)) {
    s <- refs[[k]]
    if (!s %in% known) {
      add(
        "BI-P15",
        names(refs)[[k]],
        sprintf("'%s' is not a section that is kept", s),
        paste0("section:", s)
      )
    }
  }
  invisible(NULL)
}

# BI-P15: the Sample and ROI columns, and the ROI values a picture or a
# setting belongs to, must be there: a kept column of categories, and a value
# of it.
eng_spatial_column_issues <- function(add, sp, eff, manifest) {
  meta <- manifest$meta
  if (is.null(meta)) {
    return(invisible(NULL))
  }
  names_ <- vapply(meta, function(m) m$name, "")
  kept <- setdiff(names_, unlist(eff$meta$exclude))
  for (what in c("sample_column", "roi_column")) {
    v <- sp[[what]]
    if (is.null(v)) {
      next
    }
    at <- match(v, names_)
    why <- if (is.na(at)) {
      "the file has no such column"
    } else if (!v %in% kept) {
      "the column is left out"
    } else if (!identical(meta[[at]]$kind, "categorical")) {
      "the column is not made of categories"
    }
    if (!is.null(why)) {
      add(
        "BI-P15",
        paste0("spatial.", what),
        sprintf("'%s' cannot be the %s: %s", v, sub("_column$", " column", what), why),
        paste0(what, ":", v)
      )
    }
  }
  values <- character()
  where <- character()
  for (img in sp[["images"]]) {
    if (!is.null(img$region)) {
      values <- c(values, img$region)
      where <- c(where, "spatial.images")
    }
  }
  for (s in names(sp[["roi"]])) {
    values <- c(values, names(sp[["roi"]][[s]]))
    where <- c(where, rep("spatial.roi", length(sp[["roi"]][[s]])))
  }
  if (!length(values)) {
    return(invisible(NULL))
  }
  column <- sp[["roi_column"]]
  if (is.null(column)) {
    add(
      "BI-P15",
      where[[1L]],
      "a region of interest needs a ROI column, and the data set has none",
      "roi_column:none"
    )
    return(invisible(NULL))
  }
  at <- match(column, names_)
  levels_ <- if (!is.na(at)) as.character(unlist(meta[[at]][["levels"]]))
  if (!length(levels_)) {
    return(invisible(NULL))
  }
  for (k in which(!values %in% levels_)) {
    add(
      "BI-P15",
      where[[k]],
      sprintf("'%s' is not a value of the ROI column '%s'", values[[k]], column),
      sprintf("roi:%s", values[[k]])
    )
  }
  invisible(NULL)
}

# -- pictures ------------------------------------------------------------------

# BI-P12: two pictures of a section with the same label, or a picture with
# none.
eng_spatial_label_issues <- function(add, images) {
  if (!length(images)) {
    return(invisible(NULL))
  }
  section <- vapply(images, function(i) i$section, "")
  label <- trimws(vapply(images, function(i) i$label, ""))
  key <- paste(section, label, sep = "\r")
  if (any(!nzchar(label))) {
    add("BI-P12", "spatial.images", "an image has no label", "empty")
  }
  for (k in unique(key[duplicated(key)])) {
    at <- which(key == k)[[1L]]
    add(
      "BI-P12",
      "spatial.images",
      sprintf(
        "two images of section '%s' are both called '%s'",
        section[[at]],
        label[[at]]
      ),
      paste(section[[at]], label[[at]], sep = "/")
    )
  }
  invisible(NULL)
}

# The section of the manifest a recipe's section name or id stands for.
eng_spatial_section_of <- function(sections, name) {
  for (s in sections) {
    if (name %in% c(s$id, s$name)) {
      return(s)
    }
  }
  NULL
}

# The size of the picture of the recipe in the Builder's facts, or `NULL`.
eng_spatial_picture_size <- function(pictures, section, label) {
  for (p in pictures) {
    if (identical(p$section, section) && identical(p$label, label)) {
      if (!is.null(p$error) || is.null(p$width) || is.null(p$height)) {
        return(NULL)
      }
      size <- c(width = p$width, height = p$height)
      attr(size, "base") <- p$microscopy$affine
      return(size)
    }
  }
  NULL
}

# The box of the points of a section, `c(x0, x1, y0, y1)`, from the manifest.
eng_spatial_box <- function(section) {
  b <- section$bounds
  if (length(b) < 2L || is.null(b[[1L]]) || is.null(b[[2L]])) {
    return(NULL)
  }
  as.numeric(c(unlist(b[[1L]]), unlist(b[[2L]])))
}

# BI-P14 (what the schema cannot say) and BI-P11 (the points that fall outside
# a picture once it is placed). Assembly uses the whole section for placement
# and the region for clipping, so only cells of that region need coverage.
eng_spatial_picture_issues <- function(add, sp, sections, st) {
  for (img in sp[["images"]]) {
    label <- img$label
    section <- eng_spatial_section_of(sections, img$section)
    if (!is.null(img$url)) next
    if (is.null(img$file)) {
      eng_spatial_source_picture(add, img, section, st)
      next
    }
    if (is.null(section)) {
      next
    }
    size <- eng_spatial_picture_size(st$pictures, img$section, label)
    box <- eng_spatial_box(section)
    if (is.null(size) || is.null(box)) {
      next
    }
    xy <- if (is.function(st$points)) st$points(section$id)
    if (!is.null(img$region)) {
      if (!is.function(st$roi) || is.null(xy)) next
      rows <- st$roi(section, sp[["roi_column"]], img$region)
      if (is.null(rows)) next
      xy <- xy[rows, , drop = FALSE]
      if (nrow(xy) < 2L || any(apply(xy, 2, function(x) diff(range(x))) == 0)) {
        add(
          "BI-P15", "spatial.images",
          sprintf("ROI '%s' spans no area in section '%s'", img$region, img$section),
          sprintf("%s/%s:empty", img$section, img$region)
        )
        next
      }
    }
    placed <- tryCatch(
      eng_spatial_affine(
        img$range,
        size[["width"]],
        size[["height"]],
        box,
        img$align,
        base_affine = attr(size, "base"),
        halvings = if (is.null(attr(size, "base"))) {
          eng_spatial_halvings(size[["width"]], size[["height"]])
        } else 0L,
        source_y_axis = section$source_y_axis
      ),
      eng_bad_recipe = function(e) conditionMessage(e)
    )
    if (is.character(placed)) {
      add(
        "BI-P14",
        "spatial.images",
        sprintf("picture '%s' of section '%s': %s", label, img$section, placed),
        sprintf("%s/%s:%s", img$section, label, placed)
      )
      next
    }
    eng_spatial_outside(add, img, section, placed, xy)
  }
  invisible(NULL)
}

# A picture the source has: only its alignment can be changed (BI-P14), and
# when it is, the picture is where the alignment puts it (BI-P11).
eng_spatial_source_picture <- function(add, img, section, st) {
  if (!is.null(img$range) || !is.null(img$region)) {
    add(
      "BI-P14",
      "spatial.images",
      sprintf(
        "picture '%s' of section '%s' is one the source has: only its alignment can be changed",
        img$label,
        img$section
      ),
      sprintf("%s/%s:source", img$section, img$label)
    )
    return(invisible(NULL))
  }
  align <- img$align[setdiff(names(img$align), "opacity")]
  if (is.null(section) || !length(align)) {
    return(invisible(NULL))
  }
  own <- Filter(function(i) identical(i$label, img$label), section$images)
  if (!length(own)) {
    return(invisible(NULL))
  }
  own <- own[[1L]]
  level <- own$levels[[1L]]
  affine <- as.numeric(unlist(own$affine))
  if (length(affine) != 6L || is.null(level$width) || is.null(level$height)) {
    return(invisible(NULL))
  }
  moved <- tryCatch(
    eng_spatial_align(affine, level$width, level$height, align),
    eng_bad_recipe = function(e) NULL
  )
  if (is.null(moved)) {
    return(invisible(NULL))
  }
  eng_spatial_outside(
    add,
    img,
    section,
    list(affine = moved, width0 = level$width, height0 = level$height),
    if (is.function(st$points)) st$points(section$id)
  )
}

# BI-P11: how many points of the section are outside the picture as placed.
# Include the mapping even if two different placements miss the same count.
eng_spatial_outside <- function(add, img, section, placed, xy) {
  if (is.null(xy) || !nrow(xy)) {
    return(invisible(NULL))
  }
  inside <- eng_spatial_inside(
    placed$affine,
    placed$width0,
    placed$height0,
    xy[, 1L],
    xy[, 2L],
    tol = ENG_INSIDE_TOLERANCE
  )
  out <- sum(!inside)
  if (!out) {
    return(invisible(NULL))
  }
  add(
    "BI-P11",
    "spatial.images",
    sprintf(
      "%s of the %s cells of section '%s' are outside picture '%s' as it is placed; change its range or its alignment until the picture covers them",
      format(out, big.mark = ","),
      format(nrow(xy), big.mark = ","),
      section$name %||% img$section,
      img$label
    ),
    sprintf(
      "%s/%s:%d/%d@%s", img$section, img$label, out, nrow(xy),
      paste(sprintf("%.17g", placed$affine), collapse = ",")
    )
  )
  invisible(NULL)
}
