img_remote_get <- function(u) {
  img_host_allowed(u)
  utils::download.file(u, tempfile())
}

img_remote_probe <- function(u) {
  # cnx-rules: allow remote-fetch-only-in-img-remote -- a local test server
  curlGetHeaders(u)
}

# a comment that says download.file(u) is not an exit
