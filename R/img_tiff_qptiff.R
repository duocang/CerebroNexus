# Akoya / PerkinElmer QPTIFF (Vectra, PhenoImager). Not OME: the software tag
# (305) says PerkinElmer-QPI and every page carries its own XML (ImageType,
# Name, Color). Pages are in a fixed order: one page per band at full
# resolution, a thumbnail, then one page per band for every further level, then
# an overview and a label. Level L >= 2 of band b is page n * (L - 1) + 1 + b
# (0-based), n being the number of bands.

# One field of the XML description of a page, or NA.
img_qpi_field <- function(ifd, name) {
  description <- ifd$tags[["270"]]
  if (!is.character(description)) {
    return(NA_character_)
  }
  found <- regmatches(
    description,
    regexpr(
      sprintf("(?<=<%s>)[^<]*(?=</%s>)", name, name),
      description,
      perl = TRUE
    )
  )
  if (length(found)) trimws(found[[1L]]) else NA_character_
}

# The bands, names, colours and pixel size of a QPTIFF, or NULL for any other
# file. `main` is the chain of directories.
img_qpi_describe <- function(main) {
  software <- main[[1L]]$tags[["305"]]
  if (!is.character(software) || !startsWith(software, "PerkinElmer-QPI")) {
    return(NULL)
  }
  types <- vapply(main, img_qpi_field, character(1), name = "ImageType")
  leading <- cumsum(is.na(types) | types != "FullResolution") == 0L
  n <- sum(leading)
  if (n < 1L) {
    return(NULL)
  }
  names <- vapply(
    seq_len(n),
    function(i) {
      name <- img_qpi_field(main[[i]], "Name")
      if (is.na(name) || !nzchar(name)) paste("Band", i) else name
    },
    character(1)
  )
  # A name is not an identifier: a 7-colour scan repeats some.
  repeated <- duplicated(names) | duplicated(names, fromLast = TRUE)
  names[repeated] <- paste0(names[repeated], " (", seq_len(n)[repeated], ")")
  colors <- vapply(
    seq_len(n),
    function(i) {
      rgb <- suppressWarnings(as.integer(strsplit(
        img_qpi_field(main[[i]], "Color"),
        ","
      )[[1L]]))
      if (length(rgb) == 3L && !anyNA(rgb) && all(rgb >= 0L & rgb <= 255L)) {
        sprintf("#%02x%02x%02x", rgb[[1L]], rgb[[2L]], rgb[[3L]])
      } else {
        NA_character_
      }
    },
    character(1)
  )
  resolution <- main[[1L]]$tags[["282"]]
  unit <- main[[1L]]$tags[["296"]] %||% 2
  micrometres <- if (
    is.numeric(resolution) &&
      length(resolution) == 1L &&
      is.finite(resolution) &&
      resolution > 0
  ) {
    switch(
      as.character(unit),
      "3" = 10000 / resolution,
      "2" = 25400 / resolution,
      NULL
    )
  } else {
    NULL
  }
  list(n = n, names = names, colors = colors, micrometres = micrometres)
}

# The directories of band `band` (0-based), largest first.
img_qpi_levels <- function(main, qpi, band) {
  levels <- list(main[[band + 1L]])
  width <- main[[band + 1L]]$tags[["256"]][[1L]]
  level <- 2L
  repeat {
    at <- qpi$n * (level - 1L) + 1L + band
    if (at >= length(main)) {
      break
    }
    page <- main[[at + 1L]]
    page_width <- page$tags[["256"]][[1L]]
    # The last level of a scan is stored in strips of a few rows: a request per
    # strip for an image the size of a thumbnail, which the level above serves
    # better.
    if (
      !identical(img_qpi_field(page, "ImageType"), "ReducedResolution") ||
        is.null(page_width) ||
        page_width >= width ||
        (is.null(page$tags[["324"]]) && length(levels) >= 2L)
    ) {
      break
    }
    levels[[length(levels) + 1L]] <- page
    width <- page_width
    level <- level + 1L
  }
  levels
}
