# The end of an idle session: the seconds the page is given, and what R does
# when the page says the time is over.

test_that("the page is given 600 seconds, or the option's, from 5 on", {
  withr::local_options(cerebro.viewer_idle_seconds = NULL)
  expect_identical(vapp_idle_seconds(), 600L)
  withr::local_options(cerebro.viewer_idle_seconds = 30)
  expect_identical(vapp_idle_seconds(), 30L)
  for (bad in list(1, "x", NA_real_, c(60, 70), TRUE)) {
    withr::local_options(cerebro.viewer_idle_seconds = bad)
    expect_identical(vapp_idle_seconds(), 600L)
  }
})

test_that("the shell page carries the seconds", {
  dir <- vapp_test_app_dir()
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  service <- vapp_data_service(config, vapp_registry(config))
  withr::local_options(cerebro.viewer_idle_seconds = 45)
  rendered <- htmltools::renderTags(vapp_ui(config, service)(NULL))
  expect_match(rendered$head, '"idle_seconds":45', fixed = TRUE)
})

test_that("a session is closed when the page says it was left idle, and not before", {
  closed <- new.env()
  closed$n <- 0L
  shiny::testServer(
    function(input, output, session) {
      vapp_idle_session(input, session, close = function() {
        closed$n <- closed$n + 1L
      })
    },
    {
      session$flushReact()
      expect_identical(closed$n, 0L)
      session$setInputs(cnx_timeout = list(idle_seconds = 600))
      expect_identical(closed$n, 1L)
    }
  )
})
