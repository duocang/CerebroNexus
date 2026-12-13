## Writes small pyramidal (OME-)TIFF files for the reader's tests (R/img_tiff_*.R). Covers the
## layouts real exporters produce: SubIFD pyramids (OME-TIFF 6, QuPath,
## bfconvert), reduced-resolution IFDs in the main chain (vips), classic TIFF and
## BigTIFF, both byte orders, tiles or strips, no compression or Deflate, and
## 8-bit RGB stored as JPEG tiles with shared tables.

tiff_test_planes <- function(width = 40L, height = 30L, channels = 3L) {
  lapply(seq_len(channels), function(c) {
    outer(seq_len(height) - 1L, seq_len(width) - 1L, function(y, x) {
      (x * 7L + y * 13L + c * 1000L) %% 65536L
    })
  })
}

tiff_test_downsample <- function(plane) {
  if (length(dim(plane)) == 3L) {
    return(plane[
      seq(1L, dim(plane)[[1L]], by = 2L),
      seq(1L, dim(plane)[[2L]], by = 2L),
      ,
      drop = FALSE
    ])
  }
  plane[
    seq(1L, nrow(plane), by = 2L),
    seq(1L, ncol(plane), by = 2L),
    drop = FALSE
  ]
}

tiff_test_xml <- function(width, height, names, colors, dtype, rgb = FALSE) {
  channels <- paste0(
    vapply(
      seq_along(names),
      function(i) {
        sprintf(
          '<Channel ID="Channel:0:%d" Name="%s"%s SamplesPerPixel="%d"/>',
          i - 1L,
          names[[i]],
          if (is.null(colors)) "" else sprintf(' Color="%s"', colors[[i]]),
          if (rgb) 3L else 1L
        )
      },
      character(1)
    ),
    collapse = ""
  )
  sprintf(
    paste0(
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<OME xmlns="http://www.openmicroscopy.org/Schemas/OME/2016-06">',
      '<Image ID="Image:0" Name="test image">',
      '<Pixels ID="Pixels:0" DimensionOrder="XYCZT" Type="%s" ',
      'SizeX="%d" SizeY="%d" SizeC="%d" SizeZ="1" SizeT="1" ',
      'PhysicalSizeX="0.5" PhysicalSizeY="0.5" PhysicalSizeXUnit="µm">',
      '%s<TiffData IFD="0" PlaneCount="%d"/></Pixels></Image>',
      '<Image ID="Image:1" Name="label"><Pixels ID="Pixels:1" ',
      'DimensionOrder="XYCZT" Type="uint8" SizeX="4" SizeY="4" SizeC="1" ',
      'SizeZ="1" SizeT="1"/></Image></OME>'
    ),
    dtype,
    width,
    height,
    if (rgb) 3L else length(names),
    channels,
    if (rgb) 1L else length(names)
  )
}

