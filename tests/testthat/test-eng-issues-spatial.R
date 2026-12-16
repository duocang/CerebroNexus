# B-13f: the problems of the spatial part of a recipe: BI-P02 (a section that
# cannot be used), BI-P11 (points outside a picture as it is placed), BI-P12
# (labels), BI-P13 (the same condition as BI-X03), BI-P14 and BI-P15.

sx_ident <- function() {
  list(bytes = 10, mtime = "2026-01-01T00:00:00Z", file_id = NULL)
}

sx_recipe <- function(...) {
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = "C:/x/visium.h5ad",
      format = "h5ad",
      identity = sx_ident()
    )
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  recipe
}

# two sections, A (100 x 60 box, a picture of its own) and B
sx_manifest <- function() {
  own <- list(
    label = "own",
    affine = I(c(1, 0, 0, 1, 0, 0)),
    levels = list(list(width = 100, height = 60))
  )
  list(
    n_cells = 1000L,
    meta = list(
      list(
        name = "roi",
        kind = "categorical",
        levels = list("r1", "r2"),
        counts = list(500, 500)
      ),
      list(
        name = "fov",
        kind = "categorical",
        levels = list("f1", "f2"),
        counts = list(500, 500)
      ),
      list(name = "nCount_RNA", kind = "numeric", dtype = "f32"),
      list(name = "nFeature_RNA", kind = "numeric", dtype = "f32"),
      list(name = "score", kind = "numeric", dtype = "f32")
    ),
    projections = list(list(name = "umap")),
    spatial = list(
      sections = list(
        list(
          id = "s1",
          name = "A",
          bounds = list(I(c(0, 100)), I(c(0, 60))),
          images = list(own)
        ),
        list(
          id = "s2",
          name = "B",
          bounds = list(I(c(0, 100)), I(c(0, 60))),
          images = list()
        )
      )
    )
  )
}

# the points of a section: a grid of 11 x 7 = 77 points over 0..100 and 0..60
sx_points <- function(section) {
  as.matrix(expand.grid(x = seq(0, 100, 10), y = seq(0, 60, 10)))
}

sx_staged <- function(...) {
  st <- list(
    source = list(state = "ok"),
    manifest = sx_manifest(),
    layers = list(
      default_assay = "RNA",
      assays = list(
        RNA = list(layers = c("counts", "data"), logical = c("counts", "data"))
      )
    ),
    features = c("CD3E", "MS4A1", "GAPDH", "ACTB"),
    points = sx_points,
    pictures = list(list(section = "s1", label = "he", width = 100, height = 60))
  )
  args <- list(...)
  for (k in names(args)) {
    st[k] <- list(args[[k]])
  }
  list(d01 = st)
}

sx_image <- function(section = "s1", label = "he", ...) {
  c(
    list(
      section = section,
      label = label,
      file = list(path = "C:/x/he.png", identity = sx_ident())
    ),
    list(...)
  )
}

sx_issues <- function(recipe, staged = sx_staged()) {
  got <- eng_issues(recipe, staged)
  got[order(got$code), , drop = FALSE]
}

test_that("a picture that covers every point leaves no problem", {
  r <- sx_recipe(spatial.images = list(sx_image(range = list(mode = "pixels"))))
  expect_identical(nrow(sx_issues(r)), 0L)
  # fit and cell_box of a picture that has the aspect of the box cover it, to
  # the last point on the edge
  expect_identical(
    nrow(sx_issues(sx_recipe(spatial.images = list(sx_image())))),
    0L
  )
  r <- sx_recipe(
    spatial.images = list(sx_image(range = list(mode = "cell_box")))
  )
  expect_identical(nrow(sx_issues(r)), 0L)
})

