# FP-04: the paired scatter by a property of the samples, with facets (IMR-018,
# IMR-019), the order of the groups the reader gives (IMR-006) and the rows read
# once for two sessions (ST-16).

# Four samples made from the two of the sample data set: s1 and s2 as they are,
# s3 and s4 their copies, so that every sample has the same clones.
pair_rows <- function() {
  x <- vapp_immune_sample_rows()
  x <- x[x$receptor == "TCR", , drop = FALSE]
  copy <- function(from, to) {
    y <- x[x$sample == from, , drop = FALSE]
    y$sample <- to
    y
  }
  rbind(x, copy("s1", "s3"), copy("s2", "s4"))
}

pair_meta <- function() {
  data.frame(
    sample = c("s1", "s2", "s3", "s4"),
    arm = c("treated", "control", "treated", "control"),
    site = c("lung", "lung", "blood", "blood"),
    donor = c("d1", "d2", "d3", "d4"),
    stringsAsFactors = FALSE
  )
}

test_that("the pair and facet columns are the ones with two levels and with two or more (IMR-019)", {
  choices <- vapp_immune_pair_choices(pair_meta())
  expect_equal(choices$compare, c("arm", "site"))
  expect_equal(choices$facet, c("arm", "site", "donor"))
  expect_equal(
    vapp_immune_pair_choices(pair_meta()[1L, ]),
    list(compare = character(), facet = character())
  )
  expect_equal(
    vapp_immune_default_facet(pair_meta(), "arm", choices$facet),
    "site"
  )
  expect_equal(vapp_immune_default_facet(pair_meta(), "", choices$facet), "")
  # a facet that leaves one level of the pair out of a facet is not the default
  odd <- pair_meta()
  odd$arm <- c("treated", "control", "treated", "treated")
  expect_equal(vapp_immune_default_facet(odd, "arm", c("site")), "")
})

test_that("the sample table keeps the columns that hold one value in every sample", {
  x <- pair_rows()
  x$cell <- seq_len(nrow(x)) - 1L
  arm <- c(s1 = "treated", s2 = "control", s3 = "treated", s4 = "control")
  mixed <- seq_len(nrow(x)) %% 2L
  ds <- list(
    meta = function(name) {
      switch(
        name,
        arm = unname(arm[x$sample]),
        # varies inside a sample: not a property of the sample
        phase = ifelse(mixed == 0L, "g1", "s")
      )
    }
  )
  meta <- vapp_immune_sample_meta(ds, x, c("sample", "arm", "phase"))
  expect_equal(names(meta), c("sample", "arm"))
  expect_equal(meta$arm, c("treated", "control", "treated", "control"))
  expect_null(vapp_immune_sample_meta(ds, x[x$sample == "s1", ], "arm"))
})

test_that("one pair, or a pair for each facet, from the first sample of each level (IMR-019)", {
  x <- pair_rows()
  clone <- vapp_immune_clone(x, "aa", "both")
  has <- vapp_immune_clone_samples(x, "aa")
  one <- vapp_immune_pair_panels(clone, x, pair_meta(), "arm", "", has, "total")
  expect_length(one, 1L)
  expect_equal(c(one[[1]]$x, one[[1]]$y), c("s2", "s1"))
  expect_equal(one[[1]]$title, "control vs treated")
  two <- vapp_immune_pair_panels(
    clone,
    x,
    pair_meta(),
    "arm",
    "site",
    has,
    "total"
  )
  expect_length(two, 2L)
  expect_equal(
    vapply(two, function(p) p$title, ""),
    c("lung: control vs treated", "blood: control vs treated")
  )
  expect_equal(
    vapply(two, function(p) paste(p$x, p$y), ""),
    c("s2 s1", "s4 s3")
  )
  # the table of a pair is the one the manual comparison of those samples makes
  by_hand <- vapp_immune_scatter(
    clone,
    x$sample,
    x$sample,
    "s4",
    "s3",
    has,
    "total"
  )
  expect_equal(two[[2]]$table, by_hand)
  # not a pair of two levels
  expect_null(vapp_immune_pair_panels(
    clone,
    x,
    pair_meta(),
    "donor",
    "",
    has,
    "total"
  ))
})