#' @param planes list of integer matrices (rows = y), one per channel, or one
#'   height x width x 3 array of 0..255 for `rgb = TRUE`.
write_test_tiff <- function(
  path,
  planes = tiff_test_planes(),
  levels = 3L,
  tile = 16L,
  compression = c("none", "deflate", "jpeg"),
  bigtiff = FALSE,
  endian = c("little", "big"),
  dtype = c("uint16", "uint8", "float32", "int16"),
  layout = c("subifd", "chain", "stride", "qptiff"),
  names = NULL,
  colors = NULL,
  ome = TRUE,
  strips = FALSE,
  rgb = FALSE,
  predictor = FALSE
) {
  compression <- match.arg(compression)
  endian <- match.arg(endian)
  dtype <- match.arg(dtype)
  layout <- match.arg(layout)
  if (rgb) {
    dtype <- "uint8"
    planes <- list(planes)
  }
  bytes_per <- switch(dtype, uint8 = 1L, uint16 = 2L, int16 = 2L, float32 = 4L)
  samples <- if (rgb) 3L else 1L
  offset_type <- if (bigtiff) 16L else 4L
  offset_size <- if (bigtiff) 8L else 4L

  ## Written straight to the file, so large demo images stay cheap; offsets
  ## that are only known later are patched in place.
  con <- file(path, open = "w+b")
  on.exit(close(con), add = TRUE)
  position <- 0
  put <- function(bytes) {
    at <- position
    writeBin(bytes, con)
    position <<- position + length(bytes)
    at
  }
  uint <- function(values, size) {
    values <- as.numeric(values)
    if (size == 8L) {
      low <- values %% 2^32
      high <- values %/% 2^32
      pairs <- if (endian == "little") rbind(low, high) else rbind(high, low)
      return(uint(as.vector(pairs), 4L))
    }
    if (size == 4L) {
      values <- ifelse(values >= 2^31, values - 2^32, values)
    }
    writeBin(as.integer(values), raw(), size = size, endian = endian)
  }
  pad <- function() {
    if (position %% 2L) put(as.raw(0L))
  }

  ## Header; the first IFD offset is patched at the end.
  if (bigtiff) {
    put(c(charToRaw(if (endian == "little") "II" else "MM"), uint(43, 2L)))
    put(c(uint(8, 2L), uint(0, 2L)))
    first_at <- put(uint(0, 8L))
  } else {
    put(c(charToRaw(if (endian == "little") "II" else "MM"), uint(42, 2L)))
    first_at <- put(uint(0, 4L))
  }

  encode_samples <- function(values) {
    if (dtype == "float32") {
      return(writeBin(as.numeric(values), raw(), size = 4L, endian = endian))
    }
    if (dtype == "uint8") {
      return(as.raw(as.integer(values)))
    }
    writeBin(as.integer(values), raw(), size = 2L, endian = endian)
  }

  jpeg_tables <- NULL
  ## Bytes of every tile of one level of one plane.
  encode_level <- function(plane) {
    height <- dim(plane)[[1L]]
    width <- dim(plane)[[2L]]
    tw <- if (strips) width else tile
    th <- tile
    tiles <- list()
    for (ty in seq_len(ceiling(height / th)) - 1L) {
      for (tx in seq_len(ceiling(width / tw)) - 1L) {
        rows <- ty * th + seq_len(th)
        cols <- tx * tw + seq_len(tw)
        if (rgb) {
          block <- array(0L, c(th, tw, 3L))
          r <- rows[rows <= height]
          k <- cols[cols <= width]
          block[seq_along(r), seq_along(k), ] <- plane[r, k, ]
          if (strips) {
            block <- block[seq_along(r), , , drop = FALSE]
          }
        } else {
          block <- matrix(0, th, tw)
          r <- rows[rows <= height]
          k <- cols[cols <= width]
          block[seq_along(r), seq_along(k)] <- plane[r, k]
          if (strips) {
            block <- block[seq_along(r), , drop = FALSE]
          }
        }
        bytes <- if (compression == "jpeg") {
          full <- jpeg::writeJPEG(block / 255, raw(), quality = 0.95)
          ## Split into shared tables (SOI DQT DHT EOI) and an abbreviated tile.
          split <- tiff_test_jpeg_split(full)
          jpeg_tables <<- split$tables
          split$tile
        } else if (rgb) {
          as.raw(as.integer(aperm(block, c(3L, 2L, 1L))))
        } else {
          if (predictor) {
            ## Horizontal differencing (TIFF predictor 2) of 8- and 16-bit rows.
            modulus <- 2^(bytes_per * 8L)
            block <- t(apply(block, 1L, function(r) {
              c(r[[1L]], diff(r)) %% modulus
            }))
            if (ncol(block) == 1L) {
              block <- t(block)
            }
          }
          encode_samples(t(block))
        }
        if (compression == "deflate") {
          bytes <- memCompress(bytes, type = "gzip")
        }
        tiles[[length(tiles) + 1L]] <- bytes
      }
    }
    list(tiles = tiles, width = width, height = height, tw = tw, th = th)
  }

  ## Write an IFD with entries list(tag, type, values); out-of-line values go
  ## before it. Returns list(offset, next_at).
  write_ifd <- function(entries) {
    entries <- entries[order(vapply(entries, `[[`, numeric(1), "tag"))]
    field_size <- if (bigtiff) 8L else 4L
    encoded <- lapply(entries, function(e) {
      bytes <- switch(
        as.character(e$type),
        "2" = c(charToRaw(enc2utf8(e$values)), as.raw(0L)),
        "3" = uint(e$values, 2L),
        "4" = uint(e$values, 4L),
        "5" = uint(e$values, 4L),
        "16" = ,
        "18" = uint(e$values, 8L),
        "7" = e$values
      )
      count <- if (e$type == 2L || e$type == 7L) {
        length(bytes)
      } else if (e$type == 5L) {
        length(e$values) / 2L
      } else {
        length(e$values)
      }
      if (length(bytes) > field_size) {
        pad()
        at <- put(bytes)
        field <- uint(at, field_size)
      } else {
        field <- c(bytes, raw(field_size - length(bytes)))
      }
      c(
        uint(e$tag, 2L),
        uint(e$type, 2L),
        if (bigtiff) uint(count, 8L) else uint(count, 4L),
        field
      )
    })
    pad()
    offset <- put(
      if (bigtiff) uint(length(entries), 8L) else uint(length(entries), 2L)
    )
    put(unlist(encoded))
    next_at <- put(uint(0, field_size))
    list(offset = offset, next_at = next_at)
  }
  patch <- function(at, value) {
    seek(con, at, rw = "write")
    writeBin(uint(value, offset_size), con)
    seek(con, position, rw = "write")
  }

  ifd_entries <- function(
    level,
    offsets,
    reduced,
    description = NULL,
    qpi = FALSE
  ) {
    photometric <- if (rgb) (if (compression == "jpeg") 6L else 2L) else 1L
    entries <- list(
      list(tag = 254, type = 4L, values = if (reduced) 1 else 0),
      list(tag = 256, type = 4L, values = level$width),
      list(tag = 257, type = 4L, values = level$height),
      list(tag = 258, type = 3L, values = rep(bytes_per * 8L, samples)),
      list(
        tag = 259,
        type = 3L,
        values = switch(compression, none = 1L, deflate = 8L, jpeg = 7L)
      ),
      list(tag = 262, type = 3L, values = photometric),
      list(tag = 277, type = 3L, values = samples),
      list(tag = 284, type = 3L, values = 1L),
      list(
        tag = 339,
        type = 3L,
        values = rep(switch(dtype, float32 = 3L, int16 = 2L, 1L), samples)
      )
    )
    if (predictor) {
      entries <- c(
        entries[1:8],
        list(list(tag = 317, type = 3L, values = 2L)),
        entries[-(1:8)]
      )
    }
    sizes <- vapply(level$tiles, length, numeric(1))
    if (strips) {
      entries <- c(
        entries,
        list(
          list(tag = 273, type = offset_type, values = offsets),
          list(tag = 278, type = 4L, values = level$th),
          list(tag = 279, type = offset_type, values = sizes)
        )
      )
    } else {
      entries <- c(
        entries,
        list(
          list(tag = 322, type = 3L, values = level$tw),
          list(tag = 323, type = 3L, values = level$th),
          list(tag = 324, type = offset_type, values = offsets),
          list(tag = 325, type = offset_type, values = sizes)
        )
      )
    }
    if (!is.null(description)) {
      entries[[length(entries) + 1L]] <- list(
        tag = 270,
        type = 2L,
        values = description
      )
    }
    if (qpi) {
      ## Akoya/PerkinElmer: the software and the pixel size, 20,000 per cm.
      entries <- c(
        entries,
        list(
          list(tag = 305, type = 2L, values = "PerkinElmer-QPI"),
          list(tag = 282, type = 5L, values = c(20000, 1)),
          list(tag = 283, type = 5L, values = c(20000, 1)),
          list(tag = 296, type = 3L, values = 3L)
        )
      )
    }
    if (compression == "jpeg") {
      entries[[length(entries) + 1L]] <- list(
        tag = 347,
        type = 7L,
        values = jpeg_tables
      )
    }
    entries
  }

  first <- planes[[1L]]
  width <- dim(first)[[2L]]
  height <- dim(first)[[1L]]
  if (is.null(names)) {
    names <- if (rgb) "RGB" else paste0("Marker", seq_along(planes))
  }
  ## `ome` may also be the OME-XML itself (a multi-file master, say).
  description <- if (is.character(ome)) {
    ome
  } else if (ome) {
    tiff_test_xml(width, height, names, colors, dtype, rgb)
  } else {
    NULL
  }

  previous_next <- NULL
  link <- function(offset) {
    if (is.null(previous_next)) {
      patch(first_at, offset)
    } else {
      patch(previous_next, offset)
    }
  }
  ## "qptiff": a page per band at full resolution, the thumbnail, then a page
  ## per band for every other level, then the overview; each page describes
  ## itself in its own XML (Akoya Vectra / PhenoImager).
  if (layout == "qptiff") {
    pyramids <- lapply(planes, function(plane) {
      pyramid <- list(plane)
      for (l in seq_len(levels - 1L)) {
        pyramid[[l + 1L]] <- tiff_test_downsample(pyramid[[l]])
      }
      pyramid
    })
    page_xml <- function(type, band) {
      sprintf(
        paste0(
          '<?xml version="1.0" encoding="utf-16"?>',
          "<PerkinElmer-QPI-ImageDescription>",
          "<DescriptionVersion>2</DescriptionVersion>",
          "<ImageType>%s</ImageType><Name>%s</Name><Color>%s</Color>",
          "<Responsivity><Filter><Name>Filter</Name></Filter></Responsivity>",
          "</PerkinElmer-QPI-ImageDescription>"
        ),
        type,
        names[[band]],
        if (is.null(colors)) "255,255,255" else colors[[band]]
      )
    }
    write_page <- function(plane, reduced, type, band) {
      encoded <- encode_level(plane)
      offsets <- vapply(encoded$tiles, function(bytes) put(bytes), numeric(1))
      ifd <- write_ifd(ifd_entries(
        encoded,
        offsets,
        reduced,
        page_xml(type, band),
        qpi = TRUE
      ))
      link(ifd$offset)
      previous_next <<- ifd$next_at
    }
    for (c in seq_along(planes)) {
      write_page(pyramids[[c]][[1L]], FALSE, "FullResolution", c)
    }
    write_page(pyramids[[1L]][[levels]], TRUE, "Thumbnail", 1L)
    for (l in seq_len(levels)[-1L]) {
      for (c in seq_along(planes)) {
        write_page(pyramids[[c]][[l]], TRUE, "ReducedResolution", c)
      }
    }
    write_page(pyramids[[1L]][[levels]], TRUE, "Overview", 1L)
  }
  ## "stride": every plane at full resolution first, then every plane at the
  ## next level and so on (older Bio-Formats pyramids).
  if (layout == "stride") {
    pyramids <- lapply(planes, function(plane) {
      pyramid <- list(plane)
      for (l in seq_len(levels - 1L)) {
        pyramid[[l + 1L]] <- tiff_test_downsample(pyramid[[l]])
      }
      pyramid
    })
    for (l in seq_len(levels)) {
      for (c in seq_along(planes)) {
        encoded <- encode_level(pyramids[[c]][[l]])
        offsets <- vapply(encoded$tiles, function(bytes) put(bytes), numeric(1))
        ifd <- write_ifd(ifd_entries(
          encoded,
          offsets,
          l > 1L,
          if (c == 1L && l == 1L) description else NULL
        ))
        link(ifd$offset)
        previous_next <- ifd$next_at
      }
    }
  }
  for (c in if (layout %in% c("stride", "qptiff")) {
    integer()
  } else {
    seq_along(planes)
  }) {
    plane <- planes[[c]]
    pyramid <- list(plane)
    for (l in seq_len(levels - 1L)) {
      pyramid[[l + 1L]] <- tiff_test_downsample(pyramid[[l]])
    }
    encoded <- lapply(pyramid, encode_level)
    data_offsets <- lapply(encoded, function(level) {
      vapply(level$tiles, function(bytes) put(bytes), numeric(1))
    })
    if (layout == "subifd") {
      sub_offsets <- vapply(
        seq_along(encoded)[-1L],
        function(l) {
          write_ifd(ifd_entries(encoded[[l]], data_offsets[[l]], TRUE))$offset
        },
        numeric(1)
      )
      entries <- ifd_entries(
        encoded[[1L]],
        data_offsets[[1L]],
        FALSE,
        if (c == 1L) description else NULL
      )
      if (length(sub_offsets)) {
        entries[[length(entries) + 1L]] <- list(
          tag = 330,
          type = if (bigtiff) 18L else 4L,
          values = sub_offsets
        )
      }
      ifd <- write_ifd(entries)
      link(ifd$offset)
      previous_next <- ifd$next_at
    } else {
      for (l in seq_along(encoded)) {
        ifd <- write_ifd(ifd_entries(
          encoded[[l]],
          data_offsets[[l]],
          l > 1L,
          if (c == 1L && l == 1L) description else NULL
        ))
        link(ifd$offset)
        previous_next <- ifd$next_at
      }
    }
  }
  invisible(path)
}

