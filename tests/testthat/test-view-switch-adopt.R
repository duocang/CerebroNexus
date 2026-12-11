## A frame pushed at once on a data set switch (Spatial, Gene expression) answers
## the browser's request that follows it, but only while it is still the frame
## that request would draw (*_adopt_request() in event_projection_update_plot.R).

adopt_scope <- function(page, name) {
  scope <- new.env(parent = globalenv())
  scope$`%||%` <- function(x, y) if (is.null(x)) y else x
  scope$input <- list()
  scope$isolate <- function(x) x
  scope$viewerDatasetContextEqual <- function(a, b) identical(a, b)
  scope$cerebroFeedbackControls <- function(...) list()
  scope$connection <- 1
  scope$viewerConnectionNonce <- function() scope$connection
  ## The page's state the function assigns with <<- (kept out of globalenv).
  scope$spatial_projection_last_feedback <- NULL
  scope$expression_projection_last_feedback <- NULL
  scope$sent_feedback <- 0L
  scope$cerebroSendViewFeedback <- function(...) {
    scope$sent_feedback <- scope$sent_feedback + 1L
  }
  path <- viewer_test_path(page, "event_projection_update_plot.R")
  for (declared in c(sub("_request$", "_seconds", name), name)) {
    eval(viewer_r_assignment(path, declared), scope)
  }
  scope
}

adopt_context <- list(dataset_key = "B", generation = 2L)
adopt_request <- list(nonce = 7, dataset_context = adopt_context)

test_that("Spatial adopts the request its switch frame answers, not one asking for another frame", {
  scope <- adopt_scope("spatial", "spatial_projection_adopt_request")
  scope$spatial_projection_render_request_seen <- function(value) {
    invisible(value)
  }
  scope$spatial_projection_last_token <- 3L
  pushed <- list(dataset_context = adopt_context, colour = "cluster")
  arm <- function() {
    scope$spatial_projection_last_render <- pushed
    scope$spatial_projection_unrequested <- list(
      dataset_context = adopt_context,
      sent = Sys.time(),
      connection = 1
    )
  }

  arm()
  expect_true(scope$spatial_projection_adopt_request(
    adopt_request,
    adopt_context,
    pushed
  ))
  expect_null(scope$spatial_projection_unrequested)

  ## A control bound with another value before the request came: draw it.
  arm()
  changed <- modifyList(pushed, list(colour = "sample"))
  expect_false(scope$spatial_projection_adopt_request(
    adopt_request,
    adopt_context,
    changed
  ))
  expect_null(scope$spatial_projection_unrequested)

  ## The browser reconnected after the push: the frame may never have arrived,
  ## unless the browser says it holds it.
  arm()
  scope$connection <- 2
  expect_false(scope$spatial_projection_adopt_request(
    adopt_request,
    adopt_context,
    pushed
  ))
  arm()
  expect_true(scope$spatial_projection_adopt_request(
    modifyList(adopt_request, list(kept = TRUE)),
    adopt_context,
    pushed
  ))
})

test_that("Gene expression adopts its switch frame whatever request it names, not a changed frame", {
  scope <- adopt_scope("gene_expression", "expression_projection_adopt_request")
  scope$expression_projection_last_token <- 3L
  ## The pushed frame names the request the page had before the switch.
  pushed <- list(
    dataset_context = adopt_context,
    render_request = list(nonce = 1),
    expression_levels = c(0, 1, 2)
  )
  arm <- function() {
    scope$expression_projection_last_drawn <- pushed
    scope$expression_projection_unrequested <- list(
      dataset_context = adopt_context,
      sent = Sys.time(),
      connection = 1
    )
  }

  arm()
  current <- modifyList(pushed, list(render_request = adopt_request))
  expect_true(scope$expression_projection_adopt_request(
    adopt_request,
    adopt_context,
    current
  ))
  expect_identical(
    scope$expression_projection_last_drawn$render_request,
    adopt_request
  )

  ## Another gene's levels before the request came: draw it.
  arm()
  changed <- modifyList(current, list(expression_levels = c(5, 5, 5)))
  expect_false(scope$expression_projection_adopt_request(
    adopt_request,
    adopt_context,
    changed
  ))
  expect_null(scope$expression_projection_unrequested)

  ## A request after a reconnect is drawn.
  arm()
  scope$connection <- 2
  expect_false(scope$expression_projection_adopt_request(
    adopt_request,
    adopt_context,
    current
  ))
})
