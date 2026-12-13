# Pictures made of several TIFF files (spec 4.8.1): a multi-file OME-TIFF (a
# master whose OME-XML names the files that hold the other channels, "binary
# only" parts that point back to the master, an `*.companion.ome` file that is
# only the description) and a folder of single-channel TIFF files, as Xenium
# writes its morphology images. All files of a picture have the same size and
# sample type; a file that does not is named.

# The text of an OME companion file (OME-XML naming the TIFF files that hold the
# channels), or NULL for any other file.
img_ome_companion_xml <- function(path) {
  if (!img_is_companion_path(path) || !isTRUE(file.size(path) < 5e7)) {
    return(NULL)
  }
  text <- tryCatch(
    paste(readLines(path, warn = FALSE, encoding = "UTF-8"), collapse = "\n"),
    error = function(error) NULL
  )
  if (
    is.null(text) || !grepl("<(?:[A-Za-z0-9_]+:)?OME\\b", text, perl = TRUE)
  ) {
    return(NULL)
  }
  text
}

# The TIFF files of a folder of single-channel images, in name order. Hidden
# leftovers (resource forks and the like) are not images.
img_tiff_folder_files <- function(path) {
  members <- list.files(
    path,
    pattern = "\\.(ome\\.)?tiff?$",
    ignore.case = TRUE,
    full.names = TRUE
  )
  members <- members[!startsWith(basename(members), ".")]
  sort(members, method = "radix")
}

# The channels of a folder of TIFF files, one after the other in name order.
# Files of a multi-file OME-TIFF set each carry the description of the whole
# set (Xenium 3 does so for its four morphology images): the first one holds
# the set, the files it names are not read again, so the set's channels are
# not counted twice.
img_tiff_folder <- function(files, path) {
  context <- sprintf("OME-TIFF `%s`", basename(path))
  members <- img_tiff_folder_files(path)
  if (!length(members)) {
    img_abort(sprintf("%s holds no TIFF files.", context), "image_missing")
  }
  primary <- NULL
  covered <- character()
  places <- list()
  placed <- character()
  linked <- FALSE
  for (member in members) {
    if (basename(member) %in% covered) {
      next
    }
    state <- files$open(member)
    # A binary-only part whose master is in the folder is read through it.
    master <- img_ome_binary_only(state$xml)
    if (!is.null(master) && basename(master) %in% basename(members)) {
      next
    }
    primary <- primary %||% state
    declared <- img_tiff_file_channels(state)
    named <- declared$files[!is.na(declared$files)]
    covered <- c(covered, basename(named))
    linked <- linked || length(named) > 0L
    if (declared$rgb) {
      img_abort(
        sprintf(
          "%s is an RGB image, which cannot be combined with other files as channels.",
          state$context
        ),
        "image_unsupported",
        file = basename(member)
      )
    }
    for (i in seq_along(declared$ifds)) {
      owner <- if (is.na(declared$files[[i]])) {
        state
      } else {
        img_tiff_sibling(files, state, declared$files[[i]])
      }
      # A plane another file of the folder already placed is not a new channel.
      key <- paste(owner$path, declared$ifds[[i]])
      if (key %in% placed) {
        next
      }
      placed <- c(placed, key)
      places[[length(places) + 1L]] <- img_tiff_place(
        owner,
        declared$ifds[[i]],
        declared$names[[i]],
        declared$colors[[i]]
      )
    }
  }
  img_tiff_assemble(
    files,
    places,
    primary,
    FALSE,
    NULL,
    if (linked) "ome-tiff-multifile" else "tiff-folder"
  )
}

# A companion file (`*.companion.ome`): only the OME-XML, which names the TIFF
# file that holds each channel.
img_tiff_companion <- function(files, path, xml) {
  path <- normalizePath(path, winslash = "/", mustWork = TRUE)
  context <- sprintf("OME-TIFF `%s`", basename(path))
  ome <- img_ome_image(xml)
  if (is.null(ome)) {
    img_abort(
      sprintf("%s has no image description.", context),
      "image_corrupt"
    )
  }
  primary <- list(path = path, context = context, ome = ome)
  n_declared <- max(1L, length(ome$channels), as.integer(ome$size_c))
  placed <- img_ome_channel_ifds(ome, n_declared)
  if (anyNA(placed$file)) {
    img_abort(
      sprintf("%s does not say which file holds every channel.", context),
      "image_corrupt"
    )
  }
  places <- list()
  for (i in seq_len(n_declared)) {
    owner <- img_tiff_sibling(files, primary, placed$file[[i]])
    if (placed$ifd[[i]] >= length(owner$main)) {
      img_abort(
        sprintf(
          "%s declares more planes than it holds; it may be incomplete.",
          owner$context
        ),
        "image_corrupt"
      )
    }
    channel <- if (i <= length(ome$channels)) ome$channels[[i]]
    places[[length(places) + 1L]] <- img_tiff_place(
      owner,
      placed$ifd[[i]],
      channel$name,
      channel$color
    )
  }
  img_tiff_assemble(
    files,
    places,
    primary,
    FALSE,
    NULL,
    "ome-tiff-multifile"
  )
}

# A "binary only" part of a multi-file OME-TIFF holds pixels, and its
# description is in the master file named by `master`, which must sit next to
# it; the picture is read from the master. `follow` is FALSE for the master
# itself, so a master that points back does not loop.
img_tiff_follow_master <- function(files, primary, master, follow) {
  target <- img_tiff_neighbour(files, primary$path, master)
  if (!follow || !nzchar(master) || (!files$remote && !file.exists(target))) {
    img_abort(
      sprintf(
        "%s holds pixels only; its description is in `%s`, which must sit next to it.",
        primary$context,
        master
      ),
      "image_missing",
      file = basename(master)
    )
  }
  img_tiff_single(files, target, follow = FALSE)
}
