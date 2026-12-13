# ST-07: what the Abundance, Homeostasis and Isotype tabs count (IMR-014 to
# IMR-016), on the sample data set and against the old implementation's numbers
# for the tcell data set (tests/reference/stats/tcell/immune-repertoire.json).

test_that("the rows of the sample data set are the three sample tables, stacked", {
  x <- vapp_immune_sample_rows()
  expect_equal(nrow(x), 180L)
  expect_equal(table(x$sample)[["s1"]], 60L)
  expect_equal(unique(x$receptor[x$sample == "s3"]), "BCR")
  expect_equal(unique(x$receptor[x$sample != "s3"]), "TCR")
  # every row's cell is a cell of the data set
  expect_true(all(x$cell %in% 0:299))
})

test_that("a clone is the string of its definition, on all chains or on one", {
  x <- vapp_immune_sample_rows()
  tcr <- x[x$receptor == "TCR", ]
  expect_equal(
    unique(vapp_immune_clone(tcr, "gene")),
    "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1"
  )
  expect_equal(length(unique(vapp_immune_clone(tcr, "aa"))), 6L)
  # the first chain is the first part, the second the second
  expect_equal(
    unique(vapp_immune_clone(tcr, "aa", "TRA")),
    "CAVXX"
  )
  expect_equal(
    vapp_immune_clone(tcr, "aa", "TRB")[1:2],
    c("CASSLGQAYEQYF", "CASSLGQAYEQYY")
  )
  # a chain the rows do not have is no clone, and the rows are "other"
  expect_true(all(is.na(vapp_immune_clone(tcr, "aa", "IGH"))))
  expect_true(all(vapp_immune_other(tcr$CTgene, "IGH")))
  expect_false(any(vapp_immune_other(tcr$CTgene, "TRB")))
})

test_that("a value of NA, nothing or the text NA is no clone", {
  x <- data.frame(
    CTgene = c("a", "b", "c", NA),
    CTnt = NA_character_,
    CTaa = c("X", "", "NA", NA),
    CTstrict = NA_character_,
    stringsAsFactors = FALSE
  )
  expect_equal(vapp_immune_clone(x, "aa"), c("X", NA, NA, NA))
})

test_that("the abundance histogram counts the clones of each size (IMR-014)", {
  x <- vapp_immune_sample_rows()
  counts <- vapp_immune_abundance(vapp_immune_clone(x, "aa"), x$sample)
  # s1 and s2: 6 clones of 10 cells; s3: 3 clones of 20
  expect_equal(counts$unit, c("s1", "s2", "s3"))
  expect_equal(counts$abundance, c(10L, 10L, 20L))
  expect_equal(counts$n_clones, c(6L, 6L, 3L))
  # the cells in the clones are all the cells
  expect_equal(sum(counts$abundance * counts$n_clones), 180L)
})

test_that("with a grouping column a clone counts once for every group its cells are in", {
  ds <- cnx_open_dataset(vapp_test_sample())
  x <- vapp_immune_rows(ds)
  clone <- vapp_immune_clone(x, "aa")
  g <- vapp_immune_group_values(ds, x, "cell_type")
  by_group <- vapp_immune_abundance(clone, x$sample, g)
  expect_setequal(by_group$unit, unique(g))
  # a clone of 10 cells split over groups keeps its size of 10 in each
  expect_true(all(by_group$abundance %in% c(10L, 20L)))
  expect_gte(sum(by_group$n_clones), 15L)
  # NA groups are not units
  none <- vapp_immune_abundance(clone, x$sample, rep(NA_character_, nrow(x)))
  expect_equal(nrow(none), 0L)
})

test_that("a repertoire with no clone has an empty histogram", {
  none <- vapp_immune_abundance(rep(NA_character_, 4), letters[1:4])
  expect_equal(nrow(none), 0L)
  expect_named(none, c("unit", "abundance", "n_clones"))
})

test_that("the density is scaled to a maximum of 1 per unit", {
  counts <- data.frame(
    unit = c("a", "a", "a", "b"),
    abundance = c(1L, 3L, 10L, 5L),
    n_clones = c(5L, 2L, 1L, 4L)
  )
  curves <- vapp_immune_density(counts, c("a", "b"))
  expect_equal(max(curves[[1]]$y), 1)
  expect_equal(max(curves[[2]]$y), 1)
  expect_length(curves[[1]]$x, 512L)
})

test_that("the homeostasis shares sum to 1 per unit and follow the thresholds (IMR-015)", {
  x <- vapp_immune_sample_rows()
  clone <- vapp_immune_clone(x, "aa")
  counts <- vapp_immune_homeostasis_counts(clone, x$sample, c("s1", "s2", "s3"))
  m <- vapp_immune_homeostasis(counts, vapp_immune_thresholds(NULL))
  expect_equal(rownames(m), c("s1", "s2", "s3"))
  expect_equal(unname(rowSums(m)), c(1, 1, 1))
  # s1: 6 clones of 10 cells each hold 1/6 of the cells: "Large (0.01 < X <= 0.1)"
  # is empty, "Hyperexpanded (0.1 < X <= 1)" has them all
  expect_equal(m["s1", "Hyperexpanded (0.1 < X <= 1)"], 1)
  tight <- vapp_immune_thresholds("0.1, 0.2, 0.3, 0.4, 1")
  m2 <- vapp_immune_homeostasis(counts, tight)
  # 1/6 is in (0.1, 0.2]: s1's cells are all in the second class
  expect_equal(m2["s1", 2], 1)
  expect_equal(colnames(m2)[[2]], "Small (0.1 < X <= 0.2)")
})