test_that("BI-P11: the count of points outside rests on the alignment", {
  image <- function(dx = NULL, dy = NULL, ...) {
    align <- c(if (!is.null(dx)) list(dx = dx), if (!is.null(dy)) list(dy = dy))
    sx_image(range = list(mode = "pixels"), align = align, ...)
  }
  r <- sx_recipe(spatial.images = list(image(dx = 25)))
  got <- sx_issues(r)
  # the picture covers x from 25 to 125: the points at x = 0, 10, 20 are out,
  # 3 of 11 columns of 7 points
  expect_identical(got$code, "BI-P11")
  expect_identical(got$level, "blocking")
  expect_identical(got$field, "spatial.images")
  expect_true(startsWith(got$fact, "s1/he:21/77@"))
  expect_match(got$message, "21 of the 77 cells of section 'A'")
  # a different alignment is a different fact
  moved <- sx_issues(sx_recipe(spatial.images = list(image(dx = 35))))
  expect_true(startsWith(moved$fact, "s1/he:28/77@"))
  same_count <- sx_issues(sx_recipe(spatial.images = list(image(dx = -25))))
  expect_false(identical(same_count$fact, got$fact))
  # a picture that grows about its middle still covers every point
  grown <- sx_recipe(
    spatial.images = list(sx_image(
      range = list(mode = "pixels"),
      align = list(scale_x = 1.1, scale_y = 1.1)
    ))
  )
  expect_identical(nrow(sx_issues(grown)), 0L)
  # `dy` is up: the picture goes up by 15, the rows y = 50 and 60 are out
  up <- sx_issues(sx_recipe(spatial.images = list(image(dy = 15))))
  expect_true(startsWith(up$fact, "s1/he:22/77@"))
  # what the alignment does not touch does not change the fact: the opacity,
  # the look of the points
  more <- sx_recipe(
    spatial.images = list(image(dx = 25)),
    spatial.point = list(s1 = list(point_size = 5))
  )
  expect_identical(sx_issues(more)$fact, got$fact)
  op <- sx_recipe(
    spatial.images = list(sx_image(
      range = list(mode = "pixels"),
      align = list(dx = 25, opacity = 0.5)
    ))
  )
  expect_identical(sx_issues(op)$fact, got$fact)
  # a picture that is not read yet, or that cannot be, has no placement to
  # check (its reason is BI-X03)
  none <- sx_staged(pictures = list())
  expect_identical(nrow(sx_issues(sx_recipe(spatial.images = list(image(dx = 25))), none)), 0L)
  bad <- sx_staged(
    pictures = list(list(
      section = "s1",
      label = "he",
      width = NULL,
      height = NULL,
      error = "he.png is cut short"
    ))
  )
  expect_identical(nrow(sx_issues(sx_recipe(
    spatial.images = list(image(dx = 25))
  ), bad)), 0L)
  # leaving the spatial content out leaves the problem out
  gone <- sx_recipe(
    spatial.images = list(image(dx = 25)),
    content.exclude = list("spatial")
  )
  expect_identical(nrow(sx_issues(gone)), 0L)
})

test_that("BI-P11: the picture is placed as the formula says, with the halving", {
  # 40000 x 24000 pixels: halved three times to 5000 x 3000 (the first level
  # may not be longer than 8,192); `pixels` makes
  # a pixel of the file one unit, so the first level covers 0 to 40000 by
  # 0 to 24000 whatever the halving, and every point of the section is in
  big <- sx_staged(
    pictures = list(list(section = "s1", label = "he", width = 40000, height = 24000))
  )
  r <- sx_recipe(
    spatial.images = list(sx_image(range = list(mode = "pixels")))
  )
  expect_identical(nrow(sx_issues(r, big)), 0L)
  # the picture is moved left until it ends at x = 95
  shifted <- sx_recipe(
    spatial.images = list(sx_image(
      range = list(mode = "pixels"),
      align = list(dx = 95 - 40000)
    ))
  )
  # the picture now ends at x = 95: the column x = 100 is out
  expect_true(startsWith(sx_issues(shifted, big)$fact, "s1/he:7/77@"))
})

test_that("BI-P11: a picture the source has is moved by its alignment only", {
  r <- sx_recipe(
    spatial.images = list(list(
      section = "s1",
      label = "own",
      file = NULL,
      align = list(dx = 15)
    ))
  )
  got <- sx_issues(r)
  expect_identical(got$code, "BI-P11")
  expect_true(startsWith(got$fact, "s1/own:14/77@"))
  # without an alignment the picture is where the source put it
  r <- sx_recipe(
    spatial.images = list(list(section = "s1", label = "own", file = NULL))
  )
  expect_identical(nrow(sx_issues(r)), 0L)
  # the opacity alone moves nothing
  r <- sx_recipe(
    spatial.images = list(list(
      section = "s1",
      label = "own",
      file = NULL,
      align = list(opacity = 0.4)
    ))
  )
  expect_identical(nrow(sx_issues(r)), 0L)
})

