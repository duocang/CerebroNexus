# What a picture file is, looked at (spec 6.6.8, 6.12.1; `features/builder-input.md`
# BI-F21, BI-X03): the head in this process, the whole file in a process of its
# own, and the words of the reasons a picture cannot be used. The state, the
# choosing and the upload are in `bapp_images.R`.

BAPP_PICTURE_FORMATS <- c(
  png = "png",
  jpg = "jpeg",
  jpeg = "jpeg",
  tif = "tiff",
  tiff = "tiff"
)
# What a picture of each format is in the manifest (spec 4.8): PNG and JPEG
# are copied as they are (`rgb`), a TIFF is read by tiles (`tiled`).
BAPP_PICTURE_KINDS <- c(png = "rgb", jpeg = "rgb", tiff = "tiled")
# A picture of this many pixels or fewer is decoded once to be sure it can be.
BAPP_PICTURE_DECODE_PIXELS <- 32 * 1024^2
# How much of the end of a file the head looks at.
BAPP_PICTURE_TAIL_BYTES <- 65536
# What is remembered of pictures, and how many are checked at the same time.
BAPP_PICTURE_CACHE_MAX <- 256L
BAPP_PICTURE_JOBS <- 2L
# An uploaded picture nothing refers to is let go of after this many seconds.
BAPP_PICTURE_UPLOAD_GRACE <- 900

# The reasons a picture cannot be used (`fact` of the problem, `error` of the
# picture says it in words).
BAPP_PICTURE_REASONS <- c(
  "missing",
  "unsupported",
  "mismatch",
  "truncated",
  "undecodable",
  "too_large",
  "image_multifile",
  "image_too_coarse",
  "image_mismatch",
  "unreadable"
)

# The names of the functions the process that checks a picture runs; they use
# nothing but base R (and `png`, `jpeg`), so that process does not load this
# package (which takes seconds) for a check of a fraction of a second.
BAPP_IMAGE_WORKER_FUNCTIONS <- c(
  "bapp_image_u32",
  "bapp_image_crc32",
  "bapp_image_png_walk",
  "bapp_image_jpeg_end",
  "bapp_image_deep"
)

# -- the head ------------------------------------------------------------------------------

# The format of the file's name, whatever the case of the extension and the
# spaces around the name; `NA` when it is not one of the pictures.
bapp_image_format <- function(path) {
  ext <- tolower(tools::file_ext(trimws(path)))
  unname(BAPP_PICTURE_FORMATS[ext])
}

# The format the first bytes of a file say; `NA` when they say none.
bapp_image_sniff <- function(head) {
  starts <- function(...) {
    bytes <- as.raw(c(...))
    length(head) >= length(bytes) && identical(head[seq_along(bytes)], bytes)
  }
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return("png")
  }
  if (starts(0xff, 0xd8, 0xff)) {
    return("jpeg")
  }
  if (
    starts(0x49, 0x49, 0x2a, 0x00) ||
      starts(0x4d, 0x4d, 0x00, 0x2a) ||
      starts(0x49, 0x49, 0x2b, 0x00) ||
      starts(0x4d, 0x4d, 0x00, 0x2b)
  ) {
    return("tiff")
  }
  NA_character_
}

# A big-endian unsigned integer of the bytes, as a number.
bapp_image_u32 <- function(bytes) {
  sum(as.numeric(as.integer(bytes)) * 256^((length(bytes) - 1L):0))
}

# The CRC-32 of a PNG chunk, as the four bytes it is stored in.
bapp_image_crc32 <- function(bytes) {
  table <- integer(256L)
  for (n in 0:255) {
    value <- n
    for (bit in 1:8) {
      value <- if (bitwAnd(value, 1L)) {
        bitwXor(bitwShiftR(value, 1L), -306674912L)
      } else {
        bitwShiftR(value, 1L)
      }
    }
    table[[n + 1L]] <- value
  }
  value <- -1L
  for (byte in as.integer(bytes)) {
    value <- bitwXor(
      bitwShiftR(value, 8L),
      table[[bitwAnd(bitwXor(value, byte), 255L) + 1L]]
    )
  }
  value <- bitwXor(value, -1L)
  as.raw(c(
    bitwAnd(bitwShiftR(value, 24L), 255L),
    bitwAnd(bitwShiftR(value, 16L), 255L),
    bitwAnd(bitwShiftR(value, 8L), 255L),
    bitwAnd(value, 255L)
  ))
}

