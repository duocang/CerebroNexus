# Describing a TIFF picture without reading its pixels (spec 4.8.1): size,
# sample type, channels, physical pixel size and the levels. The description
# `img_tiff_open()` returns is the one the writer puts in the manifest and the
# tile index is built from.

# The files a picture is read from: one opened state per file, kept until
# `close()`.
#
# `opener` makes the handle of a path (`img_file_open`, or `img_remote_open` for
# the addresses of a picture on the web, `remote`).
img_tiff_files <- function(opener = img_file_open, remote = FALSE) {
  states <- new.env(parent = emptyenv())
  handles <- list()
  list(
    remote = remote,
    open = function(path) {
      if (!remote) {
        path <- normalizePath(path, winslash = "/", mustWork = TRUE)
      }
      state <- states[[path]]
      if (is.null(state)) {
        h <- opener(path)
        handles[[length(handles) + 1L]] <<- h
        state <- img_tiff_state(path, h)
        states[[path]] <- state
      }
      state
    },
    get = function(path) states[[path]],
    close = function() {
      for (h in handles) {
        h$close()
      }
      handles <<- list()
      invisible(NULL)
    }
  )
}

# The file a plane belongs to when the OME-XML of `state` puts it elsewhere. It
# sits next to the file that names it.
img_tiff_sibling <- function(files, state, name) {
  target <- img_tiff_neighbour(files, state$path, name)
  if (!files$remote && !file.exists(target)) {
    img_abort(
      sprintf(
        "%s is one file of a multi-file OME-TIFF; `%s` must sit next to it.",
        state$context,
        basename(name)
      ),
      "image_missing",
      file = basename(name)
    )
  }
  files$open(target)
}

# The path (or web address) of the file `name` that sits next to `path`.
img_tiff_neighbour <- function(files, path, name) {
  if (files$remote) {
    paste0(
      sub("[^/]*$", "", path),
      utils::URLencode(basename(name), reserved = TRUE)
    )
  } else {
    file.path(dirname(path), basename(name))
  }
}

# The pixel size of a picture, as `list(x, y, unit, z)` (`z` only when the file
# gives a spacing of z planes), or NULL.
img_tiff_physical <- function(primary) {
  ome <- primary$ome
  physical <- if (
    !is.null(ome) && is.finite(ome$physical_x) && ome$physical_x > 0
  ) {
    list(
      x = ome$physical_x,
      y = if (is.finite(ome$physical_y) && ome$physical_y > 0) {
        ome$physical_y
      } else {
        ome$physical_x
      },
      unit = ome$physical_unit
    )
  } else if (!is.null(primary$qpi$micrometres)) {
    list(
      x = primary$qpi$micrometres,
      y = primary$qpi$micrometres,
      unit = "µm"
    )
  } else {
    NULL
  }
  if (
    !is.null(physical) &&
      !is.null(ome) &&
      is.finite(ome$physical_z) &&
      ome$physical_z > 0
  ) {
    physical$z <- ome$physical_z
  }
  physical
}

# Names and colours of the channels. A name that is missing is "Channel i" ("RGB"
# for an RGB picture); a colour that is missing comes from the default palette.
# A file of three unnamed, uncoloured 8-bit channels is an RGB picture that a
# writer split into planes (Bio-Formats does, for an H&E): red, green, blue.
img_tiff_channels <- function(places, rgb, dtype) {
  n_channels <- length(places)
  names <- vapply(
    seq_len(n_channels),
    function(i) {
      name <- places[[i]]$name
      if (is.null(name) || !nzchar(name)) {
        if (rgb) "RGB" else paste("Channel", i)
      } else {
        name
      }
    },
    character(1)
  )
  defaults <- img_default_colors(n_channels)
  split_rgb <- !rgb &&
    n_channels == 3L &&
    length(unique(vapply(places, function(p) p$state$path, ""))) == 1L &&
    identical(dtype, "u8") &&
    all(vapply(
      places,
      function(p) is.null(p$name) && is.null(p$color),
      logical(1)
    ))
  if (split_rgb) {
    defaults <- c("#ff0000", "#00ff00", "#0000ff")
    names <- c("Red", "Green", "Blue")
  }
  names <- img_unique_names(names)
  lapply(seq_len(n_channels), function(i) {
    list(name = names[[i]], color = places[[i]]$color %||% defaults[[i]])
  })
}

# The picture made of the placed channels `places` (see `img_tiff_place()`):
# `primary` is the state (or, for a companion file, a stand-in) that carries the
# description, `declared_stack` the z and t planes its file declared.
img_tiff_assemble <- function(
  files,
  places,
  primary,
  rgb,
  declared_stack,
  format
) {
  context <- primary$context
  pyramid <- img_tiff_pyramid(places, context)
  # The planes of z and t are found again in the layout the first channel's
  # pyramid has.
  stack <- NULL
  if (!is.null(declared_stack) && pyramid$layout %in% c("sub", "by_level")) {
    stack <- declared_stack
    stack$layout <- pyramid$layout
    stack$stride <- pyramid$stride
  }
  first <- pyramid$levels[[1L]]
  paths <- vapply(places, function(p) p$state$path, character(1))
  file_paths <- unique(c(primary$path, paths))
  headers <- lapply(file_paths, function(path) files$get(path)$header)
  pixels <- Filter(Negate(is.null), headers)[[1L]]
  list(
    format = format,
    path = primary$path,
    files = file_paths,
    headers = headers,
    channel_file = match(paths, file_paths),
    width = first$width,
    height = first$height,
    dtype = first$dtype,
    samples = first$samples,
    rgb = rgb,
    byte_order = pixels$endian,
    size_z = stack$size_z %||% 1L,
    size_t = stack$size_t %||% 1L,
    channels = img_tiff_channels(places, rgb, first$dtype),
    physical_size = img_tiff_physical(primary),
    levels = pyramid$levels,
    places = places,
    per_channel = pyramid$per_channel,
    stack = stack
  )
}

