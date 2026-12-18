# The Viewer as a Shiny app (spec 7). The server keeps no picture of what the
# browser shows (7.1): the page is a static shell, and the browser takes the
# data from the folders this app serves.

# The shell page: a mount point and the Viewer's script. `boot` is what the
# page needs to start before R has told it anything.
vapp_ui <- function(config, service) {
  files <- readLines(file.path(vapp_web_dir(), "viewer-imports.txt"), warn = FALSE)
  modules <- lapply(files[nzchar(files)], function(file) {
    htmltools::tags$link(rel = "modulepreload", href = paste0("cnx-web/", file))
  })
  boot <- list(
    name = config$name,
    initial_page = config$initial_page,
    initial_dataset = config$initial_dataset,
    version = config$package_version,
    upload_ui = isTRUE(config$upload_ui),
    welcome = config$welcome,
    logo = vapp_shell_logo(),
    datasets = service$page_entries(),
    idle_seconds = vapp_idle_seconds()
  )
  head <- htmltools::tagList(
    htmltools::tags$title(config$name),
    htmltools::tags$meta(charset = "utf-8"),
    # no favicon request that ends in a 404
    htmltools::tags$link(rel = "icon", href = "data:,"),
    htmltools::tags$link(rel = "stylesheet", href = "cnx-web/viewer.css"),
    modules,
    htmltools::tags$link(rel = "modulepreload", href = "cnx-web/viewer.js"),
    htmltools::tags$script(
      type = "application/json",
      id = "cnx-boot",
      htmltools::HTML(vapp_json_for_html(boot))
    )
  )
  function(req) {
    body <- htmltools::tagList(
      htmltools::tags$div(id = "cnx-app"),
      vapp_startup_cover(),
      vapp_upload_ui(config),
      vapp_stat_pages_ui(config),
      htmltools::tags$script(type = "module", src = "cnx-web/viewer-start.js")
    )
    if (!vapp_defer_shiny(config, req)) {
      return(htmltools::tagList(htmltools::tags$head(head, service$preload()), body))
    }
    query <- shiny::parseQueryString(req$QUERY_STRING %||% "")
    manifest <- service$inline_manifest(query$dataset %||% config$initial_dataset)
    # Shiny supplies the same dependencies as usual, in an inert template
    # that the bridge opens after the public projection has drawn.
    htmltools::htmlTemplate(
      text_ = paste0(
        "<!DOCTYPE html><html><head>{{ viewer_head }}</head><body>",
        "{{ viewer_body }}<template id=\"cnx-shiny-dependencies\">",
        "{{ headContent() }}</template></body></html>"
      ),
      viewer_head = htmltools::tagList(head, manifest %||% service$preload()),
      viewer_body = body,
      document_ = TRUE
    )
  }
}

# A private data set and pages that need Shiny from the outset use the
# normal document. The static Viewer pages match an unambiguous address or
# the app's own choice of first page.
vapp_defer_shiny <- function(config, req) {
  if (
    !identical(config$login, FALSE) ||
      isTRUE(config$upload_ui) ||
      is.null(req) ||
      !length(config$datasets) ||
      isTRUE(shiny::getShinyOption("testmode", FALSE)) ||
      !identical(shiny::getShinyOption("bookmarkStore", "disable"), "disable")
  ) {
    return(FALSE)
  }
  query <- shiny::parseQueryString(req$QUERY_STRING %||% "")
  if (!is.null(query[["_showcase_"]])) return(FALSE)
  page <- query$page %||% config$initial_page
  page %in% c("projection", "linked_views", "spatial")
}

# The project's logo as the sidebar draws it: the dark letters take the text
# colour of the page, so the logo reads on the dark theme too.
vapp_shell_logo <- function() {
  svg <- paste(
    readLines(vapp_login_asset("logo.svg"), warn = FALSE),
    collapse = "\n"
  )
  gsub('fill="#1c1c1e"', 'fill="currentColor"', svg, fixed = TRUE)
}

