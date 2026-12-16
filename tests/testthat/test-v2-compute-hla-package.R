# ST-12 (HLA-019): the analysis package, with no Shiny. The old package
# functions are the oracle: the tables of a view are the ones that
# `hla_finalize_motif_graph()`, `hla_graph_tables()` and `hla_motif_summary()`
# give for the graph the writer built, and the manifest is the one of
# `hla_build_manifest()`.

skip_if_not_installed("igraph")
skip_if_not_installed("stringdist")

# 36 cells in three samples: a star of four CDR3s, a path of three, a pair, two
# more pairs split by V gene when the key has it, and loners. Lineage and typing
# are declared.
hla_package_fixture <- function(envir = parent.frame(), by_v = FALSE) {
  dir <- tempfile("vapp-hla-package-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  cdr3 <- c(
    "CASSLGQAYEQYF",
    "CASSLGQAYEQYY",
    "CASSLGQGYEQYF",
    "CASSLGQVYEQYF",
    "CASSLGQAYEQYW",
    "CASRDRGNTEAFF",
    "CASRDRGNTEAFY",
    "CASRDRGNTEAFW",
    "CASQQQQQQQQYF",
    "CASQQQQQQQQYW",
    "CASTTTTSEQYF",
    "CASTTTTSEQYY",
    "CASWWWWWWQYF",
    "CASGGGGGGGGGGEQYF",
    "CASKKKKKKKKKKKEQYF"
  )
  n <- 36L
  cells <- sprintf("c%02d", seq_len(n))
  pick <- c(rep(seq_along(cdr3), 2L), 1:6)
  trb <- cdr3[pick]
  sample <- rep(c("s1", "s2", "s3"), each = 12L)
  lineage <- rep(c("CD8 T", "CD4 T", "NK"), length.out = n)
  v <- rep(c("TRBV3", "TRBV5"), length.out = n)
  frame <- function(rows, label) {
    data.frame(
      barcode = cells[rows],
      CTgene = paste0("TRAV1.TRAJ2.TRAC_", v[rows], ".TRBJ1.TRBC1"),
      CTnt = NA_character_,
      CTaa = paste("CAVXXXX", trb[rows], sep = "_"),
      CTstrict = NA_character_,
      sample = label,
      stringsAsFactors = FALSE
    )
  }
  rows <- split(seq_len(n), sample)
  repertoire <- stats::setNames(
    lapply(names(rows), function(s) frame(rows[[s]], s)),
    names(rows)
  )
  path <- file.path(dir, "pkg.cnx")
  w <- cnxWriter(path, cells)
  w$dataset("package-fixture", organism = "human")
  w$add_meta("sample", sample, group = TRUE)
  w$add_meta("cell_type", lineage, group = TRUE)
  w$add_hla(
    repertoire,
    typing = list(
      s1 = c("A*02:01", "A*01:01"),
      s2 = c("A*02:01", "A*03:01"),
      s3 = "A*01:01"
    ),
    metadata = data.frame(sample = sample, cell_type = lineage),
    lineage_column = "cell_type",
    tcr_selection = "synthetic",
    receptor_key = if (by_v) "v_gene+cdr3" else "cdr3"
  )
  w$finalize()
  # the cells of the data set as the writer read them, for the oracle
  md <- data.frame(
    sample = sample,
    cell_type = lineage,
    cell_barcode = cells
  )
  ir <- hla_annotate_ir_metadata(repertoire, md)
  seg <- cnx_hla_segments(ir, "TRB", cells)
  frame <- cnx_hla_first_frame(seg, c("sample", "cell_type"), "cell_type", by_v)
  list(
    ds = cnx_open_dataset(path),
    raw = frame$graph,
    n = n
  )
}

old_tables <- function(raw, min_nodes, show_isolated) {
  g <- hla_finalize_motif_graph(raw, min_nodes, show_isolated)
  list(
    graph = g,
    tables = hla_graph_tables(g),
    motifs = hla_motif_summary(g)
  )
}

trb_entry <- function(ds) {
  Filter(
    function(e) identical(e$chain, "TRB"),
    ds$manifest$hla$chains
  )[[1L]]
}

test_that("the nodes of a view are the vertices of the old graph, column by column (ST-12)", {
  x <- hla_package_fixture()
  entry <- trb_entry(x$ds)
  checked <- 0L
  for (min_nodes in 2:4) {
    for (iso in c(FALSE, TRUE)) {
      old <- old_tables(x$raw, min_nodes, iso)
      new <- vapp_hla_network_tables(x$ds, entry, min_nodes, iso)
      expect_identical(names(new$nodes), names(old$tables$nodes))
      expect_identical(nrow(new$nodes), nrow(old$tables$nodes))
      for (col in names(old$tables$nodes)) {
        if (col %in% c("layout_x", "layout_y")) {
          expect_equal(
            new$nodes[[col]],
            old$tables$nodes[[col]],
            tolerance = 1e-5
          )
        } else {
          expect_identical(
            as.character(new$nodes[[col]]),
            as.character(old$tables$nodes[[col]]),
            label = sprintf("%s at min %d, isolated %s", col, min_nodes, iso)
          )
        }
      }
      checked <- checked + 1L
    }
  }
  expect_identical(checked, 6L)
})