## Split a baseline JPEG into tables (SOI + DQT/DHT + EOI) and an abbreviated
## image stream (SOI + the remaining segments), as TIFF JPEG tiles store them.
tiff_test_jpeg_split <- function(bytes) {
  position <- 3L
  tables <- list(as.raw(c(0xFF, 0xD8)))
  rest <- list(as.raw(c(0xFF, 0xD8)))
  while (position < length(bytes)) {
    marker <- as.integer(bytes[[position + 1L]])
    if (marker == 0xDA) {
      rest[[length(rest) + 1L]] <- bytes[position:length(bytes)]
      break
    }
    size <- as.integer(bytes[[position + 2L]]) *
      256L +
      as.integer(bytes[[position + 3L]])
    segment <- bytes[position:(position + 1L + size)]
    if (marker %in% c(0xDB, 0xC4)) {
      tables[[length(tables) + 1L]] <- segment
    } else if (!(marker %in% 0xE0:0xEF)) {
      rest[[length(rest) + 1L]] <- segment
    }
    position <- position + 2L + size
  }
  tables[[length(tables) + 1L]] <- as.raw(c(0xFF, 0xD9))
  list(tables = unlist(tables), tile = unlist(rest))
}

## Decode the stored bytes of one uncompressed or Deflate tile back to values,
## row-major, for comparing with the written plane. `info` is an
## img_tiff_open() description, `compression` the code of the level.
tiff_test_decode_tile <- function(bytes, info, compression = 1L) {
  if (compression == 8L) {
    bytes <- memDecompress(bytes, type = "gzip")
  }
  endian <- info$byte_order
  switch(
    info$dtype,
    u8 = as.integer(bytes),
    u16 = readBin(
      bytes,
      "integer",
      n = length(bytes) %/% 2L,
      size = 2L,
      signed = FALSE,
      endian = endian
    ),
    i16 = readBin(
      bytes,
      "integer",
      n = length(bytes) %/% 2L,
      size = 2L,
      endian = endian
    ),
    f32 = readBin(
      bytes,
      "double",
      n = length(bytes) %/% 4L,
      size = 4L,
      endian = endian
    )
  )
}

