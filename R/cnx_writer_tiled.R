# The writer side of `tiled` pictures (spec 4.8.1, docs/rebuild/cnx-format.md
# 8.1): `add_section(images = list(list(file = , ...)))` with a TIFF file, a
# folder, an OME-Zarr store, or a web address.
#
# Only the headers and the directories of the picture are read, never its first
# level. The files are copied into the data set as they are (cnx_tiled_copy.R)
# and the manifest gets what the Viewer needs to read tiles without opening the
# file: size, sample type, channels, levels, and a tile position index.

CNX_TIFF_EXTENSIONS <- c(".ome.tiff", ".ome.tif", ".qptiff", ".tiff", ".tif")

CNX_COLORMAPS <- c(
  "viridis",
  "magma",
  "inferno",
  "plasma",
  "hot",
  "jet",
  "bone",
  "copper",
  "greys"
)

# How many channels a picture shows before the author chooses (VIV-101).
CNX_TILED_SHOWN <- 4L

# Keys of a channel setting (VIV-112): `label` is the name shown.
CNX_CHANNEL_KEYS <- c("color", "visible", "min", "max", "label", "colormap")

cnx_tiled_extension <- function(file) {
  lower <- tolower(file)
  for (ext in CNX_TIFF_EXTENSIONS) {
    if (endsWith(lower, ext)) {
      return(ext)
    }
  }
  NA_character_
}

# Is this entry of `images` a `tiled` picture rather than a PNG or JPEG? A web
# address, a folder, a TIFF or companion file are; so is anything with `link`.
cnx_image_is_tiled <- function(spec) {
  if (!is.null(spec$url)) {
    return(TRUE)
  }
  file <- spec$file
  if (!is.character(file) || length(file) != 1L || is.na(file)) {
    return(FALSE)
  }
  dir.exists(file) ||
    !is.na(cnx_tiled_extension(file)) ||
    img_is_companion_path(file)
}

# What a `tiled` picture is called when the author gives no label: the file
# name without the extensions that only say what kind of file it is.
cnx_tiled_label <- function(spec) {
  base <- basename(sub("[/\\\\]+$", "", spec$file %||% spec$url))
  ext <- cnx_tiled_extension(base)
  if (!is.na(ext)) {
    base <- substr(base, 1L, nchar(base) - nchar(ext))
  }
  sub("\\.companion\\.ome$", "", base)
}

# Errors of the picture readers keep their code (`image_too_coarse` ...) as the
# first class, so the engine can tell the Builder what to do about the file.
cnx_tiled_reading <- function(expr) {
  tryCatch(
    expr,
    img_error = function(e) {
      cnx_abort(
        conditionMessage(e),
        class = c(class(e)[[1L]], "cnx_bad_image")
      )
    }
  )
}

cnx_tiled_bad <- function(label, why) {
  cnx_abort(
    sprintf("picture %s: %s", deparse(label), why),
    class = "cnx_bad_image"
  )
}

# The checks every kind of picture shares: the keys that only a `tiled` one
# takes are refused for a PNG or JPEG.
cnx_check_rgb_spec <- function(spec, label) {
  for (key in c("region", "channels", "link", "url")) {
    if (!is.null(spec[[key]])) {
      cnx_tiled_bad(
        label,
        sprintf(
          "`%s` is only for a TIFF, OME-Zarr or web-address picture, not a PNG or JPEG",
          key
        )
      )
    }
  }
  invisible(NULL)
}

# -- the affine of a picture -------------------------------------------------

CNX_UNIT_MICROMETRES <- c(
  `µm` = 1,
  um = 1,
  micron = 1,
  nm = 1e-3,
  mm = 1e3,
  cm = 1e4,
  m = 1e6
)

