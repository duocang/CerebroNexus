anndata <- function(name) {
  testthat::test_path("fixtures", "anndata", name)
}

# Ingest a source, assemble the fragment alone into a data set and open it:
# what the staging data set shows.
ingested <- function(file, env = parent.frame()) {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  src <- eng_source(file)
  frag <- withr::local_tempdir(.local_envir = env)
  out <- eng_ingest(src, file.path(frag, "fragment"))
  path <- file.path(frag, "staging.cnx")
  cnxAssemble(path, list(out$path), dataset = list(name = "staging"))
  list(
    src = src,
    notes = out$notes,
    path = path,
    ds = cnx_open_dataset(path),
    manifest = cnx_read_json(file.path(path, "manifest.json"))
  )
}

test_that("every metadata column of the source is written, with its values", {
  x <- ingested(anndata("small_spatial.h5ad"))
  meta <- x$src$meta()
  expect_setequal(x$ds$meta_names(), names(meta))
  expect_identical(x$ds$cell_names(), x$src$cell_names())
  for (name in names(meta)) {
    got <- x$ds$meta(name)
    if (is.numeric(meta[[name]])) {
      expect_equal(
        as.numeric(got),
        as.numeric(meta[[name]]),
        tolerance = 1e-6,
        info = name
      )
    } else {
      # a missing value is the level "N/A" (spec 4.2)
      want <- as.character(meta[[name]])
      want[is.na(want)] <- "N/A"
      expect_identical(as.character(got), want, info = name)
    }
  }
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("projections of two or three dimensions are written, others are noted", {
  x <- ingested(anndata("small_spatial.h5ad"))
  embeddings <- x$src$embeddings()
  expect_true("UMAP" %in% x$ds$projection_names())
  expect_equal(
    unname(x$ds$projection("UMAP")),
    unname(embeddings$UMAP[, 1:2]),
    tolerance = 1e-6
  )
  expect_false("PCA" %in% x$ds$projection_names())
  expect_true(any(grepl("PCA has 5 dimensions", x$notes)))
})

test_that("the embedding a section came from is the section's, not a projection", {
  x <- ingested(anndata("small_sd_visium.zarr"))
  expect_setequal(x$ds$section_names(), c("sec1", "sec2"))
  expect_false("spatial" %in% x$ds$projection_names())
  expect_true("UMAP" %in% x$ds$projection_names())
  for (name in x$ds$section_names()) {
    s <- x$ds$section(name)
    expect_gt(length(s$images %||% x$manifest$spatial$sections[[1]]$images), 0L)
  }
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("a source with sections written as spots keeps their pictures", {
  x <- ingested(anndata("small_visium.h5ad"))
  sections <- x$manifest$spatial$sections
  expect_length(sections, 2L)
  expect_true(all(vapply(sections, function(s) length(s$images), 1L) == 1L))
  expect_equal(
    sum(vapply(sections, function(s) s$n, 1)),
    length(x$src$cell_names())
  )
})

test_that("trajectories, immune repertoire and marker tables are written", {
  tr <- ingested(anndata("small_trajectory.h5ad"))
  trajectories <- tr$manifest$trajectories
  expect_gt(length(trajectories), 0L)
  want <- unlist(lapply(names(tr$src$trajectories()), function(m) {
    paste0(m, "/", names(tr$src$trajectories()[[m]]))
  }))
  got <- vapply(trajectories, function(t) paste0(t$method, "/", t$name), "")
  expect_setequal(got, want)
  expect_true("trajectory" %in% unlist(tr$manifest$pages))

  ir <- ingested(anndata("small_airr.h5ad"))
  expect_false(is.null(ir$manifest$immune))
  expect_true("immune" %in% unlist(ir$manifest$pages))

  mk <- ingested(anndata("small_csr.h5ad"))
  kinds <- vapply(mk$manifest$tables, function(t) t$kind, "")
  expect_true("marker_genes" %in% kinds)
})

test_that("a source with nothing special gives a plain staging data set", {
  x <- ingested(anndata("small_csr.h5ad"))
  expect_null(x$manifest$immune)
  expect_length(x$manifest$trajectories, 0L)
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("a fragment holds no expression", {
  x <- ingested(anndata("small_csr.h5ad"))
  expect_length(x$manifest$expression, 0L)
})

test_that("the probe and ingest steps run from a recipe and are cached", {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  file <- anndata("small_trajectory.h5ad")
  source <- list(
    kind = "file",
    path = normalizePath(file, winslash = "/"),
    format = "h5ad",
    identity = eng_identity(file)
  )
  recipe <- eng_recipe_single(source)
  cache <- withr::local_tempdir()
  plan <- eng_plan(recipe)
  ids <- c("d01/probe", "d01/ingest")
  first <- eng_run(plan, cache, targets = ids)
  expect_false(any(vapply(first, function(r) r$reused, NA)))
  probe <- cnx_read_json(file.path(first[["d01/probe"]]$dir, "probe.json"))
  expect_identical(probe$format, "h5ad")
  expect_identical(probe$n_cells, 120L)
  expect_true(file.exists(file.path(
    first[["d01/ingest"]]$dir,
    "fragment",
    "fragment.json"
  )))
  expect_true(file.exists(file.path(first[["d01/ingest"]]$dir, "ingest.json")))

  second <- eng_run(plan, cache, targets = ids)
  expect_true(all(vapply(second, function(r) r$reused, NA)))
})

test_that("a source that changed since it was added is not read", {
  f <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(anndata("small_csr.h5ad"), f)
  source <- list(
    kind = "file",
    path = f,
    format = "h5ad",
    identity = eng_identity(f)
  )
  Sys.setFileTime(f, Sys.time() + 600)
  err <- expect_error(eng_source_open(source), class = "eng_source_changed")
  expect_identical(err$changed, "mtime")
})

# The staging data set of a sample data set against the numeric reference of
# the old implementation: the same columns, projections and sections.
expect_staging_matches <- function(
  file,
  name,
  rename = character(),
  skip_meta = character()
) {
  ref <- ref_read(name)
  src <- eng_source(file)
  frag <- withr::local_tempdir(.local_envir = parent.frame())
  out <- eng_ingest(src, file.path(frag, "fragment"))
  path <- file.path(frag, "staging.cnx")
  cnxAssemble(path, list(out$path), dataset = list(name = name))
  expect_true(validateCerebro(path, "full")$ok)
  ds <- cnx_open_dataset(path)
  manifest <- cnx_read_json(file.path(path, "manifest.json"))

  expect_identical(length(ds$cell_names()), as.integer(ref$n_cells))
  meta <- ds$meta_table(setdiff(ds$meta_names(), skip_meta))
  expect_gte(ref_expect_meta(meta, ref, rename = rename, tolerance = 1e-5), 3L)

  for (p in intersect(names(ref$projections), ds$projection_names())) {
    ref_expect_projection(
      ds$projection(p),
      ref$projections[[p]],
      tolerance = 1e-4
    )
  }
  want <- ref$tables$spatial
  expect_identical(
    vapply(manifest$spatial$sections, function(s) s$name, ""),
    names(want)
  )
  for (s in manifest$spatial$sections) {
    one <- want[[s$name]]
    expect_equal(s$n, one$coordinates$columns$x$n)
    expect_length(s$images, one$n_images)
    got <- ref_num_sig(ds$section(s$name)$xy[, 1L])
    for (key in c("n", "min", "max", "sum", "abs_sum", "wsum")) {
      expect_equal(
        got[[key]],
        one$coordinates$columns$x[[key]],
        tolerance = 1e-5,
        info = paste(s$name, key)
      )
    }
  }
}

test_that("the staging data set of a Seurat object agrees with its numeric reference", {
  skip_if_not_installed("Seurat")
  file <- ref_sample_file("visium-prostate/builder/prostate_seurat.rds")
  expect_staging_matches(
    file,
    "visium-prostate",
    rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene")
  )
})

test_that("the staging data set of a SpatialData store agrees with its numeric reference", {
  skip_if_not_installed("arrow")
  skip_if_not_installed("rhdf5")
  file <- ref_sample_file(
    "visium-mouse_brain/builder/mouse_brain_spatialdata.zip"
  )
  ref <- ref_read("visium-mouse_brain")
  src <- eng_source(file)
  frag <- withr::local_tempdir()
  out <- eng_ingest(src, file.path(frag, "fragment"))
  path <- file.path(frag, "staging.cnx")
  cnxAssemble(path, list(out$path), dataset = list(name = "mb"))
  expect_true(validateCerebro(path, "full")$ok)
  manifest <- cnx_read_json(file.path(path, "manifest.json"))
  expect_identical(
    length(manifest$spatial$sections),
    length(ref$tables$spatial)
  )
  expect_equal(
    sum(vapply(manifest$spatial$sections, function(s) s$n, 1)),
    ref$n_cells
  )
  expect_true(all(
    vapply(manifest$spatial$sections, function(s) length(s$images), 1L) == 1L
  ))
})

# A source that holds only what a test puts in it.
fake_source <- function(cells, misc = list(), meta = NULL) {
  src <- new.env()
  src$cell_names <- function() cells
  src$meta <- function() meta %||% data.frame(row.names = seq_along(cells))
  src$embeddings <- function() list()
  src$spatial <- function(split_by = NULL, reductions = NULL) list()
  src$group_colors <- function() NULL
  src$tables <- function() list()
  src$trajectories <- function() misc$trajectories
  src$immune <- function() {
    list(unified = misc$immune_repertoire, tcr = NULL, bcr = NULL)
  }
  src$hla <- function() {
    list(typing = misc$hla_typing, source_type = misc$hla_source_type)
  }
  src$trekker <- function() misc$trekker
  src$extra <- function() misc$extra_material
  src
}

ingest_fake <- function(src, env = parent.frame(), hla = NULL) {
  dir <- withr::local_tempdir(.local_envir = env)
  out <- eng_ingest(src, file.path(dir, "fragment"), hla = hla)
  path <- file.path(dir, "staging.cnx")
  cnxAssemble(path, list(out$path), dataset = list(name = "fake"))
  list(
    notes = out$notes,
    path = path,
    manifest = cnx_read_json(file.path(path, "manifest.json"))
  )
}

test_that("an HLA typing with a T-cell repertoire gives the motif network", {
  skip_if_not_installed("igraph")
  skip_if_not_installed("stringdist")
  cells <- sprintf("c%d", 1:7)
  trb <- c(
    "CASSLGQAYEQYF",
    "CASSLGQAYEQYY",
    "CASSLGQGYEQYF",
    "CASSLGQAYEQYF",
    "CASRDRGNTEAFF",
    "CASRDRGNTEAFY",
    "CASSWWWWWWQYF"
  )
  repertoire <- list(
    s1 = data.frame(
      barcode = cells,
      CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
      CTnt = NA_character_,
      CTaa = paste("CAVXXXX", trb, sep = "_"),
      CTstrict = NA_character_,
      stringsAsFactors = FALSE
    )
  )
  x <- ingest_fake(fake_source(
    cells,
    list(
      immune_repertoire = repertoire,
      hla_typing = list(s1 = c("HLA-A*02:01", "HLA-B*07:02"))
    )
  ))
  expect_true(all(c("immune", "hla") %in% unlist(x$manifest$pages)))
  expect_true(x$manifest$hla$typing)
  expect_identical(x$notes, character())
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("what the recipe declares of the receptors is written with the network (FP-05)", {
  skip_if_not_installed("igraph")
  skip_if_not_installed("stringdist")
  cells <- sprintf("c%d", 1:7)
  trb <- c(
    "CASSLGQAYEQYF",
    "CASSLGQAYEQYY",
    "CASSLGQGYEQYF",
    "CASSLGQAYEQYF",
    "CASRDRGNTEAFF",
    "CASRDRGNTEAFY",
    "CASSWWWWWWQYF"
  )
  repertoire <- list(
    s1 = data.frame(
      barcode = cells,
      CTgene = "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
      CTnt = NA_character_,
      CTaa = paste("CAVXXXX", trb, sep = "_"),
      CTstrict = NA_character_,
      stringsAsFactors = FALSE
    )
  )
  misc <- list(
    immune_repertoire = repertoire,
    hla_typing = list(s1 = c("HLA-A*02:01", "HLA-B*07:02"))
  )
  meta <- data.frame(
    cell_type = rep(c("CD8 T", "CD4 T"), length.out = 7),
    stringsAsFactors = FALSE
  )
  x <- ingest_fake(
    fake_source(cells, misc, meta),
    hla = list(
      receptor_key = "v_gene+cdr3",
      tcr_selection = "antigen-selected",
      lineage_column = "cell_type"
    )
  )
  expect_identical(x$manifest$hla$receptor_key, "v_gene+cdr3")
  expect_identical(x$manifest$hla$tcr_selection, "antigen-selected")
  expect_identical(x$manifest$hla$lineage_column, "cell_type")
  expect_true(x$manifest$hla$lineage_declared)
  expect_true(validateCerebro(x$path, "full")$ok)
  # nothing declared: the writer's defaults, as before
  y <- ingest_fake(fake_source(cells, misc, meta))
  expect_identical(y$manifest$hla$receptor_key, "cdr3")
  expect_null(y$manifest$hla$tcr_selection)
})

test_that("an HLA typing without T-cell chains is kept as a table and said so", {
  cells <- sprintf("c%d", 1:4)
  x <- ingest_fake(fake_source(
    cells,
    list(hla_typing = list(s1 = c("HLA-A*02:01", "HLA-B*07:02")))
  ))
  kinds <- vapply(x$manifest$tables, function(t) t$kind, "")
  expect_true("hla_typing" %in% kinds)
  expect_null(x$manifest$hla$chains)
})

test_that("a Trekker slot is written with real field values", {
  skip_if_not_installed("png")
  n <- 30L
  barcodes <- sprintf("nuc%02d", seq_len(n))
  png_bytes <- png::writePNG(array(0.5, c(8, 8, 3)))
  type_names <- c("ExN", "InN", "Oligo")
  tk <- list(
    barcodes = barcodes,
    x = seq_len(n) * 10,
    y = rev(seq_len(n)) * 10,
    ux = seq_len(n) / 10,
    uy = sin(seq_len(n)),
    clusters = seq_len(n) %% 3L,
    celltype = type_names,
    fields = list(
      purity = list(
        v = as.integer(seq(0, 255, length.out = n)),
        min = 0,
        max = 2,
        label = "Purity",
        desc = "share of reads",
        by_type = lapply(type_names, function(type) {
          list(type = type, n = 10L, median = 0.5, dispersed = 0.1)
        })
      )
    ),
    qc = list(total_nuclei = n),
    moran = list(list(gene = "a", I = 0.4), list(gene = "b", I = 0.2)),
    evidence = list(list(bc = barcodes[[2]], img = png_bytes)),
    qc_examples = list(list(class = "good", n = 3L, img = png_bytes))
  )
  x <- ingest_fake(fake_source(barcodes, list(trekker = tk)))
  expect_identical(x$notes, character())
  t <- x$manifest$trekker
  expect_equal(t$n, n)
  expect_length(t$fields, 1L)
  expect_equal(t$fields[[1]]$max, 2)
  expect_length(t$evidence, 1L)
  expect_length(t$examples, 1L)
  expect_true("trekker" %in% unlist(x$manifest$pages))
  expect_true(validateCerebro(x$path, "full")$ok)
})

test_that("extra tables are written and what cannot be written is noted", {
  cells <- sprintf("c%d", 1:5)
  x <- ingest_fake(fake_source(
    cells,
    list(
      extra_material = list(
        tables = list(counts = data.frame(a = 1:3, b = letters[1:3])),
        plots = list(bad = function() 1)
      )
    )
  ))
  kinds <- vapply(x$manifest$tables, function(t) t$kind, "")
  expect_identical(kinds, "extra_table")
  expect_length(x$notes, 1L)
  expect_match(x$notes, "extra plots bad")
})

test_that("a trajectory whose cells are not in the data set is left out with a note", {
  cells <- sprintf("c%d", 1:4)
  bad <- list(
    meta = data.frame(
      DR_1 = c(0, 1),
      DR_2 = c(0, 1),
      pseudotime = c(0, 1),
      state = c("a", "b"),
      row.names = c("zz1", "zz2")
    ),
    edges = NULL
  )
  x <- ingest_fake(fake_source(
    cells,
    list(trajectories = list(pseudotime = list(t1 = bad)))
  ))
  expect_length(x$manifest$trajectories, 0L)
  expect_match(x$notes, "pseudotime/t1")
})

# The columns the old exporter leaves out of a large data set. The old
# function is here only to be compared with: `eng_ingest_skip_reason()` is the
# rule written again for the engine, and must answer the same for every column.
skip_columns <- function(n) {
  cells <- sprintf("AAAC-%06d", seq_len(n))
  list(
    cells = cells,
    columns = list(
      numbers = as.numeric(seq_len(n)),
      logical = rep(c(TRUE, FALSE), length.out = n),
      barcodes = cells,
      barcodes_factor = factor(cells),
      barcodes_named = stats::setNames(cells, cells),
      barcodes_shuffled = rev(cells),
      barcodes_with_na = replace(cells, 3L, NA),
      one_short = cells[-1L],
      few_levels = rep(paste0("type_", 1:7), length.out = n),
      few_levels_factor = factor(rep(paste0("type_", 1:7), length.out = n)),
      high_cardinality = paste0(strrep("x", 200L), "_", seq_len(n)),
      high_cardinality_factor = factor(paste0(
        strrep("x", 200L),
        "_",
        seq_len(n)
      )),
      half_unique = paste0(strrep("y", 200L), "_", rep(seq_len(n / 2), 2L)),
      few_unique_long = rep(strrep("z", 200L), n),
      with_na = replace(paste0(strrep("w", 200L), "_", seq_len(n)), 5L, NA)
    )
  )
}

test_that("a text column is left out by the rule of the old exporter, column by column", {
  for (n in c(10L, 999L, 1000L, 1200L)) {
    k <- skip_columns(n)
    for (limits in list(
      list(),
      list(max_bytes = 1024, max_unique = 100L),
      list(max_bytes = 1024, max_unique = 5000L),
      list(min_cells = 5L, max_bytes = 100, max_unique = 3L)
    )) {
      for (name in names(k$columns)) {
        values <- k$columns[[name]]
        uniq <- if (is.character(values)) unique(values)
        want <- do.call(
          .exportShouldSkipExtraMetaColumn,
          c(list(values, k$cells, uniq = uniq), limits)
        )
        got <- do.call(
          eng_ingest_skip_reason,
          c(list(values, k$cells), limits)
        )
        expect_identical(got, want, info = paste(n, name, deparse(limits)))
      }
    }
  }
  # and the default limits do leave a column out where they should
  k <- skip_columns(2500L)
  expect_identical(
    eng_ingest_skip_reason(k$columns$barcodes, k$cells),
    "duplicate cell_barcode"
  )
  expect_null(eng_ingest_skip_reason(k$columns$few_levels, k$cells))
  big <- paste0(strrep("o", 8000L), "_", seq_len(2500L))
  expect_identical(
    eng_ingest_skip_reason(big, k$cells),
    "oversized high-cardinality string column"
  )
})

test_that("ingest leaves out a column of one string per cell and says which and why", {
  n <- 2500L
  cells <- sprintf("c%d", seq_len(n))
  meta <- data.frame(
    cluster = rep(c("a", "b", "c"), length.out = n),
    cell_id = cells,
    outline = paste0(strrep("1.5 2.5 ", 900L), seq_len(n)),
    score = seq_len(n) / 10,
    row.names = cells,
    stringsAsFactors = FALSE
  )
  x <- ingest_fake(fake_source(cells, meta = meta))
  expect_setequal(
    vapply(x$manifest$meta, function(m) m$name, ""),
    c("cluster", "score")
  )
  expect_identical(
    x$notes,
    c(
      "metadata column cell_id left out: duplicate cell_barcode",
      "metadata column outline left out: oversized high-cardinality string column"
    )
  )
})
