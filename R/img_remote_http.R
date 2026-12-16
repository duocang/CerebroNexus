# Reaching a picture on the web (spec 4.8.1, 6.13, decision 28). This file and
# its neighbours `img_remote_*.R` are the only code of the package that sends a
# request to the web for a picture, and every function that does calls
# `img_host_allowed()` first: a host that is not in the app's
# `remote_image_hosts` gets no request at all.
#
# A server has to offer byte ranges (`Accept-Ranges: bytes`); nothing is
# downloaded whole. Redirects are not followed, because the place a redirect
# leads to is a host nobody checked. Web addresses carry no user name or
# password.

# The directory chain of a TIFF is read in blocks of this many bytes (VIV-607).
IMG_REMOTE_BLOCK <- 256 * 1024
# How long the size and version of a file on the web are remembered (decision 28).
IMG_REMOTE_STAT_SECONDS <- 300
IMG_REMOTE_MAX_BLOCKS <- 64L

img_remote_state <- new.env(parent = emptyenv())
img_remote_state$stats <- new.env(parent = emptyenv())

# A host name as `remote_image_hosts` lists it: letters, digits, dots and
# hyphens, no scheme, port or path.
img_is_host_name <- function(x) {
  is.character(x) &&
    length(x) == 1L &&
    !is.na(x) &&
    grepl("^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$", x)
}

# The list of allowed hosts, checked: NULL is the empty list (nothing is
# allowed), names are lower case. Stops with class `img_bad_hosts` otherwise.
img_check_hosts <- function(hosts, what = "remote_image_hosts") {
  if (is.null(hosts) || length(hosts) == 0L) {
    return(character())
  }
  hosts <- unlist(hosts, use.names = FALSE)
  if (!is.character(hosts) || !all(vapply(hosts, img_is_host_name, NA))) {
    rlang::abort(
      sprintf(
        "`%s` must be host names such as `images.example.org`, without scheme, port or path.",
        what
      ),
      class = c("img_bad_hosts", "img_error")
    )
  }
  unique(tolower(hosts))
}

# The parts of a web address: `list(scheme, host, port, path, query)`. Stops
# with class `image_url` for an address that is not an http(s) one, has no
# host, or carries a user name or password.
img_url_parts <- function(url) {
  bad <- function(why) {
    img_abort(sprintf("the web address %s %s", deparse(url), why), "image_url")
  }
  if (!is.character(url) || length(url) != 1L || is.na(url) || !nzchar(url)) {
    img_abort("a web address is one text", "image_url")
  }
  if (grepl("[[:space:][:cntrl:]\\\\]", url)) {
    bad("has a space, a control character or a backslash in it")
  }
  m <- regmatches(
    url,
    regexec(
      "^(https?)://([^/?#]*)([^?#]*)(\\?[^#]*)?(#.*)?$",
      url,
      ignore.case = TRUE
    )
  )[[1L]]
  if (length(m) == 0L) {
    bad("is not an http:// or https:// address")
  }
  if (grepl("@", m[[3L]], fixed = TRUE)) {
    bad("carries a user name or password; such addresses are not read")
  }
  hp <- regmatches(
    m[[3L]],
    regexec("^([A-Za-z0-9.-]+)(:([0-9]{1,5}))?$", m[[3L]])
  )[[1L]]
  if (length(hp) == 0L) {
    bad("has no usable host")
  }
  list(
    scheme = tolower(m[[2L]]),
    host = tolower(hp[[2L]]),
    port = if (nzchar(hp[[4L]])) as.integer(hp[[4L]]) else NA_integer_,
    path = if (nzchar(m[[4L]])) m[[4L]] else "/",
    query = m[[5L]]
  )
}

# Is the host of `url` one of `hosts`? An address that cannot be read is not
# allowed.
img_host_allowed <- function(url, hosts) {
  parts <- tryCatch(img_url_parts(url), error = function(e) NULL)
  !is.null(parts) && parts$host %in% tolower(hosts)
}

# What one address and the hosts say about reading: stops with class
# `image_host` when the host is not allowed, `image_url` for a bad address.
img_remote_require_host <- function(url, hosts) {
  parts <- img_url_parts(url)
  if (!img_host_allowed(url, hosts)) {
    img_abort(
      sprintf(
        "the host %s is not one of the hosts this app may read pictures from (remote_image_hosts)",
        parts$host
      ),
      "image_host"
    )
  }
  invisible(parts)
}

img_remote_bytes_text <- function(x) format(x, scientific = FALSE, trim = TRUE)

