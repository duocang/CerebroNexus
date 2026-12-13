# `tiled` pictures in the manifest (spec 4.8.1) and the resource types `tiff`
# and `tree` (spec 4.3): what the schema, the manifest-level and the full-level
# checks say about them. The files here are not real images (nothing reads their
# headers at these levels); real ones are in test-img-tiff.R.

td_cache <- new.env(parent = emptyenv())

td_base <- function() {
  if (is.null(td_cache$made)) {
    dir <- tempfile("cnx-td-")
    dir.create(dir)
    td_cache$made <- cnx_test_dataset(
      file.path(dir, "t.cnx"),
      n_cells = 60,
      n_genes = 20,
      with = c("meta", "spatial")
    )
  }
  td_cache$made
}

td_manifest <- function(path) {
  jsonlite::read_json(file.path(path, "manifest.json"))
}

td_save <- function(path, m) {
  jsonlite::write_json(
    m,
    file.path(path, "manifest.json"),
    auto_unbox = TRUE,
    null = "null",
    digits = NA
  )
}

td_channel <- function(name, color = "#ff0000") {
  list(
    name = name,
    color = color,
    visible = TRUE,
    min = 0,
    max = 4000,
    colormap = NULL
  )
}

td_level <- function(width, height, tile = 16) {
  list(
    width = width,
    height = height,
    tile_w = tile,
    tile_h = tile,
    compression = 1,
    predictor = 1,
    photometric = 1,
    strips = 1,
    strip_h = tile
  )
}

# A copy of the test data set with a `tiled` picture in its first section.
# `format` decides what the source is: one TIFF file, or a folder of them.
td_dataset <- function(format = "ome-tiff", envir = parent.frame()) {
  to <- tempfile("cnx-td-copy-")
  dir.create(to)
  withr::defer(unlink(to, recursive = TRUE), envir = envir)
  file.copy(td_base()$path, to, recursive = TRUE)
  path <- file.path(to, basename(td_base()$path))
  img_dir <- file.path(path, "spatial/000/img/001")
  dir.create(file.path(img_dir, "src"), recursive = TRUE)
  tree <- format %in% c("ome-tiff-multifile", "tiff-folder", "ome-zarr")
  if (tree) {
    for (name in c("Channel_0.tif", "Channel_1.tif")) {
      writeBin(as.raw(seq_len(200) %% 251), file.path(img_dir, "src", name))
    }
    res <- cnx_describe_tree(path, "spatial/000/img/001/src")
  } else {
    writeBin(
      as.raw(seq_len(300) %% 251),
      file.path(img_dir, "src", "a.ome.tif")
    )
    res <- cnx_describe_file(path, "spatial/000/img/001/src/a.ome.tif", "tiff")
  }
  m <- td_manifest(path)
  m$spatial$sections[[1]]$images[[2]] <- list(
    id = "001",
    label = "multiplex",
    kind = "tiled",
    affine = c(1, 0, 0, 1, 0, 0),
    source = list(format = format, res = res, url = NULL, link = NULL),
    width = 64,
    height = 48,
    dtype = "u16",
    samples = 1,
    rgb = FALSE,
    byte_order = "little",
    size_z = 1,
    size_t = 1,
    physical_size = list(x = 0.5, y = 0.5, z = NULL, unit = "\u00b5m"),
    channels = list(
      td_channel("DAPI", "#0000ff"),
      td_channel("CD3", "#00ff00")
    ),
    levels = list(td_level(64, 48), td_level(32, 24)),
    region = NULL,
    index = NULL,
    roi = NULL
  )
  td_save(path, m)
  path
}

td_edit <- function(path, fn) {
  m <- td_manifest(path)
  td_save(path, fn(m))
}

td_image <- function(m) m$spatial$sections[[1]]$images[[2]]

td_with_image <- function(path, fn) {
  td_edit(path, function(m) {
    m$spatial$sections[[1]]$images[[2]] <- fn(td_image(m))
    m
  })
}

has_problem <- function(v, resource, check) {
  any(v$problems$resource == resource & v$problems$check == check)
}

messages <- function(v, check) v$problems$message[v$problems$check == check]