## The values a tile of `plane` (rows = y) should hold, row-major.
tiff_test_expected_tile <- function(plane, tx, ty, tile = 16L, strips = FALSE) {
  width <- if (strips) ncol(plane) else tile
  block <- matrix(0, tile, width)
  rows <- ty * tile + seq_len(tile)
  cols <- tx * width + seq_len(width)
  r <- rows[rows <= nrow(plane)]
  k <- cols[cols <= ncol(plane)]
  block[seq_along(r), seq_along(k)] <- plane[r, k]
  if (strips) {
    block <- block[seq_along(r), , drop = FALSE]
  }
  as.vector(t(block))
}

## The OME-XML of a stack of `size_c` channels, `size_z` z planes and `size_t`
## time points whose planes are in the file in `order`.
tiff_test_stack_xml <- function(size_c, size_z, size_t, order = "XYCZT") {
  channels <- paste0(
    sprintf(
      '<Channel ID="Channel:0:%d" Name="Ch%d" SamplesPerPixel="1"/>',
      seq_len(size_c) - 1L,
      seq_len(size_c)
    ),
    collapse = ""
  )
  sprintf(
    paste0(
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<OME xmlns="http://www.openmicroscopy.org/Schemas/OME/2016-06">',
      '<Image ID="Image:0"><Pixels ID="Pixels:0" DimensionOrder="%s" ',
      'Type="uint16" SizeX="40" SizeY="30" SizeC="%d" SizeZ="%d" SizeT="%d" ',
      'PhysicalSizeX="0.5" PhysicalSizeY="0.5" PhysicalSizeZ="3">',
      '%s<TiffData IFD="0" PlaneCount="%d"/></Pixels></Image></OME>'
    ),
    order,
    size_c,
    size_z,
    size_t,
    channels,
    size_c * size_z * size_t
  )
}

