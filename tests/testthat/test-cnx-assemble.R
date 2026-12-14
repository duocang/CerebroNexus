# Fragments and their assembly (spec 5.4). The data of every test is the same
# 120 cells; `asm_direct()` writes it with one writer, `asm_fragments()` in
# three steps (ingest, expression, tables).

asm_data <- function(n = 120L) {
  cells <- cnx_test_cells(n)
  idx <- seq_len(n) - 1L
  set.seed(7)
  list(
    n = n,
    cells = cells,
    cluster = as.character(1 + idx %% 4),
    sample = c("s1", "s2")[1 + idx %/% (n / 2)],
    cell_type = c("T", "B", "NK")[1 + idx %% 3],
    n_umi = round(stats::rlnorm(n, 8, 0.4)),
    umap = cbind(UMAP_1 = stats::rnorm(n), UMAP_2 = stats::rnorm(n)),
    xy_a = cbind(stats::runif(n / 2), stats::runif(n / 2)),
    xy_b = cbind(stats::runif(n / 2), stats::runif(n / 2)),
    traj_xy = cbind(stats::rnorm(40), stats::rnorm(40)),
    mat = cnx_test_matrix(30, n, seed = 3)
  )
}

CELL_TYPE_COLORS <- c(T = "#1B9E77", B = "#D95F02", NK = "#7570B3")

# the metadata the ingest step and the expression step both write
asm_meta <- function(w, d, all = TRUE) {
  w$add_meta("cluster", d$cluster, group = TRUE)
  w$add_meta("sample", d$sample, group = TRUE)
  w$add_meta(
    "cell_type",
    d$cell_type,
    group = TRUE,
    colors = if (all) CELL_TYPE_COLORS
  )
  if (all) {
    w$add_meta("nUMI", as.numeric(d$n_umi))
  }
}

asm_sections <- function(w, d) {
  half <- d$n / 2
  w$add_section("s_a", seq_len(half), d$xy_a, expr = "RNA")
  w$add_section("s_b", half + seq_len(half), d$xy_b, expr = "RNA")
  w$set_spatial(sample_column = "sample")
}

asm_tables <- function(w, d) {
  w$add_table(
    "marker_genes",
    list(method = "seurat", group = "cluster"),
    data.frame(
      group = c("1", "2"),
      gene = c("G001", "G002"),
      avg_log2FC = c(1.5, 1),
      stringsAsFactors = FALSE
    ),
    metric = "avg_log2FC",
    group_by = "cluster"
  )
  w$add_table(
    "samples",
    NULL,
    data.frame(sample = c("s1", "s2"), n_cells = c(60L, 60L))
  )
  w$add_gene_lists(list(markers = c("G001", "G002")))
}

