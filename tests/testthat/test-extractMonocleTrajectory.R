test_that("Monocle trajectory coordinates and metadata follow the Seurat cell order", {
  skip_if_not_installed("monocle")
  skip_if_not_installed("SeuratObject")
  skip_if_not_installed("igraph")
  for (retained in list(6:1, c(6L, 3L, 2L))) {
    fixture <- test_monocle_fixture(6L, retained)
    run <- function() {
      extractMonocleTrajectory(fixture$monocle, fixture$seurat, "lineage")
    }
    if (length(retained) < 6L) {
      expect_warning(output <- run(), "3 cells present")
    } else {
      output <- run()
    }
    value <- output@misc$trajectories$monocle2$lineage
    indices <- match(seq_len(6L), retained)
    expect_identical(rownames(value$meta), colnames(fixture$seurat))
    expect_equal(value$meta$DR_1, ifelse(is.na(indices), NA, seq_len(6L)))
    expect_equal(value$meta$DR_2, ifelse(is.na(indices), NA, sqrt(seq_len(6L))))
    expect_identical(value$meta$pseudotime, retained[indices] / 2)
    expect_identical(
      value$meta$state,
      fixture$monocle@phenoData@data$State[indices]
    )
    expect_equal(value$edges$weight, c(2, 4))
    nodes <- fixture$monocle@reducedDimK
    for (endpoint in c("source", "target")) {
      vertices <- value$edges[[endpoint]]
      for (dimension in 1:2) {
        expect_equal(
          value$edges[[paste0(endpoint, "_dim_", dimension)]],
          unname(nodes[dimension, vertices])
        )
      }
    }
  }
})