## Writes the compression (259) of the first directory of a file in place; the
## tiles stay as they are, which the reader never looks into.
tiff_test_set_compression <- function(path, value) {
  bytes <- readBin(path, "raw", file.info(path)$size)
  h <- img_file_open(path)
  header <- img_tiff_header(h)
  h$close()
  n <- readBin(
    bytes[header$first_ifd + 1:2],
    "integer",
    size = 2L,
    signed = FALSE
  )
  for (i in seq_len(n)) {
    at <- header$first_ifd + 2 + (i - 1) * 12
    tag <- readBin(bytes[at + 1:2], "integer", size = 2L, signed = FALSE)
    if (tag == 259) {
      bytes[at + 9:10] <- writeBin(value, raw(), size = 2L)
    }
  }
  writeBin(bytes, path)
}

viv_fixture <- function(...) test_path("fixtures", "viv", ...)

## The master file of a multi-file OME-TIFF: two channels, the second in
## `second_file` (UUID-linked, as bfconvert and the OME writers do it).
tiff_test_master_xml <- function(second_file = "part.ome.tif") {
  paste0(
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OME xmlns="http://www.openmicroscopy.org/Schemas/OME/2016-06" ',
    'UUID="urn:uuid:aaaa">',
    '<Image ID="Image:0" Name="set"><Pixels ID="Pixels:0" ',
    'DimensionOrder="XYCZT" Type="uint16" SizeX="40" SizeY="30" SizeC="2" ',
    'SizeZ="1" SizeT="1" PhysicalSizeX="0.5" PhysicalSizeY="0.5">',
    '<Channel ID="Channel:0:0" Name="DAPI" SamplesPerPixel="1"/>',
    '<Channel ID="Channel:0:1" Name="CD3" SamplesPerPixel="1"/>',
    '<TiffData IFD="0" FirstC="0" FirstZ="0" FirstT="0" PlaneCount="1">',
    '<UUID FileName="master.ome.tif">urn:uuid:aaaa</UUID></TiffData>',
    '<TiffData IFD="0" FirstC="1" FirstZ="0" FirstT="0" PlaneCount="1">',
    '<UUID FileName="',
    second_file,
    '">urn:uuid:bbbb</UUID></TiffData>',
    "</Pixels></Image></OME>"
  )
}