test_that("thresholds that are not five increasing numbers are the defaults (IMR-015)", {
  d <- VAPP_IMMUNE_HOMEOSTASIS_DEFAULT
  expect_equal(vapp_immune_thresholds("0.1, 0.2"), d)
  expect_equal(vapp_immune_thresholds("0.5, 0.4, 0.3, 0.2, 0.1"), d)
  expect_equal(vapp_immune_thresholds("a, b, c, d, e"), d)
  expect_equal(vapp_immune_thresholds(NULL), d)
  expect_equal(vapp_immune_thresholds(""), d)
  expect_equal(vapp_immune_thresholds("0, 1, 2, 3, 4"), d)
  expect_equal(unname(vapp_immune_thresholds("1, 2, 3, 4, 5")), 1:5)
})

test_that("the isotype is the constant gene of the heavy chain, whatever the clone definition (IMR-016)", {
  genes <- c(
    "IGHV1-2.IGHJ4.IGHG1_IGKV1-5.IGKJ1.IGKC",
    "IGKV1.IGKJ1.IGKC_IGHV3.IGHJ4.IGHA2",
    "IGHV1.IGHJ1.IGHM",
    "IGHV1.IGHJ1.IGHX",
    "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
    NA
  )
  expect_equal(
    vapp_immune_isotype(genes),
    c("IGHG1", "IGHA2", "IGHM", NA, NA, NA)
  )
  x <- vapp_immune_sample_rows()
  iso <- vapp_immune_isotype_counts(x$CTgene, x$sample)
  expect_equal(iso$unit, "s3")
  expect_equal(iso$isotype, "IGHG1")
  expect_equal(iso$n, 60L)
  # no BCR: nothing
  tcr <- x[x$receptor == "TCR", ]
  expect_null(vapp_immune_isotype_counts(tcr$CTgene, tcr$sample))
})

test_that("the per-sample numbers of the sample data set", {
  x <- vapp_immune_sample_rows()
  ps <- vapp_immune_per_sample(x)
  expect_equal(ps$sample, c("s1", "s2", "s3"))
  expect_equal(ps$n_cells, c(60L, 60L, 60L))
  expect_equal(ps$n_clonotypes, c(6L, 6L, 3L))
  expect_equal(ps$top_count, c(10L, 10L, 20L))
  expect_equal(ps$singletons, c(0L, 0L, 0L))
})

# ---- the old implementation's numbers (tests/reference/stats/tcell) ----------

tcell_ref <- function() vapp_stats_ref("tcell", "immune-repertoire")

test_that("the per-sample statistics of tcell are the old implementation's, 187 samples (IMR-014)", {
  x <- vapp_immune_tcell_rows()
  ref <- tcell_ref()
  r <- ref$per_sample$all$data
  ps <- vapp_immune_per_sample(x)
  expect_equal(nrow(x), ref$n_rows)
  expect_equal(ps$sample, unlist(r$sample))
  for (col in c(
    "n_cells",
    "n_with_clonotype",
    "n_clonotypes",
    "top_count",
    "singletons"
  )) {
    expect_equal(ps[[col]], unlist(r[[col]]), info = col)
  }
  expect_equal(ps$top_clonotype, unlist(r$top_clonotype))
})

test_that("the per-sample statistics of the 1,000-cell subset of tcell are the reference's", {
  x <- vapp_immune_tcell_rows()
  # the data set has 397,810 cells
  sub <- x[(x$cell + 1L) %in% vapp_immune_fixed_subset(397810L), ]
  ref <- tcell_ref()$per_sample$subset$data
  ps <- vapp_immune_per_sample(sub)
  expect_equal(ps$sample, unlist(ref$sample))
  expect_equal(ps$n_cells, unlist(ref$n_cells))
  expect_equal(ps$n_clonotypes, unlist(ref$n_clonotypes))
})

test_that("the clone sizes of tcell are clonalAbundance's table: rows, cells, smallest and largest", {
  x <- vapp_immune_tcell_rows()
  ref <- tcell_ref()$abundance$all
  sizes <- vapp_immune_clone_sizes(vapp_immune_clone(x, "aa"), x$sample)
  expect_equal(nrow(sizes), ref$nrow)
  expect_equal(sum(sizes$size), ref$checksums$Abundance$sum)
  expect_equal(min(sizes$size), ref$checksums$Abundance$min)
  expect_equal(max(sizes$size), ref$checksums$Abundance$max)
  # the first rows of the table are the first clones of the first sample
  top <- sizes[sizes$sample == ref$head$values[[1]], ]
  expect_equal(
    top$size[match(unlist(ref$head$CTaa), top$clone)],
    unlist(ref$head$Abundance)
  )
})

test_that("the homeostasis shares of tcell are clonalHomeostasis's, class by class", {
  x <- vapp_immune_tcell_rows()
  ref <- tcell_ref()$homeostasis$all
  clone <- vapp_immune_clone(x, "aa")
  has <- vapp_immune_clone_samples(x, "aa")
  counts <- vapp_immune_homeostasis_counts(clone, x$sample, has)
  m <- vapp_immune_homeostasis(counts, vapp_immune_thresholds(NULL))
  expect_equal(nrow(m), ref$nrow)
  expect_equal(colnames(m), unlist(ref$columns))
  for (col in colnames(m)) {
    expect_equal(
      sum(m[, col]),
      ref$checksums[[col]]$sum,
      tolerance = 1e-9,
      info = col
    )
    expect_equal(
      max(m[, col]),
      ref$checksums[[col]]$max,
      tolerance = 1e-9,
      info = col
    )
  }
})