test_that("a data set with a tiled picture passes the schema and the manifest level", {
  for (format in c("ome-tiff", "ome-tiff-multifile")) {
    path <- td_dataset(format)
    m <- cnx_read_json(file.path(path, "manifest.json"))
    expect_identical(cnx_schema_check(m), character(), info = format)
    expect_identical(cnx_tiled_problems(m), character(), info = format)
    v <- validateCerebro(path)
    expect_true(
      v$ok,
      info = paste(format, paste(v$problems$message, collapse = "; "))
    )
  }
})

test_that("the schema refuses what a tiled picture cannot be", {
  path <- td_dataset()
  m <- cnx_read_json(file.path(path, "manifest.json"))
  at <- function(fn) {
    x <- m
    x$spatial$sections[[1]]$images[[2]] <- fn(x$spatial$sections[[1]]$images[[
      2
    ]])
    cnx_schema_check(x)
  }
  expect_match(
    at(function(i) {
      i$channels <- NULL
      i
    }),
    "is missing `channels`",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$channels <- list()
      i
    }),
    "channels: has 0 items, needs at least 1",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$extra <- 1
      i
    }),
    "`extra` is not a known key",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$dtype <- "f64"
      i
    }),
    "dtype: \"f64\" is not one of",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$levels[[1]]$compression <- 999
      i
    }),
    "compression: 999 is not one of",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$channels[[1]]$color <- "blue"
      i
    }),
    "does not match",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$channels[[1]]$colormap <- "rainbow"
      i
    }),
    "is not one of",
    all = FALSE,
    fixed = TRUE
  )
  # the source is a TIFF or a tree, nothing else
  expect_match(
    at(function(i) {
      i$source$res$dtype <- "png"
      i
    }),
    "source.res",
    all = FALSE,
    fixed = TRUE
  )
  # no user or password in a web address
  expect_length(
    at(function(i) {
      i$source <- list(
        format = "ome-tiff",
        res = NULL,
        url = "https://host.org/a.ome.tif",
        link = NULL
      )
      i
    }),
    0L
  )
  expect_match(
    at(function(i) {
      i$source <- list(
        format = "ome-tiff",
        res = NULL,
        url = "https://user:pw@host.org/a.ome.tif",
        link = NULL
      )
      i
    }),
    "source.url",
    all = FALSE,
    fixed = TRUE
  )
  expect_match(
    at(function(i) {
      i$source <- list(
        format = "ome-tiff",
        res = NULL,
        url = "ftp://host.org/a.ome.tif",
        link = NULL
      )
      i
    }),
    "source.url",
    all = FALSE,
    fixed = TRUE
  )
  # a rgb picture keeps the old picture's shape
  expect_match(
    at(function(i) {
      i$kind <- "rgb"
      i
    }),
    "is not a known key|should be",
    all = FALSE
  )
})

test_that("a link is a path and a size, and is not a resource", {
  path <- td_dataset()
  m <- cnx_read_json(file.path(path, "manifest.json"))
  m$spatial$sections[[1]]$images[[2]]$source <- list(
    format = "ome-tiff",
    res = NULL,
    url = NULL,
    link = list(path = "C:/images/a.ome.tif", bytes = 1234)
  )
  expect_identical(cnx_schema_check(m), character())
  expect_identical(cnx_tiled_problems(m), character())
  paths <- vapply(cnx_collect_resources(m$spatial), function(r) r$path, "")
  expect_false("C:/images/a.ome.tif" %in% paths)
})