#' The `affine` of a `tiled` picture: 6 numbers, `NULL` for the identity,
#' or `"physical"` to put the picture at its own physical scale.
#'
#' With `"physical"` a pixel is as many micrometres wide and high as the file
#' says (`physical_size`), and an OME-Zarr store's translation (the shift of the
#' first pixel in `coordinateTransformations`) moves the picture by that much.
#' Where a picture goes on a section's cells is decided by the caller (the
#' engine looks at the cells' extent, VIV-06); the writer never guesses.
#' @noRd
cnx_tiled_affine <- function(affine, src, label) {
  if (is.null(affine)) {
    return(c(1, 0, 0, 1, 0, 0))
  }
  if (identical(affine, "physical")) {
    ps <- src$physical_size
    if (is.null(ps)) {
      cnx_tiled_bad(
        label,
        "`affine = \"physical\"` needs the file to say how large a pixel is"
      )
    }
    per <- unname(CNX_UNIT_MICROMETRES[ps$unit])
    if (is.na(per)) {
      cnx_tiled_bad(
        label,
        sprintf("the pixel size is in %s, which is not a length", ps$unit)
      )
    }
    move <- c(0, 0)
    tr <- src$zarr$transform
    if (!is.null(tr)) {
      n <- length(tr$translation)
      move <- c(tr$translation[[n]], tr$translation[[n - 1L]])
    }
    return(c(ps$x * per, 0, 0, ps$y * per, move[[1L]] * per, move[[2L]] * per))
  }
  cnx_image_affine(affine, label)
}

# -- channels ----------------------------------------------------------------

cnx_tiled_colour <- function(value) {
  if (!is.character(value) || length(value) != 1L || is.na(value)) {
    return(NULL)
  }
  rgb <- tryCatch(grDevices::col2rgb(value), error = function(e) NULL)
  if (is.null(rgb)) {
    return(NULL)
  }
  sprintf("#%02x%02x%02x", rgb[[1L]], rgb[[2L]], rgb[[3L]])
}

# One channel's own settings checked and merged over what the file says.
cnx_tiled_apply_setting <- function(channel, setting, label) {
  name <- channel$name
  bad <- function(why) {
    cnx_tiled_bad(label, sprintf("channel `%s` %s", name, why))
  }
  if (is.null(setting)) {
    return(channel)
  }
  if (!is.list(setting) || (length(setting) && is.null(names(setting)))) {
    cnx_tiled_bad(
      label,
      sprintf(
        "the settings of channel `%s` must be a list of %s",
        name,
        paste(CNX_CHANNEL_KEYS, collapse = ", ")
      )
    )
  }
  unknown <- setdiff(names(setting), CNX_CHANNEL_KEYS)
  if (length(unknown)) {
    bad(sprintf(
      "has the unknown setting %s; the settings are %s",
      paste0("`", unknown, "`", collapse = ", "),
      paste(CNX_CHANNEL_KEYS, collapse = ", ")
    ))
  }
  if (!is.null(setting[["color"]])) {
    colour <- cnx_tiled_colour(setting[["color"]])
    if (is.null(colour)) {
      bad("has an invalid colour")
    }
    channel$color <- colour
  }
  if (!is.null(setting[["visible"]])) {
    if (
      !is.logical(setting[["visible"]]) ||
        length(setting[["visible"]]) != 1L ||
        is.na(setting[["visible"]])
    ) {
      bad("`visible` must be TRUE or FALSE")
    }
    channel$visible <- setting[["visible"]]
  }
  for (key in c("min", "max")) {
    v <- setting[[key]]
    if (!is.null(v)) {
      if (!is.numeric(v) || length(v) != 1L || !is.finite(v)) {
        bad(sprintf("`%s` must be one number", key))
      }
      channel[[key]] <- as.numeric(v)
    }
  }
  if (!is.null(setting[["label"]])) {
    if (
      !is.character(setting[["label"]]) ||
        length(setting[["label"]]) != 1L ||
        is.na(setting[["label"]]) ||
        !nzchar(setting[["label"]])
    ) {
      bad("`label` must be a name")
    }
    channel$name <- setting[["label"]]
  }
  if (!is.null(setting[["colormap"]])) {
    if (
      !is.character(setting[["colormap"]]) ||
        length(setting[["colormap"]]) != 1L ||
        !setting[["colormap"]] %in% CNX_COLORMAPS
    ) {
      bad(sprintf(
        "`colormap` must be one of %s",
        paste(CNX_COLORMAPS, collapse = ", ")
      ))
    }
    channel$colormap <- setting[["colormap"]]
  }
  if (!(channel$min < channel$max)) {
    bad("min must be below max")
  }
  channel
}