## The description of a "binary only" part whose master is `master_file`.
tiff_test_binary_only_xml <- function(master_file = "master.ome.tif") {
  paste0(
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OME xmlns="http://www.openmicroscopy.org/Schemas/OME/2016-06" ',
    'UUID="urn:uuid:bbbb"><BinaryOnly MetadataFile="',
    master_file,
    '" UUID="urn:uuid:aaaa"/></OME>'
  )
}

# The stored bytes of one tile found through the index of an opened picture.
tile_bytes <- function(
  image,
  channel,
  level = 1L,
  tx = 0,
  ty = 0,
  z = 0,
  t = 0
) {
  parts <- img_tiff_index_parts(image)
  n_levels <- length(image$levels)
  n_channels <- length(image$channel_file)
  d <- (level - 1L) +
    n_levels * ((channel - 1L) + n_channels * (z + image$size_z * t))
  img_tiff_read_tile(image$files, parts, d, image$levels[[level]], tx, ty)
}

tile_values <- function(image, channel, level, tx, ty, z = 0, t = 0) {
  tiff_test_decode_tile(
    tile_bytes(image, channel, level, tx, ty, z, t),
    image,
    image$levels[[level]]$compression
  )
}

open_tiff <- function(path) {
  image <- img_tiff_open(path)
  withr::defer(image$close(), envir = parent.frame())
  image
}
