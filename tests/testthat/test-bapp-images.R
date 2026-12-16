# B-13e: picture files of the spatial sections. Chosen in the system dialog (or
# typed, or uploaded), looked at once by the file's identity: the head in this
# process, the whole file in a process of its own. A picture that cannot be used
# is a blocking problem BI-X03 with the reason in it.

skip_if_not_installed("png")
skip_if_not_installed("jpeg")

# -- fixtures ------------------------------------------------------------------------------

pic_pixels <- function(width = 40L, height = 30L) {
  array(
    (seq_len(height * width * 3L) %% 251L) / 250,
    c(height, width, 3L)
  )
}

pic_png <- function(dir, name = "a.png", width = 40L, height = 30L) {
  path <- file.path(dir, name)
  png::writePNG(pic_pixels(width, height), path)
  path
}

pic_jpeg <- function(dir, name = "b.jpg", width = 40L, height = 30L) {
  path <- file.path(dir, name)
  jpeg::writeJPEG(pic_pixels(width, height), path, quality = 0.9)
  path
}

# The first `n` bytes of a file, as a file of its own.
pic_cut <- function(from, dir, name, drop = 30L) {
  bytes <- readBin(from, "raw", file.size(from))
  path <- file.path(dir, name)
  writeBin(bytes[seq_len(length(bytes) - drop)], path)
  path
}

# A workspace with one data set, a folder of its own and no queue; the check of
# a picture runs in this process (`picture_runner`) unless `real` says it runs
# in a process of its own.
pic_ws <- function(dir, images = list(), real = FALSE) {
  src <- bapp_test_file(dir, "src.rds")
  recipe <- bapp_test_recipe(list(one = src))
  if (length(images)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", "spatial", "images"),
      images
    )
  }
  scratch <- tempfile("run", dir)
  dir.create(scratch)
  ws <- bapp_workspace(recipe, scratch = scratch, tasks = bapp_tasks_empty)
  if (!real) {
    ws$picture_runner <- function(task) {
      if (identical(task$format, "tiff")) {
        bapp_image_tiff_run(task$path)
      } else {
        bapp_image_deep(
          task$path,
          task$format,
          task$width,
          task$height,
          task$entropy %||% 0,
          task$decode_pixels
        )
      }
    }
  }
  withr::defer(bapp_ws_close(ws), envir = parent.frame())
  ws
}

pic_ref <- function(path) list(path = path, identity = eng_identity(path))

pic_image <- function(path, section = "S", label = "HE", ...) {
  list(section = section, label = label, file = pic_ref(path), ...)
}

pic_of <- function(ws, i = 1L) {
  bapp_ws_state(ws)$datasets[[1L]]$pictures[[i]]
}

# The tick until the pictures say nothing is being checked.
pic_settle <- function(ws, timeout = 90) {
  start <- Sys.time()
  repeat {
    bapp_ws_pictures_tick(ws)
    running <- vapply(
      ls(ws$pic_cache, all.names = TRUE),
      function(k) bapp_pic_get(ws, k)$state %in% c("queued", "running"),
      NA
    )
    if (
      !any(running) || difftime(Sys.time(), start, units = "secs") > timeout
    ) {
      return(invisible(NULL))
    }
    Sys.sleep(0.05)
  }
}

pic_issue <- function(ws) {
  issues <- bapp_ws_issues(ws)
  issues[issues$code == "BI-X03", , drop = FALSE]
}

# -- what a file is, from its head ---------------------------------------------------------

test_that("the head of a PNG and of a JPEG gives its size, and the case and spaces of the name do not matter", {
  dir <- withr::local_tempdir()
  png <- bapp_image_head(pic_png(dir, "a.PNG", 40L, 30L))
  expect_identical(png$format, "png")
  expect_equal(c(png$width, png$height), c(40, 30))
  jpg <- bapp_image_head(pic_jpeg(dir, "b.JPeG", 21L, 17L))
  expect_identical(jpg$format, "jpeg")
  expect_equal(c(jpg$width, jpg$height), c(21, 17))
  expect_gt(jpg$entropy, 100)
  # the name is told from its ends
  padded <- bapp_image_head(paste0(pic_png(dir), " "))
  expect_identical(padded$format, "png")
  # a TIFF is described by its reader, so the head has no size for it
  tif <- file.path(dir, "t.tif")
  write_test_tiff(tif, tiff_test_planes(40L, 30L, 1L))
  head <- bapp_image_head(tif)
  expect_identical(head$format, "tiff")
  expect_null(head$width)
})

test_that("the CRC the PNG header is checked with is the PNG one", {
  expect_identical(
    bapp_image_crc32(charToRaw("IEND")),
    as.raw(c(0xae, 0x42, 0x60, 0x82))
  )
})