test_that("BI-P14: a range that needs a box the points do not make", {
  flat <- sx_manifest()
  flat$spatial$sections[[1L]]$bounds <- list(I(c(0, 100)), I(c(5, 5)))
  r <- sx_recipe(spatial.images = list(sx_image()))
  got <- sx_issues(r, sx_staged(manifest = flat))
  expect_identical(got$code, "BI-P14")
  expect_match(got$message, "spread in both directions")
  # pixels does not need the box
  r <- sx_recipe(spatial.images = list(sx_image(range = list(mode = "pixels"))))
  expect_false("BI-P14" %in% sx_issues(r, sx_staged(manifest = flat))$code)
})

test_that("BI-P14 is refused when the recipe is edited: a source picture takes only an alignment", {
  r <- sx_recipe()
  at <- c("datasets", "d01", "spatial", "images")
  own <- function(...) {
    list(list(section = "s1", label = "own", file = NULL, ...))
  }
  expect_error(
    eng_recipe_edit(r, at, own(range = list(mode = "fit"))),
    class = "eng_bad_recipe"
  )
  expect_error(
    eng_recipe_edit(r, at, own(region = "r1")),
    "only its alignment can be changed",
    class = "eng_bad_recipe"
  )
  expect_no_error(eng_recipe_edit(r, at, own(align = list(dx = 3))))
})

test_that("BI-P15 is refused when the recipe is edited: a section named twice", {
  r <- sx_recipe()
  expect_error(
    eng_recipe_edit(
      r,
      c("datasets", "d01", "spatial", "sections"),
      list("s1", "s2", "s1")
    ),
    "named twice",
    class = "eng_bad_recipe"
  )
  expect_no_error(eng_recipe_edit(
    r,
    c("datasets", "d01", "spatial", "sections"),
    list("s1", "s2")
  ))
})

test_that("BI-P15 in the problem list: sections, columns and ROI values that are not there", {
  # a section that is not in the file; a choice about one that is not kept
  r <- sx_recipe(
    spatial.sections = list("s1", "nope"),
    spatial.transform = list(s2 = list(rotation_degrees = 2))
  )
  got <- sx_issues(r)
  expect_setequal(got$code, "BI-P15")
  expect_identical(nrow(got), 2L)
  # the Sample and ROI columns: there, kept, of categories
  columns <- function(...) {
    sx_issues(sx_recipe(...))
  }
  expect_identical(nrow(columns(spatial.roi_column = "roi")), 0L)
  got <- columns(spatial.roi_column = "nope")
  expect_identical(got$code, "BI-P15")
  expect_match(got$message, "no such column")
  got <- columns(spatial.sample_column = "score")
  expect_match(got$message, "not made of categories")
  got <- sx_issues(sx_recipe(
    spatial.roi_column = "roi",
    meta.exclude = list("roi")
  ))
  expect_match(got$message, "left out")
  # a ROI value of a picture and of a setting is a value of the ROI column
  got <- sx_issues(sx_recipe(
    spatial.roi_column = "roi",
    spatial.images = list(sx_image(region = "r9")),
    spatial.roi = list(s1 = list(r2 = list(point_size = 3), r8 = list(point_size = 3)))
  ))
  expect_setequal(got$fact, c("roi:r9", "roi:r8"))
  expect_identical(sort(got$field), c("spatial.images", "spatial.roi"))
  ok <- sx_issues(sx_recipe(
    spatial.roi_column = "roi",
    spatial.images = list(sx_image(region = "r1")),
    spatial.roi = list(s1 = list(r2 = list(point_size = 3)))
  ))
  expect_false("BI-P15" %in% ok$code)
  # a ROI needs a ROI column: the data set has no column that could be one
  m <- sx_manifest()
  m$meta <- m$meta[-1L]
  got <- sx_issues(
    sx_recipe(spatial.images = list(sx_image(region = "r1"))),
    sx_staged(manifest = m)
  )
  expect_match(got$message, "needs a ROI column")
})

