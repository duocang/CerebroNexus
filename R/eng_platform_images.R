# Source metadata is a map of section names to labelled image references.
# Keep references outside the fragment so the recipe's images step, rather
# than ingest, owns all copying and invalidation of the original files.
eng_platform_refs <- function(src, source) {
  metadata <- src$misc()
  refs <- metadata[["cerebro_spatial_images"]] %||% metadata[["spatial_images"]]
  if (!is.list(refs) || !length(refs)) return(NULL)
  out <- list()
  for (section in names(refs)) {
    if (!is.list(refs[[section]])) next
    for (label in names(refs[[section]])) {
      entry <- refs[[section]][[label]]
      if (!is.list(entry)) next
      ref <- entry[["histology_image_ref"]] %||% entry
      if (!is.list(ref) || !is.character(ref$path) || length(ref$path) != 1L) next
      path <- ref$path
      if (is.na(path) || !nzchar(path) || grepl("://", path)) next
      if (!fs::is_absolute_path(path) && !is.null(source$path)) {
        path <- file.path(dirname(source$path), path)
      }
      if (is.character(ref$registration) && length(ref$registration) == 1L &&
          !fs::is_absolute_path(ref$registration)) {
        ref$registration <- file.path(dirname(path), ref$registration)
      }
      if (dir.exists(path) && length(list.files(path, "fov_positions_file[.]csv$"))) {
        out <- c(out, eng_cosmx_refs(path, section, entry$roi_field %||% "fov"))
        next
      }
      reg <- ref$registration %||% ref$alignment
      if (is.matrix(reg)) {
        if (!identical(dim(reg), c(3L, 3L)) || !all(is.finite(reg)) ||
            !all(reg[3, ] == c(0, 0, 1))) {
          eng_abort("Expected a 3 by 3 affine alignment", class = "eng_bad_recipe")
        }
        reg <- as.list(as.numeric(solve(reg)[1:2, ]))
      }
      out[[length(out) + 1L]] <- list(
        section = section, label = label, path = path, registration = reg,
        channels = ref$channels, roi_column = entry$roi_field, region = entry$roi_value
      )
    }
  }
  if (length(out)) out
}

eng_platform_folder <- function(path) {
  focus <- file.path(path, "morphology_focus")
  if (dir.exists(focus) &&
      length(list.files(focus, "^morphology_focus_[0-9]+[.]ome[.]tiff?$"))) {
    return(focus)
  }
  single <- file.path(path, "morphology.ome.tif")
  if (file.exists(single)) return(single)
  path
}

eng_platform_registration <- function(path, declared) {
  if (!is.null(declared) && !is.character(declared)) return(declared)
  if (is.null(declared)) {
    stem <- sub("([.]ome)?[.]tiff?$", "", basename(path), ignore.case = TRUE)
    candidates <- file.path(dirname(path), c(
      paste0(stem, "_imagealignment.csv"), "micron_to_mosaic_pixel_transform.csv"
    ))
    mosaic <- grepl("^mosaic", stem, ignore.case = TRUE)
    if (dir.exists(path) && identical(stem, "images")) {
      inside <- file.path(path, basename(candidates[2]))
      if (file.exists(inside)) candidates[2] <- inside
      mosaic <- length(list.files(path, "^mosaic_.*[.]tiff?$", ignore.case = TRUE)) > 0L
    } else if (mosaic && identical(basename(dirname(path)), "images") &&
               !file.exists(candidates[2])) {
      candidates[2] <- file.path(dirname(dirname(path)), basename(candidates[2]))
    }
    if (mosaic && file.exists(candidates[2])) {
      declared <- candidates[2]
    } else if (endsWith(stem, "_he_image") &&
               file.exists(file.path(dirname(path), paste0(stem, "alignment.csv")))) {
      declared <- file.path(dirname(path), paste0(stem, "alignment.csv"))
    } else if (file.exists(candidates[1])) {
      declared <- candidates[1]
    } else {
      return(NULL)
    }
  } else if (!fs::is_absolute_path(declared)) {
    declared <- file.path(dirname(path), declared)
  }
  list(
    format = if (endsWith(declared, "micron_to_mosaic_pixel_transform.csv")) "merscope" else "xenium",
    file = eng_source_ref(declared)
  )
}

eng_platform_defaults <- function(refs, manifest) {
  sections <- manifest$spatial$sections
  if (!length(refs) || !length(sections)) return(NULL)
  out <- list()
  for (ref in refs) {
    sec <- eng_spatial_section_of(sections, ref$section)
    if (is.null(sec)) next
    path <- eng_platform_folder(ref$path)
    img <- list(section = sec$name, label = ref$label, file = eng_source_ref(path))
    img$registration <- eng_platform_registration(path, ref$registration)
    img$channels <- ref$channels
    if (!is.null(ref$region)) {
      if (is.null(ref$roi_column) ||
          (!is.null(out$roi_column) && !identical(out$roi_column, ref$roi_column))) {
        eng_abort("Region images must share one ROI column", class = "eng_bad_recipe")
      }
      out$roi_column <- ref$roi_column
      img$region <- as.character(ref$region)
    }
    out$images <- c(out$images, list(img))
  }
  if (length(out)) out
}

# Only read explicitly declared file names. Visium arrays remain on the
# existing lazy path, and no image pixels are loaded from uns here.
eng_h5_platform_refs <- function(ctx) {
  if (!.h5adHas(ctx, "uns/spatial")) return(NULL)
  out <- list()
  for (section in .h5adChildren(ctx, "uns/spatial")) {
    base <- paste0("uns/spatial/", section, "/metadata/")
    key <- paste0(base, "source_image_path")
    if (!.h5adHas(ctx, key)) next
    path <- .h5adRead(ctx, key)
    if (!is.character(path) || length(path) != 1L || is.na(path) ||
        !nzchar(path) || grepl("://", path)) next
    if (is.na(cnx_tiled_extension(path)) && !endsWith(path, ".zarr")) next
    out[[section]] <- list(Morphology = list(path = as.character(path)))
  }
  if (length(out)) out
}

# CosMx reports the lower left of each field in global pixels. The first
# image row is at the highest y. Store the transform in CNX y-down space.
eng_cosmx_refs <- function(path, section, column) {
  files <- list.files(path, "fov_positions_file[.]csv$", full.names = TRUE)
  bad <- function() eng_abort("Invalid CosMx field positions", class = "eng_bad_recipe")
  if (length(files) != 1L) bad()
  tab <- utils::read.csv(files, stringsAsFactors = FALSE)
  keys <- c("fov", "x_global_px", "y_global_px")
  if (!all(keys %in% names(tab)) || !nrow(tab) ||
      !all(vapply(tab[keys], is.numeric, logical(1))) ||
      !all(is.finite(as.matrix(tab[keys]))) || anyDuplicated(tab$fov) ||
      any(tab$fov != floor(tab$fov) | tab$fov < 0 | tab$fov > .Machine$integer.max)) bad()
  lapply(seq_len(nrow(tab)), function(i) {
    id <- tab$fov[i]
    types <- c("CellComposite", "CellOverlay")
    paths <- file.path(path, types, sprintf("%s_F%03d.jpg", types, id))
    file <- paths[file.exists(paths)][1L]
    if (is.na(file)) eng_abort(sprintf("Missing CosMx FOV %d", id), class = "eng_bad_recipe")
    height <- cnx_image_info(file)$height
    list(
      section = section, label = paste("FOV", id), path = file,
      registration = as.list(c(1, 0, 0, 1, tab$x_global_px[i], -tab$y_global_px[i] - height)),
      roi_column = column, region = as.character(id)
    )
  })
}