asm_dir <- function(envir = parent.frame()) {
  dir <- tempfile("cnx-asm-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  dir
}

asm_direct <- function(path, d) {
  w <- cnxWriter(path, d$cells)
  w$dataset("asm", organism = "human")
  asm_meta(w, d)
  w$set_groups(main_group = "cluster")
  w$set_sample_column("sample")
  w$add_projection("umap", d$umap)
  w$write_expression(d$mat, name = "RNA")
  asm_sections(w, d)
  w$add_trajectory(
    "paga",
    "p1",
    rows = 1:40,
    xy = d$traj_xy,
    pseudotime = seq(0, 1, length.out = 40)
  )
  asm_tables(w, d)
  w$set_defaults(projection = "umap", color_by = "cell_type")
  w$finalize()
}

# the three fragments, as directories in `dir`
asm_fragments <- function(dir, d) {
  f1 <- file.path(dir, "ingest.frag")
  w <- cnxWriter(f1, d$cells, fragment = TRUE)
  asm_meta(w, d)
  w$set_groups(main_group = "cluster")
  w$set_sample_column("sample")
  w$add_projection("umap", d$umap)
  asm_sections(w, d)
  w$add_trajectory(
    "paga",
    "p1",
    rows = 1:40,
    xy = d$traj_xy,
    pseudotime = seq(0, 1, length.out = 40)
  )
  w$finalize()
  f2 <- file.path(dir, "expr.frag")
  w <- cnxWriter(f2, d$cells, fragment = TRUE)
  asm_meta(w, d, all = FALSE)
  w$write_expression(d$mat, name = "RNA")
  w$finalize()
  f3 <- file.path(dir, "tables.frag")
  w <- cnxWriter(f3, d$cells, fragment = TRUE)
  asm_tables(w, d)
  w$finalize()
  c(f1, f2, f3)
}

asm_assemble <- function(
  path,
  frags,
  dataset = list(name = "asm", organism = "human"),
  defaults = list(projection = "umap", color_by = "cell_type"),
  ...
) {
  cnxAssemble(path, frags, dataset = dataset, defaults = defaults, ...)
}

asm_files <- function(path) {
  rel <- list.files(path, recursive = TRUE, all.files = TRUE)
  structure(unname(tools::md5sum(file.path(path, rel))), names = rel)
}

asm_without_build <- function(x) x[names(x) != "build.json"]

asm_nlink <- function(file) {
  if (.Platform$OS.type != "unix") {
    return(NA_integer_)
  }
  out <- suppressWarnings(system2(
    "stat",
    c("-c", "%h", shQuote(file)),
    stdout = TRUE,
    stderr = FALSE
  ))
  as.integer(out[[1L]])
}

test_that("fragments and the assembly of them are what one writer writes", {
  d <- asm_data()
  dir <- asm_dir()
  direct <- file.path(dir, "direct.cnx")
  fp1 <- asm_direct(direct, d)
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "made.cnx")
  fp2 <- asm_assemble(made, frags)
  expect_identical(fp2, fp1)
  expect_identical(
    asm_without_build(asm_files(made)),
    asm_without_build(asm_files(direct))
  )
  v <- validateCerebro(made, "full")
  expect_true(v$ok, info = paste(v$problems$message, collapse = "; "))
})

test_that("assembling twice gives the same bytes", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  a <- file.path(dir, "a.cnx")
  b <- file.path(dir, "b.cnx")
  asm_assemble(a, frags)
  asm_assemble(b, frags)
  expect_identical(
    asm_without_build(asm_files(a)),
    asm_without_build(asm_files(b))
  )
})

test_that("the order of the pieces is the order of the fragments", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  # tables first, then the rest: the tables get the first numbers
  made <- file.path(dir, "m.cnx")
  cnxAssemble(made, frags[c(3, 1, 2)])
  m <- cnx_read_json(file.path(made, "manifest.json"))
  expect_identical(m$tables[[1]]$kind, "marker_genes")
  expect_identical(m$tables[[1]]$id, "000")
  expect_identical(m$tables[[2]]$res$path, "tables/001.qs2")
  expect_true(file.exists(file.path(made, "tables/001.qs2")))
  expect_true(validateCerebro(made, "full")$ok)
})

test_that("a display-only change shares every resource with the fragments", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "made.cnx")
  cnx_io_counter_reset()
  cnxAssemble(
    made,
    frags,
    rename = list(
      meta = c(cell_type = "Cell type"),
      projections = c(umap = "UMAP"),
      sections = c(s_a = "Slide A")
    ),
    colors = list(cell_type = c(T = "#ff0000")),
    dataset = list(name = "renamed", description = "same data"),
    defaults = list(projection = "UMAP", color_by = "Cell type")
  )
  read <- as.list(cnx_io_counter)
  m <- cnx_read_json(file.path(made, "manifest.json"))
  expect_identical(m$meta[[3]]$name, "Cell type")
  # the levels are B, NK, T: T got a colour, the others kept theirs
  expect_identical(m$meta[[3]]$colors[[3]], "#ff0000")
  expect_identical(m$meta[[3]]$colors[[1]], "#d95f02")
  expect_identical(m$projections[[1]]$name, "UMAP")
  expect_identical(m$spatial$sections[[1]]$name, "Slide A")
  expect_true("Cell type" %in% unlist(m$groups$columns))
  expect_identical(m$defaults$color_by, "Cell type")
  expect_identical(m$dataset$name, "renamed")
  expect_true(validateCerebro(made, "full")$ok)

  # the same files: every resource has the content it had in a fragment
  fragment_files <- unlist(lapply(frags, asm_files))
  ours <- asm_without_build(asm_files(made))
  ours <- ours[names(ours) != "manifest.json"]
  expect_true(all(ours %in% fragment_files))
  b <- cnx_read_json(file.path(made, "build.json"))
  expect_identical(b$assembled_files$copied, 0L)
  expect_identical(b$assembled_files$linked, length(ours))

  # no array was read: only the manifests (JSON) and the chunk lists (text)
  expect_identical(read$array, 0)
  expect_identical(read$packed, 0)

  # and, where the system says, one file with two names
  n <- asm_nlink(file.path(made, "proj/000.f32"))
  skip_if(is.na(n), "no stat on this system")
  expect_gt(n, 1L)
})

