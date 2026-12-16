# The picture the app's settings put behind the nuclei of a Trekker data set in
# place of the one inside it (TRK-010, FP-06). The settings name a PNG or JPEG
# file next to the app (`trekker_image` of the data set in config.json); the
# browser cannot read that folder, so it asks for the picture here and R copies
# it next to the other derived values, where the page fetches it like any of
# them. The request has no parameters. The answer says the size of the picture,
# its name and where it lies; a data set without such a setting gets
# `image = FALSE`.
#
# The copy is named by the content of the file, so a picture that was replaced
# is a new address, and the answer itself is made again at every request.

vapp_trekker_image_canonical <- function(params, dataset) {
  list(context = "trekker_image")
}

# The setting of the data set with this fingerprint, or `NULL`.
vapp_trekker_image_entry <- function(registry, fingerprint) {
  for (d in registry$entries) {
    if (identical(d$fingerprint, fingerprint) && !is.null(d$trekker_image)) {
      return(d$trekker_image)
    }
  }
  NULL
}

vapp_trekker_image_work <- function(registry, fingerprint, dir) {
  setting <- vapp_trekker_image_entry(registry, fingerprint)
  if (is.null(setting)) {
    return(list(image = FALSE))
  }
  info <- cnx_image_info(setting$file)
  ext <- if (identical(info$format, "png")) "png" else "jpg"
  hash <- substr(unname(tools::md5sum(setting$file)), 1L, 16L)
  name <- paste0("trekker-", hash, ".", ext)
  target <- file.path(dir, fingerprint, name)
  if (!file.exists(target)) {
    dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)
    tmp <- paste0(target, ".tmp")
    on.exit(unlink(tmp), add = TRUE)
    if (
      !file.copy(setting$file, tmp, overwrite = TRUE) ||
        !file.rename(tmp, target)
    ) {
      vapp_derive_error("cannot copy the Trekker picture")
    }
  }
  out <- list(
    image = TRUE,
    rel = paste0("derived/", fingerprint, "/", name),
    width = info$width,
    height = info$height
  )
  if (!is.null(setting$label)) {
    out$label <- setting$label
  }
  if (!is.null(setting$bounds)) {
    out$bounds <- I(as.numeric(setting$bounds))
  }
  if (!is.null(setting$viewport_bounds)) out$viewport_bounds <- I(as.numeric(setting$viewport_bounds))
  if (!is.null(setting$align)) out$align <- setting$align
  out
}

# The answer as the file kept next to the other derived values, read back for
# the reply.
vapp_trekker_image_result <- function(registry, key, file, dir) {
  work <- vapp_trekker_image_work(registry, key$fingerprint, dir)
  dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
  tmp <- paste0(file, ".tmp")
  on.exit(unlink(tmp), add = TRUE)
  writeLines(
    as.character(jsonlite::toJSON(work, auto_unbox = TRUE, null = "null")),
    tmp
  )
  if (!file.rename(tmp, file)) {
    vapp_derive_error("cannot write the result")
  }
  work
}