test_that("the checks of what must agree are reported as schema problems", {
  path <- td_dataset("ome-tiff")
  check <- function(fn, pattern, format = "ome-tiff") {
    p <- td_dataset(format)
    td_with_image(p, fn)
    v <- validateCerebro(p)
    expect_false(v$ok, info = pattern)
    expect_true(
      any(v$problems$check == "schema" & grepl(pattern, v$problems$message)),
      info = paste(pattern, "|", paste(v$problems$message, collapse = " | "))
    )
    # nothing else is said: the files are not looked at when the manifest is wrong
    expect_true(all(v$problems$check == "schema"), info = pattern)
  }
  check(
    function(i) {
      i$source$url <- "https://host.org/a.ome.tif"
      i
    },
    "exactly one is given"
  )
  check(
    function(i) {
      i$source$res$dtype <- "tree"
      i
    },
    "source.res is a tree resource"
  )
  check(
    function(i) {
      i$width <- 65
      i
    },
    "levels\\[1\\] is 64 x 48"
  )
  check(
    function(i) {
      i$levels <- list(td_level(64, 48), td_level(64, 24))
      i
    },
    "levels must get smaller"
  )
  check(
    function(i) {
      i$levels[[1]]$strips <- 4
      i
    },
    "tile_h is not strip_h times strips"
  )
  check(
    function(i) {
      i$rgb <- TRUE
      i
    },
    "colour picture"
  )
  check(
    function(i) {
      i$samples <- 3
      i
    },
    "samples is 3"
  )
  check(
    function(i) {
      i$channels[[2]]$name <- "DAPI"
      i
    },
    "the name \"DAPI\" is used twice"
  )
  check(
    function(i) {
      i$channels[[1]]$max <- 0
      i
    },
    "channels\\[1\\]: min must be below max"
  )
  check(
    function(i) {
      i$region <- "ROI1"
      i
    },
    "no roi_column"
  )
  check(
    function(i) {
      i$source$format <- "ome-zarr"
      i
    },
    "source.res is a tiff resource, a picture of format ome-zarr needs a tree one"
  )
  check(
    function(i) {
      i$levels[[1]]$compression <- 8
      i
    },
    "raw little-endian samples",
    format = "ome-zarr"
  )
  # a tiled picture cannot sit behind a web address as a folder of TIFF files
  check(
    function(i) {
      i$source <- list(
        format = "tiff-folder",
        res = NULL,
        url = "https://host.org/f/",
        link = NULL
      )
      i
    },
    "cannot be read from a web address"
  )
})

test_that("a tile index has its parts and its count of directories checked", {
  path <- td_dataset("ome-tiff")
  index <- function(offsets, dirs) {
    cnx_write_packed(
      path,
      "spatial/000/img/001/tiles.bin",
      list(
        offsets = list(dtype = "f64", x = rep(8, offsets)),
        counts = list(dtype = "u32", x = rep(4L, offsets)),
        dirs = list(dtype = "u32", x = rep(0L, dirs)),
        tables = list(dtype = "u8", x = rep(0L, 3))
      )
    )
  }
  res <- index(6, 20)
  td_with_image(path, function(i) {
    i$index <- res
    i
  })
  # 2 levels x 2 channels = 4 directories of 5 numbers
  v <- validateCerebro(path)
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
  td_with_image(path, function(i) {
    i$index <- index(6, 15)
    i
  })
  v <- validateCerebro(path)
  expect_true(any(grepl(
    "dirs has 15 numbers, 4 directories need 20",
    v$problems$message
  )))
})

test_that("a missing source file, or one of another size, is named", {
  path <- td_dataset("ome-tiff")
  file <- "spatial/000/img/001/src/a.ome.tif"
  cat("more", file = file.path(path, file), append = TRUE)
  v <- validateCerebro(path)
  expect_true(has_problem(v, file, "size"))
  file.remove(file.path(path, file))
  v <- validateCerebro(path)
  expect_true(has_problem(v, file, "missing"))
})

test_that("a changed file of the same size is found by the full level only", {
  path <- td_dataset("ome-tiff")
  file <- "spatial/000/img/001/src/a.ome.tif"
  con <- base::file(file.path(path, file), "r+b")
  seek(con, 10, rw = "write")
  writeBin(as.raw(255), con)
  close(con)
  expect_true(validateCerebro(path)$ok)
  expect_true(has_problem(validateCerebro(path, "full"), file, "hash"))
})