# The picture of one TIFF file (an OME-TIFF, a plain or a QPTIFF), read from its
# directories. The channels named in other files of a multi-file set are opened
# next to it; a part that only holds pixels is read through its master file.
img_tiff_single <- function(files, path, follow = TRUE) {
  primary <- files$open(path)
  master <- img_ome_binary_only(primary$xml)
  if (!is.null(master)) {
    return(img_tiff_follow_master(files, primary, master, follow))
  }
  declared <- img_tiff_file_channels(primary)
  places <- list()
  for (i in seq_along(declared$ifds)) {
    owner <- if (is.na(declared$files[[i]])) {
      primary
    } else {
      img_tiff_sibling(files, primary, declared$files[[i]])
    }
    if (declared$ifds[[i]] >= length(owner$main)) {
      img_abort(
        sprintf(
          "%s declares more planes than it holds; it may be incomplete.",
          owner$context
        ),
        "image_corrupt"
      )
    }
    places[[length(places) + 1L]] <- img_tiff_place(
      owner,
      declared$ifds[[i]],
      declared$names[[i]],
      declared$colors[[i]]
    )
  }
  format <- if (!is.null(primary$qpi)) {
    "qptiff"
  } else if (!is.null(primary$ome)) {
    "ome-tiff"
  } else {
    "tiff"
  }
  if (any(!is.na(declared$files))) {
    format <- "ome-tiff-multifile"
  }
  img_tiff_assemble(
    files,
    places,
    primary,
    declared$rgb,
    declared$stack,
    format
  )
}

# Opens a TIFF picture and returns its description with a `close()` for the
# files it holds open; the tile index is built while it is open. `path` is a
# TIFF file, a folder of single-channel TIFF files or an OME companion file.
img_tiff_open <- function(path) {
  if (
    !is.character(path) ||
      length(path) != 1L ||
      is.na(path) ||
      !file.exists(path)
  ) {
    img_abort(
      sprintf("`%s` does not exist.", basename(as.character(path)[[1L]])),
      "image_missing"
    )
  }
  files <- img_tiff_files()
  done <- FALSE
  on.exit(if (!done) files$close(), add = TRUE)
  image <- img_guard(
    path,
    if (dir.exists(path)) {
      img_tiff_folder(files, normalizePath(path, winslash = "/"))
    } else if (!is.null(xml <- img_ome_companion_xml(path))) {
      img_tiff_companion(files, path, xml)
    } else {
      img_tiff_single(files, path)
    }
  )
  done <- TRUE
  image$close <- files$close
  image
}

# The description of a TIFF picture without anything held open.
img_tiff_info <- function(path) {
  image <- img_tiff_open(path)
  on.exit(image$close(), add = TRUE)
  image[setdiff(names(image), c("places", "per_channel", "close"))]
}

#' Describe a pyramidal (OME-)TIFF: its size, channels, pixel size and levels.
#'
#' Reads only the file's directories and OME-XML, never its pixels, so it is
#' fast even for very large files.
#'
#' @param path Path to an `.ome.tif`, `.ome.tiff`, `.tif`, `.tiff` or Akoya
#'   `.qptiff` file; a multi-file OME-TIFF is read from its master file (the
#'   one whose OME-XML names the other files, which must sit next to it) or its
#'   `*.companion.ome` file; a folder of single-channel TIFF files is one image
#'   whose channels are the files in name order; a folder in the OME-Zarr
#'   (OME-NGFF) layout is read as well.
#'
#' @return A list with `width` and `height` (full resolution, pixels), `dtype`,
#'   `rgb` (`TRUE` for an 8-bit RGB image), `channels` (a data frame of `name`
#'   and `color`), `physical_size` (`x`, `y`, `unit`, and `z` for the spacing of
#'   z planes, or `NULL`), `size_z` and `size_t` (the number of z planes and of
#'   time points, 1 for an image of one plane), and `levels` (one row per
#'   resolution, largest first: `width`, `height`, `tile_width`, `tile_height`).
#'
#' @examples
#' \dontrun{
#' info <- readOmeTiffInfo("multiplex.ome.tiff")
#' info$channels
#' info$levels
#' }
#'
#' @export
readOmeTiffInfo <- function(path) {
  info <- img_info(path)
  list(
    width = info$width,
    height = info$height,
    dtype = img_dtype_long(info$dtype),
    rgb = info$rgb,
    channels = data.frame(
      name = vapply(info$channels, `[[`, character(1), "name"),
      color = vapply(info$channels, `[[`, character(1), "color"),
      stringsAsFactors = FALSE
    ),
    physical_size = info$physical_size,
    size_z = info$size_z,
    size_t = info$size_t,
    levels = data.frame(
      width = vapply(info$levels, `[[`, numeric(1), "width"),
      height = vapply(info$levels, `[[`, numeric(1), "height"),
      tile_width = vapply(info$levels, `[[`, numeric(1), "tile_w"),
      tile_height = vapply(info$levels, `[[`, numeric(1), "tile_h")
    )
  )
}