#' The manifest's `channels` of a picture: what the file says, with the window
#' each starts with, then what the author set (VIV-112).
#'
#' `settings` is `NULL` (the first four channels are shown, the others hidden),
#' a vector of the names of the channels to show, or a named list by channel
#' name of lists with some of `color`, `visible`, `min`, `max`, `label` and
#' `colormap`; a channel the list does not name is hidden.
#' @noRd
cnx_tiled_channels <- function(src, windows, settings, label) {
  from_file <- src$channels
  n <- length(from_file)
  channels <- lapply(seq_len(n), function(i) {
    own <- windows[[i]]
    file_window <- c(from_file[[i]]$min, from_file[[i]]$max)
    w <- if (length(file_window) == 2L) {
      file_window
    } else if (!is.null(own)) {
      own
    } else {
      img_dtype_range(src$dtype)
    }
    list(
      name = from_file[[i]]$name,
      color = from_file[[i]]$color,
      visible = i <= CNX_TILED_SHOWN,
      min = w[[1L]],
      max = w[[2L]],
      colormap = NULL
    )
  })
  names_in_file <- vapply(channels, function(ch) ch$name, "")
  if (isTRUE(src$rgb)) {
    if (!is.null(settings)) {
      cnx_tiled_bad(
        label,
        "a colour picture (RGB) is one channel; it has no channel settings"
      )
    }
    channels[[1L]]$min <- 0
    channels[[1L]]$max <- 255
    return(channels)
  }
  if (!is.null(settings)) {
    if (is.character(settings) && is.null(names(settings))) {
      settings <- stats::setNames(
        rep(list(NULL), length(settings)),
        settings
      )
    }
    if (
      !is.list(settings) ||
        is.null(names(settings)) ||
        anyNA(names(settings)) ||
        any(!nzchar(names(settings)))
    ) {
      cnx_tiled_bad(
        label,
        "`channels` is a vector of channel names or a list named by channel"
      )
    }
    if (anyDuplicated(names(settings))) {
      cnx_tiled_bad(
        label,
        sprintf(
          "channel `%s` is named twice in `channels`",
          names(settings)[duplicated(names(settings))][[1L]]
        )
      )
    }
    missing <- setdiff(names(settings), names_in_file)
    if (length(missing)) {
      cnx_tiled_bad(
        label,
        sprintf(
          "has no channel `%s`; it has %s",
          missing[[1L]],
          paste(names_in_file, collapse = ", ")
        )
      )
    }
    for (i in seq_len(n)) {
      mentioned <- names_in_file[[i]] %in% names(settings)
      channels[[i]]$visible <- mentioned
      if (mentioned) {
        channels[[i]]$visible <- TRUE
        channels[[i]] <- cnx_tiled_apply_setting(
          channels[[i]],
          settings[[names_in_file[[i]]]],
          label
        )
      }
    }
  }
  shown <- vapply(channels, function(ch) ch$name, "")
  if (anyDuplicated(shown)) {
    cnx_tiled_bad(
      label,
      sprintf(
        "the channel name `%s` is used twice",
        shown[duplicated(shown)][[1L]]
      )
    )
  }
  channels
}

# -- the entry of one picture ------------------------------------------------

cnx_tiled_levels <- function(src) {
  lapply(src$levels, function(l) {
    list(
      width = as.integer(l$width),
      height = as.integer(l$height),
      tile_w = as.integer(l$tile_w),
      tile_h = as.integer(l$tile_h),
      compression = as.integer(l$compression),
      predictor = as.integer(l$predictor),
      photometric = as.integer(l$photometric),
      strips = as.integer(l$strips),
      strip_h = as.integer(l$strip_h)
    )
  })
}