# Sends the requests of one address and returns their answers, each
# `list(status, headers, body)`: a HEAD request (`head`), or one range request
# for every pair of `offsets` and `counts`, which run side by side. Answers
# are not judged here, except that a server that sends more than was asked
# for ends the request.
img_remote_exchange <- function(
  url,
  hosts,
  offsets = NULL,
  counts = NULL,
  head = FALSE
) {
  if (!img_host_allowed(url, hosts)) {
    img_remote_require_host(url, hosts)
  }
  rlang::check_installed("curl", "to read a picture from the web")
  n <- if (head) 1L else length(offsets)
  answers <- vector("list", n)
  failure <- NULL
  host <- img_url_parts(url)$host
  for (i in seq_len(n)) {
    local({
      k <- i
      handle <- curl::new_handle(
        url = url,
        followlocation = FALSE,
        connecttimeout = 15,
        timeout = 120,
        nobody = head,
        useragent = "CerebroNexus"
      )
      if (!head) {
        curl::handle_setopt(
          handle,
          range = sprintf(
            "%s-%s",
            img_remote_bytes_text(offsets[[k]]),
            img_remote_bytes_text(offsets[[k]] + counts[[k]] - 1)
          ),
          maxfilesize = counts[[k]]
        )
      }
      curl::multi_add(
        handle,
        done = function(res) {
          answers[[k]] <<- list(
            status = res$status_code,
            headers = curl::parse_headers_list(res$headers),
            body = res$content
          )
        },
        fail = function(message) {
          if (is.null(failure)) {
            failure <<- message
          }
        }
      )
    })
  }
  curl::multi_run()
  if (!is.null(failure)) {
    img_abort(
      if (grepl("maximum file size", failure, ignore.case = TRUE)) {
        sprintf(
          "%s does not honour byte range requests (it answered with more than was asked for); a picture must be served with `Accept-Ranges: bytes`",
          host
        )
      } else {
        sprintf("%s cannot be reached: %s", host, failure)
      },
      "image_remote"
    )
  }
  answers
}

# The bytes of the ranges (`offsets`, `counts`) of the file at `url`, one raw
# vector each. An answer other than "206 partial content" of the right length
# is an error: a server that sends the whole file (status 200) cannot serve
# pictures, a redirect is not followed.
img_remote_range <- function(url, hosts, offsets, counts) {
  if (!img_host_allowed(url, hosts)) {
    img_remote_require_host(url, hosts)
  }
  host <- img_url_parts(url)$host
  answers <- img_remote_exchange(url, hosts, offsets, counts)
  for (i in seq_along(answers)) {
    status <- answers[[i]]$status
    if (status != 206L) {
      img_abort(
        if (status == 200L) {
          sprintf(
            "%s does not honour byte range requests (it answered with the whole file); a picture must be served with `Accept-Ranges: bytes`",
            host
          )
        } else if (status >= 300L && status < 400L) {
          sprintf(
            "%s redirects the request; redirects are not followed, give the address the redirect leads to",
            host
          )
        } else {
          sprintf("%s answered HTTP %d to a byte range request", host, status)
        },
        "image_remote"
      )
    }
    if (length(answers[[i]]$body) != counts[[i]]) {
      img_abort(
        sprintf(
          "%s sent %d bytes where %s were asked for",
          host,
          length(answers[[i]]$body),
          img_remote_bytes_text(counts[[i]])
        ),
        "image_remote"
      )
    }
  }
  lapply(answers, function(a) a$body)
}