test_that("the edges and the motifs of a view are the old ones (ST-12)", {
  x <- hla_package_fixture()
  entry <- trb_entry(x$ds)
  for (min_nodes in c(2L, 3L, 5L)) {
    for (iso in c(FALSE, TRUE)) {
      old <- old_tables(x$raw, min_nodes, iso)
      new <- vapp_hla_network_tables(x$ds, entry, min_nodes, iso)
      pairs <- function(e) {
        sort(paste(pmin(e$from, e$to), pmax(e$from, e$to), sep = "|"))
      }
      expect_identical(pairs(new$edges), pairs(old$tables$edges))
      expect_identical(names(new$edges), c("from", "to"))
      expect_identical(new$motifs, old$motifs)
    }
  }
})

test_that("the view is empty when no component is large enough, and the tables say so (ST-12)", {
  x <- hla_package_fixture()
  entry <- trb_entry(x$ds)
  none <- vapp_hla_network_tables(x$ds, entry, 10L, FALSE)
  expect_identical(nrow(none$nodes), 0L)
  expect_identical(nrow(none$edges), 0L)
  expect_identical(nrow(none$motifs), 0L)
  expect_identical(names(none$motifs), names(hla_motif_summary(NULL)))
  alone <- vapp_hla_network_tables(x$ds, entry, 10L, TRUE)
  expect_true(all(alone$nodes$motif_size == "1"))
  expect_identical(nrow(alone$edges), 0L)
  gone <- vapp_hla_network_tables(x$ds, list(status = "guard"))
  expect_identical(nrow(gone$nodes), 0L)
})

test_that("a node is a V gene and a CDR3 when the data set says so, and the package follows (ST-12)", {
  x <- hla_package_fixture(by_v = TRUE)
  entry <- trb_entry(x$ds)
  old <- old_tables(x$raw, 2L, FALSE)
  new <- vapp_hla_network_tables(x$ds, entry, 2L, FALSE)
  expect_identical(new$nodes$name, as.character(old$tables$nodes$name))
  expect_true(all(grepl("::", new$nodes$name, fixed = TRUE)))
  expect_identical(new$motifs, old$motifs)
})

test_that("the motif size is kept inside what the slider allows (ST-12)", {
  expect_identical(vapp_hla_min_nodes(6), 6L)
  expect_identical(vapp_hla_min_nodes(1), 2L)
  expect_identical(vapp_hla_min_nodes(99), 10L)
  expect_identical(vapp_hla_min_nodes(3.6), 4L)
  expect_identical(vapp_hla_min_nodes(NA, 4L), 4L)
  expect_identical(vapp_hla_min_nodes(NULL %||% "x", 2L), 2L)
})

package_manifest <- function(x, ...) {
  entry <- trb_entry(x$ds)
  tables <- vapp_hla_network_tables(x$ds, entry, 2L, FALSE)
  typing <- x$ds$table("hla_typing")
  vapp_hla_package_manifest(
    x$ds,
    vapp_hla_info(x$ds),
    "TRB",
    tables,
    2L,
    FALSE,
    typing = typing,
    channel = "stored",
    allele = "HLA-A*02:01",
    ...
  )
}

test_that("the manifest has the fields of the old one, with what this data set declares (HLA-019)", {
  x <- hla_package_fixture()
  m <- package_manifest(x, overlap = "locked feature M13_1", version = "9.0.0")
  old <- hla_build_manifest(
    dataset = "package-fixture",
    chain = "TRB",
    input_channel = "stored",
    hla_source_type = "unknown",
    unit_type = "sample",
    observation_unit = "cell",
    n_units = 3L,
    n_nodes = nrow(
      vapp_hla_network_tables(x$ds, trb_entry(x$ds), 2L, FALSE)$nodes
    ),
    n_edges = nrow(
      vapp_hla_network_tables(x$ds, trb_entry(x$ds), 2L, FALSE)$edges
    ),
    n_motifs = nrow(
      vapp_hla_network_tables(x$ds, trb_entry(x$ds), 2L, FALSE)$motifs
    ),
    min_nodes = 2L,
    split_by_v = FALSE,
    show_isolated = FALSE,
    allele = "HLA-A*02:01",
    scope = "all",
    lineage_column = "cell_type",
    tcr_selection = "synthetic",
    qc_warnings = as.character(attr(x$ds$table("hla_typing"), "qc")$issue),
    app_version = "9.0.0"
  )
  value <- function(df, field) df$value[df$field == field]
  # generated_at is the time of the call
  keep <- setdiff(old$field, "generated_at")
  expect_identical(
    m[match(keep, m$field), "value"],
    old[match(keep, old$field), "value"]
  )
  expect_identical(m$field[seq_len(nrow(old))], old$field)
  expect_identical(
    m$field[-seq_len(nrow(old))],
    c("network_source", "allele_overlap")
  )
  expect_identical(value(m, "allele_overlap"), "locked feature M13_1")
  expect_identical(value(m, "dataset"), "package-fixture")
  expect_identical(value(m, "hla_input_channel"), "stored")
  expect_identical(value(m, "tcr_selection"), "synthetic")
  expect_match(value(m, "interpretation_warning"), "FABRICATED FIXTURE")
  expect_match(value(m, "network_source"), "network of all cells")
  expect_identical(value(m, "network_scope"), "all")
})

