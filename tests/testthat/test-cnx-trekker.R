tw <- function(n = 40, envir = parent.frame()) {
  dir <- tempfile("cnx-trk-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(
    w = cnxWriter(path, sprintf("c%d", seq_len(n))),
    path = path,
    dir = dir
  )
}

manifest_of <- function(x) cnx_read_json(file.path(x$path, "manifest.json"))

png_bytes <- function(w = 8, h = 6, shade = 0.5) {
  png::writePNG(array(shade, c(h, w, 3)))
}
jpeg_bytes <- function(w = 8, h = 6) {
  f <- tempfile(fileext = ".jpg")
  jpeg::writeJPEG(array(0.4, c(h, w, 3)), f)
  on.exit(unlink(f))
  readBin(f, "raw", n = file.size(f))
}
data_uri <- function(bytes, type = "image/jpeg") {
  paste0("data:", type, ";base64,", jsonlite::base64_enc(bytes))
}

N <- 30
bc <- sprintf("c%d", seq_len(N))
set.seed(11)
xy <- cbind(runif(N, 0, 9000), -runif(N, 0, 9000))
um <- cbind(rnorm(N), rnorm(N))
cl <- as.character(rep(0:4, length.out = N))
ty <- c("ExN", "InN", "Oligo", "Astro", "DG")[as.integer(cl) + 1]

test_that("the nuclei come back with both positions and their labels", {
  x <- tw()
  x$w$add_trekker(bc, xy, um, cl, ty)
  x$w$finalize()
  m <- manifest_of(x)
  expect_true("trekker" %in% unlist(m$pages))
  t <- m$trekker
  expect_equal(t$n, N)
  rows <- cnx_read_array(file.path(x$path, t$rows$path), "u32", N)
  expect_equal(rows, 0:(N - 1))
  got <- matrix(
    cnx_read_array(file.path(x$path, t$xy$path), "f32", 2 * N),
    ncol = 2,
    byrow = TRUE
  )
  expect_equal(got, xy, tolerance = 1e-6)
  got <- matrix(
    cnx_read_array(file.path(x$path, t$umap$path), "f32", 2 * N),
    ncol = 2,
    byrow = TRUE
  )
  expect_equal(got, um, tolerance = 1e-6)
  expect_identical(unlist(t[["type"]][["levels"]]), sort(unique(ty)))
  expect_identical(unlist(t[["cluster"]][["levels"]]), as.character(0:4))
  codes <- cnx_read_array(file.path(x$path, t[["type"]]$res$path), "u8", N)
  expect_identical(
    unlist(t[["type"]][["levels"]])[codes + 1L],
    ty
  )
  expect_null(t$image)
  expect_null(t$conf)
  expect_identical(length(t$fields), 0L)
})

test_that("the columns are in the order of the nuclei the data set keeps", {
  x <- tw()
  x$w$add_trekker(
    c("c9", "zz", "c2"),
    cbind(c(1, 2, 3), c(4, 5, 6)),
    cbind(c(7, 8, 9), c(1, 1, 1)),
    c("a", "b", "c"),
    c("A", "B", "C"),
    fields = list(f = c(10, 20, 30))
  )
  x$w$finalize()
  m <- manifest_of(x)
  expect_identical(m$trekker$n, 2L)
  rows <- cnx_read_array(file.path(x$path, m$trekker$rows$path), "u32", 2)
  expect_equal(rows, c(8, 1))
  xy2 <- cnx_read_array(file.path(x$path, m$trekker$xy$path), "f32", 4)
  expect_equal(xy2, c(1, 4, 3, 6))
  f <- cnx_read_array(
    file.path(x$path, m$trekker$fields[[1]]$res$path),
    "f32",
    2
  )
  expect_equal(f, c(10, 30))
  expect_identical(
    cnx_read_json(file.path(
      x$path,
      "build.json"
    ))$trekker_nuclei_not_in_dataset,
    1L
  )
})