test_that("a tree is a directory with an index, and the index must agree with it", {
  path <- td_dataset("tiff-folder")
  tree <- "spatial/000/img/001/src"
  index <- paste0(tree, ".index.json.gz")
  expect_true(file.exists(file.path(path, index)))
  m <- cnx_read_json(file.path(path, "manifest.json"))
  res <- td_image(m)$source$res
  expect_identical(res$dtype, "tree")
  expect_equal(res$bytes, 400)
  expect_identical(
    res$hash,
    paste0("md5:", unname(tools::md5sum(file.path(path, index))))
  )
  # (the files are not real pictures, so only the manifest level is asked)
  expect_true(validateCerebro(path)$ok)

  # a file of the tree is gone
  p <- td_dataset("tiff-folder")
  file.remove(file.path(p, tree, "Channel_1.tif"))
  v <- validateCerebro(p)
  expect_true(has_problem(v, paste0(tree, "/Channel_1.tif"), "missing"))

  # a file has another size
  p <- td_dataset("tiff-folder")
  cat("x", file = file.path(p, tree, "Channel_0.tif"), append = TRUE)
  v <- validateCerebro(p)
  expect_true(has_problem(v, paste0(tree, "/Channel_0.tif"), "size"))

  # a file the index does not list
  p <- td_dataset("tiff-folder")
  writeLines("x", file.path(p, tree, "stray.tif"))
  v <- validateCerebro(p)
  expect_true(has_problem(v, paste0(tree, "/stray.tif"), "extra"))
  dir.create(file.path(p, tree, "sub"))
  writeLines("y", file.path(p, tree, "sub", "deeper.tif"))
  expect_true(has_problem(
    validateCerebro(p),
    paste0(tree, "/stray.tif"),
    "extra"
  ))

  # the index is gone, or is not an index
  p <- td_dataset("tiff-folder")
  file.remove(file.path(p, index))
  v <- validateCerebro(p)
  expect_true(has_problem(v, index, "missing"))
  expect_false(any(v$problems$check == "extra"))
  p <- td_dataset("tiff-folder")
  writeLines("not json", file.path(p, index))
  v <- validateCerebro(p)
  expect_true(has_problem(v, index, "tree"))
  p <- td_dataset("tiff-folder")
  gz <- gzfile(file.path(p, index), "wb")
  writeLines(
    '[{"path": "../../up.tif", "bytes": 1, "hash": "md5:00000000000000000000000000000000"}]',
    gz
  )
  close(gz)
  expect_true(has_problem(validateCerebro(p), index, "tree"))

  # the manifest says the files add up to something else
  p <- td_dataset("tiff-folder")
  td_with_image(p, function(i) {
    i$source$res$bytes <- 401
    i
  })
  expect_true(has_problem(validateCerebro(p), tree, "size"))

  # the index is not the one the manifest has the MD5 of
  p <- td_dataset("tiff-folder")
  entries <- list(
    list(
      path = "Channel_0.tif",
      bytes = 200,
      hash = paste0("md5:", strrep("0", 32))
    ),
    list(
      path = "Channel_1.tif",
      bytes = 200,
      hash = paste0("md5:", strrep("1", 32))
    )
  )
  gz <- gzfile(file.path(p, index), "wb")
  writeLines(cnx_to_json(entries), gz)
  close(gz)
  expect_true(validateCerebro(p)$ok)
  v <- validateCerebro(p, "full")
  expect_true(has_problem(v, index, "hash"))
  expect_true(has_problem(v, paste0(tree, "/Channel_0.tif"), "hash"))
})

test_that("a file of a tree that changed but kept its size is found by the full level", {
  path <- td_dataset("tiff-folder")
  file <- "spatial/000/img/001/src/Channel_1.tif"
  con <- base::file(file.path(path, file), "r+b")
  seek(con, 3, rw = "write")
  writeBin(as.raw(250), con)
  close(con)
  expect_true(validateCerebro(path)$ok)
  expect_true(has_problem(validateCerebro(path, "full"), file, "hash"))
})

test_that("describing a tree measures its files, sorted, and refuses what cannot be", {
  root <- withr::local_tempdir()
  dir <- file.path(root, "t")
  dir.create(file.path(dir, "z"), recursive = TRUE)
  writeBin(charToRaw("a\n"), file.path(dir, "b.txt"))
  writeBin(charToRaw("bb\n"), file.path(dir, "A.txt"))
  writeBin(charToRaw("c\n"), file.path(dir, "z", ".zarray"))
  res <- cnx_describe_tree(root, "t")
  index <- cnx_read_tree_index(root, res)
  expect_identical(index$path, c("A.txt", "b.txt", "z/.zarray"))
  expect_identical(index$bytes, c(3, 2, 2))
  expect_identical(res$bytes, 7)
  expect_error(cnx_describe_tree(root, "missing"), class = "cnx_missing_file")
  # files measured by the copy are taken as they are, in any order
  again <- cnx_describe_tree(
    root,
    "t",
    data.frame(
      path = c("z/.zarray", "A.txt"),
      bytes = c(2, 3),
      hash = paste0("md5:", strrep(c("a", "b"), 32)),
      stringsAsFactors = FALSE
    )
  )
  expect_identical(
    cnx_read_tree_index(root, again)$path,
    c("A.txt", "z/.zarray")
  )
  expect_error(
    cnx_describe_tree(
      root,
      "t",
      data.frame(
        path = "../x",
        bytes = 1,
        hash = paste0("md5:", strrep("a", 32))
      )
    ),
    class = "cnx_bad_path"
  )
  expect_true(cnx_tree_member_ok("a/b.tif"))
  for (bad in c("", "/a", "a//b", "a/../b", "./a", "a\\b", "C:/a")) {
    expect_false(cnx_tree_member_ok(bad), info = bad)
  }
})

