#' Launch the CerebroNexus Builder
#'
#' Opens the interactive Builder application for creating CNX datasets and
#' standalone Viewer apps from Seurat, SingleCellExperiment, AnnData (.h5ad),
#' or SpatialData sources.
#'
#' @param recipe Optional path to an existing `recipe.json` file to resume.
#' @param host Listening address. Keep the loopback default `"127.0.0.1"` for
#'   private data.
#' @param port Optional TCP port. Defaults to a random free port.
#' @param launch.browser Open a browser automatically when the Builder is ready.
#' @param scratch_root Directory used for temporary session scratch files.
#' @param examples_only Logical. When `TRUE`, runs in read-only demonstration
#'   mode serving only bundled examples.
#' @return Runs the Shiny application until stopped.
#' @export
launchCerebroBuilder <- function(
  recipe = NULL,
  host = "127.0.0.1",
  port = NULL,
  launch.browser = interactive(),
  scratch_root = bapp_scratch_root(),
  examples_only = FALSE
) {
  bapp_launch(
    recipe = recipe,
    host = host,
    port = port,
    launch.browser = launch.browser,
    scratch_root = scratch_root,
    examples_only = examples_only
  )
}