cnx_tiled_physical <- function(ps) {
  if (is.null(ps)) {
    return(NULL)
  }
  list(x = ps$x, y = ps$y, z = ps$z, unit = ps$unit)
}

# Where the copy's files are, so that the tiles of the coarsest level can be
# read from them (the source is read once, by the copy).
cnx_tiled_windows <- function(src, parts, paths, open_path) {
  if (identical(src$format, "ome-zarr")) {
    again <- img_zarr_open(open_path)
    on.exit(again$close(), add = TRUE)
    return(img_zarr_windows(again))
  }
  if (isTRUE(src$rgb)) {
    return(vector("list", length(src$channels)))
  }
  img_tiff_windows(src, parts, paths)
}

# The windows that R could not read are named in build.json.
cnx_tiled_note_defaults <- function(
  st,
  sid,
  iid,
  windows,
  src,
  reason = "R does not decode the compression of the coarsest level"
) {
  none <- which(vapply(windows, is.null, NA))
  if (length(none) && !isTRUE(src$rgb)) {
    st$notes[["channel_windows"]] <- c(
      st$notes[["channel_windows"]],
      list(list(
        section = sid,
        picture = iid,
        channels = as.integer(none),
        window = "range of the sample type",
        reason = reason
      ))
    )
  }
  invisible(NULL)
}

# A web address as a picture: the reader that asks the server for byte ranges
# is the remote reader (R/img_remote_*.R).
cnx_tiled_url_check <- function(url, label) {
  ok <- is.character(url) &&
    length(url) == 1L &&
    !is.na(url) &&
    grepl("^https?://[^/@?#]+([/?#].*)?$", url)
  if (!ok) {
    cnx_tiled_bad(
      label,
      "`url` must be an http or https address without a user name or password"
    )
  }
  invisible(url)
}

