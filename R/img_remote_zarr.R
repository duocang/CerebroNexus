# A Zarr URL denotes a store. Read metadata and individual chunks only.
img_remote_picture <- function(url, hosts) {
  if (!grepl("[.]zarr/*$", url, ignore.case = TRUE)) {
    if (grepl("/$", url)) {
      img_abort("A folder of TIFF files cannot be read from a web address.", "image_unsupported")
    }
    return(img_tiff_open_remote(url, hosts))
  }
  img_remote_require_host(url, hosts)
  img_zarr_describe(sub("/+$", "", url), hosts)
}

img_zarr_member <- function(name) {
  if (!grepl("^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$", name) ||
      any(strsplit(name, "/", fixed = TRUE)[[1L]] %in% c(".", ".."))) {
    img_abort("Invalid Zarr member name.", "image_corrupt")
  }
}

img_zarr_bytes <- function(path, hosts) {
  if (is.null(hosts)) {
    if (!file.exists(path)) return(NULL)
    return(readBin(path, "raw", file.size(path)))
  }
  info <- img_remote_probe(path, hosts, optional = TRUE)
  if (is.null(info)) return(NULL)
  if (info$size > 64 * 1024^2) {
    img_abort("The remote Zarr member exceeds 64 MiB.", "image_remote")
  }
  img_remote_range(path, hosts, 0, info$size)[[1L]]
}

img_zarr_response <- function(image, p) {
  chunks <- lapply(p$c, function(channel) {
    img_zarr_read_tile(image, channel + 1L, p$l + 1L, p$x, p$y, p$z, p$t)
  })
  vapp_tile_encode(chunks)
}