test_that("a field keeps its label, description, range and per-type summary", {
  x <- tw()
  x$w$add_trekker(
    bc,
    xy,
    um,
    cl,
    ty,
    fields = list(
      purity = list(
        values = seq(0, 1, length.out = N),
        label = "Spatial purity",
        desc = "share of neighbours of the same type",
        by_type = data.frame(
          type = c("ExN", "InN"),
          n = c(5L, 7L),
          median = c(0.5, 0.25),
          dispersed = c(0.1, 0.4)
        )
      ),
      conf = list(values = c(rep(0.2, N - 1), NA), min = 0, max = 1)
    )
  )
  x$w$finalize()
  fl <- manifest_of(x)$trekker$fields
  expect_identical(vapply(fl, function(f) f$id, ""), c("000", "001"))
  expect_identical(fl[[1]]$label, "Spatial purity")
  expect_identical(fl[[1]]$desc, "share of neighbours of the same type")
  expect_equal(fl[[1]]$min, 0)
  expect_equal(fl[[1]]$max, 1)
  expect_identical(
    nrow(as.data.frame(do.call(rbind, lapply(fl[[1]]$by_type, as.data.frame)))),
    2L
  )
  expect_identical(fl[[2]]$label, "conf")
  expect_null(fl[[2]]$desc)
  v <- cnx_read_array(file.path(x$path, fl[[2]]$res$path), "f32", N)
  expect_true(is.na(v[N]))
  expect_equal(v[1], 0.2, tolerance = 1e-6)
})

test_that("positioning numbers are kept as whole numbers or as fractions", {
  x <- tw()
  x$w$add_trekker(
    bc,
    xy,
    um,
    cl,
    ty,
    conf = list(
      prop_top = runif(N),
      sb_total = as.integer(seq_len(N) * 10L)
    )
  )
  x$w$finalize()
  conf <- manifest_of(x)$trekker$conf
  expect_identical(
    vapply(conf$parts, function(p) p$dtype, ""),
    c("f32", "i32")
  )
  got <- cnx_read_packed(file.path(x$path, conf$path), conf$parts)
  expect_equal(got$sb_total, as.integer(seq_len(N) * 10L))
  expect_equal(length(got$prop_top), N)
})

test_that("QC, run information, Moran's I and provenance go to info.json as given", {
  x <- tw()
  x$w$add_trekker(
    bc,
    xy,
    um,
    cl,
    ty,
    qc = list(total_nuclei = 11886, pct_conf = 62.4, assay = "TrekkerU_C"),
    meta = list(unit = "um", n_cells_full = 7420L),
    moran = data.frame(gene = c("Dgkb", "Plp1"), I = c(0.26, 0.2)),
    provenance = list(
      list(label = "Pipeline version", value = "1.2"),
      list(label = "Tile ID", value = "U0016_004")
    )
  )
  x$w$finalize()
  info <- cnx_read_json(file.path(x$path, "trekker", "info.json"))
  expect_identical(info$qc$assay, "TrekkerU_C")
  expect_equal(info$qc$pct_conf, 62.4)
  expect_identical(info$meta$unit, "um")
  expect_identical(
    vapply(info$moran, function(r) r$gene, ""),
    c("Dgkb", "Plp1")
  )
  expect_equal(info$moran[[1]]$I, 0.26)
  expect_identical(info$provenance[[2]]$value, "U0016_004")
})

test_that("the tissue picture has levels, an affine and a preset", {
  x <- tw()
  img <- file.path(x$dir, "he.png")
  writeBin(png_bytes(2000, 1500), img)
  x$w$add_trekker(
    bc,
    xy,
    um,
    cl,
    ty,
    image = list(
      file = img,
      label = "H&E",
      affine = c(4, 0, 0, -4, 0, 0)
    ),
    preset = list(rotation_degrees = 90, flip_x = TRUE)
  )
  x$w$finalize()
  t <- manifest_of(x)$trekker
  expect_identical(t$image$label, "H&E")
  expect_equal(unlist(t$image$affine), c(4, 0, 0, -4, 0, 0))
  expect_identical(t$image$levels[[1]]$res$path, "trekker/img/000/l0.png")
  expect_true(length(t$image$levels) >= 2L)
  expect_true(file.exists(file.path(x$path, "trekker/img/000/l0.png")))
  expect_equal(t$preset$rotation_degrees, 90)
  expect_true(t$preset$flip_x)
})

