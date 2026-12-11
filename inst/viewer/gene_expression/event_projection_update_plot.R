##----------------------------------------------------------------------------##
## Update projection plot when expression_projection_data_to_plot() changes.
## Runs before the page's controls are built (priority 0), so the first frame
## is not queued behind them.
##----------------------------------------------------------------------------##
expression_projection_last_drawn <- NULL
expression_projection_last_feedback <- NULL
expression_projection_last_token <- NULL
## A frame pushed immediately on a dataset switch while already on Gene
## Expression, before the browser's follow-up render_request arrives. Adopted
## once that request arrives so the frame is not sent twice.
expression_projection_unrequested <- NULL
expression_projection_adopt_seconds <- 10

## Not when the frame `data` would draw now is no longer the one pushed (a
## control that changed or bound with another value in between); the frame
## names the request it answers, which is the one difference allowed.
expression_projection_adopt_request <- function(
  render_request,
  current_context,
  data
) {
  unrequested <- expression_projection_unrequested
  if (is.null(unrequested)) {
    return(FALSE)
  }
  expression_projection_unrequested <<- NULL
  frame_fields <- setdiff(names(data), "render_request")
  drawn <- expression_projection_last_drawn
  adopt <- is.list(drawn) &&
    identical(
      data[frame_fields],
      drawn[setdiff(names(drawn), "render_request")]
    ) &&
    viewerDatasetContextEqual(
      render_request$dataset_context,
      unrequested$dataset_context
    ) &&
    viewerDatasetContextEqual(current_context, unrequested$dataset_context) &&
    (isTRUE(render_request$kept) ||
      (isTRUE(
        difftime(Sys.time(), unrequested$sent, units = "secs") <=
          expression_projection_adopt_seconds
      ) &&
        identical(unrequested$connection, viewerConnectionNonce()))) &&
    is.null(isolate(input[["cell_view_names_resource_failed"]]))
  if (!adopt) {
    return(FALSE)
  }
  expression_projection_last_drawn$render_request <<- render_request
  feedback <- cerebroFeedbackControls("expression_projection", input)
  if (!is.null(expression_projection_last_token)) {
    cerebroSendViewFeedback(
      "expression_projection",
      expression_projection_last_token,
      current_context,
      feedback
    )
    expression_projection_last_feedback <<- feedback
  }
  TRUE
}

expression_projection_emit <- function(data, feedback) {
  drawn <- data
  data$feedback <- feedback
  ## The order the browser was last told (a patch since the parameters).
  data$plot_parameters$plot_order <- expressionPlotOrderLabel(
    isolate(expression_projection_plotting_order())
  )
  expression_projection_parameters_other[['reset_axes']] <- FALSE
  ## Payload construction consults browser-published transport/cache state.
  ## Those reads are snapshots for this render, not plot dependencies: the
  ## browser republishes shared geometry after every paint, and subscribing to
  ## it here creates an endless render/publish feedback loop.
  expressionProjectionProgressUpdate(
    0.72,
    "Transferring expression colours..."
  )
  token_before <- .cerebro_cell_view_render_serial
  tryCatch(
    isolate(expression_projection_update_plot(data)),
    error = function(error) {
      expressionProjectionProgressClose()
      stop(error)
    }
  )
  ## Recorded once sent: a frame that failed is drawn again on the next run.
  expression_projection_last_drawn <<- drawn
  if (.cerebro_cell_view_render_serial > token_before) {
    expression_projection_last_token <<- .cerebro_cell_view_render_serial
    expression_projection_last_feedback <<- feedback
  }
  expressionProjectionProgressUpdate(0.9, "Drawing expression colours...")
  invisible(TRUE)
}

