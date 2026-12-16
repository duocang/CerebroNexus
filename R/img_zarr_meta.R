# OME-Zarr (OME-NGFF 0.1 to 0.5) pictures (spec 4.8.1). An image is a folder (a
# group) whose multiscales metadata lists the resolution levels, each a Zarr
# array of axes such as (t, c, z, y, x), chunked in tiles along y and x. Zarr v2
# (OME-NGFF 0.1 to 0.4: bioformats2raw, ome-zarr-py before 0.10) and v3 (OME-NGFF
# 0.5) are read.
#
# Like a TIFF, the picture is described from its metadata only. A browser cannot
# decompress Blosc or Zstd, so the chunks of a Zarr picture are decoded here
# (img_zarr_read_tile()) and served as raw samples: compression 1 in the
# manifest, 64-bit floats rounded to 32-bit ones.

# The JSON of a Zarr node and the zarr format it is in, or NULL for a folder
# that is not a node.
img_zarr_node <- function(directory, hosts = NULL) {
  read <- function(name) {
    file <- file.path(directory, name)
    bytes <- img_zarr_bytes(file, hosts)
    if (is.null(bytes)) {
      return(NULL)
    }
    tryCatch(
      jsonlite::fromJSON(
        rawToChar(bytes),
        simplifyVector = FALSE
      ),
      error = function(error) NULL
    )
  }
  v3 <- read("zarr.json")
  if (!is.null(v3)) {
    return(list(
      version = 3L,
      meta = v3,
      attrs = v3$attributes %||% list(),
      files = file.path(directory, "zarr.json")
    ))
  }
  array <- read(".zarray")
  group <- if (is.null(array)) read(".zgroup") else NULL
  if (is.null(array) && is.null(group)) {
    return(NULL)
  }
  list(
    version = 2L,
    meta = array %||% group,
    attrs = read(".zattrs") %||% list(),
    files = file.path(
      directory,
      c(if (!is.null(array)) ".zarray" else ".zgroup", ".zattrs")
    )
  )
}

# The multiscales description of an image group: its folder, the first
# multiscales entry and the omero block, or NULL. A bioformats2raw store holds
# its images in numbered groups below a root group that carries the layout flag.
img_zarr_group <- function(directory, hosts = NULL) {
  node <- img_zarr_node(directory, hosts)
  if (
    is.null(node) || !is.null(node$meta$shape) || !is.null(node$meta$data_type)
  ) {
    return(NULL)
  }
  attrs <- node$attrs
  ome <- attrs[["ome"]] %||% attrs
  if (length(ome$multiscales)) {
    return(list(
      directory = directory,
      node = node,
      multiscales = ome$multiscales[[1L]],
      omero = ome$omero %||% attrs$omero
    ))
  }
  if (!is.null(attrs[["bioformats2raw.layout"]])) {
    return(img_zarr_group(file.path(directory, "0"), hosts))
  }
  NULL
}

# Is this folder an OME-Zarr image?
img_zarr_is_image <- function(path) {
  is.character(path) &&
    length(path) == 1L &&
    !is.na(path) &&
    dir.exists(path) &&
    !is.null(tryCatch(img_zarr_group(path), error = function(error) NULL))
}

# The sample type of an array as a numpy-style name, and its byte order.
img_zarr_dtype <- function(node, context) {
  if (node$version == 3L) {
    name <- as.character(node$meta$data_type)
    endian <- "little"
    for (codec in node$meta$codecs) {
      if (identical(codec$name, "bytes")) {
        endian <- codec$configuration$endian %||% "little"
      }
    }
  } else {
    code <- as.character(node$meta$dtype)
    endian <- if (startsWith(code, ">")) "big" else "little"
    name <- unname(
      c(
        i1 = "int8",
        i2 = "int16",
        i4 = "int32",
        i8 = "int64",
        u1 = "uint8",
        u2 = "uint16",
        u4 = "uint32",
        u8 = "uint64",
        f4 = "float32",
        f8 = "float64",
        b1 = "bool"
      )[sub("^[<>|=]", "", code)]
    )
  }
  if (length(name) != 1L || is.na(name)) {
    img_abort(
      sprintf(
        "%s has an unsupported Zarr data type; supported are %s.",
        context,
        paste(IMG_ZARR_SAMPLE_TYPES, collapse = ", ")
      ),
      "image_unsupported"
    )
  }
  list(name = name, endian = endian)
}

