# ST-13: the Extra material module (spec 7.3) in a Shiny test session.

extra_args <- function(ds) {
  list(
    dataset = shiny::reactive(ds),
    selection = shiny::reactive(NULL),
    palette = shiny::reactive(NULL)
  )
}

# a data set with a workbook of two sheets, a lone table and two figures
extra_fake <- function() {
  p <- ggplot2::ggplot(
    data.frame(x = 1:3, y = c(2, 4, 3)),
    ggplot2::aes(x, y)
  ) +
    ggplot2::geom_point()
  vapp_stats_fake(
    tables = list(
      list(
        kind = "extra_table",
        key = list(name = "qc"),
        data = data.frame(m = c("=a", "b"), v = 1:2)
      ),
      list(
        kind = "extra_table",
        key = list(name = "Book \u00b7 A"),
        data = data.frame(g = letters[1:5], n = 1:5)
      ),
      list(
        kind = "extra_table",
        key = list(name = "Book \u00b7 B"),
        data = data.frame(z = 1:3)
      ),
      list(
        kind = "extra_plot",
        key = list(name = "scatter"),
        data = p,
        n_rows = 0L
      ),
      list(
        kind = "extra_plot",
        key = list(name = "broken"),
        data = "not a plot",
        n_rows = 0L
      )
    )
  )
}

test_that("a data set without extra material says so (EXM-012)", {
  none <- vapp_stats_fake()
  shiny::testServer(vapp_extra_server, args = extra_args(none), {
    session$flushReact()
    expect_equal(output$has_extra, "no")
    expect_equal(
      output$message,
      "No extra material is included in this data set."
    )
    expect_equal(output$choose_message, "No extra material available.")
  })
})

test_that("the types, files and tables follow the data set (EXM-002, EXM-003)", {
  shiny::testServer(vapp_extra_server, args = extra_args(extra_fake()), {
    session$flushReact()
    expect_equal(output$has_extra, "yes")
    expect_equal(output$many_categories, "yes")
    expect_equal(output$many_files, "yes")
    expect_equal(category(), "tables")
    expect_equal(file(), "Tables")
    expect_equal(sheets()$name, "qc")
    session$setInputs(category = "tables", file = "Book")
    expect_equal(sheets()$label, c("A", "B"))
    expect_equal(sheet(), "Book \u00b7 A")
    session$setInputs(sheet = "Book \u00b7 B")
    expect_equal(sheet(), "Book \u00b7 B")
    # a table that is not in the file chosen is the first of the file
    session$setInputs(file = "Tables", sheet = "Book \u00b7 B")
    expect_equal(sheet(), "qc")
    session$setInputs(category = "plots")
    expect_equal(category(), "plots")
    expect_equal(plot_name(), "scatter")
  })
  # a data set with tables only has no type to choose
  only <- vapp_stats_fake(
    tables = list(list(
      kind = "extra_table",
      key = list(name = "t"),
      data = data.frame(a = 1)
    ))
  )
  shiny::testServer(vapp_extra_server, args = extra_args(only), {
    session$flushReact()
    expect_equal(output$many_categories, "no")
    expect_equal(output$many_files, "no")
  })
})

test_that("a table is shown with its text made safe, and the downloads have its name (EXM-004, EXM-007)", {
  shiny::testServer(vapp_extra_server, args = extra_args(extra_fake()), {
    session$setInputs(category = "tables", file = "Tables", sheet = "qc")
    x <- table()
    expect_equal(x$m, c("'=a", "b"))
    expect_equal(x$v, 1:2)
    expect_false(is.null(output$table))
    csv <- readLines(output$csv)
    expect_equal(csv[[1L]], "\"m\",\"v\"")
    expect_equal(csv[[2L]], "\"'=a\",1")
    expect_match(stem(), "^extra_material_tables_Tables_qc$")
    session$setInputs(file = "Book", sheet = "Book \u00b7 A")
    expect_equal(stem(), "extra_material_tables_Book_A")
    expect_equal(nrow(table()), 5L)
  })
})

test_that("a figure is a ggplot made interactive, or as it is, and an object that is no ggplot draws nothing (EXM-008 to EXM-010)", {
  shiny::testServer(vapp_extra_server, args = extra_args(extra_fake()), {
    session$setInputs(category = "plots", plot = "scatter", interactive = TRUE)
    expect_s3_class(figure(), "ggplot")
    expect_false(is.null(output$figure))
    expect_match(output$plot_host$html, "plotly", fixed = TRUE)
    session$setInputs(interactive = FALSE)
    expect_match(output$plot_host$html, "shiny-plot-output", fixed = TRUE)
    expect_false(is.null(output$plain))
    # an object that is no ggplot: no figure and no error
    session$setInputs(plot = "broken")
    expect_error(figure(), class = "shiny.silent.error")
    expect_silent(session$flushReact())
  })
})

test_that("a table of the sample data set is there to be read (EXM-001)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_extra_server, args = extra_args(ds), {
    session$flushReact()
    expect_equal(output$has_extra, "yes")
    expect_equal(output$many_categories, "no")
    session$setInputs(
      category = "tables",
      file = "Tables",
      sheet = "qc summary"
    )
    expect_equal(
      table(),
      data.frame(metric = c("cells", "genes"), value = c(300, 120)),
      ignore_attr = TRUE
    )
  })
})

test_that("a data set whose tables are all empty says there is none (EXM-012)", {
  empty <- vapp_stats_fake(
    tables = list(list(
      kind = "extra_table",
      key = list(name = "t"),
      data = data.frame(),
      n_rows = 0L
    ))
  )
  shiny::testServer(vapp_extra_server, args = extra_args(empty), {
    session$flushReact()
    expect_equal(output$has_extra, "yes")
    expect_equal(output$has_table, "no")
    expect_equal(output$message, "No non-empty tables available.")
  })
})