# What the page shows from its first byte until the script has drawn the shell
# (the old Viewer's "Opening workspace"). The script removes it; if the script
# never comes, the Reload link appears after a while (by CSS, no script).
vapp_startup_cover <- function() {
  svg <- paste(
    readLines(vapp_login_asset("logo.svg"), warn = FALSE),
    collapse = "\n"
  )
  htmltools::tags$div(
    id = "cnx-startup",
    class = "cnx-startup",
    role = "status",
    `aria-live` = "polite",
    htmltools::tags$div(
      class = "cnx-startup-logo",
      `aria-hidden` = "true",
      htmltools::HTML(svg)
    ),
    htmltools::tags$p("Opening workspace\u2026"),
    htmltools::tags$a(class = "cnx-startup-reload", href = "", "Reload")
  )
}

# JSON that can sit inside a <script> element: "</" and "<!--" cannot occur.
vapp_json_for_html <- function(x) {
  text <- as.character(jsonlite::toJSON(x, auto_unbox = TRUE, null = "null"))
  gsub("<", "\\u003c", text, fixed = TRUE)
}

vapp_server <- function(
  config,
  service,
  derive,
  registry,
  limiter = vapp_login_limiter(),
  grants = vapp_login_grants()
) {
  function(input, output, session) {
    # the address prefix of this session, once it is known
    session_prefix <- shiny::reactiveVal(NULL)
    vapp_derive_session(input, session, derive, session_prefix)
    vapp_upload_session(
      input,
      output,
      session,
      config,
      registry,
      service,
      session_prefix
    )
    vapp_stat_pages_session(input, registry, config)
    vapp_idle_session(input, session)
    if (service$login) {
      access <- vapp_login_server(config, input, session, limiter, grants)
      # the data are shown only to a user who has signed in and whose session
      # holds the grant of its page (SHL-106)
      shiny::observeEvent(
        if (isTRUE(access$ready())) TRUE,
        session_prefix(service$start_session(session)),
        ignoreNULL = TRUE,
        once = TRUE
      )
    } else {
      session_prefix(service$start_session(session))
    }
    invisible(NULL)
  }
}

# The address the app asks to listen on. A host that starts the app with the
# options `shiny.host` and `shiny.port` set (Docker images and hosting
# platforms do) chooses the address itself, and what an app asks for in its own
# options would win over them, so it is left out then. `runApp(host=, port=)`
# wins over both.
vapp_listen_options <- function(config) {
  out <- list()
  if (is.null(getOption("shiny.host"))) {
    out$host <- config$host
  }
  if (is.null(getOption("shiny.port"))) {
    out$port <- config$port
  }
  out
}

# The built front end: the folder `srcts/` builds into.
vapp_web_dir <- function() {
  dir <- system.file("web", "dist", package = "CerebroNexus")
  if (!nzchar(dir) || !file.exists(file.path(dir, "viewer.js"))) {
    vapp_abort(
      "the Viewer's front end is not built (inst/web/dist/viewer.js is missing)",
      class = "vapp_missing_web"
    )
  }
  dir
}

