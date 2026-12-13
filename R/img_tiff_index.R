# The tile position index of a TIFF picture (docs/rebuild/cnx-format.md 8.1): for
# every directory of every channel, z and t, where its tiles (or strips) are in
# their file, so the Viewer asks the server for byte ranges and no file is read
# in R at view time.

# The directories of a picture in index order, `d = level + n_levels * (channel
# + n_channels * (z + size_z * t))` (all 0-based): each is `list(file, ifd, state)`,
# `file` being the 1-based position of its file among `image$files`.
img_tiff_directories <- function(image) {
  n_levels <- length(image$levels)
  n_channels <- length(image$channel_file)
  size_z <- image$size_z
  size_t <- image$size_t
  stack <- image$stack
  out <- vector("list", n_levels * n_channels * size_z * size_t)
  at <- 0L
  for (t in seq_len(size_t) - 1L) {
    for (z in seq_len(size_z) - 1L) {
      for (channel in seq_len(n_channels)) {
        state <- image$places[[channel]]$state
        plane <- if (!is.null(stack)) {
          stack$ifds[[channel + n_channels * (z + size_z * t)]]
        }
        for (level in seq_len(n_levels)) {
          ifd <- if (is.null(stack) || (z == 0L && t == 0L)) {
            image$per_channel[[channel]][[level]]
          } else {
            img_tiff_plane_level(
              state,
              plane,
              level,
              stack$layout,
              stack$stride
            )
          }
          if (is.null(ifd)) {
            img_abort(
              sprintf(
                "%s has no level %d for the plane (z %d, t %d) of channel %d; it may be incomplete.",
                state$context,
                level - 1L,
                z,
                t,
                channel
              ),
              "image_corrupt"
            )
          }
          at <- at + 1L
          out[[at]] <- list(
            file = image$channel_file[[channel]],
            ifd = ifd,
            state = state
          )
        }
      }
    }
  }
  out
}

# The tile (or strip) offsets, byte counts and JPEG tables of one directory.
img_tiff_tile_arrays <- function(state, ifd, level) {
  tags <- ifd$tags
  tiled <- !is.null(tags[["324"]])
  offsets <- img_tiff_lazy(
    state$handle,
    tags[[if (tiled) "324" else "273"]],
    state$header
  )
  counts <- img_tiff_lazy(
    state$handle,
    tags[[if (tiled) "325" else "279"]],
    state$header
  )
  expected <- if (tiled) {
    ceiling(level$width / level$tile_w) * ceiling(level$height / level$tile_h)
  } else {
    ceiling(level$height / level$strip_h)
  }
  if (length(offsets) != length(counts) || length(offsets) != expected) {
    img_abort(
      sprintf(
        "%s has %d tile offsets and %d byte counts for a level of %d %s.",
        state$context,
        length(offsets),
        length(counts),
        expected,
        if (tiled) "tiles" else "strips"
      ),
      "image_corrupt"
    )
  }
  if (any(counts > 2^32 - 1)) {
    img_abort(
      sprintf("%s has a tile of more than 4 GB.", state$context),
      "image_unsupported"
    )
  }
  tables <- if (identical(level$compression, 7L) && !is.null(tags[["347"]])) {
    as.raw(tags[["347"]])
  } else {
    raw()
  }
  list(offsets = offsets, counts = counts, tables = tables)
}

# The index parts of a picture opened with `img_tiff_open()`: `offsets` (f64),
# `counts` (u32), `dirs` (u32, five numbers per directory: file, first, n,
# tables_at, tables_len) and `tables` (raw). `file_order` lists the file names
# in the order of the tree index when the files are copied into a tree; the
# default is the order of `image$files`. Files at a link or one TIFF have the
# position 0.
img_tiff_index_parts <- function(image, file_order = NULL) {
  img_guard(image$path, img_tiff_index_build(image, file_order))
}

