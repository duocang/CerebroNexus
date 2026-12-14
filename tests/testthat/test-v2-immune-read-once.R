# FP-04: two sessions that open the same data set for the first time at the same
# moment share one reading of its immune repertoire (ST-16), and a reading that
# is over is not remembered, so the next ask starts a new one.

test_that("a second ask for the same data set while it is being read joins the first reading", {
  started <- 0L
  vapp_immune_store$reading <- list()
  testthat::local_mocked_bindings(
    vapp_task_run = function(fun, args) {
      started <<- started + 1L
      promises::promise(function(resolve, reject) {
        later::later(function() resolve(list(fingerprint = "fp-a")), 0.2)
      })
    }
  )
  first <- vapp_immune_read_once("a.cnx", "fp-a")
  second <- vapp_immune_read_once("a.cnx", "fp-a")
  other <- vapp_immune_read_once("b.cnx", "fp-b")
  expect_identical(started, 2L)
  expect_identical(first, second)
  expect_false(identical(first, other))
  # drain the event loop: both readings end and are forgotten
  deadline <- Sys.time() + 5
  while (length(vapp_immune_store$reading) > 0L && Sys.time() < deadline) {
    later::run_now(0.05)
  }
  expect_length(vapp_immune_store$reading, 0L)
  vapp_immune_read_once("a.cnx", "fp-a")
  expect_identical(started, 3L)
  deadline <- Sys.time() + 5
  while (length(vapp_immune_store$reading) > 0L && Sys.time() < deadline) {
    later::run_now(0.05)
  }
})