test_that("a target that cannot link gets copies", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  copies <- file.path(dir, "copies.cnx")
  asm_assemble(copies, frags, link = FALSE)
  b <- cnx_read_json(file.path(copies, "build.json"))
  expect_identical(b$assembled_files$linked, 0L)
  expect_gt(b$assembled_files$copied, 10L)

  stubborn <- file.path(dir, "stubborn.cnx")
  testthat::local_mocked_bindings(cnx_hard_link = function(from, to) FALSE)
  asm_assemble(stubborn, frags)
  b2 <- cnx_read_json(file.path(stubborn, "build.json"))
  expect_identical(b2$assembled_files$linked, 0L)
  expect_identical(b2$assembled_files$copied, b$assembled_files$copied)
  expect_identical(
    asm_without_build(asm_files(stubborn)),
    asm_without_build(asm_files(copies))
  )
})

test_that("levels reordered, renamed and merged rewrite the column and its statistics", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "made.cnx")
  spec <- list(
    last = c("4"),
    first = "1",
    `two or three` = c("2", "3")
  )
  cnx_io_counter_reset()
  asm_assemble(made, frags, levels = list(cluster = spec))
  read <- as.list(cnx_io_counter)
  m <- cnx_read_json(file.path(made, "manifest.json"))
  col <- m$meta[[1]]
  expect_identical(unlist(col[["levels"]]), c("last", "first", "two or three"))
  expect_equal(unlist(col$counts), c(30L, 30L, 60L))
  expect_true(validateCerebro(made, "full")$ok)
  # the only arrays read: the column's 120 codes (a byte each) and its two
  # statistics, 30 genes by 4 old levels in f32
  expect_identical(read$array, 120 + 2 * 30 * 4 * 4)
  expect_identical(read$packed, 0)

  # the same data set written with the new labels, in one go
  direct <- file.path(dir, "relabelled.cnx")
  relabel <- c(
    `1` = "first",
    `2` = "two or three",
    `3` = "two or three",
    `4` = "last"
  )
  d2 <- d
  d2$cluster <- factor(unname(relabel[d$cluster]), levels = names(spec))
  fp <- asm_direct(direct, d2)
  a <- cnx_open_dataset(made)
  b <- cnx_open_dataset(direct)
  expect_identical(a$meta("cluster"), b$meta("cluster"))
  expect_equal(
    a$group_stats("cluster", "mean"),
    b$group_stats("cluster", "mean"),
    tolerance = 1e-5
  )
  expect_equal(
    a$group_stats("cluster", "pct"),
    b$group_stats("cluster", "pct"),
    tolerance = 1e-5
  )
  # a column the author did not touch is the same file as before
  expect_identical(
    asm_files(made)[["meta/001.u8"]],
    asm_files(direct)[["meta/001.u8"]]
  )
  expect_identical(
    asm_files(made)[["groupstats/000/001.mean.f32"]],
    asm_files(direct)[["groupstats/000/001.mean.f32"]]
  )
})

test_that("a rename without a merge permutes the statistics and nothing else", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "made.cnx")
  asm_assemble(
    made,
    frags,
    levels = list(cluster = list(d = "4", c = "3", b = "2", a = "1"))
  )
  plain <- file.path(dir, "plain.cnx")
  asm_assemble(plain, frags)
  a <- cnx_open_dataset(made)$group_stats("cluster", "mean")
  b <- cnx_open_dataset(plain)$group_stats("cluster", "mean")
  expect_equal(unname(a), unname(b[, 4:1]))
})