test_that("a PNG of several chunks, a palette, 16 bits and interlacing is whole to the walk", {
  dir <- withr::local_tempdir()
  a <- array(runif(60 * 50 * 4), c(50, 60, 4))
  path <- file.path(dir, "rgba.png")
  png::writePNG(a, path)
  expect_null(bapp_image_deep(path, "png", 60, 50, 0, 0))
  b <- array(runif(60 * 50), c(50, 60))
  grey <- file.path(dir, "grey.png")
  png::writePNG(b, grey)
  expect_null(bapp_image_deep(grey, "png", 60, 50, 0, 1e9))
  # the same file decodes: a file that is whole to the walk and to the decoder
  expect_null(bapp_image_deep(path, "png", 60, 50, 0, 1e9))
  expect_gt(length(bapp_image_head(path)$width), 0L)
})

# -- every kind of file that cannot be used --------------------------------------------------

test_that("each kind of file that cannot be used is BI-X03, with the reason in the problem", {
  dir <- withr::local_tempdir()
  good <- pic_png(dir)
  # cut short: a PNG without its end, a JPEG without its end
  cut_png <- pic_cut(good, dir, "cut.png")
  cut_jpg <- pic_cut(pic_jpeg(dir), dir, "cut.jpg")
  # not what the name says: a JPEG named .png, text named .jpg
  wrong <- file.path(dir, "wrong.png")
  file.copy(pic_jpeg(dir, "real.jpg"), wrong)
  text <- file.path(dir, "text.jpg")
  writeLines("this is not a picture", text)
  # cannot be decoded: the pixel data are damaged inside a whole PNG
  broken <- file.path(dir, "broken.png")
  bytes <- readBin(good, "raw", file.size(good))
  at <- length(bytes) %/% 2L
  bytes[at:(at + 8L)] <- as.raw(0xa5)
  writeBin(bytes, broken)
  # a format that is not one
  gif <- file.path(dir, "x.gif")
  writeBin(as.raw(c(0x47, 0x49, 0x46, 0x38, 0x39, 0x61)), gif)
  empty <- file.path(dir, "empty.png")
  file.create(empty)
  folder <- file.path(dir, "folder.png")
  dir.create(folder)
  # a TIFF that is not one
  bad_tif <- file.path(dir, "bad.tif")
  writeBin(as.raw(c(0x49, 0x49, 0x2a, 0x00, 0xff, 0xff, 0xff, 0x7f)), bad_tif)
  cases <- list(
    list(cut_png, "truncated", "cut short"),
    list(cut_jpg, "truncated", "cut short"),
    list(wrong, "mismatch", "JPEG"),
    list(text, "mismatch", "first bytes"),
    list(broken, "undecodable", "cannot be decoded"),
    list(gif, "unsupported", "PNG, JPEG or TIFF"),
    list(empty, "truncated", "empty"),
    list(folder, "unsupported", "folder"),
    list(bad_tif, "undecodable", "cannot be decoded")
  )
  for (case in cases) {
    # a folder cannot be put in a recipe as a file: it is the path that matters here
    image <- pic_image(if (dir.exists(case[[1L]])) good else case[[1L]])
    image$file$path <- case[[1L]]
    ws <- pic_ws(dir, list(image))
    pic_settle(ws)
    picture <- pic_of(ws)
    label <- basename(case[[1L]])
    expect_match(picture$error, case[[3L]], info = label)
    expect_null(picture$width, info = label)
    expect_null(picture$height, info = label)
    expect_null(picture$bytes, info = label)
    expect_null(picture$kind, info = label)
    issue <- pic_issue(ws)
    expect_equal(nrow(issue), 1L, info = label)
    expect_identical(issue$level, "blocking", info = label)
    expect_identical(issue$fact, case[[2L]], info = label)
    expect_identical(issue$field, "spatial.images", info = label)
    expect_match(issue$message, "Picture 'HE' of section 'S'", info = label)
    expect_match(issue$message, picture$error, fixed = TRUE, info = label)
    expect_false(bapp_ws_state(ws)$build$enabled, info = label)
  }
})

test_that("a picture over the limit of pixels, and a file that went away, are BI-X03 too", {
  dir <- withr::local_tempdir()
  big <- pic_png(dir, "big.png", 100L, 80L)
  withr::local_options(cerebro.builder.image_max_pixels = 5000)
  ws <- pic_ws(dir, list(pic_image(big)))
  picture <- pic_of(ws)
  expect_match(
    picture$error,
    "100 x 80 pixels and the Builder decodes at most 5,000"
  )
  expect_identical(pic_issue(ws)$fact, "too_large")
  options(cerebro.builder.image_max_pixels = NULL)
  # a file that is there, then is not
  ok <- pic_png(dir, "ok.png")
  ws <- pic_ws(dir, list(pic_image(ok)))
  pic_settle(ws)
  expect_null(pic_of(ws)$error)
  unlink(ok)
  picture <- pic_of(ws)
  expect_match(picture$error, "ok.png is not there")
  expect_identical(pic_issue(ws)$fact, "missing")
  expect_equal(nrow(pic_issue(ws)), 1L)
})

