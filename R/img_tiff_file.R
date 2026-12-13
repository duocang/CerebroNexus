# What one TIFF file says about itself: its header, the chain of its directories,
# its OME-XML or QPTIFF pages, and from them which directory holds which
# channel (spec 4.8.1).

# Is this path a TIFF image (by extension)?
img_is_tiff_path <- function(path) {
  is.character(path) &&
    length(path) == 1L &&
    !is.na(path) &&
    grepl("\\.((ome\\.)?tiff?|qptiff)$", path, ignore.case = TRUE)
}

# Is this path an OME companion file (`*.companion.ome`, by extension)?
img_is_companion_path <- function(path) {
  is.character(path) &&
    length(path) == 1L &&
    !is.na(path) &&
    grepl("\\.companion\\.ome$", path, ignore.case = TRUE)
}

# Everything one TIFF file says about itself. `h` is an open file handle that
# stays open for the caller.
img_tiff_state <- function(path, h) {
  context <- paste0("OME-TIFF `", basename(path), "`")
  header <- img_tiff_header(h)
  main <- img_tiff_chain(h, header)
  description <- main[[1L]]$tags[["270"]]
  xml <- if (is.character(description)) description else NULL
  list(
    path = path,
    context = context,
    handle = h,
    header = header,
    main = main,
    xml = xml,
    ome = img_ome_image(xml),
    qpi = img_qpi_describe(main)
  )
}

# The channels one file declares: which directory of its main chain holds each
# (0-based), the file that holds it when the OME-XML says another one does (a
# multi-file OME-TIFF; NA otherwise), what OME calls it, and the z and t planes
# when they all sit in this file.
img_tiff_file_channels <- function(state) {
  main <- state$main
  ome <- state$ome
  context <- state$context
  first <- img_tiff_geometry(main[[1L]], context)
  rgb <- first$samples > 1

  # Full-resolution planes: OME says how many channels and which IFD holds
  # each. Without OME-XML, every full-resolution IFD of the main chain is one
  # channel (an RGB image is one).
  full_width <- main[[1L]]$tags[["256"]][[1L]]
  full <- which(vapply(
    main,
    function(ifd) {
      !img_tiff_is_reduced(ifd) &&
        identical(ifd$tags[["256"]][[1L]], full_width)
    },
    logical(1)
  ))
  files <- NA_character_
  stack <- NULL
  if (rgb) {
    n_channels <- 1L
    channel_ifds <- 0
  } else if (!is.null(ome)) {
    n_channels <- max(1L, length(ome$channels), as.integer(ome$size_c))
    placed <- img_ome_channel_ifds(ome, n_channels)
    channel_ifds <- placed$ifd
    files <- placed$file
    # A single-file image renamed after it was written: its XML names the file
    # it was then called. When that is the only file named and no such file
    # sits next to this one, the planes are in this file.
    named <- unique(files[!is.na(files)])
    if (
      length(named) == 1L &&
        !identical(basename(named), basename(state$path)) &&
        !file.exists(file.path(dirname(state$path), basename(named)))
    ) {
      files[] <- NA_character_
    }
    # OME counts planes; a writer that also put the reduced resolutions in the
    # main chain (not what the specification says, but seen) numbers them among
    # the full-resolution IFDs only.
    renumber <- all(is.na(files)) &&
      any(vapply(main, img_tiff_is_reduced, logical(1)))
    if (renumber && all(channel_ifds < length(full))) {
      channel_ifds <- full[channel_ifds + 1L] - 1L
    }
    # The z and t planes, when they all sit in this file.
    size_z <- if (is.finite(ome$size_z)) max(1L, as.integer(ome$size_z)) else 1L
    size_t <- if (is.finite(ome$size_t)) max(1L, as.integer(ome$size_t)) else 1L
    if (size_z * size_t > 1L && all(is.na(files)) && size_z * size_t <= 5000L) {
      every <- img_ome_plane_ifds(ome, n_channels)
      stack_ifds <- every$ifd
      if (all(is.na(every$file))) {
        if (renumber && all(stack_ifds < length(full))) {
          stack_ifds <- full[stack_ifds + 1L] - 1L
        }
        if (
          !anyNA(stack_ifds) && all(stack_ifds >= 0 & stack_ifds < length(main))
        ) {
          stack <- list(size_z = size_z, size_t = size_t, ifds = stack_ifds)
        }
      }
    }
  } else if (!is.null(state$qpi)) {
    n_channels <- state$qpi$n
    channel_ifds <- seq_len(n_channels) - 1L
  } else {
    n_channels <- length(full)
    channel_ifds <- full - 1L
  }
  if (any(is.na(files) & channel_ifds >= length(main))) {
    img_abort(
      sprintf(
        "%s declares more planes than it holds; it may be incomplete.",
        context
      ),
      "image_corrupt"
    )
  }
  ome_channel <- function(i, field) {
    if (!is.null(ome) && i <= length(ome$channels)) {
      ome$channels[[i]][[field]]
    } else {
      NULL
    }
  }
  from_qpi <- !is.null(state$qpi) && !rgb
  list(
    rgb = rgb,
    ifds = channel_ifds,
    files = rep_len(files, length(channel_ifds)),
    stack = stack,
    names = if (from_qpi) {
      as.list(state$qpi$names)
    } else {
      lapply(seq_along(channel_ifds), ome_channel, field = "name")
    },
    colors = if (from_qpi) {
      lapply(state$qpi$colors, function(color) {
        if (is.na(color)) NULL else color
      })
    } else {
      lapply(seq_along(channel_ifds), ome_channel, field = "color")
    }
  )
}