# The header chunk of a PNG (the first 33 bytes): its size in pixels, or why
# it is not one.
bapp_image_png_header <- function(head) {
  if (length(head) < 33L) {
    return(list(
      reason = "truncated",
      detail = "the file ends inside its header"
    ))
  }
  damaged <- function(detail) list(reason = "undecodable", detail = detail)
  if (
    !identical(head[9:12], as.raw(c(0x00, 0x00, 0x00, 0x0d))) ||
      !identical(head[13:16], charToRaw("IHDR"))
  ) {
    return(damaged("the PNG has no header chunk"))
  }
  if (!identical(head[30:33], bapp_image_crc32(head[13:29]))) {
    return(damaged("the PNG header does not check out (CRC)"))
  }
  width <- bapp_image_u32(head[17:20])
  height <- bapp_image_u32(head[21:24])
  depth <- as.integer(head[[25L]])
  color <- as.integer(head[[26L]])
  allowed <- switch(
    as.character(color),
    `0` = c(1L, 2L, 4L, 8L, 16L),
    `2` = c(8L, 16L),
    `3` = c(1L, 2L, 4L, 8L),
    `4` = c(8L, 16L),
    `6` = c(8L, 16L),
    integer()
  )
  if (
    width < 1 ||
      height < 1 ||
      !depth %in% allowed ||
      as.integer(head[[27L]]) != 0L ||
      as.integer(head[[28L]]) != 0L ||
      !as.integer(head[[29L]]) %in% 0:1
  ) {
    return(damaged("the PNG header says something a PNG cannot be"))
  }
  list(width = width, height = height)
}

# The frame header of a JPEG, found by going from marker to marker (a seek over
# each segment): its size in pixels, and where its pixel data begin (after the
# scan header).
bapp_image_jpeg_frame <- function(con, size) {
  cut <- list(reason = "truncated", detail = "the file ends inside its header")
  damaged <- function(detail) list(reason = "undecodable", detail = detail)
  read <- function(n) readBin(con, "raw", n)
  frame <- NULL
  seek(con, 2, origin = "start")
  repeat {
    prefix <- read(1L)
    marker <- read(1L)
    if (length(prefix) < 1L || length(marker) < 1L) {
      return(cut)
    }
    if (!identical(prefix, as.raw(0xff))) {
      return(damaged("a JPEG marker is not where it should be"))
    }
    # any number of 0xff may fill the place before a marker
    while (identical(marker, as.raw(0xff))) {
      marker <- read(1L)
      if (!length(marker)) {
        return(cut)
      }
    }
    code <- as.integer(marker)
    if (code == 0L) {
      return(damaged("a JPEG marker is not where it should be"))
    }
    if (code == 0xd9L) {
      return(damaged("the JPEG ends before it has pixel data"))
    }
    # markers that have no segment after them
    if (code == 0x01L || code %in% 0xd0:0xd8) {
      next
    }
    length_bytes <- read(2L)
    if (length(length_bytes) < 2L) {
      return(cut)
    }
    segment <- as.integer(length_bytes[[1L]]) *
      256 +
      as.integer(length_bytes[[2L]])
    here <- seek(con, where = NA, origin = "current")
    if (segment < 2) {
      return(damaged("a JPEG segment has no length"))
    }
    if (here + segment - 2 > size) {
      return(cut)
    }
    if (
      is.null(frame) && code %in% c(0xc0:0xc3, 0xc5:0xc7, 0xc9:0xcb, 0xcd:0xcf)
    ) {
      body <- read(segment - 2)
      if (length(body) < 6L) {
        return(damaged("the JPEG frame header is too short"))
      }
      height <- as.integer(body[[2L]]) * 256 + as.integer(body[[3L]])
      width <- as.integer(body[[4L]]) * 256 + as.integer(body[[5L]])
      if (width < 1 || height < 1) {
        return(damaged("the JPEG says it has no pixels"))
      }
      frame <- list(width = width, height = height)
      next
    }
    seek(con, segment - 2, origin = "current")
    if (code == 0xdaL) {
      if (is.null(frame)) {
        return(damaged("the JPEG has no frame header"))
      }
      frame$entropy <- seek(con, where = NA, origin = "current")
      return(frame)
    }
  }
}

