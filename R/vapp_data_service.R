# What the browser takes from the server without asking R (spec 7.2): the data
# set folders, as static paths with long-lived headers, and the list of data
# sets. R does not see these requests; the web server answers them.
#
# Without a login the paths are `cnx-data/<fingerprint>` and the list is
# written into the page. With a login each session gets its own prefix, made of
# a random token, once it has signed in, and the prefix is removed when the
# session ends.

VAPP_DATA_PREFIX <- "cnx-data"

# The headers of every data file (S-12): the bytes under one address never
# change; httpuv would gzip them again, so identity is declared (the page
# unzips the `.gz` files itself); a login makes the cache private.
vapp_static_headers <- function(login) {
  list(
    `Cache-Control` = paste0(
      if (login) "private" else "public",
      ", max-age=31536000, immutable"
    ),
    `Content-Encoding` = "identity",
    `X-Content-Type-Options` = "nosniff"
  )
}

# A new session token: 16 random bytes as 32 hexadecimal digits.
vapp_session_token <- function() {
  rlang::check_installed(
    "openssl",
    "to give each login session its own address"
  )
  paste(sprintf("%02x", as.integer(openssl::rand_bytes(16L))), collapse = "")
}

# The entries of the `cnx_datasets` message (spec 9.1) for one prefix. The
# address is relative to the page, so an app behind a path prefix still works;
# the browser makes it absolute.
vapp_dataset_entries <- function(registry, prefix) {
  vapp_entries_message(registry$entries, prefix)
}

vapp_entries_message <- function(entries, prefix) {
  unname(lapply(entries, function(d) {
    entry <- list(
      key = d$id,
      label = d$name,
      fingerprint = d$fingerprint,
      base_url = paste0(prefix, "/", d$fingerprint)
    )
    if (!is.null(d[["tile_dir"]])) {
      index <- file.path(d$tile_dir, "pictures.txt")
      if (file.exists(index)) entry$static_tiles <- as.list(readLines(index)[-1L])
    }
    entry
  }))
}

# The static paths of the data sets under `prefix`, by the key httpuv wants (a
# leading slash), one per fingerprint.
vapp_static_paths <- function(
  registry,
  prefix,
  headers,
  derived_dir = vapp_derived_dir()
) {
  vapp_entry_paths(registry$entries, prefix, headers, derived_dir)
}

vapp_entry_paths <- function(entries, prefix, headers, derived_dir) {
  seen <- character()
  paths <- list()
  for (d in entries) {
    if (d$fingerprint %in% seen) {
      next
    }
    seen <- c(seen, d$fingerprint)
    paths[[paste0("/", prefix, "/", d$fingerprint)]] <- httpuv::staticPath(
      d$dir,
      indexhtml = FALSE,
      headers = headers
    )
    if (!is.null(d[["tile_dir"]])) {
      paths[[paste0("/", prefix, "/cnx-tiles-v1/", d$fingerprint)]] <- httpuv::staticPath(
        d$tile_dir,
        indexhtml = FALSE,
        headers = headers
      )
    }
    # what R made for it (spec 9.1): `<prefix>/derived/<fingerprint>/<hash>.<ext>`
    derived <- file.path(derived_dir, d$fingerprint)
    dir.create(derived, recursive = TRUE, showWarnings = FALSE)
    paths[[paste0(
      "/",
      prefix,
      "/derived/",
      d$fingerprint
    )]] <- httpuv::staticPath(
      derived,
      indexhtml = FALSE,
      headers = headers
    )
  }
  paths
}

# The web server of the running app; `NULL` while the app is still starting
# (`onStart` runs before it exists).
vapp_web_server <- function() {
  shiny::getShinyOption("server", default = NULL)
}

