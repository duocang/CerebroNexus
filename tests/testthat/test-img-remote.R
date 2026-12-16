# Pictures on the web (R/img_remote_http.R, R/img_remote_tiff.R): which hosts are
# read, what a server must offer, and that a TIFF read through byte ranges is
# the TIFF on disk.

test_that("the list of hosts takes host names only", {
  expect_identical(img_check_hosts(NULL), character())
  expect_identical(
    img_check_hosts(list("Images.Example.org", "10.0.0.1")),
    c("images.example.org", "10.0.0.1")
  )
  for (bad in list(
    "https://images.example.org",
    "images.example.org:8080",
    "images.example.org/path",
    "user@images.example.org",
    "",
    NA_character_,
    1
  )) {
    expect_error(
      img_check_hosts(bad),
      "must be host names such as `images.example.org`, without scheme, port or path",
      class = "img_bad_hosts"
    )
  }
})

test_that("a web address with a user name or password, or not http(s), is refused", {
  expect_error(
    img_url_parts("https://ann:secret@images.example.org/a.tif"),
    "user name or password",
    class = "image_url"
  )
  expect_error(
    img_url_parts("ftp://images.example.org/a.tif"),
    class = "image_url"
  )
  expect_error(img_url_parts("https:///a.tif"), class = "image_url")
  expect_error(img_url_parts("https://a.org/a b.tif"), class = "image_url")
  p <- img_url_parts("HTTPS://Images.Example.org:8443/a/b.tif?x=1")
  expect_identical(p$host, "images.example.org")
  expect_identical(p$port, 8443L)
  expect_identical(p$path, "/a/b.tif")
  expect_true(img_host_allowed(
    "https://images.example.org/a.tif",
    "images.example.org"
  ))
  expect_false(img_host_allowed(
    "https://other.org/a.tif",
    "images.example.org"
  ))
  expect_false(img_host_allowed(
    "https://images.example.org/a.tif",
    character()
  ))
  expect_false(img_host_allowed(
    "https://u:p@images.example.org/a.tif",
    "images.example.org"
  ))
})

test_that("a host that is not listed gets no request at all", {
  x <- remote_fixture()
  srv <- img_test_server(x$dir)
  url <- paste0(srv$base, "/a.ome.tif")
  expect_error(
    img_remote_probe(url, "images.example.org"),
    class = "image_host"
  )
  expect_error(
    img_remote_probe(url, character()),
    "remote_image_hosts",
    class = "image_host"
  )
  expect_error(
    img_tiff_open_remote(url, "images.example.org"),
    class = "image_host"
  )
  expect_error(
    img_remote_fetch_tile(url, "images.example.org", 1, 0, 1),
    class = "image_host"
  )
  expect_length(srv$log(), 0L)
})

test_that("a server must offer byte ranges, and redirects are not followed", {
  x <- remote_fixture()
  srv <- img_test_server(x$dir, ranges = FALSE)
  img_remote_forget()
  expect_error(
    img_remote_probe(paste0(srv$base, "/a.ome.tif"), "127.0.0.1"),
    "does not offer byte ranges",
    class = "image_remote"
  )
  # HEAD refused: the first byte tells the size, and a server that ignores the
  # range is found out without downloading the file
  srv2 <- img_test_server(x$dir, ranges = FALSE, head = FALSE)
  expect_error(
    img_remote_probe(paste0(srv2$base, "/a.ome.tif"), "127.0.0.1"),
    "byte range|Accept-Ranges",
    class = "image_remote"
  )
  srv3 <- img_test_server(x$dir, head = FALSE)
  stat <- img_remote_probe(paste0(srv3$base, "/a.ome.tif"), "127.0.0.1")
  expect_equal(stat$size, file.size(x$file))
  srv4 <- img_test_server(x$dir, redirect = "http://example.invalid/a.tif")
  expect_error(
    img_remote_probe(paste0(srv4$base, "/redirect.tif"), "127.0.0.1"),
    "redirects the request",
    class = "image_remote"
  )
  expect_error(
    img_remote_probe(paste0(srv4$base, "/missing.tif"), "127.0.0.1"),
    "HTTP 404",
    class = "image_remote"
  )
  # nothing is reachable at a closed port
  expect_error(
    img_remote_probe("http://127.0.0.1:1/a.tif", "127.0.0.1"),
    "cannot be reached",
    class = "image_remote"
  )
})

test_that("a TIFF on the web has the description, the tile index and the tiles of the file on disk", {
  x <- remote_fixture()
  srv <- img_test_server(x$dir)
  img_remote_forget()
  url <- paste0(srv$base, "/a.ome.tif")
  remote <- img_tiff_open_remote(url, "127.0.0.1")
  withr::defer(remote$close())
  local <- open_tiff(x$file)
  for (field in c(
    "width",
    "height",
    "dtype",
    "samples",
    "byte_order",
    "size_z",
    "size_t",
    "format"
  )) {
    expect_identical(remote[[field]], local[[field]], info = field)
  }
  expect_identical(remote$levels, local$levels)
  expect_identical(remote$channels, local$channels)
  parts_remote <- img_tiff_index_parts(remote, NULL)
  parts_local <- img_tiff_index_parts(local, NULL)
  expect_identical(parts_remote, parts_local)
  # the directory chain is a few requests, every one a byte range
  seen <- srv$log()
  expect_true(length(seen) <= 6L)
  expect_true(all(grepl("^(HEAD /a.ome.tif - |GET /a.ome.tif bytes=)", seen)))

  # the bytes of every tile of every directory
  size <- file.size(x$file)
  n_levels <- length(local$levels)
  for (d in seq_len(n_levels * 3L) - 1L) {
    level <- local$levels[[d %% n_levels + 1L]]
    for (ty in 0:(ceiling(level$height / level$tile_h) - 1L)) {
      for (tx in 0:(ceiling(level$width / level$tile_w) - 1L)) {
        r <- img_tiff_tile_ranges(parts_remote, d, level, tx, ty)
        pieces <- img_remote_fetch_tile(
          url,
          "127.0.0.1",
          size,
          r$offsets,
          r$counts
        )
        expect_identical(
          img_tiff_tile_from_pieces(r, level, pieces),
          img_tiff_read_tile(local$files, parts_local, d, level, tx, ty)
        )
      }
    }
  }
  # a file of another size is another picture
  expect_error(
    img_remote_fetch_tile(url, "127.0.0.1", size + 1, 0, 1),
    "was changed",
    class = "image_changed"
  )
})

test_that("the size of a remote file is remembered for 300 seconds", {
  x <- remote_fixture()
  srv <- img_test_server(x$dir)
  img_remote_forget()
  url <- paste0(srv$base, "/a.ome.tif")
  now <- Sys.time()
  img_remote_stat(url, "127.0.0.1", now)
  img_remote_stat(url, "127.0.0.1", now + 299)
  expect_length(srv$log(), 1L)
  img_remote_stat(url, "127.0.0.1", now + 301)
  expect_length(srv$log(), 2L)
})

test_that("a folder of TIFF files cannot be opened remotely", {
  expect_error(img_remote_picture("https://example.org/focus/", "example.org"), "folder of TIFF")
})