test_that("a good picture says its size, bytes and kind, and is no problem", {
  dir <- withr::local_tempdir()
  png <- pic_png(dir, "a.png", 40L, 30L)
  jpg <- pic_jpeg(dir, "b.jpg", 21L, 17L)
  tif <- file.path(dir, "t.tiff")
  write_test_tiff(tif, tiff_test_planes(40L, 30L, 2L))
  ws <- pic_ws(
    dir,
    list(
      pic_image(png, label = "a"),
      pic_image(jpg, label = "b"),
      pic_image(tif, label = "t")
    )
  )
  pic_settle(ws)
  pictures <- bapp_ws_state(ws)$datasets[[1L]]$pictures
  expect_equal(
    lapply(pictures, function(p) p[c("label", "width", "height", "kind")]),
    list(
      list(label = "a", width = 40, height = 30, kind = "rgb"),
      list(label = "b", width = 21, height = 17, kind = "rgb"),
      list(label = "t", width = 40, height = 30, kind = "tiled")
    )
  )
  expect_equal(pictures[[1L]]$bytes, file.size(png))
  expect_equal(pictures[[2L]]$bytes, file.size(jpg))
  expect_equal(pictures[[3L]]$bytes, file.size(tif))
  expected <- readOmeTiffInfo(tif)
  desc <- pictures[[3L]]$microscopy
  expect_equal(vapply(desc$channels, "[[", "", "name"), expected$channels$name)
  expect_equal(desc$size_z, expected$size_z)
  expect_equal(desc$size_t, expected$size_t)
  expect_equal(desc$rgb, expected$rgb)
  expect_equal(desc$levels, nrow(expected$levels))
  serve <- bapp_tile_handler(ws)
  tile <- function(q) {
    serve(NULL, list(
      REQUEST_METHOD = "GET",
      QUERY_STRING = paste0("picture=", desc$picture, "&", q)
    ))
  }
  expect_length(desc$pyramid, desc$levels)
  answer <- tile("l=0&x=0&y=0&c=0,1")
  expect_equal(answer$status, 200L)
  expect_type(answer$content, "raw")
  expect_gt(length(answer$content), 8L)
  expect_identical(tile("l=0&x=0&y=0&c=0,1")$content, answer$content)
  expect_equal(tile("l=0&x=0&y=0&c=2")$status, 404L)
  expect_equal(tile("l=0&x=0&y=0&z=9")$status, 404L)
  expect_equal(tile("l=0&x=0&y=0&c=a")$status, 400L)
  expect_equal(desc$physical_size, expected$physical_size)
  expect_null(pictures[[1L]]$microscopy)
  expect_true(all(vapply(pictures, function(p) is.null(p$error), NA)))
  expect_equal(nrow(pic_issue(ws)), 0L)
  expect_identical(
    names(pictures[[1L]]),
    c(
      "section",
      "label",
      "width",
      "height",
      "bytes",
      "kind",
      "error"
    )
  )
})

test_that("a picture that is a JPEG with a long trailer after it is whole", {
  dir <- withr::local_tempdir()
  jpg <- pic_jpeg(dir)
  with_trailer <- file.path(dir, "trailer.jpg")
  writeBin(
    c(readBin(jpg, "raw", file.size(jpg)), as.raw(rep(7L, 200000L))),
    with_trailer
  )
  ws <- pic_ws(dir, list(pic_image(with_trailer)))
  pic_settle(ws)
  expect_null(pic_of(ws)$error)
  # the end marker is not within the last bytes: only the look at all of the file knows
  expect_null(bapp_image_head(with_trailer)$reason)
})

# -- what the page is told, and what is remembered ---------------------------------------------

test_that("every data set has `pictures`, an empty list when it has none, and the JSON keeps the nulls", {
  dir <- withr::local_tempdir()
  ws <- pic_ws(dir)
  state <- bapp_ws_state(ws)
  expect_identical(state$datasets[[1L]]$pictures, list())
  json <- jsonlite::toJSON(
    state$datasets[[1L]]$pictures,
    auto_unbox = TRUE,
    null = "null"
  )
  expect_identical(as.character(json), "[]")
  bad <- file.path(dir, "x.gif")
  writeBin(as.raw(1:6), bad)
  ws <- pic_ws(dir, list(pic_image(bad)))
  json <- as.character(jsonlite::toJSON(
    bapp_ws_state(ws)$datasets[[1L]]$pictures,
    auto_unbox = TRUE,
    null = "null"
  ))
  expect_match(json, '"width":null', fixed = TRUE)
  expect_match(json, '"kind":null', fixed = TRUE)
  expect_false(grepl("reason", json, fixed = TRUE))
})

