# ST-08 and ST-09: Diversity, Clone Sharing, Compare, Paired Scatter and Size
# distribution (IMR-017 to IMR-022), on the sample data set, by hand where the
# answer is small, and against the old implementation for tcell.

tcr_rows <- function() {
  x <- vapp_immune_sample_rows()
  x[x$receptor == "TCR", ]
}

test_that("the diversity measures give their textbook values on small counts", {
  m <- vapp_immune_metrics
  expect_equal(m$shannon(c(1, 1)), log(2))
  expect_equal(
    m$shannon(c(5, 5, 10)),
    -sum(c(0.25, 0.25, 0.5) * log(c(0.25, 0.25, 0.5)))
  )
  expect_equal(m$inv.simpson(c(1, 1)), 2)
  expect_equal(m$gini.simpson(c(1, 1)), 0.5)
  expect_equal(m$norm.entropy(c(1, 1, 1, 1)), 1)
  expect_equal(m$pielou(7), 0)
  expect_equal(m$hill0(c(3, 2, 1)), 3)
  expect_equal(m$hill1(c(1, 1)), 2)
  expect_equal(m$hill2(c(1, 1)), 2)
  expect_equal(m$d50(c(6, 3, 1)), 1)
  expect_equal(m$d50(c(4, 3, 2, 1)), 2)
  expect_equal(m$chao1(c(1, 1, 2, 5)), 4 + 2 * 1 / (2 * 2))
  expect_equal(m$chao1(c(3, 4)), 2)
  expect_equal(m$gini(c(1, 1, 1)), 0)
  expect_equal(m$ace(c(20, 30)), 2)
  expect_setequal(
    names(m),
    c(
      "shannon",
      "inv.simpson",
      "gini.simpson",
      "norm.entropy",
      "pielou",
      "ace",
      "chao1",
      "gini",
      "d50",
      "hill0",
      "hill1",
      "hill2"
    )
  )
})

test_that("diversity makes bootstrap runs x units values, the same ones for the same seed (IMR-017)", {
  x <- tcr_rows()
  clone <- vapp_immune_clone(x, "aa")
  no_other <- rep(FALSE, nrow(x))
  run <- function(seed, n = 7L, metric = "shannon") {
    vapp_immune_with_seed(
      seed,
      vapp_immune_diversity(
        clone,
        x$sample,
        c("s1", "s2"),
        no_other,
        metric = metric,
        n_boots = n
      )
    )
  }
  a <- run(1L)
  expect_equal(nrow(a), 7L * 2L)
  expect_equal(unique(a$group), c("s1", "s2"))
  expect_equal(run(1L), a)
  expect_false(isTRUE(all.equal(run(2L)$value, a$value)))
  # the measure changes the numbers
  expect_false(isTRUE(all.equal(
    run(1L, metric = "inv.simpson")$value,
    a$value
  )))
  # six clones of ten cells: no resample of 60 cells is more diverse than log(6)
  expect_lte(max(a$value), log(6))
  expect_error(run(1L, metric = "nope"), class = "vapp_bad_input")
})

test_that("seeding for the bootstrap leaves the session's random numbers where they were", {
  set.seed(42)
  before <- runif(1)
  set.seed(42)
  vapp_immune_with_seed(7L, runif(10))
  expect_equal(runif(1), before)
})

test_that("diversity with a grouping column pools the samples, and an x level goes with each group", {
  x <- tcr_rows()
  clone <- vapp_immune_clone(x, "aa")
  group <- ifelse(x$cell < 100, "low", "high")
  xv <- rep("all", nrow(x))
  d <- vapp_immune_with_seed(
    1L,
    vapp_immune_diversity(
      clone,
      x$sample,
      c("s1", "s2"),
      rep(FALSE, nrow(x)),
      group,
      xv,
      "shannon",
      4L
    )
  )
  expect_setequal(d$group, c("low", "high"))
  expect_equal(unique(d$x.axis), "all")
  expect_equal(nrow(d), 8L)
})