#' One `tiled` entry of `images` of `add_section()`: `list(file | url, label,
#' affine, roi, region, channels, link)`. Returns the manifest entry.
#' @noRd
cnx_tiled_image <- function(st, sid, spec, root) {
  label <- spec$label %||% cnx_tiled_label(spec)
  if (!is.null(spec$url) && !is.null(spec$file)) {
    cnx_tiled_bad(label, "give `file` or `url`, not both")
  }
  if (
    !is.null(spec$link) &&
      !(is.logical(spec$link) && length(spec$link) == 1L && !is.na(spec$link))
  ) {
    cnx_tiled_bad(label, "`link` must be TRUE or FALSE")
  }
  link <- isTRUE(spec$link)
  if (link && !is.null(spec$url)) {
    cnx_tiled_bad(
      label,
      "a web address is not copied, so `link` does not apply"
    )
  }
  if (
    !is.null(spec$region) &&
      !(is.character(spec$region) &&
        length(spec$region) == 1L &&
        !is.na(spec$region))
  ) {
    cnx_tiled_bad(label, "`region` must be one value of the region column")
  }
  cnx_claim_name(st, paste0("image:", sid), label)
  iid <- cnx_next_id(st, paste0("image:", sid))
  roi <- cnx_image_roi(spec$roi, label)
  if (!is.null(spec$url)) {
    return(cnx_tiled_remote(st, sid, iid, spec, label, roi))
  }
  file <- spec$file
  if (
    !is.character(file) ||
      length(file) != 1L ||
      is.na(file) ||
      !file.exists(file)
  ) {
    cnx_tiled_bad(label, "`file` must be an existing file or folder")
  }
  file <- normalizePath(file, winslash = "/", mustWork = TRUE)
  src <- cnx_tiled_reading(img_open(file))
  on.exit(src$close(), add = TRUE)
  affine <- eng_image_placement(spec, src, label)
  dir <- sprintf("%s/%s", root, iid)
  src_dir <- paste0(dir, "/src")
  single <- src$format %in% c("ome-tiff", "tiff", "qptiff")
  if (link && !single) {
    cnx_tiled_bad(
      label,
      sprintf(
        "only one TIFF file can be linked (this is %s); leave `link` off to copy the %s into the data set",
        src$format,
        if (identical(src$format, "ome-zarr")) "store" else "files"
      )
    )
  }

  # the files: copied in place, or only measured and named
  copy_seconds <- c(copy = 0, hash = 0)
  files <- character()
  bytes <- 0
  parts <- NULL
  tiff_family <- !identical(src$format, "ome-zarr")
  if (link) {
    paths <- src$path
    open_path <- src$path
    res <- NULL
    bytes <- file.size(src$path)
    source <- list(
      format = src$format,
      res = NULL,
      url = NULL,
      link = list(path = src$path, bytes = bytes)
    )
    files <- src$path
  } else if (single) {
    to <- sprintf("%s/image%s", src_dir, cnx_tiled_extension(src$path))
    dest <- cnx_full_path(st$tmp, to)
    if (!is.null(spec$cached_hash)) {
      dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
    }
    if (!is.null(spec$cached_hash) && cnx_hard_link(src$path, dest)) {
      copied <- list(bytes = file.size(dest), hash = spec$cached_hash)
      copy_seconds <- c(copy = 0, hash = 0)
    } else {
      copied <- cnx_copy_files(st$tmp, src_dir, src$path, basename(to))
      copy_seconds <- attr(copied, "seconds")
    }
    res <- cnx_resource(
      to,
      "tiff",
      bytes = copied$bytes[[1L]],
      hash = copied$hash[[1L]],
      codec = "none"
    )
    paths <- cnx_full_path(st$tmp, to)
    open_path <- paths
    bytes <- copied$bytes[[1L]]
    files <- src$path
    source <- list(format = src$format, res = res, url = NULL, link = NULL)
  } else {
    from <- if (tiff_family) {
      src$files
    } else {
      cnx_tree_files(src$path)
    }
    members <- if (tiff_family) basename(from) else from
    if (!tiff_family) {
      from <- file.path(src$path, from)
    }
    if (anyDuplicated(members)) {
      cnx_tiled_bad(
        label,
        sprintf(
          "two of its files are both called `%s`; the files of a picture keep their names, so they must differ",
          members[duplicated(members)][[1L]]
        )
      )
    }
    copied <- cnx_copy_files(st$tmp, src_dir, from, members, cached = spec$cached_members)
    copy_seconds <- attr(copied, "seconds")
    res <- cnx_describe_tree(st$tmp, src_dir, copied)
    bytes <- sum(copied$bytes)
    files <- from
    paths <- cnx_full_path(st$tmp, src_dir)
    open_path <- paths
    source <- list(format = src$format, res = res, url = NULL, link = NULL)
  }

  # the tile index, from the source's directories; its file numbers follow the
  # order of the tree index
  index <- NULL
  file_order <- NULL
  if (tiff_family) {
    if (!single) {
      file_order <- sort(basename(src$files), method = "radix")
    }
    parts <- cnx_tiled_reading(img_tiff_index_parts(src, file_order))
    index <- cnx_write_packed(
      st$tmp,
      sprintf("%s/tiles.bin", dir),
      list(
        offsets = list(x = parts$offsets, dtype = "f64"),
        counts = list(x = parts$counts, dtype = "u32"),
        dirs = list(x = parts$dirs, dtype = "u32"),
        tables = list(x = as.integer(parts$tables), dtype = "u8")
      )
    )
    if (!single) {
      paths <- file.path(cnx_full_path(st$tmp, src_dir), file_order)
    }
  }
  windows <- cnx_tiled_windows(src, parts, paths, open_path)
  cnx_tiled_note_defaults(st, sid, iid, windows, src)
  cnx_tiled_entry(
    st,
    sid,
    iid,
    spec,
    label,
    roi,
    src,
    source,
    affine,
    windows,
    index,
    link = link,
    files = length(files),
    bytes = bytes,
    copy_seconds = copy_seconds
  )
}