test_that("the picture of a source is its first level in the staged manifest", {
  staged <- list(
    manifest = list(
      spatial = list(
        sections = list(
          list(
            id = "s000",
            name = "A",
            images = list(
              list(
                label = "hires",
                kind = "rgb",
                levels = list(list(width = 2000, height = 1500))
              ),
              list(label = "wsi", kind = "tiled", width = 90000, height = 50000)
            )
          )
        )
      )
    )
  )
  expect_equal(
    bapp_picture_staged(staged, "A", "hires"),
    list(width = 2000, height = 1500, kind = "rgb")
  )
  expect_equal(
    bapp_picture_staged(staged, "s000", "wsi"),
    list(width = 90000, height = 50000, kind = "tiled")
  )
  expect_null(bapp_picture_staged(staged, "A", "none"))
  expect_null(bapp_picture_staged(list(), "A", "hires"))
})

test_that("a file is looked at once, and again when its identity changes", {
  dir <- withr::local_tempdir()
  path <- pic_png(dir)
  ws <- pic_ws(dir, list(pic_image(path)))
  pic_settle(ws)
  for (i in 1:3) {
    bapp_ws_state(ws)
  }
  expect_equal(c(ws$pic_counts$heads, ws$pic_counts$deeps), c(1L, 1L))
  # the same file under two labels, and chosen again: still once
  done <- bapp_picture_set(ws, "d01", "S", "second", path)
  expect_true(done$ok)
  done <- bapp_picture_set(ws, "d01", "S", "HE", path)
  expect_true(done$ok)
  pic_settle(ws)
  bapp_ws_state(ws)
  expect_equal(c(ws$pic_counts$heads, ws$pic_counts$deeps), c(1L, 1L))
  # the file changes: it is looked at again
  Sys.sleep(1.1)
  png::writePNG(pic_pixels(50L, 20L), path)
  picture <- pic_of(ws)
  pic_settle(ws)
  expect_equal(c(ws$pic_counts$heads, ws$pic_counts$deeps), c(2L, 2L))
  expect_equal(c(pic_of(ws)$width, pic_of(ws)$height), c(50, 20))
})

test_that("a picture is not copied: the run's folder has no picture after it is chosen", {
  dir <- withr::local_tempdir()
  path <- pic_png(dir)
  ws <- pic_ws(dir)
  done <- bapp_picture_set(ws, "d01", "S", "HE", path)
  expect_true(done$ok)
  pic_settle(ws)
  bapp_ws_state(ws)
  expect_length(list.files(ws$scratch, recursive = TRUE), 0L)
  expect_identical(
    ws$recipe$datasets[[1L]]$spatial$images[[1L]]$file$path,
    normalizePath(path, winslash = "/")
  )
})

# -- choosing: set_picture and pick_picture ------------------------------------------------

test_that("set_picture adds a picture, or replaces the file of the same section and label and keeps the rest", {
  dir <- withr::local_tempdir()
  withr::local_options(cerebro.builder.read_roots = dir)
  a <- pic_png(dir, "a.png")
  b <- pic_jpeg(dir, "b.jpg")
  ws <- pic_ws(dir)
  done <- bapp_action_set_picture(
    ws,
    list(dataset = "d01", section = "S", label = "HE", path = a),
    "p"
  )
  expect_true(done$ok)
  expect_equal(ws$version, 1L)
  images <- ws$recipe$datasets[[1L]]$spatial$images
  expect_length(images, 1L)
  expect_identical(
    images[[1L]]$file$identity,
    eng_identity(a)
  )
  expect_identical(images[[1L]]$align, list(opacity = 0.8))
  images[[1L]]$align$opacity <- 0.35
  # the section's range, alignment and region are the user's: a new file keeps them
  ws$recipe <- eng_recipe_edit(
    ws$recipe,
    c("datasets", "d01", "spatial", "images"),
    list(c(
      images[[1L]],
      list(range = list(mode = "pixels"), region = "r1")
    ))
  )
  done <- bapp_action_set_picture(
    ws,
    list(dataset = "d01", section = "S", label = "HE", path = b),
    "p"
  )
  expect_true(done$ok)
  images <- ws$recipe$datasets[[1L]]$spatial$images
  expect_length(images, 1L)
  expect_identical(images[[1L]]$file$path, normalizePath(b, winslash = "/"))
  expect_identical(images[[1L]]$range, list(mode = "pixels"))
  expect_identical(images[[1L]]$region, "r1")
  expect_identical(images[[1L]]$align$opacity, 0.35)
  # another label is another picture
  bapp_action_set_picture(
    ws,
    list(dataset = "d01", section = "S", label = "DAPI", path = a),
    "p"
  )
  expect_length(ws$recipe$datasets[[1L]]$spatial$images, 2L)
})