# The data service of an app: what it does when the app starts and when a
# session starts, and what the page says about the data sets.
vapp_data_service <- function(
  config,
  registry,
  derived_dir = vapp_derived_dir(),
  tiles = NULL
) {
  login <- !identical(config$login, FALSE)
  headers <- vapp_static_headers(login)
  fingerprints <- unique(vapply(
    registry$entries,
    function(d) d$fingerprint,
    ""
  ))

  start_app <- function() {
    if (login) {
      return(invisible(NULL))
    }
    if (!is.null(tiles)) {
      tiles$allow(VAPP_DATA_PREFIX, fingerprints)
    }
    paths <- vapp_static_paths(registry, VAPP_DATA_PREFIX, headers, derived_dir)
    # The web server exists from the next turn of the event loop (S-12); this
    # is not about the order of work, so the rule is waived here.
    # cnx-rules: allow no-later-order
    later::later(
      function() {
        server <- vapp_web_server()
        if (!is.null(server)) {
          server$setStaticPath(.list = paths)
        }
      },
      0
    )
    invisible(NULL)
  }

  start_session <- function(session) {
    prefix <- VAPP_DATA_PREFIX
    if (login) {
      prefix <- paste0("cnx-", vapp_session_token())
      server <- vapp_web_server()
      paths <- vapp_static_paths(registry, prefix, headers, derived_dir)
      server$setStaticPath(.list = paths)
      # the key has the leading slash, or removing it does nothing (S-12)
      session$onSessionEnded(function() {
        server$removeStaticPath(names(paths))
      })
      # the tiles answer under this prefix until the session ends
      if (!is.null(tiles)) {
        tiles$allow(prefix, fingerprints)
        session$onSessionEnded(function() tiles$forget(prefix))
      }
    }
    # what a picture on the web needs is read while the page starts (the Viewer
    # does not tell R which data set is shown, so this is the first one)
    if (!is.null(tiles)) {
      tiles$preread(
        registry$entries[[match(
          config$initial_dataset,
          registry$ids
        )]]$fingerprint
      )
    }
    session$sendCustomMessage(
      "cnx_datasets",
      vapp_dataset_entries(registry, prefix)
    )
    invisible(prefix)
  }

  # A data set a visitor uploaded (spec 7.2, SHL-304): it is served to this
  # session only, under its prefix, and replaces the menu.
  add_upload <- function(session, prefix, entry) {
    paths <- vapp_entry_paths(list(entry), prefix, headers, derived_dir)
    if (!is.null(tiles)) {
      tiles$allow(prefix, entry$fingerprint)
    }
    server <- vapp_web_server()
    server$setStaticPath(.list = paths)
    if (login) {
      session$onSessionEnded(function() {
        server$removeStaticPath(names(paths))
      })
    }
    session$sendCustomMessage(
      "cnx_datasets",
      vapp_entries_message(list(entry), prefix)
    )
    invisible(NULL)
  }

  list(
    login = login,
    headers = headers,
    start_app = start_app,
    start_session = start_session,
    add_upload = add_upload,
    # for the page: what it can know before any session (nothing, with a login)
    page_entries = function() {
      if (login) NULL else vapp_dataset_entries(registry, VAPP_DATA_PREFIX)
    },
    # A small public manifest can travel with the initial projection shell.
    # Large manifests still use their static URL.
    inline_manifest = function(id) {
      at <- match(id, registry$ids)
      if (login || length(at) != 1L || is.na(at)) return(NULL)
      entry <- registry$entries[[at]]
      file <- file.path(entry$dir, "manifest.json")
      bytes <- file.size(file)
      if (is.na(bytes) || bytes > 8192L) return(NULL)
      text <- readChar(file, bytes, useBytes = TRUE)
      Encoding(text) <- "UTF-8"
      htmltools::tags$script(
        id = "cnx-initial-manifest",
        type = "application/json",
        `data-url` = paste0(VAPP_DATA_PREFIX, "/", entry$fingerprint, "/manifest.json"),
        htmltools::HTML(gsub("<", "\\u003c", text, fixed = TRUE))
      )
    },
    # the manifest of the first data set, fetched while the script loads
    preload = function() {
      if (login) {
        return(NULL)
      }
      first <- registry$entries[[match(config$initial_dataset, registry$ids)]]
      htmltools::tags$link(
        rel = "preload",
        as = "fetch",
        crossorigin = "anonymous",
        `data-cnx-manifest` = "",
        href = paste0(
          VAPP_DATA_PREFIX,
          "/",
          first$fingerprint,
          "/manifest.json"
        )
      )
    }
  )
}