# The size and version of the file at `url`, from a HEAD request (or, where the
# server does not answer those, a request for the first byte). Stops with
# class `image_remote` and a clear text when the server does not offer byte
# ranges.
img_remote_probe <- function(url, hosts, optional = FALSE) {
  if (!img_host_allowed(url, hosts)) {
    img_remote_require_host(url, hosts)
  }
  host <- img_url_parts(url)$host
  no_ranges <- function() {
    img_abort(
      sprintf(
        "%s does not offer byte ranges (no `Accept-Ranges: bytes` in its answer); a picture on the web must be served with them, nothing is downloaded whole",
        host
      ),
      "image_remote"
    )
  }
  answer <- img_remote_exchange(url, hosts, head = TRUE)[[1L]]
  if (optional && answer$status == 404L) return(NULL)
  headers <- answer$headers
  if (answer$status == 200L) {
    size <- suppressWarnings(as.numeric(headers[["content-length"]]))
    if (!identical(tolower(headers[["accept-ranges"]] %||% ""), "bytes")) {
      no_ranges()
    }
    if (is.na(size)) {
      img_abort(
        sprintf("%s did not say how large the file is", host),
        "image_remote"
      )
    }
  } else if (answer$status %in% c(403L, 405L, 501L)) {
    # a server that does not answer HEAD: the first byte tells the size
    first <- img_remote_exchange(url, hosts, 0, 1)[[1L]]
    range <- first$headers[["content-range"]] %||% ""
    if (first$status != 206L || !grepl("^bytes 0-0/[0-9]+$", range)) {
      if (first$status == 200L) {
        no_ranges()
      }
      img_abort(
        sprintf("%s answered HTTP %d", host, first$status),
        "image_remote"
      )
    }
    size <- as.numeric(sub("^bytes 0-0/", "", range))
    headers <- first$headers
  } else if (answer$status >= 300L && answer$status < 400L) {
    img_abort(
      sprintf(
        "%s redirects the request; redirects are not followed, give the address the redirect leads to",
        host
      ),
      "image_remote"
    )
  } else {
    img_abort(
      sprintf("%s answered HTTP %d", host, answer$status),
      "image_remote"
    )
  }
  list(
    size = size,
    version = paste(
      headers[["etag"]] %||% "",
      headers[["last-modified"]] %||% "",
      sep = "|"
    )
  )
}

# `img_remote_probe()` remembered for IMG_REMOTE_STAT_SECONDS, by address.
img_remote_stat <- function(url, hosts, now = Sys.time()) {
  if (!img_host_allowed(url, hosts)) {
    img_remote_require_host(url, hosts)
  }
  kept <- img_remote_state$stats[[url]]
  if (
    !is.null(kept) &&
      as.numeric(difftime(now, kept$at, units = "secs")) <
        IMG_REMOTE_STAT_SECONDS
  ) {
    return(kept$stat)
  }
  stat <- img_remote_probe(url, hosts)
  img_remote_state$stats[[url]] <- list(at = now, stat = stat)
  stat
}

# Forgets what is remembered about the files on the web (tests).
img_remote_forget <- function() {
  rm(list = ls(img_remote_state$stats), envir = img_remote_state$stats)
  invisible(NULL)
}

# A handle on a file on the web, the same as `img_file_open()` makes for a
# local one (`path`, `size`, `read(offset, n)`, `close()`). Small reads are
# served from blocks of IMG_REMOTE_BLOCK bytes, which are kept, so the many
# small reads of a directory chain are a few requests.
img_remote_open <- function(url, hosts) {
  stat <- img_remote_stat(url, hosts)
  size <- stat$size
  blocks <- new.env(parent = emptyenv())
  list(
    path = url,
    size = size,
    remote = TRUE,
    read = function(offset, n) {
      if (n == 0) {
        return(raw())
      }
      if (offset < 0 || offset + n > size) {
        img_abort(
          sprintf(
            "`%s` ends before its data do (wants %s bytes at %s, the file has %s)",
            basename(url),
            img_remote_bytes_text(n),
            img_remote_bytes_text(offset),
            img_remote_bytes_text(size)
          ),
          "image_corrupt"
        )
      }
      if (n >= IMG_REMOTE_BLOCK) {
        return(img_remote_range(url, hosts, offset, n)[[1L]])
      }
      first <- floor(offset / IMG_REMOTE_BLOCK)
      last <- floor((offset + n - 1) / IMG_REMOTE_BLOCK)
      wanted <- seq(first, last)
      missing <- wanted[
        !vapply(
          as.character(wanted),
          exists,
          NA,
          envir = blocks,
          inherits = FALSE
        )
      ]
      if (length(missing)) {
        if (length(ls(blocks)) + length(missing) > IMG_REMOTE_MAX_BLOCKS) {
          rm(list = ls(blocks), envir = blocks)
        }
        from <- missing * IMG_REMOTE_BLOCK
        got <- img_remote_range(
          url,
          hosts,
          from,
          pmin(IMG_REMOTE_BLOCK, size - from)
        )
        for (i in seq_along(missing)) {
          assign(as.character(missing[[i]]), got[[i]], envir = blocks)
        }
      }
      joined <- do.call(
        c,
        lapply(as.character(wanted), function(b) get(b, envir = blocks))
      )
      joined[(offset - first * IMG_REMOTE_BLOCK) + seq_len(n)]
    },
    close = function() invisible(NULL)
  )
}