test_that("without a typing the manifest says so and has no allele (HLA-019)", {
  x <- hla_package_fixture()
  tables <- vapp_hla_network_tables(x$ds, trb_entry(x$ds), 2L, FALSE)
  m <- vapp_hla_package_manifest(
    x$ds,
    vapp_hla_info(x$ds),
    "TRB",
    tables,
    2L,
    FALSE,
    version = "9.0.0"
  )
  value <- function(field) m$value[m$field == field]
  expect_identical(value("hla_input_channel"), "none")
  expect_identical(value("hla_source_type"), "(none)")
  expect_identical(value("hla_allele_shown"), "(none)")
  expect_identical(value("allele_overlap"), "(not written: no HLA typing)")
  expect_identical(value("qc_warnings"), "(none)")
})

test_that("the zip holds the files of the package and only those that apply (HLA-019)", {
  skip_if_not_installed("zip")
  x <- hla_package_fixture()
  tables <- vapp_hla_network_tables(x$ds, trb_entry(x$ds), 2L, FALSE)
  m <- package_manifest(x)
  typing <- x$ds$table("hla_typing")
  names_in <- function(typing, overlap) {
    dir <- tempfile("pkg-files-")
    dir.create(dir)
    on.exit(unlink(dir, recursive = TRUE))
    files <- vapp_hla_package_files(dir, m, tables, typing, overlap)
    out <- tempfile(fileext = ".zip")
    on.exit(unlink(out), add = TRUE)
    vapp_hla_zip(files, out)
    sort(utils::unzip(out, list = TRUE)$Name)
  }
  expect_identical(
    names_in(NULL, NULL),
    c("edges.csv", "manifest.csv", "motifs.csv", "nodes.csv")
  )
  expect_identical(
    names_in(typing, NULL),
    c("edges.csv", "hla_typing.csv", "manifest.csv", "motifs.csv", "nodes.csv")
  )
  overlap <- data.frame(analysis_unit = "s1", hla_status = "carrier")
  expect_identical(
    names_in(typing, overlap),
    c(
      "allele_overlap.csv",
      "edges.csv",
      "hla_typing.csv",
      "manifest.csv",
      "motifs.csv",
      "nodes.csv"
    )
  )
  # an overlap with no row is not a file
  expect_false("allele_overlap.csv" %in% names_in(typing, overlap[0, ]))
})

test_that("the tables in the zip read back as the tables of the view, empty cells empty (HLA-019)", {
  skip_if_not_installed("zip")
  x <- hla_package_fixture()
  tables <- vapp_hla_network_tables(x$ds, trb_entry(x$ds), 2L, FALSE)
  dir <- tempfile("pkg-files-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE))
  files <- vapp_hla_package_files(dir, package_manifest(x), tables)
  back <- utils::read.csv(file.path(dir, "nodes.csv"), colClasses = "character")
  expect_identical(nrow(back), nrow(tables$nodes))
  expect_identical(back$node_id, tables$nodes$node_id)
  edges <- utils::read.csv(
    file.path(dir, "edges.csv"),
    colClasses = "character"
  )
  expect_identical(nrow(edges), nrow(tables$edges))
  motifs <- utils::read.csv(file.path(dir, "motifs.csv"))
  expect_identical(nrow(motifs), nrow(tables$motifs))
  expect_identical(
    utils::read.csv(file.path(dir, "manifest.csv"))$field[[1L]],
    "generated_at"
  )
  expect_length(files, 4L)
})

test_that("the package is named after the chain and the day (HLA-019)", {
  expect_identical(
    vapp_hla_package_name("TRB", as.Date("2026-12-13")),
    "hla_tcr_motifs_TRB_2026-12-13.zip"
  )
  expect_identical(
    vapp_hla_package_name("TR B/1", as.Date("2026-01-02")),
    "hla_tcr_motifs_TR_B_1_2026-01-02.zip"
  )
})

test_that("a limited opening cohort is disclosed in the archive (HLA-019)", {
  x <- hla_package_fixture()
  ds <- x$ds
  tables <- vapp_hla_network_tables(ds, trb_entry(ds), 2L, FALSE)
  manifest <- ds$manifest
  manifest$hla$initial_samples <- list("s1")
  manifest$hla$filters$sample <- list("s1", "s2", "s3")
  result <- vapp_hla_package_manifest(
    list(manifest = manifest), vapp_hla_info(ds), "TRB", tables, 2L, FALSE
  )
  value <- function(k) result$value[result$field == k]
  expect_identical(value("initial_samples_json"), '["s1"]')
  expect_match(value("network_source"), "limited opening cohort")
  expect_false(grepl("all cells", value("network_source")))
  expect_identical(value("network_scope"), "all")
})