test_that("trajectories are written in the order `select` gives", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "made.cnx")
  second <- file.path(dir, "second.frag")
  w <- cnxWriter(second, d$cells, fragment = TRUE)
  w$add_trajectory(
    "paga",
    "p2",
    rows = 1:40,
    xy = d$traj_xy,
    pseudotime = seq(0, 1, length.out = 40)
  )
  w$finalize()
  asm_assemble(
    made,
    c(frags, second),
    select = list(trajectories = c("paga/p2", "paga/p1")),
    defaults = NULL
  )
  m <- cnx_read_json(file.path(made, "manifest.json"))
  expect_identical(
    vapply(m$trajectories, function(e) e$name, ""),
    c("p2", "p1")
  )
  expect_identical(
    vapply(m$trajectories, function(e) e$id, ""),
    c("000", "001")
  )
  expect_true(validateCerebro(made, "full")$ok)
})

test_that("pieces can be left out", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "made.cnx")
  asm_assemble(
    made,
    frags,
    select = list(
      meta = c("cluster", "sample", "cell_type"),
      sections = "s_b",
      trajectories = character(),
      tables = "samples",
      gene_lists = FALSE
    ),
    defaults = NULL
  )
  m <- cnx_read_json(file.path(made, "manifest.json"))
  expect_identical(length(m$meta), 3L)
  expect_identical(length(m$spatial$sections), 1L)
  expect_identical(m$spatial$sections[[1]]$name, "s_b")
  expect_identical(m$spatial$sections[[1]]$id, "000")
  expect_identical(length(m$trajectories), 0L)
  expect_identical(vapply(m$tables, function(e) e$kind, ""), "samples")
  expect_null(m$gene_lists)
  expect_false(file.exists(file.path(made, "gene_lists.json")))
  expect_false(file.exists(file.path(made, "spatial/001")))
  expect_true(validateCerebro(made, "full")$ok)

  # a left-out grouping column takes its statistics with it
  fewer <- file.path(dir, "fewer.cnx")
  asm_assemble(
    fewer,
    frags,
    select = list(meta = c("cluster", "sample")),
    defaults = list(projection = "umap")
  )
  m2 <- cnx_read_json(file.path(fewer, "manifest.json"))
  expect_identical(unlist(m2$groups$columns), c("cluster", "sample"))
  expect_identical(length(m2$expression[[1]]$groupstats), 2L)
  expect_true(validateCerebro(fewer, "full")$ok)
})

test_that("fragments that disagree are refused", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  out <- file.path(dir, "x.cnx")
  expect_error(
    asm_assemble(out, c(frags[1], frags[1])),
    class = "cnx_inconsistent"
  )
  # a grouping column that differs between the fragments
  d2 <- d
  d2$cluster <- rev(d$cluster)
  other <- file.path(dir, "other.frag")
  w <- cnxWriter(other, d$cells, fragment = TRUE)
  asm_meta(w, d2, all = FALSE)
  w$write_expression(d$mat, name = "RNA2")
  w$finalize()
  expect_error(
    asm_assemble(out, c(frags[1], other)),
    "different content",
    class = "cnx_inconsistent"
  )
  # other cells
  d3 <- asm_data(100L)
  elsewhere <- file.path(dir, "elsewhere.frag")
  w <- cnxWriter(elsewhere, d3$cells, fragment = TRUE)
  w$add_projection("umap", d3$umap)
  w$finalize()
  expect_error(
    asm_assemble(out, c(frags[1], elsewhere)),
    "different cells",
    class = "cnx_inconsistent"
  )
  # a projection of the same name twice, a feature space in two
  twice <- file.path(dir, "twice.frag")
  w <- cnxWriter(twice, d$cells, fragment = TRUE)
  w$add_projection("umap", d$umap)
  w$finalize()
  expect_error(
    asm_assemble(out, c(frags[1], twice)),
    class = "cnx_inconsistent"
  )
  expect_error(
    asm_assemble(out, c(frags[2], frags[2])),
    class = "cnx_inconsistent"
  )
  expect_false(file.exists(out))
  # things that are not fragments
  expect_error(asm_assemble(out, dir), class = "cnx_bad_fragment")
  expect_error(asm_assemble(out, character()), class = "cnx_bad_fragment")
  made <- file.path(dir, "full.cnx")
  asm_direct(made, d)
  expect_error(asm_assemble(out, made), class = "cnx_bad_fragment")
  # a fragment with a file gone
  broken <- file.path(dir, "elsewhere", "broken.frag")
  dir.create(dirname(broken))
  file.copy(frags[1], dirname(broken), recursive = TRUE)
  file.rename(file.path(dirname(broken), "ingest.frag"), broken)
  file.remove(file.path(broken, "proj/000.f32"))
  expect_error(
    asm_assemble(out, broken),
    "not a complete fragment",
    class = "cnx_bad_fragment"
  )
})