test_that("BI-P12: a label that is empty or used twice in a section", {
  got <- sx_issues(sx_recipe(
    spatial.images = list(sx_image(label = "he"), sx_image(label = "he"))
  ))
  expect_identical(got$code, "BI-P12")
  expect_identical(got$fact, "s1/he")
  # the same label in another section is fine
  two <- sx_recipe(
    spatial.images = list(sx_image(label = "he"), sx_image(section = "s2"))
  )
  expect_false("BI-P12" %in% sx_issues(two)$code)
})

test_that("BI-P02: a section that cannot be used is a problem when it is used", {
  bad <- list(list(
    section = "C",
    reason = "non_finite_coordinates",
    detail = "a coordinate is not a finite number"
  ))
  st <- sx_staged(invalid_sections = bad)
  # every section is used when none is chosen
  got <- sx_issues(sx_recipe(), st)
  expect_identical(got$code, "BI-P02")
  expect_identical(got$level, "blocking")
  expect_identical(got$fact, "section:C:non_finite_coordinates")
  expect_match(got$message, "a coordinate is not a finite number")
  expect_match(got$message, "leave it out")
  # a choice that leaves it out is the way out
  expect_identical(
    nrow(sx_issues(sx_recipe(spatial.sections = list("s1", "s2")), st)),
    0L
  )
  # a choice that has it is the problem, and not a section that is missing
  got <- sx_issues(sx_recipe(spatial.sections = list("s1", "C")), st)
  expect_identical(got$code, "BI-P02")
  # the other way out: no spatial content
  expect_identical(
    nrow(sx_issues(sx_recipe(content.exclude = list("spatial")), st)),
    0L
  )
  # a setting for the section that cannot be used is not "not a section"
  got <- sx_issues(
    sx_recipe(spatial.transform = list(C = list(rotation_degrees = 2))),
    st
  )
  expect_identical(got$code, "BI-P02")
})

test_that("a section of the source that cannot be used is left out of the staging, and says why", {
  written <- list()
  w <- list(add_section = function(name, ...) {
    written[[length(written) + 1L]] <<- name
  })
  cells <- c("c1", "c2", "c3", "c4")
  sect <- function(name, cells, xy = cbind(seq_along(cells), 1)) {
    list(name = name, cells = cells, xy = xy)
  }
  nan <- cbind(c(1, NaN, 3), 1)
  src <- list(
    spatial = function(split_by, reductions) {
      list(
        sect("good", c("c1", "c2")),
        sect("nan", c("c1", "c2", "c3"), nan),
        sect("same", c("c1", "c1")),
        sect("far", c("z1", "z2")),
        sect("none", character(), matrix(numeric(), 0, 2)),
        list(name = "flat", cells = c("c1", "c2"), xy = cbind(1, 1)[0, ])
      )
    }
  )
  notes <- character()
  flags <- list()
  eng_ingest_spatial(
    w,
    src,
    cells,
    note = function(x) notes <<- c(notes, x),
    flag = function(section, reason, detail) {
      flags[[section]] <<- reason
    }
  )
  expect_identical(unlist(written), "good")
  expect_identical(
    flags,
    list(
      nan = "non_finite_coordinates",
      same = "duplicate_barcodes",
      far = "no_canonical_barcode_overlap",
      none = "empty_section",
      flat = "missing_coordinates"
    )
  )
  expect_length(notes, 5L)
  expect_match(notes[[1L]], "section nan: a coordinate is not a finite number")
  # a point that is not a cell of the data set is still only left out
  src$spatial <- function(split_by, reductions) {
    list(sect("part", c("c1", "z9", "c2")))
  }
  notes <- character()
  written <- list()
  flags <- list()
  eng_ingest_spatial(
    w,
    src,
    cells,
    note = function(x) notes <<- c(notes, x),
    flag = function(section, reason, detail) {
      flags[[section]] <<- reason
    }
  )
  expect_identical(unlist(written), "part")
  expect_length(flags, 0L)
  expect_match(notes, "1 of 3 points are not cells")
})

