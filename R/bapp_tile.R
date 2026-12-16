# Builder previews share the Viewer's byte layout, tile address and TIFF reader.
# Only files in this workspace's current recipe can supply tiles. The browser
# gets a picture id, never a path. Cache the index with the checked picture.
bapp_tile_key <- function(key) {
  digest::digest(key, algo = "xxhash64", serialize = FALSE)
}

bapp_tile_entry <- function(ws, id) {
  for (dataset in ws$recipe$datasets) {
    for (img in dataset$spatial$images) {
      if (is.null(img$file)) next
      path <- bapp_picture_path(ws, img$file$path)
      # The checked folder identity is already in the recipe. A recursive
      # scan per tile would walk every chunk in a large Zarr store.
      identity <- if (!is.null(img$file$identity$files)) {
        img$file$identity
      } else {
        tryCatch(eng_identity(path), error = function(e) NULL)
      }
      if (is.null(identity)) next
      key <- bapp_picture_key(path, identity)
      if (!identical(id, bapp_tile_key(key))) next
      entry <- bapp_pic_get(ws, key)
      if (is.null(entry$deep$info) || !identical(entry$head$format, "tiff")) {
        next
      }
      if (is.null(entry$tiles)) {
        image <- img_open(path)
        zarr <- identical(image$format, "ome-zarr")
        on.exit(image$close(), add = TRUE)
        entry$tiles <- list(
          kind = if (zarr) "zarr" else "tiff",
          zarr = if (zarr) image,
          paths = image$files,
          sizes = if (!zarr) file.size(image$files),
          levels = image$levels,
          n_levels = length(image$levels),
          n_channels = length(image$channels),
          size_z = image$size_z,
          size_t = image$size_t,
          parts = if (!zarr) img_tiff_index_parts(image)
        )
        bapp_pic_put(ws, key, entry)
      }
      return(entry$tiles)
    }
  }
  vapp_tile_fail(404L, "This picture is no longer available")
}

bapp_tile_handler <- function(ws) {
  function(data, req) {
    reply <- function(status, body, type = "text/plain") {
      shiny::httpResponse(
        status = status,
        content_type = type,
        content = body,
        headers = list("Cache-Control" = "private, no-store")
      )
    }
    tryCatch({
      if (!identical(req$REQUEST_METHOD, "GET")) return(reply(405L, "GET only"))
      # Shiny's session URL can carry its own query before the tile address.
      query <- sub("^.*[?&]picture=", "", paste0("?", req$QUERY_STRING))
      id <- sub("&.*$", "", query)
      if (!grepl("^[0-9a-f]{16}$", id)) return(reply(400L, "Missing picture"))
      p <- vapp_tile_params(sub("^[^&]*&?", "", query))
      rt <- bapp_tile_entry(ws, id)
      vapp_tile_check_range(rt, p)
      bytes <- vapp_tile_encode(vapp_tile_local_chunks(rt, p))
      reply(200L, bytes, "application/octet-stream")
    }, vapp_tile_status = function(e) {
      reply(e$status, conditionMessage(e))
    }, error = function(e) reply(422L, "Could not read this tile"))
  }
}

# Reuse the same default physical/pixel placement as the final assembly.
# The interactive preview applies any extra alignment separately.
bapp_tile_place <- function(facts, img, staged) {
  for (s in staged$manifest$spatial$sections) {
    if (!img$section %in% c(s$id, s$name)) next
    box <- unlist(s$bounds, use.names = FALSE)
    if (length(box) != 4L) next
    spec <- list(placement = list(
      box = box, axis = s$source_y_axis, range = img$range
    ))
    src <- list(
      width = facts$width, height = facts$height,
      physical_size = facts$microscopy$physical_size
    )
    facts$microscopy$affine <- tryCatch(
      {
        spec$placement$registration <- eng_image_registration(img$registration)
        I(eng_image_placement(spec, src, img$label))
      },
      error = function(e) NULL
    )
    break
  }
  facts
}
