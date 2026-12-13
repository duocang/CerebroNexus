# ST-04: the Most expressed genes module (spec 7.3) in a Shiny test session.

mostexpr_args <- function(ds) {
  list(
    dataset = shiny::reactive(ds),
    selection = shiny::reactive(NULL),
    palette = shiny::reactive(NULL)
  )
}

test_that("the groupings and the metrics a grouping has are the choices (MEG-002, MEG-004)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_mostexpr_server, args = mostexpr_args(ds), {
    expect_equal(first_choices(), c("cluster", "sample", "cell_type", "phase"))
    session$setInputs(first = "cluster")
    expect_equal(unname(second_choices()), c("stored", "mean"))
    session$setInputs(first = "sample")
    expect_equal(unname(second_choices()), "mean")
  })
})

test_that("the stored score is the table as stored, under its own name (MEG-005)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_mostexpr_server, args = mostexpr_args(ds), {
    session$setInputs(first = "cluster", second = "stored", subgroup = "1")
    expect_equal(names(shown()), c("cluster", "gene", "Stored score"))
    expect_equal(shown()$gene, c("G001", "G002"))
    expect_equal(shown()[["Stored score"]], c(5, 4.636))
    expect_equal(
      output$note,
      "The mean expression of each gene in the group. Shown as stored."
    )
    expect_equal(stem(), "stored_expression_score_cluster")
  })
})

test_that("the mean expression has all the genes of a level, the highest first (MEG-004, MEG-005)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_mostexpr_server, args = mostexpr_args(ds), {
    session$setInputs(first = "cluster", second = "mean", subgroup = "2")
    x <- shown()
    expect_equal(names(x), c("cluster", "gene", "Mean expression"))
    expect_equal(nrow(x), 120L)
    expect_equal(unique(x$cluster), "2")
    expect_false(is.unsorted(rev(x[["Mean expression"]])))
    expect_equal(stem(), "mean_expression_cluster")
    session$setInputs(show_all = TRUE)
    expect_equal(nrow(shown()), 720L)
  })
})

test_that("a metric the new grouping does not have is dropped, the first one takes its place (MEG-004)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_mostexpr_server, args = mostexpr_args(ds), {
    session$setInputs(first = "sample", second = "stored")
    expect_equal(b(), "mean")
    session$setInputs(second = "mean")
    expect_equal(b(), "mean")
  })
})

test_that("the subgroup selector is there for a table whose first column is the grouping (MEG-006)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_mostexpr_server, args = mostexpr_args(ds), {
    session$setInputs(first = "cluster", second = "stored", subgroup = "1")
    expect_equal(output$has_subgroups, "yes")
    expect_equal(subgroups(), as.character(1:6))
  })
})

test_that("a data set with no summaries says so (MEG-002)", {
  shiny::testServer(
    vapp_mostexpr_server,
    args = mostexpr_args(vapp_stats_fake()),
    {
      expect_match(output$message, "Expression summaries are not included")
    }
  )
})

test_that("the mean of a real data set is made for one subgroup at a time (MEG-004)", {
  ds <- vapp_stats_large("ms")
  shiny::testServer(vapp_mostexpr_server, args = mostexpr_args(ds), {
    session$setInputs(first = "sample_id", second = "mean")
    sub <- subgroups()
    expect_equal(length(sub), 6L)
    session$setInputs(subgroup = sub[[1L]])
    expect_equal(nrow(shown()), 266L)
    expect_equal(unique(shown()$sample_id), sub[[1L]])
  })
})