#' What the head of a picture file says
#'
#' The first bytes (what it is, how big in pixels) and the last ones (whether
#' it ends as a picture ends): a few small reads, whatever the size of the file.
#' A file whose end is not in those last bytes is not called cut short here
#' unless they are all there is of its pixel data: a camera may put more than
#' that after a picture, and the look at the whole file decides.
#' @param limit The most pixels a picture may have (`Inf`: no limit).
#' @return `list(format, width, height, entropy)` (`width` and `height`
#'   are `NULL` for a TIFF: its description gives them), or `list(reason,
#'   detail)`.
#' @noRd
bapp_image_head <- function(path, limit = bapp_image_pixel_limit()) {
  if (dir.exists(path) && bapp_image_folder(path)) {
    return(list(format = "tiff", width = NULL, height = NULL))
  }
  if (!file.exists(path)) path <- trimws(path)
  named <- bapp_image_format(path)
  if (is.na(named)) {
    return(list(
      reason = "unsupported",
      detail = "its name does not end in .png, .jpg, .jpeg, .tif or .tiff"
    ))
  }
  size <- suppressWarnings(file.size(path))
  if (is.na(size)) {
    return(list(reason = "missing", detail = "the file is not there"))
  }
  if (size == 0) {
    return(list(reason = "truncated", detail = "the file is empty"))
  }
  con <- tryCatch(
    suppressWarnings(file(path, "rb")),
    error = function(e) e
  )
  if (inherits(con, "error")) {
    return(list(reason = "unreadable", detail = conditionMessage(con)))
  }
  on.exit(close(con), add = TRUE)
  head <- readBin(con, "raw", 33L)
  said <- bapp_image_sniff(head)
  if (is.na(said)) {
    return(list(
      reason = "mismatch",
      detail = "its first bytes are not those of a PNG, JPEG or TIFF picture"
    ))
  }
  if (!identical(said, named)) {
    return(list(
      reason = "mismatch",
      detail = sprintf(
        "its name says %s and its content is %s",
        toupper(named),
        toupper(said)
      )
    ))
  }
  tail_at <- max(0, size - BAPP_PICTURE_TAIL_BYTES)
  out <- list(format = said, width = NULL, height = NULL, entropy = NULL)
  if (identical(said, "tiff")) {
    return(out)
  }
  frame <- if (identical(said, "png")) {
    bapp_image_png_header(head)
  } else {
    bapp_image_jpeg_frame(con, size)
  }
  if (!is.null(frame$reason)) {
    return(frame)
  }
  out$width <- frame$width
  out$height <- frame$height
  out$entropy <- frame$entropy
  if (is.finite(limit) && frame$width * frame$height > limit) {
    return(list(
      reason = "too_large",
      detail = sprintf(
        "it has %s x %s pixels and the Builder decodes at most %s",
        format(frame$width, big.mark = ","),
        format(frame$height, big.mark = ","),
        format(limit, big.mark = ",", scientific = FALSE)
      )
    ))
  }
  # the end of the picture: in the last bytes of the file when it ends as a
  # picture does. When it is not there and those bytes are all there is after
  # the header, the file is cut short; when there is more, the look at the whole
  # file decides (a camera may put a trailer after a picture)
  from <- max(tail_at, frame$entropy %||% 8)
  seek(con, from, origin = "start")
  last <- readBin(con, "raw", size - from)
  ending <- if (identical(said, "png")) {
    as.raw(c(0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82))
  } else {
    as.raw(c(0xff, 0xd9))
  }
  if (
    !length(grepRaw(ending, last, fixed = TRUE)) &&
      from == (frame$entropy %||% 8)
  ) {
    return(list(
      reason = "truncated",
      detail = "the file ends before the end of the picture"
    ))
  }
  out
}

# The most pixels a picture may have (the option is for a machine that cannot
# decode more; the default is no limit, as the baseline's Builder had it).
bapp_image_pixel_limit <- function() {
  limit <- getOption("cerebro.builder.image_max_pixels", Inf)
  if (is.numeric(limit) && length(limit) == 1L && !is.na(limit) && limit >= 1) {
    limit
  } else {
    Inf
  }
}

# -- the whole file, in a process of its own --------------------------------------------------