test_that("the ingest step of a data set keeps the points and the sections it could not use", {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  file <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(test_path("fixtures", "anndata", "small_visium.h5ad"), file)
  recipe <- eng_recipe_single(list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  ))
  cache <- withr::local_tempdir()
  done <- eng_run(
    eng_plan(recipe),
    cache,
    targets = c("d01/probe", "d01/ingest")
  )
  staged <- eng_staged_from_cache(
    recipe$datasets[[1L]],
    done[["d01/ingest"]]$dir,
    done[["d01/probe"]]$dir
  )
  expect_identical(length(staged$invalid_sections), 0L)
  sections <- staged$manifest$spatial$sections
  expect_gt(length(sections), 1L)
  xy <- staged$points(sections[[1L]]$id)
  expect_identical(dim(xy), c(as.integer(sections[[1L]]$n), 2L))
  expect_equal(
    range(xy[, 1L]),
    as.numeric(unlist(sections[[1L]]$bounds[[1L]])),
    tolerance = 1e-6
  )
  # by name as well as by id; one that is not there gives nothing
  expect_identical(staged$points(sections[[1L]]$name), xy)
  expect_null(staged$points("nope"))
  # and the fact the problem list is made from is the same
  r <- eng_recipe_edit(
    recipe,
    c("datasets", "d01", "spatial", "images"),
    list(list(
      section = sections[[1L]]$name,
      label = "he",
      file = list(path = "C:/x/he.png", identity = sx_ident()),
      range = list(mode = "pixels")
    ))
  )
  staged$pictures <- list(list(
    section = sections[[1L]]$name,
    label = "he",
    width = 3,
    height = 3
  ))
  got <- eng_issues(r, list(d01 = c(staged, list(source = list(state = "ok")))))
  hit <- got[got$code == "BI-P11", , drop = FALSE]
  source_y <- if (sections[[1L]]$source_y_axis == "up") -xy[, 2L] else xy[, 2L]
  want <- sum(xy[, 1L] < 0 | xy[, 1L] > 3 | source_y < 0 | source_y > 3)
  expect_identical(nrow(hit), 1L)
  expect_identical(
    sub("@.*", "", hit$fact),
    sprintf("%s/he:%d/%d", sections[[1L]]$name, want, nrow(xy))
  )
})

test_that("BI-P13 is BI-X03: a picture that cannot be read is one problem, not two", {
  # the code stays in the list and is not produced
  expect_true("BI-P13" %in% names(ENG_ISSUE_LEVELS))
  r <- sx_recipe(spatial.images = list(sx_image(range = list(mode = "pixels"))))
  bad <- sx_staged(
    pictures = list(list(
      section = "s1",
      label = "he",
      width = NULL,
      height = NULL,
      error = "he.png is cut short"
    ))
  )
  expect_false("BI-P13" %in% eng_issues(r, bad)$code)
})

test_that("a regional picture checks only the cells of that ROI", {
  r <- sx_recipe(
    spatial.roi_column = "roi",
    spatial.images = list(sx_image(region = "r1", align = list(dx = 25)))
  )
  right <- function(section, column, value) which(sx_points(NULL)[, 1] >= 30)
  expect_equal(nrow(sx_issues(r, sx_staged(roi = right))), 0L)
  flat <- function(section, column, value) 1:3
  expect_identical(sx_issues(r, sx_staged(roi = flat))$code, "BI-P15")
})

test_that("a y-up section tests coverage in the same frame as assembly", {
  m <- sx_manifest()
  m$spatial$sections[[1]]$source_y_axis <- "up"
  m$spatial$sections[[1]]$bounds[[2]] <- c(-60, 0)
  points <- function(section) {
    xy <- sx_points(section)
    xy[, 2] <- -xy[, 2]
    xy
  }
  r <- sx_recipe(spatial.images = list(sx_image(range = list(mode = "pixels"))))
  expect_equal(nrow(sx_issues(r, sx_staged(manifest = m, points = points))), 0L)
})

test_that("BI-P11 uses the microscopy preview matrix once, at native size", {
  r <- sx_recipe(spatial.images = list(sx_image()))
  stage <- function(x) sx_staged(pictures = list(list(
    section = "s1", label = "he", width = 10000, height = 6000,
    microscopy = list(affine = I(c(.01, 0, 0, .01, x, 0)))
  )))
  expect_equal(nrow(sx_issues(r, stage(0))), 0L)
  shifted <- sx_issues(r, stage(25))
  expect_identical(shifted$code, "BI-P11")
  expect_true(startsWith(shifted$fact, "s1/he:21/77@"))
})
