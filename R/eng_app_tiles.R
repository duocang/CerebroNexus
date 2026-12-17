# Decision 27. Build only in the unpublished copy of a dataset. The static
# files inherit its HTTP prefix, login lifetime and cache headers. One file
# per channel lets the browser request any subset without duplicating pixels.
eng_app_dataset <- function(from, to) {
  eng_link_tree(from, to)
  ds <- cnx_open_dataset(to)
  root <- paste0(to, ".tiles")
  ready <- character()
  for (section in ds$manifest$spatial$sections) {
    for (image in section$images) {
      if (!identical(image$kind, "tiled") || is.null(image$source$res)) next
      ids <- c(section$id, image$id)
      if (length(ids) != 2L || !all(grepl("^[A-Za-z0-9_-]{1,64}$", ids))) {
        eng_abort("invalid static tile identifier", class = "eng_write_failed")
      }
      rt <- vapp_tile_runtime(ds, section$id, image$id, NULL)
      key <- paste(ids, collapse = "/")
      tryCatch(
        eng_app_tile_files(rt, file.path(root, key)),
        finally = if (!is.null(rt$zarr)) rt$zarr$close()
      )
      ready <- c(ready, key)
    }
  }
  if (length(ready)) {
    writeLines(c(ds$fingerprint, ready), file.path(root, "pictures.txt"))
  }
  invisible(to)
}

eng_app_tile_files <- function(rt, dir) {
  for (l in seq_along(rt$levels) - 1L) {
    level <- rt$levels[[l + 1L]]
    for (t in seq_len(rt$size_t) - 1L) {
      for (z in seq_len(rt$size_z) - 1L) {
        target <- file.path(dir, paste(l, z, t, sep = "-"))
        if (!dir.create(target, recursive = TRUE)) {
          eng_abort("cannot create static tile folder", class = "eng_write_failed")
        }
        for (y in seq_len(ceiling(level$height / level$tile_h)) - 1L) {
          for (x in seq_len(ceiling(level$width / level$tile_w)) - 1L) {
            for (ch in seq_len(rt$n_channels) - 1L) {
              p <- list(l = l, x = x, y = y, z = z, t = t, c = ch)
              bytes <- vapp_tile_encode(vapp_tile_local_chunks(rt, p))
              name <- sprintf("%d-%d-%d.bin", x, y, ch)
              writeBin(bytes, file.path(target, name))
            }
          }
        }
      }
    }
  }
}