# The chunks of a PNG, one after the other, to its end: the file may not go on
# to the end (cut short), a chunk may not be where a PNG has it, the pixel data
# must have the header of a zlib stream. Only the header chunk, the palette and
# the end are checked byte by byte; the pixel data are not read (a decode does).
bapp_image_png_walk <- function(path, size) {
  con <- file(path, "rb")
  on.exit(close(con))
  readBin(con, "raw", 8L)
  position <- 8
  idat <- FALSE
  idat_over <- FALSE
  palette <- FALSE
  color <- NA_integer_
  depth <- NA_integer_
  zlib <- raw()
  first <- TRUE
  repeat {
    header <- readBin(con, "raw", 8L)
    if (length(header) != 8L) {
      return(list(
        reason = "truncated",
        detail = "the file ends before the end of the picture"
      ))
    }
    n <- bapp_image_u32(header[1:4])
    type <- rawToChar(header[5:8])
    if (n > size - position - 12) {
      return(list(
        reason = "truncated",
        detail = "the file ends inside a chunk of the picture"
      ))
    }
    if (first && !identical(type, "IHDR")) {
      return(list(
        reason = "undecodable",
        detail = "the PNG has no header chunk"
      ))
    }
    first <- FALSE
    if (identical(type, "IDAT")) {
      if (idat_over) {
        return(list(
          reason = "undecodable",
          detail = "the pixel data of the PNG are in two places"
        ))
      }
      if (identical(color, 3L) && !palette) {
        return(list(reason = "undecodable", detail = "the PNG has no palette"))
      }
      idat <- TRUE
      take <- min(2L - length(zlib), n)
      if (take > 0L) {
        zlib <- c(zlib, readBin(con, "raw", take))
      }
      seek(con, n - take + 4, origin = "current")
      if (length(zlib) == 2L) {
        method <- as.integer(zlib[[1L]])
        flags <- as.integer(zlib[[2L]])
        if (
          bitwAnd(method, 15L) != 8L ||
            bitwShiftR(method, 4L) > 7L ||
            bitwAnd(flags, 32L) != 0L ||
            (method * 256L + flags) %% 31L != 0L
        ) {
          return(list(
            reason = "undecodable",
            detail = "the pixel data of the PNG do not start as such data do"
          ))
        }
      }
    } else {
      if (idat) {
        idat_over <- TRUE
      }
      if (identical(type, "IHDR") || identical(type, "PLTE")) {
        body <- readBin(con, "raw", n)
        crc <- readBin(con, "raw", 4L)
        if (
          length(body) != n ||
            !identical(crc, bapp_image_crc32(c(header[5:8], body)))
        ) {
          return(list(
            reason = "undecodable",
            detail = sprintf(
              "a chunk of the PNG (%s) does not check out (CRC)",
              type
            )
          ))
        }
        if (identical(type, "IHDR")) {
          depth <- as.integer(body[[9L]])
          color <- as.integer(body[[10L]])
        } else {
          if (
            palette || idat || color %in% c(0L, 4L) || n %% 3L != 0L || n < 3L
          ) {
            return(list(
              reason = "undecodable",
              detail = "the palette of the PNG is not where or what it should be"
            ))
          }
          palette <- TRUE
        }
      } else if (identical(type, "IEND")) {
        crc <- readBin(con, "raw", 4L)
        if (n != 0 || !identical(crc, as.raw(c(0xae, 0x42, 0x60, 0x82)))) {
          return(list(
            reason = "undecodable",
            detail = "the end chunk of the PNG does not check out"
          ))
        }
        if (!idat) {
          return(list(
            reason = "undecodable",
            detail = "the PNG has no pixel data"
          ))
        }
        return(NULL)
      } else {
        seek(con, n + 4, origin = "current")
      }
    }
    position <- position + n + 12
  }
}

# Whether the end marker of a JPEG (0xff 0xd9) follows `from` in the file. The
# pixel data of a JPEG never hold it, so the first one is the end of the
# picture; what is after it (a camera's trailer) is nothing to the picture.
bapp_image_jpeg_end <- function(path, from) {
  con <- file(path, "rb")
  on.exit(close(con))
  seek(con, from, origin = "start")
  marker <- as.raw(c(0xff, 0xd9))
  carry <- raw()
  repeat {
    chunk <- readBin(con, "raw", 4L * 1024L^2)
    if (!length(chunk)) {
      return(FALSE)
    }
    bytes <- c(carry, chunk)
    if (length(grepRaw(marker, bytes, fixed = TRUE))) {
      return(TRUE)
    }
    carry <- bytes[length(bytes)]
  }
}

#' Look at the whole file of a PNG or JPEG (runs in a process of its own)
#'
#' Whether the picture goes to its end, and, when it is no more than
#' `decode_pixels` large, whether it decodes. Base R, `png` and `jpeg` only:
#' this function is copied into the process (`bapp_image_worker()`).
#' @return `NULL` when the picture is whole, or `list(reason, detail)`.
#' @noRd
bapp_image_deep <- function(
  path,
  format,
  width,
  height,
  entropy,
  decode_pixels
) {
  size <- file.size(path)
  found <- tryCatch(
    if (identical(format, "png")) {
      bapp_image_png_walk(path, size)
    } else if (!bapp_image_jpeg_end(path, entropy)) {
      list(
        reason = "truncated",
        detail = "the file ends before the end of the picture"
      )
    },
    error = function(e) {
      list(reason = "undecodable", detail = conditionMessage(e))
    }
  )
  if (!is.null(found) || width * height > decode_pixels) {
    return(found)
  }
  package <- if (identical(format, "png")) "png" else "jpeg"
  if (!requireNamespace(package, quietly = TRUE)) {
    return(list(
      reason = "undecodable",
      detail = sprintf(
        "the package %s, which decodes it, is not installed",
        package
      )
    ))
  }
  tryCatch(
    {
      suppressWarnings(
        if (identical(format, "png")) {
          png::readPNG(path, native = TRUE)
        } else {
          jpeg::readJPEG(path, native = TRUE)
        }
      )
      NULL
    },
    error = function(e) {
      list(reason = "undecodable", detail = conditionMessage(e))
    }
  )
}

