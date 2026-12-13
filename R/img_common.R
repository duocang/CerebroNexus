# What every kind of picture source shares (spec 4.8.1): a name that is there
# twice, and one entry that opens a picture whatever it is stored as.

# A name is not an identifier: a name that is there twice gets its place, so the
# channels of a picture stay apart in the manifest.
img_unique_names <- function(names) {
  repeated <- duplicated(names) | duplicated(names, fromLast = TRUE)
  names[repeated] <- paste0(
    names[repeated],
    " (",
    seq_along(names)[repeated],
    ")"
  )
  names
}

# Runs `expr` for the picture at `path`. A file that is damaged in a way the
# readers did not foresee ends in an error of the class `image_corrupt` that
# names the file, never in a bare R error from deep inside the reader.
img_guard <- function(path, expr) {
  tryCatch(
    expr,
    error = function(e) {
      if (inherits(e, "img_error")) {
        stop(e)
      }
      img_abort(
        sprintf(
          "`%s` is damaged or not a picture this reader understands (%s).",
          basename(path),
          conditionMessage(e)
        ),
        "image_corrupt"
      )
    }
  )
}

# Opens the picture at `path`: an OME-Zarr store (a folder with multiscales
# metadata), or a TIFF file, a folder of TIFF files or an OME companion file.
# The description has a `close()` to call when it is no longer needed.
img_open <- function(path) {
  if (
    is.character(path) &&
      length(path) == 1L &&
      !is.na(path) &&
      img_zarr_is_image(path)
  ) {
    return(img_zarr_open(path))
  }
  img_tiff_open(path)
}

# The description of a picture without anything held open.
img_info <- function(path) {
  image <- img_open(path)
  on.exit(image$close(), add = TRUE)
  image[setdiff(names(image), c("places", "per_channel", "close"))]
}
