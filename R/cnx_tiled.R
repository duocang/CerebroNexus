# Checks of `tiled` pictures (spec 4.8.1) that the manifest schema cannot say:
# which parts of a picture have to agree with which. They are reported with
# the category `schema`, like the schema's own problems, with the place in the
# manifest in front: `spatial.sections[1].images[2]: ...`.

CNX_TILED_TIFF_FORMATS <- c(
  "ome-tiff",
  "tiff",
  "qptiff",
  "ome-tiff-multifile",
  "tiff-folder"
)
CNX_TILED_TREE_FORMATS <- c("ome-tiff-multifile", "tiff-folder", "ome-zarr")

# The parts of a tile index (`tiles.bin`, docs/rebuild/cnx-format.md), in
# order. The wide types come first (spec 4.3).
CNX_TILE_INDEX_PARTS <- data.frame(
  name = c("offsets", "counts", "dirs", "tables"),
  dtype = c("f64", "u32", "u32", "u8"),
  stringsAsFactors = FALSE
)

# Numbers that go with each directory of the TIFF (one plane at one level):
# file, first tile, number of tiles, start and length of its JPEG tables.
CNX_TILE_INDEX_DIR_FIELDS <- 5L

#' Problems of the `tiled` pictures of a manifest that already matches the
#' schema.
#' @return A character vector, one problem each, empty when all is well.
#' @noRd
cnx_tiled_problems <- function(manifest) {
  out <- character()
  roi_column <- manifest[["spatial"]][["roi_column"]]
  sections <- manifest[["spatial"]][["sections"]]
  for (si in seq_along(sections)) {
    images <- sections[[si]][["images"]]
    for (ii in seq_along(images)) {
      img <- images[[ii]]
      if (!identical(img[["kind"]], "tiled")) {
        next
      }
      at <- sprintf("spatial.sections[%d].images[%d]", si, ii)
      found <- cnx_tiled_image_problems(img, roi_column)
      if (length(found)) {
        out <- c(out, paste0(at, ": ", found))
      }
    }
  }
  out
}

cnx_tiled_image_problems <- function(img, roi_column) {
  out <- character()
  add <- function(...) out <<- c(out, sprintf(...))
  src <- img[["source"]]
  format <- src[["format"]]
  given <- c(
    res = !is.null(src[["res"]]),
    url = !is.null(src[["url"]]),
    link = !is.null(src[["link"]])
  )
  if (sum(given) != 1L) {
    add(
      "source.res, source.url and source.link: exactly one is given, %d are",
      sum(given)
    )
  }
  if (given[["res"]]) {
    want <- if (format %in% CNX_TILED_TREE_FORMATS) "tree" else "tiff"
    if (!identical(src[["res"]][["dtype"]], want)) {
      add(
        "source.res is a %s resource, a picture of format %s needs a %s one",
        src[["res"]][["dtype"]],
        format,
        want
      )
    }
  }
  if (given[["url"]] && identical(format, "tiff-folder")) {
    add("source.url: a folder of TIFF files cannot be read from a web address")
  }
  levels <- img[["levels"]]
  w <- vapply(levels, function(l) l[["width"]], 0)
  h <- vapply(levels, function(l) l[["height"]], 0)
  if (w[[1L]] != img[["width"]] || h[[1L]] != img[["height"]]) {
    add(
      "levels[1] is %d x %d, the picture is %d x %d",
      w[[1L]],
      h[[1L]],
      img[["width"]],
      img[["height"]]
    )
  }
  if (length(w) > 1L && (any(diff(w) >= 0) || any(diff(h) > 0))) {
    add("levels must get smaller, the largest first")
  }
  for (k in seq_along(levels)) {
    l <- levels[[k]]
    if (l[["strips"]] > 1L && l[["strip_h"]] * l[["strips"]] != l[["tile_h"]]) {
      add("levels[%d]: tile_h is not strip_h times strips", k)
    }
    if (l[["strips"]] == 1L && l[["strip_h"]] != l[["tile_h"]]) {
      add("levels[%d]: strip_h must equal tile_h when strips is 1", k)
    }
  }
  channels <- img[["channels"]]
  if (isTRUE(img[["rgb"]])) {
    if (!identical(img[["dtype"]], "u8") || !img[["samples"]] %in% c(3L, 4L)) {
      add("rgb: a colour picture has 8-bit samples, 3 or 4 to a pixel")
    }
    if (length(channels) != 1L) {
      add(
        "channels: a colour picture has one channel, it has %d",
        length(channels)
      )
    }
  } else if (img[["samples"]] != 1L) {
    add(
      "samples is %d, only a colour picture (rgb) has more than 1",
      img[["samples"]]
    )
  }
  names <- vapply(channels, function(ch) ch[["name"]], "")
  if (anyDuplicated(names)) {
    add(
      "channels: the name %s is used twice",
      deparse(names[duplicated(names)][[1L]])
    )
  }
  for (k in seq_along(channels)) {
    if (channels[[k]][["min"]] >= channels[[k]][["max"]]) {
      add("channels[%d]: min must be below max", k)
    }
  }
  if (identical(format, "ome-zarr")) {
    if (
      !identical(img[["byte_order"]], "little") ||
        any(vapply(levels, function(l) l[["compression"]] != 1L, NA))
    ) {
      add(
        "an OME-Zarr picture is sent as raw little-endian samples: byte_order little, compression 1"
      )
    }
  }
  if (!is.null(img[["region"]]) && is.null(roi_column)) {
    add(
      "region is %s but the data set has no roi_column",
      deparse(img[["region"]])
    )
  }
  index <- img[["index"]]
  if (!is.null(index)) {
    if (!format %in% CNX_TILED_TIFF_FORMATS || given[["url"]]) {
      add(
        "index: only a TIFF picture of this data set (or a link) has a tile index"
      )
    } else {
      out <- c(out, cnx_tile_index_problems(index, img))
    }
  }
  out
}