#' The check as a function a process can run without this package
#'
#' The functions of `BAPP_IMAGE_WORKER_FUNCTIONS`, with an environment of their
#' own (the base environment is its parent), so that sending the check to a new
#' process sends only these.
#' @noRd
bapp_image_worker <- function() {
  env <- new.env(parent = baseenv())
  home <- environment(bapp_image_worker)
  for (name in BAPP_IMAGE_WORKER_FUNCTIONS) {
    f <- get(name, envir = home, mode = "function")
    environment(f) <- env
    assign(name, f, envir = env)
  }
  get("bapp_image_deep", envir = env)
}

# The description of a TIFF (VIV's `img_tiff_info()`, not changed here). The
# process loads the package first (`init`), then calls this by name, so the
# function that is sent is not tied to the package being installed.
bapp_image_tiff_run <- function(path) {
  tryCatch(
    {
      image <- img_open(path)
      on.exit(image$close(), add = TRUE)
      info <- image[setdiff(names(image), c("places", "per_channel", "close"))]
      if (!dir.exists(path) && identical(info$format, "ome-tiff-multifile")) {
        list(reason = "image_multifile", detail = "the Builder needs one self-contained file")
      } else {
        # Match the writer's initial contrast using only the coarsest tiles.
        parts <- if (!identical(image$format, "ome-zarr")) img_tiff_index_parts(image)
        windows <- cnx_tiled_windows(image, parts, image$files, path)
        info$channels <- cnx_tiled_channels(image, windows, NULL, basename(path))
        list(info = info)
      }
    },
    image_too_coarse = function(e) {
      list(reason = "image_too_coarse", detail = conditionMessage(e))
    },
    image_mismatch = function(e) {
      list(reason = "image_mismatch", detail = conditionMessage(e))
    },
    error = function(e) {
      list(reason = "undecodable", detail = conditionMessage(e))
    }
  )
}

bapp_image_tiff_caller <- function() {
  f <- function(path) {
    run <- get("bapp_image_tiff_run", envir = asNamespace("CerebroNexus"))
    run(path)
  }
  environment(f) <- baseenv()
  f
}

# -- the words ---------------------------------------------------------------------------------

#' A reason a picture cannot be used, in words
#' @noRd
bapp_picture_text <- function(path, reason, detail) {
  name <- basename(trimws(path))
  what <- switch(
    reason,
    image_multifile = "is a multi-file OME-TIFF",
    image_too_coarse = "has no small overview level",
    image_mismatch = "has incompatible dimensions or sample types",
    missing = "is not there",
    unsupported = "is not a picture file the Builder uses (PNG, JPEG or TIFF)",
    mismatch = "is not the kind of file its name says",
    truncated = "is cut short",
    undecodable = "cannot be decoded",
    too_large = "is larger than the Builder decodes",
    unreadable = "cannot be opened",
    "cannot be used"
  )
  advice <- switch(
    reason,
    image_multifile = "Export all channels as a single pyramidal OME-TIFF.",
    image_too_coarse = "Export a pyramidal TIFF with a smaller overview level.",
    missing = "Choose it again, or put the file back.",
    unsupported = "Save it as PNG or JPEG, or choose a TIFF.",
    mismatch = "Save it again in the format its name says, or rename it.",
    truncated = "Copy or export it again.",
    undecodable = "Export it again, or save it as PNG or JPEG.",
    too_large = "Reduce its size, or save it as TIFF.",
    ""
  )
  trimws(sprintf(
    "%s %s: %s. %s",
    name,
    what,
    sub("[.]$", "", detail),
    advice
  ))
}


bapp_image_folder <- function(path) {
  length(list.files(path, pattern = "[.](tiff?|ome)$", ignore.case = TRUE)) > 0L ||
    img_zarr_is_image(path)
}