test_that("set_picture says why it did nothing", {
  dir <- withr::local_tempdir()
  withr::local_options(cerebro.builder.read_roots = dir)
  a <- pic_png(dir)
  ws <- pic_ws(dir)
  say <- function(...) {
    bapp_action_set_picture(ws, list(...), "p")
  }
  expect_match(
    say(dataset = "nope", section = "S", label = "HE", path = a)$error,
    "no such data set"
  )
  expect_match(
    say(dataset = "d01", section = "", label = "HE", path = a)$error,
    "`section`"
  )
  expect_match(
    say(dataset = "d01", section = "S", label = NULL, path = a)$error,
    "`label`"
  )
  expect_match(
    say(dataset = "d01", section = "S", label = "HE", path = NULL)$error,
    "path is needed"
  )
  expect_match(
    say(
      dataset = "d01",
      section = "S",
      label = "HE",
      path = file.path(dir, "no.png")
    )$error,
    "not there"
  )
  expect_match(
    say(dataset = "d01", section = "S", label = "HE", path = dir)$error,
    "folder"
  )
  other <- withr::local_tempdir()
  outside <- pic_png(other, "o.png")
  expect_match(
    say(dataset = "d01", section = "S", label = "HE", path = outside)$error,
    "outside the folders the Builder may read"
  )
  expect_equal(ws$version, 0L)
  # a picture the Builder cannot read is still put in the recipe: it is a problem, not a refusal
  gif <- file.path(dir, "x.gif")
  writeBin(as.raw(1:6), gif)
  expect_true(say(dataset = "d01", section = "S", label = "HE", path = gif)$ok)
  expect_equal(ws$version, 1L)
})

test_that("pick_picture opens the dialog and the file chosen is the picture asked for", {
  dir <- withr::local_tempdir()
  a <- pic_png(dir)
  # the dialog may choose anywhere: the user's own act
  withr::local_options(
    cerebro.builder.picker = function(kind) {
      expect_identical(kind, "image_file")
      list(paths = a)
    },
    cerebro.builder.read_roots = withr::local_tempdir()
  )
  ws <- pic_ws(dir)
  log <- bapp_test_log(list())
  listener <- bapp_ws_listen(ws, function(type, message) {
    log$messages[[length(log$messages) + 1L]] <- list(
      type = type,
      message = message
    )
  })
  done <- bapp_action_pick_picture(
    ws,
    list(dataset = "d01", section = "S", label = "HE"),
    listener
  )
  expect_true(done$ok)
  sent <- bapp_test_sent(log)
  expect_length(sent, 1L)
  expect_true(sent[[1L]]$reply$ok)
  expect_identical(
    sent[[1L]]$datasets[[1L]]$pictures[[1L]]$label,
    "HE"
  )
  expect_null(ws$picture_target)
  # the target must be a data set, a section and a label
  expect_false(bapp_action_pick_picture(ws, list(dataset = "d01"), "p")$ok)
  expect_false(
    bapp_action_pick_picture(
      ws,
      list(dataset = "x", section = "S", label = "HE"),
      "p"
    )$ok
  )
  expect_length(ws$picks, 0L)
})

test_that("a dialog that is cancelled changes nothing, and a machine with no dialog says so", {
  dir <- withr::local_tempdir()
  ws <- pic_ws(dir)
  withr::local_options(cerebro.builder.picker = function(kind) {
    list(paths = character())
  })
  bapp_action_pick_picture(
    ws,
    list(dataset = "d01", section = "S", label = "HE"),
    "p"
  )
  expect_equal(ws$version, 0L)
  expect_null(ws$picture_target)
  withr::local_options(cerebro.builder.picker = function(kind) NULL)
  log <- bapp_test_log(list())
  listener <- bapp_ws_listen(ws, function(type, message) {
    log$messages[[length(log$messages) + 1L]] <- list(
      type = type,
      message = message
    )
  })
  bapp_action_pick_picture(
    ws,
    list(dataset = "d01", section = "S", label = "HE"),
    listener
  )
  reply <- bapp_test_sent(log)[[1L]]$reply
  expect_false(reply$ok)
  expect_match(reply$error, "no system dialog")
})

test_that("pick of the picture kind with nothing asked for says what to do", {
  dir <- withr::local_tempdir()
  a <- pic_png(dir)
  ws <- pic_ws(dir)
  expect_identical(
    names(ws$pickers)[names(ws$pickers) == "image_file"],
    "image_file"
  )
  reply <- bapp_picked_picture(ws, a)
  expect_false(reply$ok)
  expect_match(reply$error, "pick_picture")
  expect_null(bapp_picked_picture(ws, character()))
})