observe(
  {
    render_request <- input[["expression_projection_render_request"]]
    req(is.list(render_request), is.list(render_request$dataset_context))
    current_context <- viewer_loaded_dataset_context()
    req(viewerDatasetContextEqual(
      render_request$dataset_context,
      current_context
    ))
    ## The debounced value is not there yet for the first frame (or is from the
    ## previous dataset); take the current one rather than wait for the timer.
    data <- tryCatch(
      expression_projection_data_to_plot(),
      shiny.silent.error = function(error) NULL
    )
    if (!viewerDatasetContextEqual(data$dataset_context, current_context)) {
      data <- expression_projection_data_to_plot_raw()
    }
    req(
      data,
      identical(data$dataset, data_set()),
      viewerDatasetContextEqual(data$dataset_context, current_context)
    )
    ## "% of cells" reaches R first as the shared scatter edit (which may or may
    ## not draw a frame) and then as the slider's own debounced value. Re-run on
    ## the latter, so the drawn frame acknowledges it.
    ## The group filters the browser applies draw no frame either.
    input[["expression_projection_percentage_cells_to_show"]]
    expression_projection_group_filters()
    ## The frame this request asks for was pushed already: acknowledge it and
    ## draw nothing. Only here, after everything above was read, so that the
    ## observer stays subscribed to the controls and a later edit still draws.
    if (
      expression_projection_adopt_request(render_request, current_context, data)
    ) {
      return()
    }
    feedback <- cerebroFeedbackControls("expression_projection", input)
    ## The debounce timer later delivers the value drawn here. Controls that
    ## change without changing the frame (the drawer's controls binding, or an
    ## edit that draws the same cells) are acknowledged against the painted
    ## frame instead of resending it, once the current value agrees.
    if (identical(data, expression_projection_last_drawn)) {
      current <- tryCatch(
        expression_projection_data_to_plot_raw(),
        shiny.silent.error = function(error) NULL
      )
      if (
        !identical(feedback, expression_projection_last_feedback) &&
          !is.null(expression_projection_last_token) &&
          identical(current, data)
      ) {
        cerebroSendViewFeedback(
          "expression_projection",
          expression_projection_last_token,
          current_context,
          feedback
        )
        expression_projection_last_feedback <<- feedback
      }
      return()
    }
    expression_projection_emit(data, feedback)
  },
  priority = 100
)

## Push the first frame immediately on a dataset switch while already on Gene
## Expression, rather than waiting for the browser's follow-up render_request
## round trip.
observe(
  {
    current_context <- viewer_loaded_dataset_context()
    req(identical(isolate(input[["sidebar"]]), "geneExpression"))
    req(!is.null(isolate(input[["expression_projection_render_request"]])))
    ## Its request could not be adopted once the cell names file failed (see
    ## *_adopt_request()), so the frame would be drawn twice: the request
    ## draws it.
    req(is.null(isolate(input[["cell_view_names_resource_failed"]])))
    if (
      is.list(expression_projection_last_drawn) &&
        viewerDatasetContextEqual(
          expression_projection_last_drawn$dataset_context,
          current_context
        )
    ) {
      return()
    }
    data <- tryCatch(
      isolate(expression_projection_data_to_plot_raw()),
      shiny.silent.error = function(error) NULL
    )
    req(
      data,
      identical(data$dataset, isolate(data_set())),
      viewerDatasetContextEqual(data$dataset_context, current_context)
    )
    feedback <- isolate(cerebroFeedbackControls("expression_projection", input))
    expression_projection_emit(data, feedback)
    expression_projection_unrequested <<- list(
      dataset_context = current_context,
      sent = Sys.time(),
      connection = viewerConnectionNonce()
    )
  },
  priority = -1
)

## "Highest expression on top" reorders the drawn points in the browser: the
## frame keeps its cells and colours.
observeEvent(
  expression_projection_plotting_order(),
  {
    req(!is.null(expression_projection_last_token))
    session$sendCustomMessage(
      "cell_view_appearance",
      list(
        id = "expression_projection",
        dataset_context = viewer_loaded_dataset_context(),
        dataset_fingerprint = viewerDatasetIdentity()$fingerprint,
        values = list(
          paint_order = if (isTRUE(expression_projection_plotting_order())) {
            "highest"
          } else {
            "natural"
          }
        )
      )
    )
  },
  ignoreInit = TRUE
)