IMG_ZARR_SAMPLE_TYPES <- c(
  "int8",
  "int16",
  "int32",
  "uint8",
  "uint16",
  "uint32",
  "float32",
  "float64",
  "bool"
)

# The manifest's name of the samples a store's type is served as: the 64-bit
# floats are rounded to 32-bit ones and booleans are bytes.
img_zarr_served_dtype <- function(type, context) {
  switch(
    type$name,
    float64 = "f32",
    float32 = "f32",
    bool = "u8",
    int64 = ,
    uint64 = img_abort(
      sprintf(
        "%s has 64-bit integer samples; supported are %s.",
        context,
        paste(IMG_ZARR_SAMPLE_TYPES, collapse = ", ")
      ),
      "image_unsupported"
    ),
    c(
      uint8 = "u8",
      uint16 = "u16",
      uint32 = "u32",
      int8 = "i8",
      int16 = "i16",
      int32 = "i32"
    )[[type$name]]
  )
}

# The ways of storing the bytes of a chunk that this reader undoes.
IMG_ZARR_V2_COMPRESSORS <- c("none", "zlib", "gzip", "zstd", "blosc")
IMG_ZARR_V3_CODECS <- c("bytes", "zstd", "gzip", "blosc", "crc32c")

# The codecs of an array this reader can undo, or an error naming the first it
# cannot and listing what it can.
img_zarr_check_codecs <- function(node, context) {
  if (node$version == 3L) {
    names <- vapply(
      node$meta$codecs,
      function(codec) as.character(codec$name),
      character(1)
    )
    unsupported <- setdiff(names, IMG_ZARR_V3_CODECS)
    if (length(unsupported)) {
      img_abort(
        sprintf(
          "%s uses the Zarr codec `%s`; supported are %s (a sharded or transposed array is not).",
          context,
          unsupported[[1L]],
          paste(IMG_ZARR_V3_CODECS, collapse = ", ")
        ),
        "image_unsupported"
      )
    }
    grid <- node$meta$chunk_grid$name
    if (!identical(grid, "regular")) {
      img_abort(
        sprintf(
          "%s has a `%s` chunk grid; only the regular grid is supported.",
          context,
          grid %||% "missing"
        ),
        "image_unsupported"
      )
    }
    return(invisible(NULL))
  }
  compressor <- node$meta$compressor
  id <- if (is.null(compressor)) "none" else as.character(compressor$id)
  if (!id %in% IMG_ZARR_V2_COMPRESSORS) {
    img_abort(
      sprintf(
        "%s is compressed with `%s`; supported are %s.",
        context,
        id,
        paste(IMG_ZARR_V2_COMPRESSORS, collapse = ", ")
      ),
      "image_unsupported"
    )
  }
  if (length(node$meta$filters)) {
    img_abort(
      sprintf("%s has Zarr filters, which are not supported.", context),
      "image_unsupported"
    )
  }
  if (!identical(as.character(node$meta$order %||% "C"), "C")) {
    img_abort(
      sprintf("%s is stored in Fortran order.", context),
      "image_unsupported"
    )
  }
  invisible(NULL)
}

# The shape of an array's chunks.
img_zarr_chunks <- function(node) {
  as.integer(unlist(
    if (node$version == 3L) {
      node$meta$chunk_grid$configuration$chunk_shape
    } else {
      node$meta$chunks
    }
  ))
}

# The scale and translation that map the pixels of the first level to physical
# units: the dataset's own transformations followed by those of the whole
# multiscales entry. Each is a number per axis (1 and 0 where none is given).
img_zarr_transform <- function(scales, ndim) {
  apply_to <- function(transforms, scale, translation) {
    for (entry in transforms) {
      values <- as.numeric(unlist(entry[[entry$type]]))
      if (length(values) != ndim) {
        next
      }
      if (identical(entry$type, "scale")) {
        scale <- scale * values
        translation <- translation * values
      } else if (identical(entry$type, "translation")) {
        translation <- translation + values
      }
    }
    list(scale = scale, translation = translation)
  }
  out <- apply_to(
    scales$datasets[[1L]]$coordinateTransformations,
    rep(1, ndim),
    rep(0, ndim)
  )
  apply_to(scales$coordinateTransformations, out$scale, out$translation)
}