# The tile index is the one place the manifest says how many numbers there are
# per directory, so that a reader can check the file against it.
cnx_tile_index_problems <- function(index, img) {
  parts <- index[["parts"]]
  have <- data.frame(
    name = vapply(parts, function(p) p[["name"]], ""),
    dtype = vapply(parts, function(p) p[["dtype"]], ""),
    stringsAsFactors = FALSE
  )
  if (!identical(have, CNX_TILE_INDEX_PARTS)) {
    return(sprintf(
      "index: the parts must be %s",
      paste(
        sprintf(
          "%s (%s)",
          CNX_TILE_INDEX_PARTS$name,
          CNX_TILE_INDEX_PARTS$dtype
        ),
        collapse = ", "
      )
    ))
  }
  n <- vapply(parts, function(p) p[["n"]], 0)
  planes <- if (isTRUE(img[["rgb"]])) 1L else length(img[["channels"]])
  n_dirs <- length(img[["levels"]]) * planes * img[["size_z"]] * img[["size_t"]]
  out <- character()
  if (n[[1L]] != n[[2L]]) {
    out <- c(out, "index: offsets and counts must have as many numbers")
  }
  if (n[[3L]] != CNX_TILE_INDEX_DIR_FIELDS * n_dirs) {
    out <- c(
      out,
      sprintf(
        "index: dirs has %d numbers, %d directories need %d",
        n[[3L]],
        n_dirs,
        CNX_TILE_INDEX_DIR_FIELDS * n_dirs
      )
    )
  }
  out
}

# The pictures that are not in the data set but linked to by their path
# (`source.link`, spec 4.8.1): the file must still be there and as large as it
# was, or the data set would show something other than what it was made from.
cnx_check_links <- function(manifest, acc) {
  for (section in manifest[["spatial"]][["sections"]]) {
    for (img in section[["images"]]) {
      link <- img[["source"]][["link"]]
      if (!identical(img[["kind"]], "tiled") || is.null(link)) {
        next
      }
      path <- link[["path"]]
      if (!file.exists(path)) {
        acc$add(
          path,
          "link",
          sprintf("the linked picture %s is not there any more", path)
        )
      } else if (file.size(path) != link[["bytes"]]) {
        acc$add(
          path,
          "link",
          sprintf(
            "the linked picture %s has %s bytes, the data set was made with %s; the file was changed",
            path,
            format(file.size(path), scientific = FALSE),
            format(link[["bytes"]], scientific = FALSE)
          )
        )
      }
    }
  }
  invisible(NULL)
}

