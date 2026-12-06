##----------------------------------------------------------------------------##
## Function that updates projections.
##----------------------------------------------------------------------------##
overview_projection_update_plot <- function(input) {
  cells_df <- input[["cells_df"]]
  cell_indices <- input[["cell_indices"]]
  coordinates <- input[["coordinates"]]
  reset_axes <- input[["reset_axes"]]
  plot_parameters <- input[["plot_parameters"]]
  color_assignments <- input[["color_assignments"]]
  color_variable <- plot_parameters[["color_variable"]]
  n_dimensions <- plot_parameters[["n_dimensions"]]
  resource_coordinates <- isTRUE(input[["resource_coordinates"]])
  has_categorical_resource <- resource_coordinates &&
    is.list(input[["categorical_resource"]]) &&
    is.character(input[["categorical_resource"]]$url) &&
    length(input[["categorical_resource"]]$url) == 1L &&
    nzchar(input[["categorical_resource"]]$url) &&
    length(input[["categorical_resource"]]$levels) > 0L
  payload <- cerebroCellViewScatterPayload(
    coordinates = coordinates,
    color = if (is.data.frame(cells_df)) cells_df[[color_variable]],
    color_variable = color_variable,
    selection_keys = if (has_categorical_resource) {
      NULL
    } else {
      seq_len(nrow(cells_df))
    },
    point_size = plot_parameters[["point_size"]],
    point_opacity = plot_parameters[["point_opacity"]],
    group_labels = plot_parameters[["group_labels"]],
    keep_square = plot_parameters[["keep_square"]],
    point_line = cerebroPointLine(plot_parameters[["draw_border"]]),
    x_range = plot_parameters[["x_range"]],
    y_range = plot_parameters[["y_range"]],
    reset_axes = reset_axes,
    n_dimensions = n_dimensions,
    color_assignments = color_assignments,
    hover_columns = list(),
    hover = FALSE,
    space_label = plot_parameters[["projection"]],
    cell_count = input[["cell_count"]],
    coordinate_resource = if (resource_coordinates) {
      input[["projection_resource"]]
    },
    categorical_resource = if (resource_coordinates) {
      input[["categorical_resource"]]
    }
  )
  selection_rows <- if (is.list(input[["categorical_resource"]])) {
    seq_len(input[["cell_count"]])
  } else {
    payload$data$selection_key
  }
  data_snapshot <- if (exists("data_set", mode = "function")) {
    data_set()
  }
  core_aux <- function() {
    viewerProjectionCoreAux(
      cell_indices,
      selection_rows,
      hover = isTRUE(plot_parameters[["hover_info"]]),
      data_snapshot = data_snapshot,
      check_rows = TRUE
    )
  }
  ## `keys = FALSE` after core_aux() named the cells: only the hover columns
  ## are built. They come from the first-frame metadata, so a thin CRB is not
  ## hydrated (its cell names read from the H5 file) just for them.
  deferred_aux <- function(keys = TRUE) {
    hover_columns <- if (isTRUE(plot_parameters[["hover_info"]])) {
      metadata <- viewerProjectionFirstFrameMetadata()
      columns <- viewerProjectionMetadataColumns(
        metadata,
        color_variable,
        hover_info = TRUE,
        groups = getGroups()
      )
      cerebroProjectionHoverColumns(
        viewerProjectionSubsetRows(metadata, cell_indices, columns)
      )
    } else {
      list()
    }
    cerebroCellViewDeferredAux(
      selection_rows = selection_rows,
      cell_barcodes = if (keys) viewerCellBarcodesAt(cell_indices),
      hover_columns = hover_columns,
      hover = plot_parameters[["hover_info"]],
      keys = keys
    )
  }

  if (isTRUE(input[["client_percentage"]])) {
    ## The browser applies "% of cells" to this full frame; later slider edits
    ## arrive through the shared scatter defaults without a new frame.
    payload$data$client_percentage <- TRUE
    payload$data$percentage_cells_to_show <- isolate(current_scatter_percentage())
  }
  cerebroCellViewRender(
    "overview_projection",
    payload[["meta"]],
    payload[["data"]],
    payload[["hover"]],
    deferred_aux = deferred_aux,
    core_aux = core_aux,
    dataset_context = input[["dataset_context"]],
    feedback = input[["feedback"]],
    ## Barcodes depend only on these. A colour or appearance change keeps them,
    ## so the browser need not download every barcode again.
    aux_key = list(
      cell_indices = cell_indices,
      selection_rows = selection_rows,
      hover = isTRUE(plot_parameters[["hover_info"]])
    )
  )
}