# The pixel size of a picture from its transform and the units of its axes, or
# NULL when the axes carry no length unit.
img_zarr_physical <- function(scales, axes, transform) {
  ndim <- length(axes)
  if (length(scales$axes) != ndim) {
    return(NULL)
  }
  units <- c(
    micrometer = "µm",
    micron = "µm",
    nanometer = "nm",
    millimeter = "mm",
    centimeter = "cm",
    meter = "m"
  )
  unit_of <- function(axis) {
    unit <- if (is.list(scales$axes[[axis]])) scales$axes[[axis]]$unit
    if (is.character(unit) && unit %in% names(units)) units[[unit]]
  }
  unit <- unit_of(ndim)
  if (is.null(unit) || !(transform$scale[[ndim]] > 0)) {
    return(NULL)
  }
  physical <- list(
    x = transform$scale[[ndim]],
    y = transform$scale[[ndim - 1L]],
    unit = unit
  )
  z <- match("z", axes)
  if (!is.na(z) && identical(unit_of(z), unit) && transform$scale[[z]] > 0) {
    physical$z <- transform$scale[[z]]
  }
  physical
}

# The channels of a picture: names, colours and display windows from the omero
# block, defaults otherwise.
img_zarr_channels <- function(omero, n_channels) {
  entries <- omero$channels
  channels <- lapply(seq_len(n_channels), function(i) {
    entry <- if (i <= length(entries)) entries[[i]] else list()
    label <- entry$label
    color <- as.character(entry$color %||% "")
    window <- entry$window
    result <- list(
      name = if (length(label) && nzchar(as.character(label))) {
        as.character(label)
      } else {
        paste("Channel", i)
      },
      color = if (grepl("^[0-9A-Fa-f]{6}$", color)) {
        paste0("#", tolower(color))
      } else {
        img_default_colors(n_channels)[[i]]
      }
    )
    # OMERO's display window is where the image's own author put the contrast.
    if (
      is.list(window) &&
        is.numeric(window$start) &&
        is.numeric(window$end) &&
        window$end > window$start
    ) {
      result$min <- as.numeric(window$start)
      result$max <- as.numeric(window$end)
    }
    result
  })
  unique_names <- img_unique_names(vapply(channels, `[[`, "", "name"))
  for (i in seq_along(channels)) {
    channels[[i]]$name <- unique_names[[i]]
  }
  channels
}

# Opens an OME-Zarr picture: its description, like that of a TIFF picture, with
# `format = "ome-zarr"`, the manifest's names for the samples and levels whose
# tiles are the chunks along y and x. `zarr` holds what reading a chunk needs.
img_zarr_open <- function(path) {
  img_guard(path, img_zarr_describe(path))
}