# A copy of the test data set whose first section has a real tiled picture: the
# TIFF file written by write_test_tiff(), described and indexed the way the
# writer does it.
td_real_dataset <- function(
  index = TRUE,
  format = "ome-tiff",
  envir = parent.frame()
) {
  path <- td_dataset(format, envir = envir)
  src <- file.path(path, "spatial/000/img/001/src")
  if (format == "ome-tiff") {
    file <- file.path(src, "a.ome.tif")
    write_test_tiff(
      file,
      tiff_test_planes(64L, 48L, 2L),
      levels = 2L,
      names = c("DAPI", "CD3"),
      colors = c("65535", "16711935"),
      compression = "deflate"
    )
    res <- cnx_describe_file(path, "spatial/000/img/001/src/a.ome.tif", "tiff")
  } else if (format == "ome-zarr") {
    unlink(list.files(src, full.names = TRUE))
    store <- viv_fixture("ome-zarr", "blobs_image_v05.ome.zarr")
    file.copy(
      list.files(store, full.names = TRUE, all.files = TRUE, no.. = TRUE),
      src,
      recursive = TRUE
    )
    res <- cnx_describe_tree(path, "spatial/000/img/001/src")
    file <- src
    index <- FALSE
  } else {
    unlink(list.files(src, full.names = TRUE))
    planes <- tiff_test_planes(64L, 48L, 2L)
    for (i in 1:2) {
      write_test_tiff(
        file.path(src, sprintf("c%d.ome.tif", i)),
        planes[i],
        levels = 2L,
        names = c("DAPI", "CD3")[[i]],
        compression = "deflate"
      )
    }
    res <- cnx_describe_tree(path, "spatial/000/img/001/src")
    file <- src
  }
  image <- img_open(file)
  withr::defer(image$close(), envir = envir)
  entry <- NULL
  if (index) {
    members <- if (format != "ome-tiff") {
      cnx_read_tree_index(path, res)$path
    }
    parts <- img_tiff_index_parts(image, file_order = members)
    entry <- cnx_write_packed(
      path,
      "spatial/000/img/001/tiles.bin",
      list(
        offsets = list(dtype = "f64", x = parts$offsets),
        counts = list(dtype = "u32", x = parts$counts),
        dirs = list(dtype = "u32", x = parts$dirs),
        tables = list(dtype = "u8", x = as.integer(parts$tables))
      )
    )
  }
  td_with_image(path, function(img) {
    img$source$res <- res
    img$width <- image$width
    img$height <- image$height
    img$dtype <- image$dtype
    img$byte_order <- image$byte_order
    img$channels <- lapply(image$channels, function(ch) {
      td_channel(ch$name, ch$color)
    })
    img$levels <- lapply(image$levels, function(lv) {
      list(
        width = lv$width,
        height = lv$height,
        tile_w = lv$tile_w,
        tile_h = lv$tile_h,
        compression = lv$compression,
        predictor = lv$predictor,
        photometric = lv$photometric,
        strips = lv$strips,
        strip_h = lv$strip_h
      )
    })
    img["physical_size"] <- list(
      if (!is.null(image$physical_size)) {
        list(
          x = image$physical_size$x,
          y = image$physical_size$y,
          z = image$physical_size$z,
          unit = image$physical_size$unit
        )
      }
    )
    img$samples <- image$samples
    img["index"] <- list(entry)
    img
  })
  path
}

test_that("a real TIFF picture with its tile index passes the full level", {
  path <- td_real_dataset()
  v <- validateCerebro(path, level = "full")
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
})

test_that("the full level compares the manifest with the headers of the TIFF", {
  path <- td_real_dataset()
  td_with_image(path, function(img) {
    img$width <- 100
    img$levels[[1]]$width <- 100
    img$dtype <- "u8"
    img
  })
  v <- validateCerebro(path, level = "full")
  messages <- v$problems$message[v$problems$check == "image"]
  expect_true(any(grepl(
    "width is 100 in the manifest, 64 in the file",
    messages
  )))
  expect_true(any(grepl(
    "dtype is u8 in the manifest, u16 in the file",
    messages
  )))
  expect_true(any(grepl("level 0 width", messages)))
})

