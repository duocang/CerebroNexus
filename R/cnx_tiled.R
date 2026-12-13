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
