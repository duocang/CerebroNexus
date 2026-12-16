# A TIFF picture on the web (spec 4.8.1): described and read through byte
# ranges, in the same code as a local file (`img_tiff_open()`), over the handle
# `img_remote_open()` gives. A multi-file OME-TIFF is given by its main file's
# address; the other files are the ones that sit next to it.

# The picture at `url`, as `img_tiff_open()` describes a local one, with a
# `close()`.
img_tiff_open_remote <- function(url, hosts) {
  if (!img_host_allowed(url, hosts)) {
    img_remote_require_host(url, hosts)
  }
  files <- img_tiff_files(
    function(path) img_remote_open(path, hosts),
    remote = TRUE
  )
  done <- FALSE
  on.exit(if (!done) files$close(), add = TRUE)
  image <- img_guard(url, img_tiff_single(files, url))
  done <- TRUE
  image$close <- files$close
  image
}

# What the Viewer needs of a picture on the web before it shows a tile: the
# files, their sizes, the tile index of every directory and the numbers that
# tell whether the picture is still the one the data set was made from. Read in
# a worker process, once per picture (decision 28: the preread).
img_remote_describe <- function(url, hosts) {
  image <- img_remote_picture(url, hosts)
  on.exit(image$close(), add = TRUE)
  if (identical(image$format, "ome-zarr")) {
    store <- image
    store$close <- NULL
    return(list(
      width = image$width, height = image$height,
      n_levels = length(image$levels), n_channels = length(image$channels),
      store = store
    ))
  }
  parts <- img_tiff_index_parts(image, NULL)
  sizes <- vapply(
    image$files,
    function(f) img_remote_stat(f, hosts)$size,
    0,
    USE.NAMES = FALSE
  )
  list(
    files = image$files,
    sizes = sizes,
    parts = parts,
    width = image$width,
    height = image$height,
    dtype = image$dtype,
    n_levels = length(image$levels),
    n_channels = length(image$channel_file),
    size_z = image$size_z,
    size_t = image$size_t,
    format = image$format
  )
}

# The stored bytes of the ranges (`offsets`, `counts`) of the file at `url`
# that was `size` bytes when the data set was looked at; a count of 0 is a tile
# that was never stored. A file whose size is not `size` any more is a
# different picture (class `image_changed`).
img_remote_fetch_tile <- function(url, hosts, size, offsets, counts) {
  if (!img_host_allowed(url, hosts)) {
    img_remote_require_host(url, hosts)
  }
  stat <- img_remote_stat(url, hosts)
  if (!identical(as.numeric(stat$size), as.numeric(size))) {
    img_abort(
      sprintf(
        "the picture at %s has %s bytes, it had %s when it was described; it was changed",
        url,
        img_remote_bytes_text(stat$size),
        img_remote_bytes_text(size)
      ),
      "image_changed"
    )
  }
  out <- rep(list(raw()), length(counts))
  keep <- which(counts > 0)
  if (length(keep)) {
    out[keep] <- img_remote_range(url, hosts, offsets[keep], counts[keep])
  }
  out
}

# Runs the function `name` of the package on `args` in a worker (or here) and
# returns `list(ok = TRUE, value)` or `list(ok = FALSE, code, message)`: the
# class of an error does not survive the way back from a worker process.
img_remote_job <- function(name, args) {
  tryCatch(
    list(
      ok = TRUE,
      value = do.call(
        get(name, envir = asNamespace("CerebroNexus"), mode = "function"),
        args
      )
    ),
    img_error = function(e) {
      list(ok = FALSE, code = class(e)[[1L]], message = conditionMessage(e))
    },
    error = function(e) {
      list(ok = FALSE, code = "image_remote", message = conditionMessage(e))
    }
  )
}