test_that("a chain a sample does not have is dropped from the bootstrap (IMR-017)", {
  x <- vapp_immune_sample_rows()
  clone <- vapp_immune_clone(x, "aa", "TRB")
  other <- vapp_immune_other(x$CTgene, "TRB")
  # the BCR sample's rows name other chains
  expect_true(all(other[x$sample == "s3"]))
  has <- unique(x$sample[!is.na(clone)])
  expect_equal(has, c("s1", "s2"))
  d <- vapp_immune_with_seed(
    1L,
    vapp_immune_diversity(
      clone,
      x$sample,
      has,
      other,
      metric = "shannon",
      n_boots = 3L
    )
  )
  expect_equal(unique(d$group), c("s1", "s2"))
})

test_that("the diversity of tcell is clonalDiversity's, sample by sample (IMR-017)", {
  x <- vapp_immune_tcell_rows()
  ref <- vapp_stats_ref("tcell", "immune-repertoire")$diversity$all
  clone <- vapp_immune_clone(x, "aa")
  d <- vapp_immune_with_seed(
    1L,
    vapp_immune_diversity(
      clone,
      x$sample,
      vapp_immune_clone_samples(x, "aa"),
      vapp_immune_other(x$CTgene, "both"),
      metric = "shannon",
      n_boots = 3L
    )
  )
  # the reference is the mean of the 3 runs of a sample
  mine <- tapply(d$value, d$group, mean)
  want <- stats::setNames(unlist(ref$data$value), unlist(ref$data$Group))
  expect_equal(length(ref$data$value), ref$nrow)
  expect_setequal(names(mine), names(want))
  expect_equal(as.numeric(mine[names(want)]), unname(want), tolerance = 1e-9)
})

test_that("the clonotype of a chain is its V, J and CDR3 (IMR-020)", {
  x <- tcr_rows()
  ct <- vapp_immune_clonotype(x, "TRB")
  expect_equal(ct[[1]], "TRBV3;TRBJ1;CASSLGQAYEQYF")
  expect_equal(vapp_immune_clonotype(x, "TRA")[[1]], "TRAV1;TRAJ2;CAVXX")
  expect_true(all(is.na(vapp_immune_clonotype(x, "IGH"))))
  expect_equal(
    vapp_immune_clonotype(
      data.frame(CTgene = "TRAV1.TRAJ2.TRAC_NA", CTaa = "CAV_NA"),
      "TRB"
    ),
    NA_character_
  )
})

test_that("the sharing classes: private, within a group, across groups (IMR-020)", {
  ct <- c("a", "a", "b", "c", "c", "c", NA)
  unit <- c("u1", "u2", "u1", "u1", "u2", "u3", "u1")
  # no group: a (2 units) and c (3) public, b private
  s <- vapp_immune_sharing(ct, unit)
  expect_equal(s$class, c("Private", "Public"))
  expect_equal(s$n, c(1L, 2L))
  group <- c("g1", "g1", "g1", "g1", "g1", "g2", NA)
  s <- vapp_immune_sharing(ct, unit, group)
  expect_equal(
    s$class,
    c("Private", "Public (within-group)", "Public (cross-group)")
  )
  # a is in two units of one group, c spans two groups
  expect_equal(s$n, c(1L, 1L, 1L))
  # the counts add up to the clonotypes
  expect_equal(sum(s$n), 3L)
  # NA units do not count: a clonotype seen in one unit and one NA is private
  s <- vapp_immune_sharing(c("x", "x"), c("u1", NA))
  expect_equal(s$n, c(1L, 0L))
  expect_null(vapp_immune_sharing(c(NA, NA), c("u", "v")))
})

test_that("the sample data set's TRB clonotypes are all shared by its two TCR samples (IMR-020)", {
  x <- tcr_rows()
  s <- vapp_immune_sharing(vapp_immune_clonotype(x, "TRB"), x$sample)
  expect_equal(s$n, c(0L, 6L))
  s <- vapp_immune_sharing(
    vapp_immune_clonotype(x, "TRB"),
    x$sample,
    ifelse(x$sample == "s1", "a", "b")
  )
  expect_equal(s$class[s$n > 0], "Public (cross-group)")
})