test_that("bad arguments are refused before anything is written", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  out <- file.path(dir, "x.cnx")
  bad <- function(...) {
    expect_error(asm_assemble(out, frags, ...), class = "cnx_bad_assemble")
    expect_false(file.exists(out))
  }
  bad(select = list(meta = "nobody"))
  bad(select = list(nothing = "x"))
  bad(select = list(trekker = "yes"))
  bad(rename = list(meta = c(nobody = "x")))
  bad(levels = list(nobody = list(a = "1")))
  bad(levels = list(cluster = list(a = "1", b = "2")))
  bad(levels = list(cluster = list(a = c("1", "2"), b = c("2", "3", "4"))))
  bad(levels = list(cluster = list(a = c("1", "2", "3", "4", "5"))))
  bad(levels = list(cluster = c("1", "2")))
  bad(levels = list(nUMI = list(a = "1")))
  bad(colors = list(nUMI = c(a = "#000000")))
  # two columns with the same final name
  expect_error(
    asm_assemble(out, frags, rename = list(meta = c(cluster = "sample"))),
    class = "cnx_inconsistent"
  )
  # an existing target
  made <- file.path(dir, "there.cnx")
  asm_assemble(made, frags)
  expect_error(asm_assemble(made, frags), class = "cnx_exists")
  expect_silent(asm_assemble(made, frags, overwrite = TRUE))
  expect_true(validateCerebro(made, "full")$ok)
  # no temporary directory is left
  expect_identical(
    sort(list.files(dir, all.files = TRUE, no.. = TRUE)),
    sort(c(basename(frags), "there.cnx"))
  )
})

test_that("a fragment keeps out what only the assembly decides", {
  d <- asm_data()
  dir <- asm_dir()
  fresh <- function() {
    w <- cnxWriter(tempfile("f", dir, ".frag"), d$cells, fragment = TRUE)
    w$add_meta("cluster", d$cluster, group = TRUE)
    w
  }
  expect_error(fresh()$dataset("x"), class = "cnx_bad_fragment")
  expect_error(
    fresh()$set_defaults(color_by = "cluster"),
    class = "cnx_bad_fragment"
  )
})

test_that("the sample column is written once and must be a category", {
  d <- asm_data()
  dir <- asm_dir()
  fresh <- function(name) {
    w <- cnxWriter(file.path(dir, name), d$cells)
    w$add_meta("nUMI", as.numeric(d$n_umi))
    w$add_meta("sample", d$sample)
    w
  }
  expect_error(fresh("a.cnx")$set_sample_column("nUMI"), class = "cnx_bad_meta")
  expect_error(
    fresh("b.cnx")$set_sample_column("nobody"),
    class = "cnx_bad_meta"
  )
  w <- fresh("c.cnx")
  w$set_sample_column("sample")
  expect_error(w$set_sample_column("sample"), class = "cnx_bad_meta")
  w <- fresh("d.cnx")
  w$set_sample_column("sample")
  w$finalize()
  m <- cnx_read_json(file.path(dir, "d.cnx", "manifest.json"))
  expect_identical(m$sample_column, "sample")
})

test_that("`groups` says which columns are the groups, and only they keep statistics", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "g.cnx")
  asm_assemble(
    made,
    frags,
    groups = list(
      columns = c("cell_type", "cluster"),
      main_group = "cell_type",
      cell_cycle = "cluster"
    ),
    sample_column = "cluster"
  )
  m <- cnx_read_json(file.path(made, "manifest.json"))
  expect_identical(unlist(m$groups$columns), c("cell_type", "cluster"))
  expect_identical(m$groups$main_group, "cell_type")
  expect_identical(m$groups$cell_cycle, "cluster")
  expect_identical(m$sample_column, "cluster")
  # the columns stay, the statistics of the third group do not
  expect_identical(length(m$meta), 4L)
  expect_identical(length(m$expression[[1]]$groupstats), 2L)
  expect_true(validateCerebro(made, "full")$ok)

  # a rename follows
  renamed <- file.path(dir, "r.cnx")
  asm_assemble(
    renamed,
    frags,
    rename = list(meta = c(cluster = "Cluster")),
    groups = list(columns = "cluster", main_group = "cluster")
  )
  m <- cnx_read_json(file.path(renamed, "manifest.json"))
  expect_identical(unlist(m$groups$columns), "Cluster")
  expect_identical(m$groups$main_group, "Cluster")
})

