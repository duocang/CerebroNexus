# ST-05: the Marker genes page's source, and its stored tables against the
# numeric reference of the old implementation (S-09).

test_that("the source lists the methods and the groupings of the stored tables (MRK-002)", {
  ds <- vapp_stats_sample()
  src <- vapp_markers_source()
  expect_equal(src$first(ds), "seurat")
  expect_equal(src$second(ds, "seurat"), c("cluster", "cell_type"))
  expect_equal(src$labels[["first"]], "Method")
  expect_equal(src$labels[["second"]], "Grouping variable")
})

test_that("the table is as stored; its first column is the grouping variable's levels (MRK-003)", {
  ds <- vapp_stats_sample()
  src <- vapp_markers_source()
  x <- src$read(ds, "seurat", "cluster")
  expect_equal(names(x), c("group", "gene", "avg_log2FC"))
  expect_true(vapp_result_grouped(x, src$group_of("seurat", "cluster")))
  expect_equal(vapp_result_levels(x, "cluster"), as.character(1:6))
  # a subgroup is cut from it (MRK-004), and all of it on request
  expect_equal(nrow(vapp_result_rows(x, "cluster", "1")), 2L)
  expect_equal(nrow(vapp_result_rows(x, "cluster", NULL)), nrow(x))
})

test_that("a stored status shows its sentence, and an unknown one falls back (MRK-007)", {
  src <- vapp_markers_source()
  expect_match(
    src$statuses$no_markers_found,
    "No marker genes meet the saved thresholds"
  )
  expect_match(src$messages$not_included, "not included in this data set")
  expect_match(src$messages$no_groups, "Choose another method")
  expect_match(src$messages$no_results, "for this grouping")
})

test_that("the file is called marker_genes_by_<method>_<grouping> (MRK-006)", {
  src <- vapp_markers_source()
  expect_equal(src$stem("seurat", "cluster"), "marker_genes_by_seurat_cluster")
  expect_equal(
    src$stem("scanpy: wilcoxon", "Annotation 3 (medium with DA)"),
    "marker_genes_by_scanpy_wilcoxon_Annotation_3_medium_with_DA_"
  )
})

test_that("the Info text says where the markers come from and explains the options (MRK-009)", {
  info <- vapp_markers_source()$info
  expect_match(
    info,
    "Shown here are the marker genes identified for each group"
  )
  expect_match(info, "FindAllMarkers", fixed = TRUE)
  expect_match(info, "Show results for all subgroups")
  expect_match(info, "Automatically format numbers")
})

test_that("a data set with no marker table has no method (MRK-001, MRK-008)", {
  ds <- vapp_stats_fake()
  expect_equal(vapp_markers_source()$first(ds), character())
})

test_that("a stored table that holds no gene is a status, not an empty table (MRK-007)", {
  ds <- vapp_stats_fake(
    tables = list(
      list(
        kind = "marker_genes",
        key = list(method = "m", group = "g"),
        status = "no_markers_found"
      ),
      list(
        kind = "marker_genes",
        key = list(method = "m", group = "h"),
        data = data.frame(group = character(), gene = character())
      )
    )
  )
  src <- vapp_markers_source()
  expect_equal(src$read(ds, "m", "g"), "no_markers_found")
  expect_equal(nrow(src$read(ds, "m", "h")), 0L)
})

# the stored tables of the data sets with markers, as the old page showed them
test_that("the stored tables have the rows and the checksums the old page had", {
  for (name in c("ms", "eae")) {
    ds <- vapp_stats_large(name)
    ref <- vapp_stats_ref(name, "marker-genes")$tables
    src <- vapp_markers_source()
    compared <- 0L
    for (method in src$first(ds)) {
      for (group in src$second(ds, method)) {
        want <- ref[[paste(method, group, sep = "::")]]
        expect_false(is.null(want), info = paste(name, method, group))
        got <- vapp_stats_signature(src$read(ds, method, group))
        expect_equal(got$nrow, want$nrow, info = paste(name, group))
        expect_equal(
          got$columns,
          unlist(want$columns),
          info = paste(name, group)
        )
        for (col in unlist(want$columns)) {
          w <- want$checksums[[col]]
          g <- got$checksums[[col]]
          info <- paste(name, group, col)
          expect_equal(g$n_na, w$n_na, info = info)
          if (!is.null(w$md5)) {
            expect_equal(g$n_unique, w$n_unique, info = info)
            expect_identical(g$md5, w$md5, info = info)
          } else {
            expect_equal(g$sum, w$sum, tolerance = 1e-6, info = info)
            expect_equal(g$min, w$min, tolerance = 1e-6, info = info)
            expect_equal(g$max, w$max, tolerance = 1e-6, info = info)
          }
        }
        compared <- compared + 1L
      }
    }
    expect_equal(compared, length(ref), info = name)
  }
})