test_that("compare keeps each unit's top clones and the union of them (IMR-021)", {
  x <- tcr_rows()
  clone <- vapp_immune_clone(x, "aa")
  tab <- vapp_immune_compare(
    clone,
    x$sample,
    x$sample,
    c("s1", "s2"),
    c("s1", "s2"),
    3
  )
  expect_named(tab, c("clones", "Proportion", "Sample"))
  # the three largest of six equal clones are the first three by name
  expect_equal(nrow(tab), 6L)
  expect_equal(sum(tab$Proportion[tab$Sample == "s1"]), 0.5)
  counts <- vapp_immune_compare(
    clone,
    x$sample,
    x$sample,
    c("s1", "s2"),
    c("s1", "s2"),
    100,
    proportion = FALSE
  )
  expect_named(counts, c("clones", "Count", "Sample"))
  expect_equal(unique(counts$Count), 10)
  expect_equal(nrow(counts), 12L)
  # the order of the units is the order asked for
  rev_tab <- vapp_immune_compare(
    clone,
    x$sample,
    x$sample,
    c("s2", "s1"),
    c("s1", "s2"),
    3
  )
  expect_equal(unique(rev_tab$Sample), c("s2", "s1"))
  # a sample with no clone is left out first
  none <- vapp_immune_compare(
    clone,
    x$sample,
    x$sample,
    c("s1", "s2"),
    character(),
    3
  )
  expect_null(none)
})

test_that("a scatter point is a clone, with its count in each group and its class (IMR-018)", {
  x <- tcr_rows()
  clone <- vapp_immune_clone(x, "aa")
  # make s1 and s2 differ: keep only 5 of the 10 cells of the first clone in s2
  keep <- !(x$sample == "s2" &
    clone == clone[[1]] &
    ave(seq_along(clone), x$sample, clone, FUN = seq_along) > 5)
  sc <- vapp_immune_scatter(
    clone[keep],
    x$sample[keep],
    x$sample[keep],
    "s1",
    "s2",
    c("s1", "s2")
  )
  expect_equal(nrow(sc), 6L)
  first <- sc[sc$clone == clone[[1]], ]
  expect_equal(c(first$x_n, first$y_n), c(10, 5))
  expect_equal(first$class, "dual.expanded")
  expect_equal(first$size, 15)
  expect_equal(sum(sc$x_fraction), 1)
  expect_equal(sum(sc$y_fraction), 1)
  # dot size by one group
  by_x <- vapp_immune_scatter(
    clone[keep],
    x$sample[keep],
    x$sample[keep],
    "s1",
    "s2",
    c("s1", "s2"),
    "x"
  )
  expect_equal(by_x$size, by_x$x_n)
})

test_that("clones seen in one group only are its singlets or expanded (IMR-018)", {
  clone <- c("a", "b", "b", "c", "c")
  unit <- c("x", "x", "x", "y", "y")
  sc <- vapp_immune_scatter(clone, unit, unit, "x", "y", c("x", "y"))
  expect_equal(sc$class[sc$clone == "a"], "x.singlet")
  expect_equal(sc$class[sc$clone == "b"], "x.expanded")
  expect_equal(sc$class[sc$clone == "c"], "y.expanded")
})

test_that("the size profile is the share of a unit's clones in each log2 size class (IMR-022)", {
  clone <- c(rep("a", 1), rep("b", 2), rep("c", 3), rep("d", 4), "e")
  unit <- rep("u", length(clone))
  p <- vapp_immune_size_profiles(clone, unit)
  # sizes 1, 1 (e), 2, 3, 4: classes 2^0, 2^1, 2^2
  expect_equal(unname(p$profile["u", ]), c(2, 2, 1) / 5)
  expect_equal(p$threshold, 1L)
  # a threshold leaves the small clones out
  p3 <- vapp_immune_size_profiles(clone, unit, threshold = 3)
  expect_equal(
    unname(p3$profile["u", ]),
    c(0, 0.5, 0.5)[seq_len(ncol(p3$profile))]
  )
  expect_null(vapp_immune_size_profiles(clone, unit, threshold = 5))
  expect_equal(
    vapp_immune_size_profiles(clone, unit, threshold = "x")$threshold,
    1L
  )
  expect_null(vapp_immune_size_profiles(rep(NA_character_, 3), rep("u", 3)))
})