test_that("`groups` and `sample_column` are checked", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  made <- file.path(dir, "bad.cnx")
  expect_error(
    asm_assemble(made, frags, groups = list(columns = "ghost")),
    class = "cnx_bad_assemble"
  )
  expect_error(
    asm_assemble(made, frags, groups = list(columns = "nUMI")),
    class = "cnx_bad_assemble"
  )
  expect_error(
    asm_assemble(
      made,
      frags,
      groups = list(columns = "cluster", main_group = "sample")
    ),
    class = "cnx_bad_assemble"
  )
  expect_error(
    asm_assemble(made, frags, groups = list(colums = "cluster")),
    class = "cnx_bad_assemble"
  )
  expect_error(
    asm_assemble(made, frags, groups = list(columns = c("cluster", "cluster"))),
    class = "cnx_bad_assemble"
  )
  expect_false(file.exists(made))
})

test_that("gene lists of several fragments are put together, and a name only once", {
  d <- asm_data()
  dir <- asm_dir()
  one <- function(name, lists) {
    path <- file.path(dir, name)
    w <- cnxWriter(path, d$cells, fragment = TRUE)
    if (name == "a.frag") {
      w$add_meta("cluster", d$cluster, group = TRUE)
    }
    w$add_gene_lists(lists)
    w$finalize()
    path
  }
  a <- one("a.frag", list(mito = c("MT-A", "MT-B")))
  b <- one("b.frag", list(ribo = c("RPL1", "RPS2")))
  made <- file.path(dir, "gl.cnx")
  cnxAssemble(made, c(a, b), dataset = list(name = "x"))
  m <- cnx_read_json(file.path(made, "manifest.json"))
  lists <- cnx_read_json(file.path(made, m$gene_lists$path))
  expect_identical(names(lists), c("mito", "ribo"))
  expect_identical(unlist(lists$ribo), c("RPL1", "RPS2"))
  expect_true(validateCerebro(made, "full")$ok)
  # the same bytes twice
  again <- file.path(dir, "gl2.cnx")
  cnxAssemble(again, c(a, b), dataset = list(name = "x"))
  expect_identical(
    asm_without_build(asm_files(made)),
    asm_without_build(asm_files(again))
  )

  c2 <- one("c.frag", list(mito = "MT-C"))
  expect_error(
    cnxAssemble(file.path(dir, "clash.cnx"), c(a, c2)),
    class = "cnx_inconsistent"
  )
})

test_that("`select` can name the fragment that brings the immune data", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  expect_error(
    asm_assemble(file.path(dir, "x.cnx"), frags, select = list(immune = 9)),
    class = "cnx_bad_assemble"
  )
  expect_error(
    asm_assemble(file.path(dir, "y.cnx"), frags, select = list(immune = 2)),
    class = "cnx_bad_assemble"
  )
  expect_error(
    asm_assemble(file.path(dir, "z.cnx"), frags, select = list(immune = "1")),
    class = "cnx_bad_assemble"
  )
})