# -- the dialog -----------------------------------------------------------------------------------

test_that("the dialog of a picture takes one file and filters to the pictures, on each system", {
  decode <- function(spec) {
    raw <- jsonlite::base64_dec(spec$args[[length(spec$args)]])
    iconv(list(raw), from = "UTF-16LE", to = "UTF-8")
  }
  windows <- bapp_pick_spec(
    "image_file",
    system = "Windows",
    which = function(x) {
      if (identical(x, "powershell.exe")) "powershell.exe" else ""
    }
  )
  script <- decode(windows)
  expect_match(script, "OpenFileDialog", fixed = TRUE)
  expect_match(script, "$d.Multiselect = $false", fixed = TRUE)
  expect_match(
    script,
    "Pictures (*.png;*.jpg;*.jpeg;*.tif;*.tiff)|*.png;*.jpg;*.jpeg;*.tif;*.tiff",
    fixed = TRUE
  )
  # the dialog of the data sets is as it was: several files, their own filter
  sets <- decode(bapp_pick_spec(
    "dataset_files",
    system = "Windows",
    which = function(x) {
      if (identical(x, "powershell.exe")) "powershell.exe" else ""
    }
  ))
  expect_match(sets, "$d.Multiselect = $true", fixed = TRUE)
  expect_match(sets, "Data sets (*.rds;*.qs2", fixed = TRUE)
  mac <- bapp_pick_spec("image_file", system = "Darwin")
  expect_match(
    mac$args[[2L]],
    'of type {"png", "jpg", "jpeg", "tif", "tiff"}',
    fixed = TRUE
  )
  expect_false(grepl("multiple", mac$args[[2L]]))
  zenity <- bapp_pick_spec(
    "image_file",
    system = "Linux",
    which = function(x) if (identical(x, "zenity")) "zenity" else "",
    wsl = FALSE
  )
  expect_false("--multiple" %in% zenity$args)
  expect_true(any(grepl(
    "^--file-filter=Pictures [|] .*[*]\\.png .*[*]\\.PNG",
    zenity$args
  )))
  kde <- bapp_pick_spec(
    "image_file",
    system = "Linux",
    which = function(x) if (identical(x, "kdialog")) "kdialog" else "",
    wsl = FALSE
  )
  expect_false("--multiple" %in% kde$args)
  expect_true("Pictures (*.png *.jpg *.jpeg *.tif *.tiff)" %in% kde$args)
  expect_identical(
    BAPP_PICK_PROMPTS[["image_file"]],
    "Choose a picture (PNG, JPEG or TIFF)"
  )
})

# -- an upload ---------------------------------------------------------------------------------------

pic_upload <- function(ws, path, name, purpose = "picture") {
  handler <- bapp_upload_handler(ws)
  body <- readBin(path, "raw", file.size(path))
  req <- list(
    REQUEST_METHOD = "POST",
    QUERY_STRING = sprintf(
      "id=%s&name=%s&offset=0&size=%d&done=1&purpose=%s",
      "up123456",
      utils::URLencode(name, reserved = TRUE),
      length(body),
      purpose
    ),
    rook.input = list(read = function() body)
  )
  answer <- handler(NULL, req)
  jsonlite::fromJSON(answer$content, simplifyVector = FALSE)
}

test_that("an uploaded picture lands in sources/ and goes when the recipe does not refer to it any more", {
  dir <- withr::local_tempdir()
  a <- pic_png(dir, "up.png")
  ws <- pic_ws(dir)
  clock <- 0
  ws$clock <- function() clock
  answer <- pic_upload(ws, a, "up.png")
  expect_true(answer$ok)
  expect_identical(answer$path, "sources/up.png")
  expect_true(file.exists(file.path(ws$scratch, "sources", "up.png")))
  # it is not a data set
  expect_equal(length(ws$recipe$datasets), 1L)
  done <- bapp_picture_set(ws, "d01", "S", "HE", answer$path)
  expect_true(done$ok)
  expect_identical(
    ws$recipe$datasets[[1L]]$spatial$images[[1L]]$file$path,
    "sources/up.png"
  )
  pic_settle(ws)
  picture <- pic_of(ws)
  expect_null(picture$error)
  expect_equal(c(picture$width, picture$height), c(40, 30))
  # the engine is given the whole path
  engine <- bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  expect_identical(
    engine$datasets[[1L]]$spatial$images[[1L]]$file$path,
    file.path(ws$scratch, "sources/up.png")
  )
  # while the recipe refers to it, it stays
  bapp_ws_pictures_tick(ws)
  expect_true(file.exists(file.path(ws$scratch, "sources", "up.png")))
  ws$recipe <- eng_recipe_edit(
    ws$recipe,
    c("datasets", "d01", "spatial", "images"),
    NULL
  )
  bapp_ws_pictures_tick(ws)
  expect_false(file.exists(file.path(ws$scratch, "sources", "up.png")))
  expect_length(ws$picture_uploads, 0L)
})

