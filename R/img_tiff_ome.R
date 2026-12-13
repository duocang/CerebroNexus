# OME-XML: what the description of an OME-TIFF says about the picture, its
# channels and which directory (IFD) of which file holds which plane (spec
# 4.8.1). Regular expressions only: the XML of a TIFF is machine written, and no
# XML package is among the imports.

# One attribute of an XML start tag, or NULL.
img_xml_attr <- function(tag, name) {
  match <- regmatches(
    tag,
    regexec(paste0("\\s", name, "\\s*=\\s*\"([^\"]*)\""), tag)
  )[[1L]]
  if (length(match) < 2L) {
    return(NULL)
  }
  value <- match[[2L]]
  value <- gsub("&quot;", "\"", value, fixed = TRUE)
  value <- gsub("&apos;", "'", value, fixed = TRUE)
  value <- gsub("&lt;", "<", value, fixed = TRUE)
  value <- gsub("&gt;", ">", value, fixed = TRUE)
  gsub("&amp;", "&", value, fixed = TRUE)
}

# The start tags with a given local name (any namespace prefix).
img_xml_tags <- function(xml, name) {
  regmatches(
    xml,
    gregexpr(
      paste0("<(?:[A-Za-z0-9_]+:)?", name, "\\b[^>]*>"),
      xml,
      perl = TRUE
    )
  )[[1L]]
}

# An OME colour (a signed 32-bit RGBA integer) as "#rrggbb", or NULL for none.
img_ome_color <- function(value) {
  value <- suppressWarnings(as.numeric(value))
  if (length(value) != 1L || is.na(value)) {
    return(NULL)
  }
  if (value < 0) {
    value <- value + 2^32
  }
  red <- (value %/% 2^24) %% 256
  green <- (value %/% 2^16) %% 256
  blue <- (value %/% 2^8) %% 256
  if (red == 255 && green == 255 && blue == 255) {
    # OME's default colour is opaque white, which says nothing.
    return(NULL)
  }
  sprintf("#%02x%02x%02x", red, green, blue)
}

# The first Image of an OME-XML description: its pixel geometry, channels, pixel
# size and which IFD holds which (C, Z, T) plane. NULL for text that is not
# OME-XML.
img_ome_image <- function(xml) {
  if (
    !is.character(xml) ||
      length(xml) != 1L ||
      !grepl("<(?:[A-Za-z0-9_]+:)?OME\\b", xml, perl = TRUE)
  ) {
    return(NULL)
  }
  image_start <- regexpr("<(?:[A-Za-z0-9_]+:)?Image\\b", xml, perl = TRUE)
  if (image_start < 0) {
    return(NULL)
  }
  rest <- substring(xml, image_start)
  image_end <- regexpr("</(?:[A-Za-z0-9_]+:)?Image>", rest, perl = TRUE)
  image <- if (image_end > 0) substring(rest, 1L, image_end) else rest
  pixels <- img_xml_tags(image, "Pixels")
  if (!length(pixels)) {
    return(NULL)
  }
  pixels <- pixels[[1L]]
  number <- function(name, default = NA_real_) {
    value <- suppressWarnings(as.numeric(img_xml_attr(pixels, name)))
    if (length(value) != 1L || is.na(value)) default else value
  }
  channels <- lapply(img_xml_tags(image, "Channel"), function(tag) {
    list(
      name = img_xml_attr(tag, "Name"),
      color = img_ome_color(img_xml_attr(tag, "Color")),
      samples = suppressWarnings(as.integer(
        img_xml_attr(tag, "SamplesPerPixel") %||% "1"
      ))
    )
  })
  # A TiffData block places planes at IFDs; in a multi-file OME-TIFF its
  # <UUID FileName="..."> child names the file that holds them.
  blocks <- regmatches(
    image,
    gregexpr(
      paste0(
        "(?s)<(?:[A-Za-z0-9_]+:)?TiffData\\b[^>]*?/>|",
        "<(?:[A-Za-z0-9_]+:)?TiffData\\b[^>]*?>.*?</(?:[A-Za-z0-9_]+:)?TiffData>"
      ),
      image,
      perl = TRUE
    )
  )[[1L]]
  tiff_data <- lapply(blocks, function(block) {
    tag <- img_xml_tags(block, "TiffData")[[1L]]
    value <- function(name, default) {
      parsed <- suppressWarnings(as.numeric(img_xml_attr(tag, name)))
      if (length(parsed) != 1L || is.na(parsed)) default else parsed
    }
    uuid <- img_xml_tags(block, "UUID")
    list(
      ifd = value("IFD", 0),
      c = value("FirstC", 0),
      z = value("FirstZ", 0),
      t = value("FirstT", 0),
      count = value("PlaneCount", NA_real_),
      file = if (length(uuid)) img_xml_attr(uuid[[1L]], "FileName") else NULL
    )
  })
  list(
    name = img_xml_attr(img_xml_tags(rest, "Image")[[1L]], "Name"),
    size_x = number("SizeX"),
    size_y = number("SizeY"),
    size_c = number("SizeC", 1),
    size_z = number("SizeZ", 1),
    size_t = number("SizeT", 1),
    order = img_xml_attr(pixels, "DimensionOrder") %||% "XYCZT",
    type = img_xml_attr(pixels, "Type"),
    physical_x = number("PhysicalSizeX"),
    physical_y = number("PhysicalSizeY"),
    physical_z = number("PhysicalSizeZ"),
    physical_unit = img_xml_attr(pixels, "PhysicalSizeXUnit") %||% "\u00b5m",
    channels = channels,
    tiff_data = tiff_data
  )
}