# The picture a `tiled` image's files describe, or NULL for a source that has
# no file to read (a url or a link).
# `error` is the message of a file that cannot be read.
cnx_tiled_file_image <- function(dir, img) {
  src <- img[["source"]]
  res <- src[["res"]]
  link <- src[["link"]]
  if (
    (is.null(res) && is.null(link)) ||
      !(src[["format"]] %in% c(CNX_TILED_TIFF_FORMATS, "ome-zarr"))
  ) {
    return(NULL)
  }
  f <- if (is.null(res)) link[["path"]] else file.path(dir, res[["path"]])
  if (!file.exists(f)) {
    return(NULL)
  }
  tryCatch(
    if (identical(src[["format"]], "ome-zarr")) {
      img_zarr_open(f)
    } else {
      img_tiff_open(f)
    },
    error = function(e) list(error = conditionMessage(e))
  )
}

# What the files of a `tiled` picture say that the manifest says differently.
cnx_tiled_file_differences <- function(img, file) {
  out <- character()
  same <- function(what, in_manifest, in_file) {
    if (!isTRUE(all.equal(in_manifest, in_file, check.attributes = FALSE))) {
      out <<- c(
        out,
        sprintf(
          "%s is %s in the manifest, %s in the file",
          what,
          paste(format(in_manifest), collapse = " "),
          paste(format(in_file), collapse = " ")
        )
      )
    }
  }
  same("width", img[["width"]], file$width)
  same("height", img[["height"]], file$height)
  same("dtype", img[["dtype"]], file$dtype)
  same("samples per pixel", img[["samples"]], file$samples)
  same("byte order", img[["byte_order"]], file$byte_order)
  same("number of channels", length(img[["channels"]]), length(file$channels))
  same("number of z planes", img[["size_z"]], file$size_z)
  same("number of time points", img[["size_t"]], file$size_t)
  same("number of levels", length(img[["levels"]]), length(file$levels))
  for (i in seq_len(min(length(img[["levels"]]), length(file$levels)))) {
    a <- img[["levels"]][[i]]
    b <- file$levels[[i]]
    for (field in c("width", "height", "tile_w", "tile_h", "compression")) {
      same(sprintf("level %d %s", i - 1L, field), a[[field]], b[[field]])
    }
  }
  out
}

# The full-level check of one `tiled` picture: its files are TIFF files that
# say what the manifest says, and its tile index lists the tiles those files
# hold. Problems are added to `acc` as `image` (the files) and `index`. `read`
# reads a resource of the dataset.
cnx_full_tiled <- function(dir, img, acc, read) {
  file <- cnx_tiled_file_image(dir, img)
  if (is.null(file)) {
    return(invisible(NULL))
  }
  path <- img[["source"]][["res"]][["path"]] %||%
    img[["source"]][["link"]][["path"]]
  if (!is.null(file$error)) {
    acc$add(path, "image", sprintf("%s cannot be read: %s", path, file$error))
    return(invisible(NULL))
  }
  on.exit(file$close(), add = TRUE)
  for (message in cnx_tiled_file_differences(img, file)) {
    acc$add(path, "image", sprintf("%s: %s", path, message))
  }
  index <- img[["index"]]
  if (is.null(index)) {
    return(invisible(NULL))
  }
  stored <- read(index, "index")
  if (is.null(stored)) {
    return(invisible(NULL))
  }
  # The files of a tree are numbered as the tree index lists them.
  members <- NULL
  if (identical(img[["source"]][["res"]][["dtype"]], "tree")) {
    listed <- cnx_read_tree_index(dir, img[["source"]][["res"]])
    members <- if (is.data.frame(listed)) listed[["path"]]
  }
  made <- tryCatch(
    img_tiff_index_parts(file, file_order = members),
    error = function(e) NULL
  )
  if (is.null(made)) {
    return(invisible(NULL))
  }
  for (name in CNX_TILE_INDEX_PARTS$name) {
    if (
      !isTRUE(all.equal(as.numeric(stored[[name]]), as.numeric(made[[name]])))
    ) {
      acc$add(
        index[["path"]],
        "index",
        sprintf(
          "%s: %s does not list the tiles %s holds",
          index[["path"]],
          name,
          path
        )
      )
    }
  }
  invisible(NULL)
}