img_zarr_describe <- function(path, hosts = NULL) {
  context <- sprintf("OME-Zarr `%s`", basename(path))
  if (is.null(hosts)) path <- normalizePath(path, winslash = "/", mustWork = TRUE)
  group <- img_zarr_group(path, hosts)
  if (is.null(group)) {
    img_abort(
      sprintf("%s has no multiscales description.", context),
      "image_corrupt"
    )
  }
  scales <- group$multiscales
  datasets <- vapply(
    scales$datasets,
    function(dataset) as.character(dataset$path),
    character(1)
  )
  if (!length(datasets)) {
    img_abort(
      sprintf("%s lists no resolution levels.", context),
      "image_corrupt"
    )
  }
  arrays <- lapply(datasets, function(dataset) {
    if (!is.null(hosts)) img_zarr_member(dataset)
    directory <- file.path(group$directory, dataset)
    node <- img_zarr_node(directory, hosts)
    if (is.null(node) || is.null(node$meta$shape)) {
      img_abort(
        sprintf("%s has no array at `%s`.", context, dataset),
        "image_corrupt"
      )
    }
    img_zarr_check_codecs(node, context)
    node$directory <- directory
    node
  })
  shape0 <- as.integer(unlist(arrays[[1L]]$meta$shape))
  ndim <- length(shape0)
  axes <- if (length(scales$axes)) {
    vapply(
      scales$axes,
      function(axis) {
        tolower(as.character(if (is.list(axis)) axis$name else axis))
      },
      character(1)
    )
  } else {
    # OME-NGFF 0.1 has none: its arrays are (t, c, z, y, x) or fewer.
    c("t", "c", "z", "y", "x")[seq.int(6L - ndim, 5L)]
  }
  if (length(axes) != ndim || !identical(tail(axes, 2L), c("y", "x"))) {
    img_abort(
      sprintf(
        "%s must have the axes y and x last (it has %s).",
        context,
        paste(axes, collapse = ", ")
      ),
      "image_unsupported"
    )
  }
  type <- img_zarr_dtype(arrays[[1L]], context)
  served <- img_zarr_served_dtype(type, context)
  n_channels <- if (is.na(match("c", axes))) 1L else shape0[[match("c", axes)]]
  levels <- lapply(arrays, function(node) {
    shape <- as.integer(unlist(node$meta$shape))
    chunks <- img_zarr_chunks(node)
    if (length(shape) != ndim || length(chunks) != ndim) {
      img_abort(
        sprintf("%s has levels of different dimensions.", context),
        "image_mismatch"
      )
    }
    if (!identical(img_zarr_dtype(node, context)$name, type$name)) {
      img_abort(
        sprintf("%s has levels of different pixel types.", context),
        "image_mismatch"
      )
    }
    list(
      width = as.numeric(shape[[ndim]]),
      height = as.numeric(shape[[ndim - 1L]]),
      tile_w = as.numeric(chunks[[ndim]]),
      tile_h = as.numeric(chunks[[ndim - 1L]]),
      tiled = TRUE,
      samples = 1L,
      dtype = served,
      compression = 1L,
      predictor = 1L,
      photometric = 1L,
      reduced = FALSE,
      strips = 1L,
      strip_h = as.numeric(chunks[[ndim - 1L]])
    )
  })
  widths <- vapply(levels, `[[`, numeric(1), "width")
  if (is.unsorted(rev(widths), strictly = TRUE)) {
    img_abort(
      sprintf("%s lists its levels out of order.", context),
      "image_corrupt"
    )
  }
  smallest <- levels[[length(levels)]]
  tiles <- ceiling(smallest$width / smallest$tile_w) *
    ceiling(smallest$height / smallest$tile_h)
  if (tiles > IMG_MAX_COARSEST_TILES) {
    img_abort(
      sprintf(
        "%s has no small copy of itself: its smallest level is still %s x %s pixels in %s chunks, and the Viewer would have to read them all to show anything. %s",
        context,
        smallest$width,
        smallest$height,
        tiles,
        IMG_CONVERT_HINT
      ),
      "image_too_coarse",
      width = smallest$width,
      height = smallest$height,
      tiles = tiles
    )
  }
  size <- function(axis) {
    at <- match(axis, axes)
    if (is.na(at)) 1L else max(1L, shape0[[at]])
  }
  transform <- img_zarr_transform(scales, ndim)
  files <- unique(c(
    group$node$files,
    unlist(lapply(arrays, `[[`, "files"), use.names = FALSE)
  ))
  list(
    format = "ome-zarr",
    path = path,
    files = if (is.null(hosts)) files[file.exists(files)] else files,
    width = levels[[1L]]$width,
    height = levels[[1L]]$height,
    dtype = served,
    samples = 1L,
    rgb = FALSE,
    byte_order = "little",
    size_z = size("z"),
    size_t = size("t"),
    channels = img_zarr_channels(group$omero, n_channels),
    physical_size = img_zarr_physical(scales, axes, transform),
    levels = levels,
    stack = NULL,
    zarr = list(
      hosts = hosts,
      axes = axes,
      source = type,
      transform = transform,
      arrays = lapply(arrays, function(node) {
        list(
          directory = node$directory,
          version = node$version,
          meta = node$meta
        )
      })
    ),
    close = function() invisible(NULL)
  )
}