test_that("the full level reports a tile index that does not list the tiles of the TIFF", {
  path <- td_real_dataset()
  m <- td_manifest(path)
  index <- td_image(m)$index
  tiles <- file.path(path, index$path)
  parts <- cnx_read_packed(tiles, index$parts)
  parts$offsets[[1L]] <- parts$offsets[[1L]] + 1
  entry <- cnx_write_packed(
    path,
    index$path,
    list(
      offsets = list(dtype = "f64", x = parts$offsets),
      counts = list(dtype = "u32", x = parts$counts),
      dirs = list(dtype = "u32", x = parts$dirs),
      tables = list(dtype = "u8", x = as.integer(parts$tables))
    )
  )
  td_with_image(path, function(img) {
    img$index <- entry
    img
  })
  v <- validateCerebro(path, level = "full")
  expect_true(has_problem(v, index$path, "index"))
  expect_match(messages(v, "index"), "offsets does not list the tiles")
})

test_that("a TIFF picture that is not a TIFF is an image problem at the full level", {
  path <- td_real_dataset(index = FALSE)
  file <- file.path(path, "spatial/000/img/001/src/a.ome.tif")
  writeBin(charToRaw("this is text, not a picture"), file)
  td_with_image(path, function(img) {
    img$source$res <- cnx_describe_file(
      path,
      "spatial/000/img/001/src/a.ome.tif",
      "tiff"
    )
    img
  })
  v <- validateCerebro(path, level = "full")
  expect_true(has_problem(v, "spatial/000/img/001/src/a.ome.tif", "image"))
  expect_match(messages(v, "image"), "not a TIFF")
})

test_that("a folder of TIFF files passes the full level with an index that numbers its files", {
  for (format in c("tiff-folder", "ome-tiff-multifile")) {
    path <- td_real_dataset(format = format)
    v <- validateCerebro(path, level = "full")
    expect_true(
      v$ok,
      info = paste(format, paste(v$problems$message, collapse = "; "))
    )
    dirs <- matrix(
      cnx_read_packed(
        file.path(path, "spatial/000/img/001/tiles.bin"),
        td_image(td_manifest(path))$index$parts
      )$dirs,
      nrow = 5L
    )
    expect_identical(as.numeric(unique(dirs[1L, ])), c(0, 1))
  }
})

test_that("a file of a TIFF folder that differs from the others is an image problem", {
  path <- td_real_dataset(index = FALSE, format = "tiff-folder")
  src <- file.path(path, "spatial/000/img/001/src")
  write_test_tiff(
    file.path(src, "c2.ome.tif"),
    tiff_test_planes(32L, 24L, 1L),
    names = "B"
  )
  td_with_image(path, function(img) {
    img$source$res <- cnx_describe_tree(path, "spatial/000/img/001/src")
    img
  })
  v <- validateCerebro(path, level = "full")
  expect_true(has_problem(v, "spatial/000/img/001/src", "image"))
  expect_match(messages(v, "image"), "`c2.ome.tif` has 32 x 24 pixels")
})

test_that("an OME-Zarr store passes the full level, and a store that is not one is an image problem", {
  path <- td_real_dataset(format = "ome-zarr")
  v <- validateCerebro(path, level = "full")
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
  m <- td_manifest(path)
  expect_identical(td_image(m)$dtype, "f32")
  expect_identical(td_image(m)$levels[[1]]$compression, 1L)
  td_with_image(path, function(img) {
    img$width <- 13
    img$levels[[1]]$width <- 13
    img
  })
  v <- validateCerebro(path, level = "full")
  expect_match(
    messages(v, "image"),
    "width is 13 in the manifest, 12 in the file"
  )
  other <- td_real_dataset(format = "ome-zarr")
  unlink(file.path(other, "spatial/000/img/001/src/zarr.json"))
  td_with_image(other, function(img) {
    img$source$res <- cnx_describe_tree(other, "spatial/000/img/001/src")
    img
  })
  expect_match(
    messages(validateCerebro(other, level = "full"), "image"),
    "no multiscales"
  )
})