test_that("the facets are one figure, in rows of at most four (IMR-019)", {
  expect_equal(vapp_immune_facet_grid(6L), list(columns = 4L, rows = 2L))
  expect_equal(vapp_immune_facet_grid(3L), list(columns = 3L, rows = 1L))
  expect_equal(vapp_immune_facet_height(1L), 450L)
  expect_equal(vapp_immune_facet_height(6L), 840L)
  x <- pair_rows()
  clone <- vapp_immune_clone(x, "aa", "both")
  has <- vapp_immune_clone_samples(x, "aa")
  panels <- vapp_immune_pair_panels(
    clone,
    x,
    pair_meta(),
    "arm",
    "site",
    has,
    "total"
  )
  built <- plotly::plotly_build(vapp_immune_scatter_facets(
    panels,
    "proportion"
  ))
  titles <- vapply(built$x$layout$annotations, function(a) a$text %||% "", "")
  expect_true(all(
    c("lung: control vs treated", "blood: control vs treated") %in% titles
  ))
  # the second panel has its own axes, and its diagonal is drawn on them
  expect_true("x2" %in% unlist(lapply(built$x$data, function(t) t$xaxis)))
  expect_true(any(vapply(
    built$x$layout$shapes,
    function(s) identical(s$xref, "x2"),
    NA
  )))
  # no pair at all is a sentence
  empty <- plotly::plotly_build(vapp_immune_scatter_facets(list()))
  expect_match(empty$x$layout$annotations[[1]]$text, "No valid pairs")
})

test_that("the groups are in the order the reader gave, the others after them (IMR-006)", {
  units <- c("b", "c", "a", "d")
  expect_equal(vapp_immune_order_units(units, NULL), c("a", "b", "c", "d"))
  expect_equal(
    vapp_immune_order_units(units, c("c", "a")),
    c("c", "a", "b", "d")
  )
  # a name that is not a group is left out, a repeat counts once
  expect_equal(
    vapp_immune_order_units(units, c("z", "d", "d", "b")),
    c("d", "b", "a", "c")
  )
  expect_equal(vapp_immune_order_units(units, "data"), c("a", "b", "c", "d"))
  expect_equal(vapp_immune_custom_order('["c","a"]'), c("c", "a"))
  expect_equal(vapp_immune_custom_order(""), character())
  expect_equal(vapp_immune_custom_order("[]"), character())
  expect_equal(vapp_immune_custom_order("not json"), character())
  expect_equal(vapp_immune_custom_order(NULL), character())
})

test_that("the list the groups are dragged in has one item for each, and needs two", {
  html <- as.character(vapp_immune_order_list("m-order_custom", c("s1", "s2")))
  expect_match(html, 'data-input="m-order_custom"', fixed = TRUE)
  expect_match(html, 'data-value="s1"', fixed = TRUE)
  expect_match(html, 'id="m-order_reset"', fixed = TRUE)
  expect_match(html, 'id="m-order_custom"', fixed = TRUE)
  expect_null(vapp_immune_order_list("m-order_custom", "s1"))
  # a group name with markup is text
  evil <- as.character(vapp_immune_order_list("m-o", c("<b>x</b>", "y")))
  expect_false(grepl("<b>x</b>", evil, fixed = TRUE))
})

test_that("two sessions that open a data set at the same time read its rows once (ST-16)", {
  ds <- vapp_stats_sample()
  withr::local_options(cerebro.viewer_task_workers = 0L)
  vapp_immune_store$rows <- list()
  vapp_immune_store$reading <- list()
  withr::defer({
    vapp_immune_store$rows <- list()
    vapp_immune_store$reading <- list()
  })
  reads <- 0L
  real <- vapp_immune_job_rows
  testthat::local_mocked_bindings(
    vapp_immune_job_rows = function(path) {
      reads <<- reads + 1L
      real(path)
    }
  )
  needed <- shiny::reactiveVal(TRUE)
  shiny::testServer(
    function(id) {
      shiny::moduleServer(id, function(input, output, session) {
        session$userData$a <- vapp_immune_loader(function() ds, needed)
        session$userData$b <- vapp_immune_loader(function() ds, needed)
      })
    },
    {
      for (i in 1:200) {
        later::run_now(0.01)
        session$flushReact()
        if (!session$userData$a$reading() && !session$userData$b$reading()) {
          break
        }
      }
      expect_equal(reads, 1L)
      expect_equal(nrow(session$userData$a$rows()), 180L)
      expect_equal(nrow(session$userData$b$rows()), 180L)
      # one copy is kept, not one for each session
      expect_equal(names(vapp_immune_store$rows), ds$fingerprint)
      # the reading is over: the store is empty of it, and a later one starts anew
      expect_length(vapp_immune_store$reading, 0L)
    },
    args = list(id = "twice")
  )
})