# A picture on the web (spec 4.8.1, decision 28): nothing is copied, the
# manifest keeps the address; the file's directories are read through byte
# ranges from a host the writer was allowed (`options(cerebro.remote_image_hosts)`,
# the recipe's `output.remote_image_hosts`). There is no tile index (the Viewer
# reads the directories again) and no channel window is measured: the pixels
# are not fetched, so the windows are the range of the sample type.
cnx_tiled_remote <- function(st, sid, iid, spec, label, roi) {
  cnx_tiled_url_check(spec$url, label)
  hosts <- tryCatch(
    img_check_hosts(getOption("cerebro.remote_image_hosts")),
    img_bad_hosts = function(e) {
      cnx_tiled_bad(label, conditionMessage(e))
    }
  )
  src <- cnx_tiled_reading(img_tiff_open_remote(spec$url, hosts))
  on.exit(src$close(), add = TRUE)
  affine <- eng_image_placement(spec, src, label)
  windows <- vector("list", length(src$channels))
  cnx_tiled_note_defaults(
    st,
    sid,
    iid,
    windows,
    src,
    reason = "the picture is on the web and its pixels are not read when the data set is made"
  )
  cnx_tiled_entry(
    st,
    sid,
    iid,
    spec,
    label,
    roi,
    src,
    list(format = src$format, res = NULL, url = spec$url, link = NULL),
    affine,
    windows,
    index = NULL,
    link = FALSE,
    files = 0L,
    bytes = 0,
    copy_seconds = c(copy = 0, hash = 0)
  )
}

# The manifest entry of a `tiled` picture and its line in the build report.
cnx_tiled_entry <- function(
  st,
  sid,
  iid,
  spec,
  label,
  roi,
  src,
  source,
  affine,
  windows,
  index,
  link,
  files,
  bytes,
  copy_seconds
) {
  channels <- cnx_tiled_channels(src, windows, spec$channels, label)

  st$notes[["images"]] <- c(
    st$notes[["images"]],
    list(list(
      section = sid,
      picture = iid,
      label = label,
      format = src$format,
      link = link,
      files = files,
      bytes = bytes,
      copy_seconds = round(unname(copy_seconds[["copy"]]), 3),
      hash_seconds = round(unname(copy_seconds[["hash"]]), 3)
    ))
  )
  entry <- list(
    id = iid,
    label = label,
    kind = "tiled",
    affine = I(affine),
    source = source,
    width = as.integer(src$width),
    height = as.integer(src$height),
    dtype = src$dtype,
    samples = as.integer(src$samples),
    rgb = isTRUE(src$rgb),
    byte_order = src$byte_order,
    size_z = as.integer(src$size_z),
    size_t = as.integer(src$size_t),
    physical_size = cnx_tiled_physical(src$physical_size),
    channels = unname(channels),
    levels = cnx_tiled_levels(src),
    region = spec$region,
    index = index,
    roi = if (is.null(roi)) NULL else I(roi)
  )
  entry$opacity <- cnx_image_opacity(spec$opacity, label)
  entry
}

# A picture that belongs to a region (CosMx: one picture per field of view) names
# a value of the region column the data set declared with `set_spatial()`.
cnx_check_image_regions <- function(st) {
  sp <- st$parts$spatial
  for (section in sp$sections) {
    for (img in section$images) {
      region <- img$region
      if (!identical(img$kind, "tiled") || is.null(region)) {
        next
      }
      column <- sp$roi_column
      if (is.null(column)) {
        cnx_abort(
          sprintf(
            "picture %s of section %s belongs to the region %s, but the data set has no region column; call set_spatial(roi_column = )",
            deparse(img$label),
            deparse(section$name),
            deparse(region)
          ),
          class = "cnx_bad_image"
        )
      }
      for (entry in st$parts$meta) {
        if (
          identical(entry$name, column) &&
            !is.null(entry$levels) &&
            !region %in% entry$levels
        ) {
          cnx_abort(
            sprintf(
              "picture %s of section %s belongs to the region %s, which is not a value of the column %s",
              deparse(img$label),
              deparse(section$name),
              deparse(region),
              deparse(column)
            ),
            class = "cnx_bad_image"
          )
        }
      }
    }
  }
  invisible(NULL)
}
