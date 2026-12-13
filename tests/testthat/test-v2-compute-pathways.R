# ST-06: the Enriched pathways page's source (features/enriched-pathways.md).
# None of the sample data sets holds an enrichment table (the references list
# no table), so the numbers come from the committed sample and stand-ins.

test_that("the source lists the methods and the groupings with a stored result (ENR-002)", {
  ds <- vapp_stats_sample()
  src <- vapp_pathways_source()
  expect_equal(src$first(ds), "enrichr")
  expect_equal(src$second(ds, "enrichr"), c("cluster", "cell_type"))
  x <- src$read(ds, "enrichr", "cluster")
  expect_equal(names(x), c("group", "pathway", "p_adj"))
  expect_equal(vapp_result_levels(x, "cluster"), c("1", "2"))
})

test_that("a stored status is read instead of a table, and has its sentence (ENR-007)", {
  ds <- vapp_stats_sample()
  src <- vapp_pathways_source()
  expect_equal(src$read(ds, "enrichr", "cell_type"), "no_pathways_found")
  expect_match(src$statuses$no_pathways_found, "found no enriched pathways")
  expect_match(
    src$statuses$no_markers_found,
    "Enrichr needs saved marker genes"
  )
  expect_match(src$statuses$no_gene_sets_enriched, "saved GSVA thresholds")
  expect_setequal(
    names(src$statuses),
    c("no_markers_found", "no_pathways_found", "no_gene_sets_enriched")
  )
})

test_that("the two older p-value columns of an Enrichr table start hidden, other tables hide nothing (ENR-003)", {
  enrichr <- data.frame(
    group = "a",
    db = "GO",
    Term = "t",
    Overlap = "1/2",
    P.value = 0.1,
    Adjusted.P.value = 0.2,
    Old.P.value = 0.3,
    Old.Adjusted.P.value = 0.4,
    Genes = "G1"
  )
  expect_equal(
    vapp_pathways_hidden(enrichr),
    c("Old.P.value", "Old.Adjusted.P.value")
  )
  expect_equal(
    vapp_pathways_hidden(enrichr[, c("group", "Term", "Old.P.value")]),
    character()
  )
  gsva <- data.frame(group = "a", pathway = "p", p_adj = 0.1)
  expect_equal(vapp_pathways_hidden(gsva), character())
  expect_equal(
    vapp_pathways_source()$hide(enrichr),
    vapp_pathways_hidden(enrichr)
  )
})

test_that("a long text column of a GSVA table starts hidden through the length rule (ENR-003)", {
  x <- data.frame(group = "a", genes = strrep("G1,", 120), p = 0.1)
  w <- vapp_result_datatable(x)
  hidden <- unlist(lapply(
    w$x$options$columnDefs,
    function(d) if (isFALSE(d$visible)) d$targets
  ))
  expect_equal(hidden, 1L)
})

test_that("the file is called enriched_pathways_by_<method>_<grouping> (ENR-006)", {
  expect_equal(
    vapp_pathways_source()$stem("enrichr", "cluster"),
    "enriched_pathways_by_enrichr_cluster"
  )
})

test_that("a data set with no enrichment has no method, and the page says so (ENR-008)", {
  ds <- vapp_stats_fake()
  src <- vapp_pathways_source()
  expect_equal(src$first(ds), character())
  expect_match(src$messages$not_included, "not included in this data set")
})

test_that("the Info text explains both methods and the options (ENR-010)", {
  info <- vapp_pathways_source()$info
  expect_match(info, "Enrichr")
  expect_match(info, "GSVA")
  expect_match(info, "Highlight values with colours")
  # the GSVA link is a link (the old page had a comma in its tag)
  expect_false(grepl("_blank',", info, fixed = TRUE))
})
