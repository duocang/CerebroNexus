#' Open CNX datasets in the Viewer
#'
#' @param datasets Paths to CNX directories. Names supply display labels.
#' @param name Application title.
#' @param initial_page First page to display.
#' @param host Listening address. Keep the loopback default for private data.
#' @param port Optional TCP port.
#' @param launch.browser Open a browser when the app is ready.
#' @param remote_image_hosts Host names allowed for remote microscopy images.
#' @param linked_image_dirs Directories allowed for linked local images.
#' @return Runs the Shiny application until stopped.
#' @export
launchCerebro <- function(
  datasets,
  name = "CerebroNexus",
  initial_page = "projection",
  host = "127.0.0.1",
  port = NULL,
  launch.browser = interactive(),
  remote_image_hosts = NULL,
  linked_image_dirs = NULL
) {
  vapp_launch(
    datasets, name, initial_page, host, port, launch.browser,
    remote_image_hosts, linked_image_dirs
  )
}