img_tiff_index_build <- function(image, file_order) {
  directories <- img_tiff_directories(image)
  n_levels <- length(image$levels)
  position <- if (is.null(file_order)) {
    seq_along(image$files) - 1L
  } else {
    found <- match(basename(image$files), file_order)
    if (anyNA(found)) {
      img_abort(
        sprintf(
          "`%s` is not among the files of the tree.",
          basename(image$files[is.na(found)][[1L]])
        ),
        "image_missing"
      )
    }
    found - 1L
  }
  n <- length(directories)
  offsets <- vector("list", n)
  counts <- vector("list", n)
  tables <- vector("list", n)
  dirs <- matrix(0, nrow = 5L, ncol = n)
  first <- 0
  tables_at <- 0
  for (d in seq_len(n)) {
    entry <- directories[[d]]
    level <- image$levels[[(d - 1L) %% n_levels + 1L]]
    arrays <- img_tiff_tile_arrays(entry$state, entry$ifd, level)
    offsets[[d]] <- arrays$offsets
    counts[[d]] <- arrays$counts
    tables[[d]] <- arrays$tables
    dirs[, d] <- c(
      position[[entry$file]],
      first,
      length(arrays$offsets),
      if (length(arrays$tables)) tables_at else 0,
      length(arrays$tables)
    )
    first <- first + length(arrays$offsets)
    tables_at <- tables_at + length(arrays$tables)
  }
  list(
    offsets = as.double(unlist(offsets, use.names = FALSE)),
    counts = as.double(unlist(counts, use.names = FALSE)),
    dirs = as.double(dirs),
    tables = do.call(c, c(list(raw()), tables))
  )
}

# JPEG tiles share their tables (tag 347): the tables are SOI ... EOI and the
# tile SOI ... EOI, spliced into one stream the browser can decode.
img_tiff_splice_jpeg <- function(tables, bytes) {
  if (length(tables) <= 4L) {
    return(bytes)
  }
  c(tables[seq_len(length(tables) - 2L)], bytes[-(1:2)])
}

# Where the stored bytes of one tile of directory `d` (0-based, index order)
# are: `list(file, offsets, counts, tables, strips)`, `file` the 0-based
# position of the file the directory is in, `offsets` and `counts` the byte
# ranges of the tile (a virtual tile of strips has one per strip, the ones that
# are stored), `tables` the JPEG tables to splice in. NULL when the tile is
# outside the level. `level` is the manifest's description of the level the
# directory is in.
img_tiff_tile_ranges <- function(parts, d, level, tx, ty) {
  dirs <- parts$dirs[d * 5L + 1:5]
  file <- dirs[[1L]]
  first <- dirs[[2L]]
  n <- dirs[[3L]]
  across <- ceiling(level$width / level$tile_w)
  down <- ceiling(level$height / level$tile_h)
  strips <- level$strips %||% 1L
  if (tx < 0 || ty < 0 || tx >= across || ty >= down) {
    return(NULL)
  }
  at <- if (strips > 1L) {
    present <- min(strips, n - ty * strips)
    if (present < 1) {
      return(NULL)
    }
    first + ty * strips + seq_len(present) - 1
  } else {
    first + ty * across + tx
  }
  if (any(at >= first + n)) {
    return(NULL)
  }
  tables <- if (dirs[[5L]] > 0) {
    parts$tables[dirs[[4L]] + seq_len(dirs[[5L]])]
  } else {
    raw()
  }
  list(
    file = file,
    offsets = parts$offsets[at + 1],
    counts = parts$counts[at + 1],
    tables = tables,
    strips = strips
  )
}

# The tile that the bytes `pieces` (one per range of `ranges`, a stored piece
# of a file or `raw()`) make: JPEG pieces get their tables, a virtual tile of
# strips is the list of its strips' bytes.
img_tiff_tile_from_pieces <- function(ranges, level, pieces) {
  if (identical(level$compression, 7L)) {
    pieces <- lapply(pieces, function(bytes) {
      if (length(bytes)) {
        img_tiff_splice_jpeg(ranges$tables, bytes)
      } else {
        bytes
      }
    })
  }
  if (ranges$strips > 1L) pieces else pieces[[1L]]
}

# The stored bytes of one tile of directory `d` (0-based, index order), read
# through the index `parts` from the files `paths` (in tree-index order). A
# virtual tile of strips is the list of its strips' bytes; a tile that was never
# stored is an empty raw vector. `level` is the manifest's description of the
# level the directory is in.
img_tiff_read_tile <- function(paths, parts, d, level, tx, ty) {
  ranges <- img_tiff_tile_ranges(parts, d, level, tx, ty)
  if (is.null(ranges)) {
    return(NULL)
  }
  h <- img_file_open(paths[[ranges$file + 1L]])
  on.exit(h$close(), add = TRUE)
  pieces <- lapply(seq_along(ranges$counts), function(i) {
    count <- ranges$counts[[i]]
    if (count <= 0) {
      return(raw())
    }
    h$read(ranges$offsets[[i]], count)
  })
  img_tiff_tile_from_pieces(ranges, level, pieces)
}