# The file named by MetadataFile of a "BinaryOnly" OME-TIFF (the file holds
# pixels and its description is in that master file), "" when it names none, or
# NULL for any other description.
img_ome_binary_only <- function(xml) {
  if (!is.character(xml) || length(xml) != 1L) {
    return(NULL)
  }
  tag <- img_xml_tags(xml, "BinaryOnly")
  if (!length(tag)) {
    return(NULL)
  }
  img_xml_attr(tag[[1L]], "MetadataFile") %||% ""
}

# How many planes each of C, Z, T has and the index of a plane in file order.
# A channel of several samples (RGB) is one plane.
img_ome_order <- function(ome) {
  dims <- strsplit(substring(toupper(ome$order %||% "XYCZT"), 3L), "")[[1L]]
  sizes <- c(
    C = max(1, ome$size_c / max(1, ome$channels[[1L]]$samples %||% 1L)),
    Z = ome$size_z,
    T = ome$size_t
  )
  sizes[is.na(sizes)] <- 1
  list(
    sizes = sizes,
    index = function(c, z, t) {
      position <- c(C = c, Z = z, T = t)
      index <- 0
      stride <- 1
      for (dim in dims) {
        index <- index + position[[dim]] * stride
        stride <- stride * sizes[[dim]]
      }
      index
    }
  )
}

# The IFD of the (c, z = 0, t = 0) plane of every channel, and the file that
# holds it (NA: the file the XML is in). Returns list(ifd, file).
img_ome_channel_ifds <- function(ome, n_channels) {
  order <- img_ome_order(ome)
  sizes <- order$sizes
  ifds <- vapply(
    seq_len(n_channels) - 1L,
    function(c) order$index(c, 0, 0),
    numeric(1)
  )
  files <- rep(NA_character_, n_channels)
  # TiffData blocks that place a run of planes at an IFD.
  for (block in ome$tiff_data) {
    count <- block$count
    if (is.na(count)) {
      count <- if (length(ome$tiff_data) == 1L) prod(sizes) else 1
    }
    start <- order$index(block$c, block$z, block$t)
    for (k in seq_len(count) - 1) {
      # The k-th plane from the block's first plane, in file order.
      for (c in seq_len(n_channels) - 1L) {
        if (order$index(c, 0, 0) == start + k) {
          ifds[[c + 1L]] <- block$ifd + k
          files[[c + 1L]] <- block$file %||% NA_character_
        }
      }
    }
  }
  list(ifd = ifds, file = files)
}

# The IFD (0-based) and the file of every plane of an image, in the order the
# tile index uses: channel fastest, then z, then t, whatever the DimensionOrder
# of the file. Element `c + n_channels * (z + size_z * t) + 1` is the plane
# (c, z, t).
img_ome_plane_ifds <- function(ome, n_channels) {
  order <- img_ome_order(ome)
  sizes <- order$sizes
  total <- prod(sizes)
  placed_ifd <- rep(NA_real_, total)
  placed_file <- rep(NA_character_, total)
  for (block in ome$tiff_data) {
    count <- block$count
    if (is.na(count)) {
      count <- if (length(ome$tiff_data) == 1L) total else 1
    }
    start <- order$index(block$c, block$z, block$t)
    for (k in seq_len(count) - 1) {
      at <- start + k + 1
      if (at >= 1 && at <= total) {
        placed_ifd[[at]] <- block$ifd + k
        placed_file[[at]] <- block$file %||% NA_character_
      }
    }
  }
  size_z <- as.integer(sizes[["Z"]])
  size_t <- as.integer(sizes[["T"]])
  count <- n_channels * size_z * size_t
  ifd <- numeric(count)
  file <- rep(NA_character_, count)
  for (t in seq_len(size_t) - 1L) {
    for (z in seq_len(size_z) - 1L) {
      for (c in seq_len(n_channels) - 1L) {
        at <- c + n_channels * (z + size_z * t) + 1L
        position <- order$index(c, z, t) + 1
        ifd[[at]] <- if (position <= total && !is.na(placed_ifd[[position]])) {
          placed_ifd[[position]]
        } else {
          position - 1
        }
        if (position <= total) {
          file[[at]] <- placed_file[[position]]
        }
      }
    }
  }
  list(ifd = ifd, file = file, size_z = size_z, size_t = size_t)
}

# Default colours of channels with none in the file: one grey channel, or blue,
# green, red, magenta, cyan, yellow, ... for several.
img_default_colors <- function(n) {
  if (n == 1L) {
    return("#ffffff")
  }
  palette <- c(
    "#0000ff",
    "#00ff00",
    "#ff0000",
    "#ff00ff",
    "#00ffff",
    "#ffff00",
    "#ff8000",
    "#8000ff",
    "#ffffff"
  )
  palette[(seq_len(n) - 1L) %% length(palette) + 1L]
}