# The data sets of the app by id: `entries` is the config's list, `open(id)`
# gives the handle, kept for the life of the process (7.1).
vapp_registry <- function(config) {
  handles <- new.env(parent = emptyenv())
  checked <- attr(config, "checked_handles", exact = TRUE)
  # data sets visitors uploaded, by fingerprint; the process keeps them for the
  # derived values (spec 7.1: process level, by fingerprint)
  uploaded <- new.env(parent = emptyenv())
  entries <- config$datasets
  ids <- vapply(entries, function(d) d$id, "")
  fingerprints <- vapply(entries, function(d) d$fingerprint, "")
  registry <- list(
    ids = ids,
    entries = entries,
    # the data set with this fingerprint (two entries may hold the same one)
    open_fingerprint = function(fingerprint) {
      at <- match(fingerprint, fingerprints)
      dir <- if (!is.na(at)) {
        entries[[at]]$dir
      } else {
        uploaded[[fingerprint]]$dir
      }
      if (is.null(dir)) {
        vapp_abort(
          sprintf("no data set with the fingerprint %s", deparse(fingerprint)),
          class = "vapp_no_dataset"
        )
      }
      if (is.null(handles[[fingerprint]])) {
        known <- checked[[fingerprint]]
        handles[[fingerprint]] <- if (!is.null(known) && identical(known$path, dir)) {
          known
        } else {
          cnx_open_dataset(dir)
        }
      }
      handles[[fingerprint]]
    },
    # takes in an uploaded data set (`id`, `name`, `dir`, `fingerprint`)
    add = function(entry) {
      uploaded[[entry$fingerprint]] <- entry
      invisible(entry)
    },
    open = function(id) {
      at <- match(id, ids)
      if (is.na(at)) {
        vapp_abort(
          sprintf("no data set called %s", deparse(id)),
          class = "vapp_no_dataset"
        )
      }
      registry$open_fingerprint(entries[[at]]$fingerprint)
    }
  )
  registry
}

# The app made from checked settings.
vapp_app_object <- function(config) {
  web <- vapp_web_dir()
  registry <- vapp_registry(config)
  derived_dir <- vapp_derived_dir()
  tiles <- vapp_tile_service(config, registry)
  service <- vapp_data_service(config, registry, derived_dir, tiles)
  derive <- vapp_derive_service(registry, derived_dir)
  ui <- vapp_ui(config, service)
  # one store of grants for the pages and the sessions of this app
  grants <- vapp_login_grants()
  app <- shiny::shinyApp(
    ui = if (service$login) vapp_login_ui(ui, config, grants) else ui,
    server = vapp_server(
      config,
      service,
      derive,
      registry,
      grants = grants
    ),
    onStart = function() {
      shiny::addResourcePath("cnx-web", web)
      shiny::onStop(function() shiny::removeResourcePath("cnx-web"))
      geneid_dir <- system.file("web", "geneid", package = "CerebroNexus")
      if (nzchar(geneid_dir) && dir.exists(geneid_dir)) {
        shiny::addResourcePath("cnx-geneid", geneid_dir)
        shiny::onStop(function() shiny::removeResourcePath("cnx-geneid"))
      }
      # the worker processes of the long computations (ST-16) end with the app
      shiny::onStop(vapp_task_stop)
      shiny::onStop(vapp_tile_stop)
      # the upload limit lasts as long as the app (SHL-006)
      previous <- options(
        shiny.maxRequestSize = vapp_upload_limit_mb(config) * 1024^2
      )
      shiny::onStop(function() options(previous))
      tiles$prepare()
      service$start_app()
    },
    options = vapp_listen_options(config)
  )
  # the tile route answers before the page's own handler
  vapp_tile_attach(app, tiles)
}

# The Viewer app a generated `app.R` starts (`vapp_app("config.json")`).
vapp_app <- function(config_file) {
  vapp_app_object(vapp_read_config(config_file)$config)
}

# Starts the Viewer on one or more `.cnx` folders (for development; the
# exported entry points come with the rest of the release).
vapp_launch <- function(
  paths,
  name = "CerebroNexus",
  initial_page = "projection",
  host = "127.0.0.1",
  port = NULL,
  launch.browser = interactive(),
  remote_image_hosts = NULL,
  linked_image_dirs = NULL
) {
  loaded <- vapp_config_from_paths(
    paths,
    name,
    initial_page,
    host,
    port,
    remote_image_hosts,
    linked_image_dirs
  )
  app <- vapp_app_object(loaded$config)
  shiny::runApp(
    app,
    host = host,
    port = port %||% httpuv::randomPort(),
    launch.browser = launch.browser
  )
}
