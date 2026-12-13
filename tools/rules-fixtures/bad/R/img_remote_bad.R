img_remote_get <- function(u) {
  utils::download.file(u, tempfile())
}
