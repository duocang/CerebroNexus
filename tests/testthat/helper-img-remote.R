# A web server for the tests of the remote reader (R/img_remote_*.R): it serves
# the files of a folder with byte ranges, in another R process, and writes a line
# for every request it gets (`log`: method, path, range).
#   ranges    FALSE: no `Accept-Ranges`, and a range request gets the whole file
#   head      FALSE: HEAD gets 405
#   redirect  the address `/redirect.tif` answers 302 to this address
img_test_server <- function(
  dir,
  envir = parent.frame(),
  ranges = TRUE,
  head = TRUE,
  redirect = NULL
) {
  testthat::skip_if_not_installed("callr")
  testthat::skip_if_not_installed("httpuv")
  testthat::skip_if_not_installed("curl")
  port <- httpuv::randomPort()
  log <- withr::local_tempfile(fileext = ".log", .local_envir = envir)
  file.create(log)
  proc <- callr::r_bg(
    function(dir, port, ranges, head, redirect, log) {
      # a small HTTP/1.1 server of its own: one request on a connection, then
      # it is closed (httpuv would gzip and chunk the answers)
      status_text <- c(
        `200` = "OK",
        `206` = "Partial Content",
        `302` = "Found",
        `404` = "Not Found",
        `405` = "Method Not Allowed"
      )
      respond <- function(con, status, headers = list(), body = raw()) {
        headers[["Content-Length"]] <- headers[["Content-Length"]] %||%
          as.character(length(body))
        headers[["Connection"]] <- "close"
        head_text <- paste0(
          sprintf(
            "HTTP/1.1 %d %s\r\n",
            status,
            status_text[[as.character(status)]]
          ),
          paste0(names(headers), ": ", unlist(headers), "\r\n", collapse = ""),
          "\r\n"
        )
        writeBin(charToRaw(head_text), con)
        if (length(body)) {
          writeBin(body, con)
        }
      }
      `%||%` <- function(a, b) if (is.null(a)) b else a
      server <- serverSocket(port)
      repeat {
        con <- tryCatch(
          socketAccept(server, blocking = TRUE, open = "a+b", timeout = 5),
          error = function(e) NULL
        )
        if (is.null(con)) {
          next
        }
        tryCatch(
          {
            lines <- character()
            repeat {
              l <- readLines(con, n = 1L, warn = FALSE)
              if (!length(l) || !nzchar(trimws(l))) {
                break
              }
              lines <- c(lines, l)
            }
            if (length(lines)) {
              request <- strsplit(lines[[1L]], " ", fixed = TRUE)[[1L]]
              method <- request[[1L]]
              path <- utils::URLdecode(sub("\\?.*$", "", request[[2L]]))
              range <- grep("^range:", lines, ignore.case = TRUE, value = TRUE)
              range <- if (length(range)) {
                trimws(sub("^[^:]*:", "", range[[1L]]))
              }
              cat(
                method,
                path,
                if (is.null(range)) "-" else range,
                "\n",
                file = log,
                append = TRUE
              )
              file <- file.path(dir, sub("^/", "", path))
              if (!is.null(redirect) && identical(path, "/redirect.tif")) {
                respond(con, 302L, list(Location = redirect))
              } else if (
                path == "/" || !file.exists(file) || dir.exists(file)
              ) {
                respond(
                  con,
                  404L,
                  list(`Content-Type` = "text/plain"),
                  charToRaw("not found")
                )
              } else {
                size <- file.size(file)
                headers <- list(`Content-Type` = "application/octet-stream")
                if (ranges) {
                  headers[["Accept-Ranges"]] <- "bytes"
                }
                if (method == "HEAD") {
                  if (!head) {
                    respond(con, 405L, list(`Content-Length` = "0"))
                  } else {
                    headers[["Content-Length"]] <- as.character(size)
                    respond(con, 200L, headers)
                  }
                } else {
                  m <- if (ranges && !is.null(range)) {
                    regmatches(
                      range,
                      regexec("^bytes=([0-9]+)-([0-9]*)$", range)
                    )[[1L]]
                  } else {
                    character()
                  }
                  if (length(m) == 0L) {
                    respond(con, 200L, headers, readBin(file, "raw", size))
                  } else {
                    from <- as.numeric(m[[2L]])
                    to <- min(
                      if (nzchar(m[[3L]])) as.numeric(m[[3L]]) else size - 1,
                      size - 1
                    )
                    f <- base::file(file, "rb")
                    seek(f, from)
                    body <- readBin(f, "raw", to - from + 1)
                    close(f)
                    headers[["Content-Range"]] <- sprintf(
                      "bytes %.0f-%.0f/%.0f",
                      from,
                      to,
                      size
                    )
                    respond(con, 206L, headers, body)
                  }
                }
              }
            }
          },
          error = function(e) NULL
        )
        try(close(con), silent = TRUE)
      }
    },
    args = list(
      dir = normalizePath(dir, winslash = "/"),
      port = port,
      ranges = ranges,
      head = head,
      redirect = redirect,
      log = log
    ),
    stderr = "2>&1"
  )
  withr::defer(if (proc$is_alive()) proc$kill(), envir = envir)
  base <- sprintf("http://127.0.0.1:%d", port)
  for (i in seq_len(120)) {
    up <- tryCatch(
      curl::curl_fetch_memory(
        paste0(base, "/"),
        handle = curl::new_handle(timeout = 2)
      )$status_code ==
        404L,
      error = function(e) FALSE
    )
    if (up) {
      file.create(log)
      return(list(
        base = base,
        stop = function() proc$kill(),
        log = function() {
          lines <- readLines(log, warn = FALSE)
          lines[nzchar(trimws(lines))]
        }
      ))
    }
    if (!proc$is_alive()) {
      stop(
        "the test server stopped: ",
        paste(proc$read_output(), collapse = "\n")
      )
    }
    Sys.sleep(0.25)
  }
  stop("the test server did not answer in 30 s")
}

# A folder with one small deflate-compressed pyramidal OME-TIFF.
remote_fixture <- function(envir = parent.frame(), ...) {
  dir <- withr::local_tempdir(.local_envir = envir)
  planes <- tiff_test_planes(40L, 30L, 3L)
  file <- file.path(dir, "a.ome.tif")
  write_test_tiff(
    file,
    planes,
    levels = 3L,
    names = c("DAPI", "CD3", "CD8"),
    compression = "deflate",
    ...
  )
  list(dir = dir, file = file, planes = planes)
}