test_that("pictures are put behind a section where the range says", {
  skip_if_not_installed("png")
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  he <- file.path(dir, "he.png")
  png::writePNG(array(0.4, c(60, 80, 3)), he)
  made <- file.path(dir, "made.cnx")
  asm_assemble(
    made,
    frags,
    pictures = list(
      list(section = "s_a", label = "he", file = he),
      list(
        section = "s_a",
        label = "he2",
        file = he,
        range = list(mode = "units", per_pixel = 2)
      ),
      list(
        section = "s_b",
        label = "he",
        file = he,
        range = list(mode = "pixels")
      )
    )
  )
  expect_true(validateCerebro(made, "full")$ok)
  ds <- cnx_open_dataset(made)
  a <- ds$section("s_a")
  expect_identical(
    vapply(a$entry$images, function(i) i$label, ""),
    c("he", "he2")
  )
  # the picture is the file, byte for byte
  for (img in a$entry$images) {
    expect_identical(
      unname(tools::md5sum(ds$resource_path(img$levels[[1L]]$res))),
      unname(tools::md5sum(he))
    )
  }
  # no range: the picture is fitted into the box of the points, 80 x 60
  # pixels in proportion, centred (spec 4.8.2)
  xy <- a$xy
  box <- c(diff(range(xy[, 1L])), diff(range(xy[, 2L])))
  s <- min(box[[1L]] / 80, box[[2L]] / 60)
  expect_equal(
    unlist(a$entry$images[[1L]]$affine),
    c(
      s,
      0,
      0,
      s,
      mean(range(xy[, 1L])) - s * 40,
      mean(range(xy[, 2L])) - s * 30
    ),
    tolerance = 1e-6
  )
  expect_equal(unlist(a$entry$images[[2L]]$affine), c(2, 0, 0, 2, 0, 0))
  expect_equal(
    unlist(ds$section("s_b")$entry$images[[1L]]$affine),
    c(1, 0, 0, 1, 0, 0)
  )
  # the same call twice is the same data set
  again <- file.path(dir, "again.cnx")
  asm_assemble(
    again,
    frags,
    pictures = list(
      list(section = "s_a", label = "he", file = he),
      list(
        section = "s_a",
        label = "he2",
        file = he,
        range = list(mode = "units", per_pixel = 2)
      ),
      list(
        section = "s_b",
        label = "he",
        file = he,
        range = list(mode = "pixels")
      )
    )
  )
  expect_identical(
    asm_without_build(asm_files(again)),
    asm_without_build(asm_files(made))
  )
})

test_that("a picture that cannot be put is refused before anything is written", {
  skip_if_not_installed("png")
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  he <- file.path(dir, "he.png")
  png::writePNG(array(0.4, c(60, 80, 3)), he)
  made <- file.path(dir, "made.cnx")
  pic <- function(...) {
    utils::modifyList(list(section = "s_a", label = "he", file = he), list(...))
  }
  for (bad in list(
    list(pic(section = "nope")),
    list(pic(file = file.path(dir, "gone.png"))),
    list(pic(range = list(mode = "stretch"))),
    list(pic(range = list(mode = "units"))),
    list(pic(), pic())
  )) {
    expect_error(
      asm_assemble(made, frags, pictures = bad),
      class = "cnx_error",
      info = deparse(bad)
    )
    expect_false(file.exists(made))
  }
})

test_that("a table a later fragment makes again replaces the earlier one's", {
  d <- asm_data()
  dir <- asm_dir()
  frags <- asm_fragments(dir, d)
  # an analysis that computes the marker genes the source already has
  again <- file.path(dir, "again.frag")
  w <- cnxWriter(again, d$cells, fragment = TRUE)
  w$add_table(
    "marker_genes",
    list(method = "seurat", group = "cluster"),
    data.frame(
      group = c("1", "2"),
      gene = c("G007", "G008"),
      avg_log2FC = c(2, 3),
      stringsAsFactors = FALSE
    ),
    metric = "avg_log2FC",
    group_by = "cluster"
  )
  w$finalize()
  genes <- function(path) {
    cnx_open_dataset(path)$table(
      "marker_genes",
      list(method = "seurat", group = "cluster")
    )$gene
  }
  # the later one wins, in either place of the other pieces
  made <- file.path(dir, "later.cnx")
  asm_assemble(made, c(frags, again))
  m <- cnx_read_json(file.path(made, "manifest.json"))
  expect_identical(
    sum(vapply(m$tables, function(e) e$kind == "marker_genes", NA)),
    1L
  )
  expect_identical(genes(made), c("G007", "G008"))
  # the table of the earlier fragment is what stays when the order is the other
  first <- file.path(dir, "first.cnx")
  asm_assemble(first, c(again, frags))
  expect_identical(genes(first), c("G001", "G002"))
  expect_true(validateCerebro(made, "full")$ok)
})
