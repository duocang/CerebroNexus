tiny_root <- function() {
  normalizePath(
    testthat::test_path("..", "protocol-samples"),
    winslash = "/",
    mustWork = TRUE
  )
}
source(file.path(tiny_root(), "make-tiny.R"))

tiny_committed <- function() file.path(tiny_root(), "tiny.cnx")

tiny_build <- function(envir = parent.frame()) {
  dir <- tempfile("cnx-tiny-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "tiny.cnx")
  cnx_make_tiny(path, file.path(tiny_root(), "src"))
  path
}

# relative path -> MD5 of every file of a data set
tiny_files <- function(path) {
  rel <- list.files(path, recursive = TRUE, all.files = TRUE)
  structure(unname(tools::md5sum(file.path(path, rel))), names = rel)
}

test_that("the committed sample is a valid data set at the full level", {
  v <- validateCerebro(tiny_committed(), "full")
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
  d <- cnx_open_dataset(tiny_committed())
  expect_identical(d$n_cells, 300L)
  expect_match(d$fingerprint, "^cnx1-[0-9a-f]{32}$")
})

test_that("the sample holds every kind of content the format has", {
  m <- cnx_read_json(file.path(tiny_committed(), "manifest.json"))
  schema <- cnx_manifest_schema()
  col <- function(name) {
    m$meta[[which(vapply(m$meta, function(e) e$name, "") == name)]]
  }

  # metadata: both kinds, every code type, an unused level, missing values
  expect_identical(
    sort(unique(vapply(m$meta, function(e) e$kind, ""))),
    c("categorical", "numeric")
  )
  expect_identical(col("cluster")$dtype, "u8")
  expect_identical(col("barcode_label")$dtype, "u16")
  expect_false(is.null(col("barcode_label")[["levels_res"]]))
  expect_identical(col("batch")$counts[[3]], 0L)
  expect_false(is.null(col("stage")$na_level))
  expect_false(is.null(col("cell_type")$colors))
  expect_identical(col("percent_mt")$dtype, "f32")
  expect_identical(col("nGene")$dtype, "i32")
  expect_identical(m$groups$cell_cycle, "phase")
  expect_identical(m$groups$main_group, "cluster")

  # projections in two and three dimensions, one with missing points
  expect_setequal(vapply(m$projections, function(p) p$dims, 0L), 2:3)
  expect_identical(length(m$projections), 3L)

  # two feature spaces, several chunks, a gene nowhere, group statistics
  expect_identical(length(m$expression), 2L)
  expect_gt(m$expression[[1]]$n_chunks, 1L)
  expect_identical(length(m$expression[[1]]$groupstats), 4L)
  d <- cnx_open_dataset(tiny_committed())
  expect_equal(d$gene_stats("RNA")$nnz[120], 0)
  expect_identical(length(m$gene_lists), 5L)

  # spatial: a picture with three levels and two pictures, outlines,
  # molecules, presets, a second section on the other feature space
  a <- m$spatial$sections[[1]]
  expect_identical(length(a$images), 2L)
  expect_gte(length(a$images[[1]]$levels), 3L)
  expect_false(is.null(a$images[[1]]$roi))
  expect_false(identical(unlist(a$images[[2]]$affine), c(1, 0, 0, 1, 0, 0)))
  expect_false(is.null(a$boundaries))
  expect_false(is.null(a$molecules))
  expect_false(is.null(a$presets))
  expect_false(identical(a$expr_id, m$spatial$sections[[2]]$expr_id))
  expect_identical(m$spatial$sample_column, "sample")
  expect_identical(m$spatial$roi_column, "roi")

  # trajectories: edges, a numeric state, a method the pages do not know
  tj <- m$trajectories
  expect_identical(length(tj), 3L)
  expect_false(is.null(tj[[1]]$edges))
  expect_true(is.null(tj[[2]]$edges))
  expect_false(tj[[3]]$method %in% CNX_TRAJECTORY_METHODS)

  # immune: both receptor kinds; HLA: both chains and a typing table
  expect_identical(
    vapply(m$immune$receptors, function(r) r$receptor, ""),
    c("TCR", "BCR")
  )
  expect_identical(
    vapply(m$hla$chains, function(ch) ch$chain, ""),
    c("TRA", "TRB")
  )
  expect_true(m$hla$typing)

  # Trekker with everything
  t <- m$trekker
  expect_false(is.null(t$conf))
  expect_false(is.null(t$image))
  expect_false(is.null(t$preset))
  expect_identical(length(t$evidence), 3L)
  expect_identical(length(t$examples), 2L)
  expect_false(is.null(t$fields[[1]]$by_type))
  expect_identical(
    sort(unique(vapply(t$evidence, function(e) e$res$dtype, ""))),
    c("jpeg", "png")
  )

  # tables: every kind but the two that need other packages' objects
  kinds <- vapply(m$tables, function(e) e$kind, "")
  expect_setequal(
    unique(kinds),
    setdiff(names(CNX_TABLE_KINDS), c("tree", "extra_plot"))
  )
  expect_true(
    "no_pathways_found" %in% vapply(m$tables, function(e) e$status, "")
  )

  # the author's defaults, and every page there is
  expect_false(is.null(m$defaults$display))
  expect_false(is.null(m$defaults$immune_tabs))
  all_pages <- unlist(schema$properties$pages$items$enum)
  expect_setequal(unlist(m$pages), all_pages)
})

test_that("building the sample twice gives the same bytes", {
  a <- tiny_files(tiny_build())
  b <- tiny_files(tiny_build())
  expect_identical(a[names(a) != "build.json"], b[names(b) != "build.json"])
  expect_true("build.json" %in% names(a))
})

test_that("the committed copy is what the writer makes", {
  fresh <- tiny_build()
  want <- tiny_files(tiny_committed())
  got <- tiny_files(fresh)
  expect_identical(sort(names(got)), sort(names(want)))
  is_table <- grepl("^tables/", names(want))
  skip_names <- c("build.json", "manifest.json")

  # every resource that is not a table is the same byte for byte
  keep <- !is_table & !names(want) %in% skip_names
  expect_identical(got[names(want)[keep]], want[keep])

  # tables hold R's serialisation, whose bytes depend on the R and qs2
  # versions: the contents must be the same, and so must the manifest
  # apart from the sizes and hashes of the table files
  for (f in names(want)[is_table]) {
    expect_identical(
      qs2::qs_read(file.path(fresh, f)),
      qs2::qs_read(file.path(tiny_committed(), f)),
      info = f
    )
  }
  strip <- function(path) {
    m <- cnx_read_json(file.path(path, "manifest.json"))
    for (i in seq_along(m$tables)) {
      m$tables[[i]]$res$bytes <- NULL
      m$tables[[i]]$res$hash <- NULL
    }
    m
  }
  expect_identical(strip(fresh), strip(tiny_committed()))
  if (identical(got[is_table], want[is_table])) {
    # the same R and qs2 as the sample was made with: nothing at all differs
    expect_identical(got[["manifest.json"]], want[["manifest.json"]])
  }
})

test_that("expected.json holds what R reads out of the committed sample", {
  source(file.path(tiny_root(), "make-expected.R"), local = TRUE)
  again <- withr::local_tempfile(fileext = ".json")
  jsonlite::write_json(
    cnx_make_expected(tiny_committed()),
    again,
    auto_unbox = TRUE,
    digits = NA,
    na = "null"
  )
  expect_identical(
    unname(tools::md5sum(again)),
    unname(tools::md5sum(file.path(tiny_root(), "expected.json")))
  )
})
