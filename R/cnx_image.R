# Section pictures (spec 4.8): level 0 is the source file as it is, or the file
# halved until it is at most 8,192 pixels on its long side; every further level
# is half the one before, down to 512 pixels on the long side.
#
# Pixels are handled as R's native rasters (one integer per pixel, 8 bits per
# channel), which take a quarter of the memory of the usual numeric arrays.

CNX_IMAGE_MAX_SIDE <- 8192L
CNX_IMAGE_MIN_SIDE <- 512L

# Format and size of a PNG or JPEG file from its header, without decoding it.
cnx_image_info <- function(file) {
  if (!file.exists(file)) {
    cnx_abort(
      sprintf("the picture %s does not exist", file),
      class = "cnx_bad_image"
    )
  }
  bytes <- readBin(file, "raw", n = file.size(file))
  be <- function(at, n) {
    sum(as.numeric(bytes[at + seq_len(n) - 1L]) * 256^((n - 1L):0))
  }
  png_sig <- as.raw(c(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
  if (length(bytes) >= 24L && identical(bytes[1:8], png_sig)) {
    return(list(
      format = "png",
      width = be(17L, 4L),
      height = be(21L, 4L),
      bytes = bytes
    ))
  }
  if (
    length(bytes) >= 4L && bytes[1] == as.raw(0xff) && bytes[2] == as.raw(0xd8)
  ) {
    at <- 3L
    sof <- as.raw(c(0xc0:0xc3, 0xc5:0xc7, 0xc9:0xcb, 0xcd:0xcf))
    while (at + 8L <= length(bytes)) {
      if (bytes[at] != as.raw(0xff)) {
        at <- at + 1L
        next
      }
      marker <- bytes[at + 1L]
      if (marker == as.raw(0xff)) {
        at <- at + 1L
        next
      }
      if (marker %in% sof) {
        return(list(
          format = "jpeg",
          width = be(at + 7L, 2L),
          height = be(at + 5L, 2L),
          bytes = bytes
        ))
      }
      if (
        marker == as.raw(0x00) ||
          (as.integer(marker) >= 0xd0 && as.integer(marker) <= 0xd8)
      ) {
        at <- at + 2L
        next
      }
      at <- at + 2L + be(at + 2L, 2L)
    }
  }
  cnx_abort(
    sprintf("%s is not a PNG or JPEG picture", file),
    class = "cnx_bad_image"
  )
}

cnx_image_decode <- function(info) {
  pkg <- if (info$format == "png") "png" else "jpeg"
  if (!requireNamespace(pkg, quietly = TRUE)) {
    cnx_abort(
      sprintf("package %s is needed to make smaller pictures", pkg),
      class = "cnx_missing_package"
    )
  }
  if (info$format == "png") {
    png::readPNG(info$bytes, native = TRUE)
  } else {
    jpeg::readJPEG(info$bytes, native = TRUE)
  }
}

# Half the size, each new pixel the rounded mean of the pixels it covers. An odd
# side repeats its last row or column, so the picture keeps its whole extent.
cnx_image_halve <- function(img) {
  h <- nrow(img)
  w <- ncol(img)
  channels <- attr(img, "channels")
  rows <- seq_len(h)
  cols <- seq_len(w)
  r1 <- rows[rows %% 2L == 1L]
  r2 <- pmin(r1 + 1L, h)
  c1 <- cols[cols %% 2L == 1L]
  c2 <- pmin(c1 + 1L, w)
  shifts <- c(0L, 8L, 16L, 24L)
  out <- NULL
  parts <- lapply(shifts, function(s) {
    ch <- if (s == 0L) {
      bitwAnd(unclass(img), 255L)
    } else {
      bitwAnd(bitwShiftR(unclass(img), s), 255L)
    }
    dim(ch) <- c(h, w)
    (ch[r1, c1, drop = FALSE] +
      ch[r2, c1, drop = FALSE] +
      ch[r1, c2, drop = FALSE] +
      ch[r2, c2, drop = FALSE] +
      2L) %/%
      4L
  })
  packed <- parts[[1]] +
    parts[[2]] * 256 +
    parts[[3]] * 65536 +
    parts[[4]] * 16777216
  packed[packed > 2147483647] <- packed[packed > 2147483647] - 4294967296
  out <- array(as.integer(packed), dim = dim(packed))
  class(out) <- "nativeRaster"
  attr(out, "channels") <- channels
  out
}

cnx_image_encode <- function(img, format) {
  if (format == "png") {
    png::writePNG(img)
  } else {
    jpeg::writeJPEG(img, quality = 0.9)
  }
}

# Write the levels of one picture under `dir` ("spatial/s000/img/000", or
# "trekker/img/000"); returns the manifest's `levels` and how many
# times level 0 had to be halved to fit the size limit.
cnx_image_levels <- function(root, dir, file) {
  info <- cnx_image_info(file)
  ext <- if (info$format == "png") "png" else "jpg"
  path <- function(k) sprintf("%s/l%d.%s", dir, k, ext)
  width <- info$width
  height <- info$height
  if (width < 1 || height < 1) {
    cnx_abort(sprintf("%s has no pixels", file), class = "cnx_bad_image")
  }
  halvings <- 0L
  side <- max(width, height)
  while (side > CNX_IMAGE_MAX_SIDE) {
    side <- ceiling(side / 2)
    halvings <- halvings + 1L
  }
  needs_decode <- halvings > 0L || side > CNX_IMAGE_MIN_SIDE
  img <- NULL
  levels <- list()
  if (needs_decode) {
    img <- cnx_image_decode(info)
    if (ncol(img) != width || nrow(img) != height) {
      cnx_abort(
        sprintf("%s: the header and the pixels disagree on the size", file),
        class = "cnx_bad_image"
      )
    }
    for (i in seq_len(halvings)) {
      img <- cnx_image_halve(img)
    }
  }
  if (halvings == 0L) {
    res <- cnx_write_bytes(root, path(0L), info$bytes, info$format)
  } else {
    res <- cnx_write_bytes(
      root,
      path(0L),
      cnx_image_encode(img, info$format),
      info$format
    )
  }
  w <- if (halvings > 0L) ncol(img) else width
  h <- if (halvings > 0L) nrow(img) else height
  levels[[1L]] <- list(width = w, height = h, res = res)
  k <- 0L
  while (max(w, h) > CNX_IMAGE_MIN_SIDE) {
    k <- k + 1L
    img <- cnx_image_halve(img)
    w <- ncol(img)
    h <- nrow(img)
    res <- cnx_write_bytes(
      root,
      path(k),
      cnx_image_encode(img, info$format),
      info$format
    )
    levels[[k + 1L]] <- list(width = w, height = h, res = res)
  }
  list(
    levels = levels,
    halvings = halvings,
    source_size = c(info$width, info$height)
  )
}

# An image's affine: x' = a*x + c*y + e, y' = b*x + d*y + f, as c(a, b, c, d,
# e, f); pixel coordinates of level 0 (x to the right, y down) to the section's
# coordinates.
cnx_image_affine <- function(affine, name) {
  if (is.null(affine)) {
    return(c(1, 0, 0, 1, 0, 0))
  }
  if (!is.numeric(affine) || length(affine) != 6L || !all(is.finite(affine))) {
    cnx_abort(
      sprintf("picture %s: `affine` must be 6 finite numbers", deparse(name)),
      class = "cnx_bad_image"
    )
  }
  as.numeric(affine)
}

cnx_image_roi <- function(roi, name) {
  if (is.null(roi)) {
    return(NULL)
  }
  if (
    !is.numeric(roi) ||
      length(roi) != 4L ||
      !all(is.finite(roi)) ||
      roi[1] >= roi[2] ||
      roi[3] >= roi[4]
  ) {
    cnx_abort(
      sprintf(
        "picture %s: `roi` must be c(xmin, xmax, ymin, ymax) with min below max",
        deparse(name)
      ),
      class = "cnx_bad_image"
    )
  }
  as.numeric(roi)
}

# How opaque the picture starts, 0 to 1 (spec 4.8); `NULL` leaves it out of the
# manifest, which means 1.
cnx_image_opacity <- function(opacity, name) {
  if (is.null(opacity)) {
    return(NULL)
  }
  if (
    !is.numeric(opacity) ||
      length(opacity) != 1L ||
      !is.finite(opacity) ||
      opacity < 0 ||
      opacity > 1
  ) {
    cnx_abort(
      sprintf(
        "picture %s: `opacity` must be one number from 0 to 1",
        deparse(name)
      ),
      class = "cnx_bad_image"
    )
  }
  as.numeric(opacity)
}

# One entry of the `images` argument of add_section(): list(file, label,
# affine, roi, opacity). Returns the manifest entry.
cnx_section_image <- function(
  st,
  sid,
  spec,
  root = sprintf("spatial/%s/img", sid)
) {
  if (!is.list(spec) || (is.null(spec$file) && is.null(spec$url))) {
    cnx_abort(
      "each picture is list(file = , label = , affine = , roi = )",
      class = "cnx_bad_image"
    )
  }
  if (!is.null(spec$opacity) && !startsWith(root, "spatial/")) {
    cnx_abort(
      "a Trekker picture has no `opacity`; the page chooses it",
      class = "cnx_bad_image"
    )
  }
  if (cnx_image_is_tiled(spec)) {
    if (!startsWith(root, "spatial/")) {
      cnx_abort(
        "only a section's picture can be a TIFF, an OME-Zarr store or a web address",
        class = "cnx_bad_image"
      )
    }
    return(cnx_tiled_image(st, sid, spec, root))
  }
  label <- spec$label %||% tools::file_path_sans_ext(basename(spec$file))
  cnx_check_rgb_spec(spec, label)
  opacity <- cnx_image_opacity(spec$opacity, label)
  cnx_claim_name(st, paste0("image:", sid), label)
  iid <- cnx_next_id(st, paste0("image:", sid))
  affine <- cnx_image_affine(spec$affine, label)
  roi <- cnx_image_roi(spec$roi, label)
  made <- cnx_image_levels(
    st$tmp,
    sprintf("%s/%s", root, iid),
    spec$file
  )
  if (made$halvings > 0L) {
    # level 0 is smaller than the source: its pixels are 2^k source pixels
    f <- 2^made$halvings
    affine[1:4] <- affine[1:4] * f
    st$notes[["image_downscaled"]] <- c(
      st$notes[["image_downscaled"]],
      list(list(
        section = sid,
        picture = iid,
        source_width = made$source_size[1],
        source_height = made$source_size[2],
        halvings = made$halvings
      ))
    )
  }
  entry <- list(
    id = iid,
    label = label,
    kind = "rgb",
    affine = I(affine),
    levels = made$levels
  )
  entry["roi"] <- list(if (is.null(roi)) NULL else I(roi))
  entry$opacity <- opacity
  entry
}
