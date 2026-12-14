# The manifest maps image pixels to section units. Xenium CSVs map to
# 0.2125-micrometre pixels. MERSCOPE files map micrometres to image pixels.
eng_image_registration <- function(reg) {
  if (is.null(reg)) return(NULL)
  if (is.null(names(reg))) {
    a <- as.numeric(unlist(reg))
    if (length(a) != 6L || !all(is.finite(a)) || a[1] * a[4] == a[2] * a[3]) {
      eng_abort("registration needs a nonsingular affine", class = "eng_bad_recipe")
    }
    return(a)
  }
  path <- eng_attach_path(reg$file)
  lines <- readLines(path, warn = FALSE, n = 4L)
  rows <- strsplit(trimws(lines), "[,[:space:]]+")
  if (length(rows) != 3L || any(lengths(rows) != 3L)) {
    eng_abort("registration needs three rows of three numbers", class = "eng_bad_recipe")
  }
  m <- matrix(suppressWarnings(as.numeric(unlist(rows))), 3L, byrow = TRUE)
  if (!all(is.finite(m)) || !all(m[3, ] == c(0, 0, 1))) {
    eng_abort("registration needs a finite affine matrix", class = "eng_bad_recipe")
  }
  inv <- tryCatch(solve(m), error = function(e) NULL)
  if (is.null(inv)) eng_abort("singular registration matrix", class = "eng_bad_recipe")
  if (identical(reg$format, "xenium")) {
    return(as.numeric(m[1:2, ] * 0.2125))
  }
  as.numeric(inv[1:2, ])
}

# Use the dimensions of the already open reader. Never decode a whole image
# to decide placement. A supplied range or registration always takes priority.
eng_image_placement <- function(spec, src, label) {
  p <- spec$placement
  if (is.null(p)) return(cnx_tiled_affine(spec$affine, src, label))
  base <- p$registration
  if (is.null(base) && is.null(p$range)) {
    p$range <- list(mode = "pixels")
    ps <- src$physical_size
    if (!is.null(ps) && ps$unit %in% names(CNX_UNIT_MICROMETRES)) {
      physical <- cnx_tiled_affine("physical", src, label)
      origin <- physical[5:6]
      end <- origin + c(src$width, src$height) * physical[c(1, 4)]
      box <- p$box
      if (identical(p$axis, "up")) box[3:4] <- -rev(box[3:4])
      if (all(is.finite(box)) && all(box[c(1, 3)] >= origin) &&
          all(box[c(2, 4)] <= end)) {
        base <- physical
        if (identical(p$axis, "up")) base[c(4, 6)] <- -base[c(4, 6)]
      }
    }
  }
  eng_spatial_affine(
    p$range, src$width, src$height, p$box, p$align,
    base_affine = base, source_y_axis = p$axis
  )$affine
}

# Embedded TIFFs and local image trees use the copy step. Link and URL
# pictures have no payload. Sort and deduplicate references so changing a
# caption, channel, display order or section does not invalidate the copy.
eng_image_files <- function(dataset) {
  files <- list()
  for (img in dataset$spatial$images) {
    ref <- img$file
    if (is.null(ref) || isTRUE(img$link)) next
    if (is.null(ref$identity$files) && is.na(cnx_tiled_extension(ref$path))) next
    key <- eng_key_hash(eng_key_text(ref))
    files[[key]] <- ref
  }
  files[sort(names(files))]
}

eng_run_images <- function(ctx) {
  refs <- eng_image_files(ctx$dataset)
  results <- lapply(names(refs), function(key) {
    ref <- refs[[key]]
    from <- eng_attach_path(ref)
    if (dir.exists(from)) {
      path <- paste0(key, if (endsWith(tolower(from), ".zarr")) ".zarr" else ".images")
      members <- cnx_tree_files(from)
      copied <- cnx_copy_files(ctx$dir, path, file.path(from, members), members)
      seconds <- attr(copied, "seconds")
      report <- list(
        bytes = sum(copied$bytes), copy_seconds = seconds[["copy"]],
        hash_seconds = seconds[["hash"]],
        hashes = as.list(stats::setNames(copied$hash, copied$path))
      )
    } else {
      path <- paste0(key, cnx_tiled_extension(from))
      report <- cnx_copy_stream(from, file.path(ctx$dir, path))
    }
    eng_attach_path(ref)
    c(list(path = path), report)
  })
  names(results) <- names(refs)
  cnx_write_json(ctx$dir, "images.json", results)
  invisible(NULL)
}

eng_cached_images <- function(pictures, dir, images) {
  if (is.null(dir)) return(pictures)
  reports <- cnx_read_json(file.path(dir, "images.json"))
  for (i in seq_along(pictures)) {
    p <- pictures[[i]]
    if (is.null(p$file) || isTRUE(p$link)) next
    for (img in images) {
      if (!identical(img$file$path, p$file)) next
      key <- eng_key_hash(eng_key_text(img$file))
      report <- reports[[key]]
      if (is.null(report)) next
      file <- file.path(dir, basename(report$path))
      tree <- !is.null(report$hashes)
      if (!file.exists(file) || (tree && !dir.exists(file)) ||
          (!tree && file.size(file) != report$bytes)) {
        eng_abort("incomplete image cache entry", class = "eng_bad_plan")
      }
      pictures[[i]]$file <- file
      pictures[[i]]$cached_hash <- report[["hash"]]
      pictures[[i]]$cached_members <- report$hashes
      break
    }
  }
  pictures
}