test_that("an uploaded picture nothing refers to is let go of after a while, and a file that is not a picture is refused", {
  dir <- withr::local_tempdir()
  a <- pic_png(dir, "up.png")
  ws <- pic_ws(dir)
  clock <- 0
  ws$clock <- function() clock
  pic_upload(ws, a, "up.png")
  bapp_ws_pictures_tick(ws)
  expect_true(file.exists(file.path(ws$scratch, "sources", "up.png")))
  clock <- BAPP_PICTURE_UPLOAD_GRACE + 1
  bapp_ws_pictures_tick(ws)
  expect_false(file.exists(file.path(ws$scratch, "sources", "up.png")))
  txt <- file.path(dir, "notes.txt")
  writeLines("x", txt)
  refused <- pic_upload(ws, txt, "notes.txt")
  expect_false(refused$ok)
  expect_match(refused$error, "not a PNG, JPEG or TIFF")
  # a name in sources/ that was not uploaded as a picture is not taken for one
  dir.create(file.path(ws$scratch, "sources"), showWarnings = FALSE)
  file.copy(a, file.path(ws$scratch, "sources", "other.png"))
  done <- bapp_picture_set(ws, "d01", "S", "HE", "sources/other.png")
  expect_false(done$ok)
})

# -- the process that checks -------------------------------------------------------------------------

test_that("the check that runs in a process of its own uses nothing of this package but its own functions", {
  skip_if_not_installed("codetools")
  worker <- bapp_image_worker()
  home <- environment(worker)
  expect_setequal(ls(home), BAPP_IMAGE_WORKER_FUNCTIONS)
  base_names <- ls(baseenv(), all.names = TRUE)
  for (name in ls(home)) {
    used <- codetools::findGlobals(get(name, home), merge = FALSE)
    called <- setdiff(used$functions, c(base_names, "::", ":::"))
    expect_identical(
      setdiff(called, ls(home)),
      character(),
      info = name
    )
    # no constant of this package either
    expect_identical(
      setdiff(used$variables, c(base_names, ls(home))),
      character(),
      info = name
    )
  }
})

test_that("a picture is checked in a process of its own, a TIFF is described there too, and a file is checked once", {
  skip_if_not_installed("mirai")
  dir <- withr::local_tempdir()
  good <- pic_png(dir)
  cut <- pic_cut(good, dir, "cut.png")
  bytes <- readBin(good, "raw", file.size(good))
  tif <- file.path(dir, "t.tif")
  write_test_tiff(tif, tiff_test_planes(40L, 30L, 2L))
  broken <- file.path(dir, "broken.png")
  mid <- length(bytes) %/% 2L
  bytes[mid:(mid + 8L)] <- as.raw(0xa5)
  writeBin(bytes, broken)
  ws <- pic_ws(
    dir,
    list(
      pic_image(good, label = "good"),
      pic_image(cut, label = "cut"),
      pic_image(tif, label = "tif"),
      pic_image(broken, label = "broken")
    ),
    real = TRUE
  )
  first <- bapp_ws_state(ws)$datasets[[1L]]$pictures
  # nothing is said wrong before the checks have answered: the head had no complaint of the good ones
  expect_null(first[[1L]]$error)
  expect_match(first[[2L]]$error, "cut short")
  pic_settle(ws)
  later <- bapp_ws_state(ws)$datasets[[1L]]$pictures
  expect_null(later[[1L]]$error)
  expect_equal(
    list(later[[3L]]$width, later[[3L]]$height, later[[3L]]$kind),
    list(40, 30, "tiled")
  )
  expect_match(later[[4L]]$error, "cannot be decoded")
  expect_identical(pic_issue(ws)$fact, c("truncated", "undecodable"))
  # three of the four needed the whole file looked at (the cut one did not)
  expect_equal(ws$pic_counts$deeps, 3L)
  bapp_ws_state(ws)
  pic_settle(ws)
  expect_equal(ws$pic_counts$deeps, 3L)
})

test_that("a head that cannot tell whether the end is there leaves it to the process, which says cut short", {
  skip_if_not_installed("mirai")
  dir <- withr::local_tempdir()
  # a JPEG with 100 kB of padding after its header data: the end marker is in none of the last bytes
  jpg <- pic_jpeg(dir, "big.jpg", 60L, 40L)
  bytes <- readBin(jpg, "raw", file.size(jpg))
  entropy <- bapp_image_head(jpg)$entropy
  padded <- file.path(dir, "padded.jpg")
  writeBin(c(bytes[seq_len(entropy + 20L)], as.raw(rep(0L, 100000L))), padded)
  head <- bapp_image_head(padded)
  expect_null(head$reason)
  ws <- pic_ws(dir, list(pic_image(padded)), real = TRUE)
  expect_null(pic_of(ws)$error)
  pic_settle(ws)
  expect_match(pic_of(ws)$error, "cut short")
  expect_identical(pic_issue(ws)$fact, "truncated")
})