test_that("evidence and example pictures are files, found by barcode", {
  x <- tw()
  x$w$add_trekker(
    bc,
    xy,
    um,
    cl,
    ty,
    evidence = list(
      list(barcode = "c5", image = data_uri(jpeg_bytes())),
      list(barcode = "nobody", image = data_uri(jpeg_bytes())),
      list(barcode = "c2", image = png_bytes())
    ),
    examples = list(
      list(class = 0L, n = 50L, image = data_uri(jpeg_bytes())),
      list(class = 1L, n = 20L, image = png_bytes())
    )
  )
  x$w$finalize()
  t <- manifest_of(x)$trekker
  expect_identical(length(t$evidence), 2L)
  expect_identical(t$evidence[[1]]$cell, 4L)
  expect_identical(t$evidence[[2]]$cell, 1L)
  expect_identical(t$evidence[[1]]$res$path, "trekker/evidence/000.jpg")
  expect_identical(t$evidence[[2]]$res$path, "trekker/evidence/001.png")
  expect_identical(t$evidence[[2]]$res$dtype, "png")
  expect_identical(vapply(t$examples, function(e) e$n, 0L), c(50L, 20L))
  # the class of an example is a label, whatever it was given as
  expect_identical(vapply(t$examples, function(e) e$class, ""), c("0", "1"))
  expect_true(file.exists(file.path(x$path, t$examples[[1]]$res$path)))
  expect_identical(
    cnx_read_json(file.path(
      x$path,
      "build.json"
    ))$trekker_evidence_not_in_dataset,
    1L
  )
})

test_that("a package of the whole thing is checked", {
  x <- tw()
  x$w$add_trekker(bc, xy, um, cl, ty, fields = list(a = seq_len(N)))
  x$w$finalize()
  expect_identical(cnx_check_files(x$path, manifest_of(x)), character())
})

test_that("bad input is refused", {
  b <- function(...) {
    x <- tw()
    expect_error(x$w$add_trekker(...), class = "cnx_bad_trekker")
  }
  b(c("c1", "c1"), xy[1:2, ], um[1:2, ], c("a", "b"), c("A", "B"))
  b(bc, xy[-1, ], um, cl, ty)
  b(bc, xy, um, cl, ty, examples = list(list(class = c("a", "b"), image = "x")))
  b(
    bc,
    xy,
    um,
    cl,
    ty,
    fields = list(f = list(values = seq_len(N), by_type = 1))
  )
  b(bc, cbind(xy[, 1], NA), um, cl, ty)
  b(bc, xy, um[, 1, drop = FALSE], cl, ty)
  b(bc, xy, um, cl[-1], ty)
  b(bc, xy, um, cl, c(ty[-1], NA))
  b(c("x1", "x2"), xy[1:2, ], um[1:2, ], c("a", "b"), c("A", "B"))
  b(bc, xy, um, cl, ty, fields = list(1:3))
  b(bc, xy, um, cl, ty, fields = list(a = 1:3))
  b(bc, xy, um, cl, ty, conf = list(a = 1:3))
  b(bc, xy, um, cl, ty, preset = list(flip_x = TRUE))
  b(
    bc,
    xy,
    um,
    cl,
    ty,
    evidence = list(list(barcode = "c1", image = as.raw(1:5)))
  )
  b(
    bc,
    xy,
    um,
    cl,
    ty,
    examples = list(list(class = 0L, n = 1L, image = "no-such-file.png"))
  )
  x <- tw()
  x$w$add_trekker(bc, xy, um, cl, ty)
  expect_error(x$w$add_trekker(bc, xy, um, cl, ty), class = "cnx_bad_trekker")
})