test_that("a check that ends with the process is an error of the picture, not of the Builder", {
  dir <- withr::local_tempdir()
  good <- pic_png(dir)
  ws <- pic_ws(dir, list(pic_image(good)))
  ws$picture_runner <- function(task) {
    list(
      reason = "unreadable",
      detail = "the process that checks pictures ended"
    )
  }
  picture <- pic_of(ws)
  expect_match(picture$error, "cannot be opened")
  expect_identical(pic_issue(ws)$fact, "unreadable")
})

test_that("only a number of pictures is checked at a time", {
  dir <- withr::local_tempdir()
  ws <- pic_ws(dir)
  started <- character()
  ws$picture_runner <- NULL
  pictures <- lapply(1:5, function(i) {
    pic_image(
      pic_png(dir, sprintf("p%d.png", i), 10L + i, 10L),
      label = sprintf("p%d", i)
    )
  })
  ws$recipe <- eng_recipe_edit(
    ws$recipe,
    c("datasets", "d01", "spatial", "images"),
    pictures
  )
  skip_if_not_installed("mirai")
  bapp_ws_state(ws)
  states <- vapply(
    ls(ws$pic_cache),
    function(k) bapp_pic_get(ws, k)$state,
    ""
  )
  expect_lte(sum(states == "running"), BAPP_PICTURE_JOBS)
  expect_equal(sum(states %in% c("running", "queued")), 5L)
  pic_settle(ws)
  expect_true(all(
    vapply(ls(ws$pic_cache), function(k) bapp_pic_get(ws, k)$state, "") ==
      "done"
  ))
})

test_that("a multi-file TIFF has a blocking issue even with all parts present", {
  folder <- withr::local_tempdir()
  master <- file.path(folder, "master.ome.tif")
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(master, planes[1], ome = tiff_test_master_xml())
  write_test_tiff(file.path(folder, "part.ome.tif"), planes[2], names = "CD3")
  ws <- pic_ws(folder, list(pic_image(master, label = "master")))
  pic_settle(ws)
  expect_equal(nrow(pic_issue(ws)), 1L)
  expect_match(bapp_ws_state(ws)$datasets[[1]]$pictures[[1]]$error, "single pyramidal")
})

test_that("a TIFF without a small overview blocks the build with advice", {
  folder <- withr::local_tempdir()
  tall <- file.path(folder, "tall.tif")
  write_test_tiff(
    tall,
    list(matrix(0, 128L * 420L, 64L)),
    levels = 1L,
    tile = 128L,
    strips = TRUE,
    ome = FALSE
  )
  ws <- pic_ws(folder, list(pic_image(tall)))
  pic_settle(ws)
  expect_equal(nrow(pic_issue(ws)), 1L)
  expect_match(pic_of(ws)$error, "pyramid|bioformats2raw")
})

test_that("a folder picker opens TIFF channel sets and OME-Zarr as one image", {
  for (relative in c("multi-tiff", "ome-zarr/blobs_image_v04.ome.zarr", "ome-zarr/blobs_image_v05.ome.zarr")) {
    path <- normalizePath(test_path("fixtures", "viv", relative))
    ws <- pic_ws(withr::local_tempdir())
    withr::local_options(cerebro.builder.picker = function(kind) {
      expect_identical(kind, "image_folder")
      list(paths = path)
    })
    log <- bapp_test_log(list())
    listener <- bapp_ws_listen(ws, function(type, message) {
      log$messages[[length(log$messages) + 1L]] <- list(type = type, message = message)
    })
    result <- bapp_action_pick_picture(ws, list(
      dataset = "d01", section = "S", label = "Tissue", folder = TRUE
    ), listener)
    expect_true(result$ok)
    pic_settle(ws)
    pic <- bapp_ws_pictures(ws)[[1L]][[1L]]
    expect_null(pic$error)
    expect_identical(pic$kind, "tiled")
    expect_gt(length(pic$microscopy$channels), 0L)
    rt <- bapp_tile_entry(ws, pic$microscopy$picture)
    expect_identical(rt$kind, if (relative == "multi-tiff") "tiff" else "zarr")
    if (rt$kind == "tiff") expect_length(rt$paths, 3L)
    for (i in seq_len(rt$n_channels)) {
      p <- list(x = 0L, y = 0L, z = 0L, t = 0L, l = 0L, c = i - 1L)
      expect_gt(length(vapp_tile_encode(vapp_tile_local_chunks(rt, p))), 0L)
    }
  }
})
