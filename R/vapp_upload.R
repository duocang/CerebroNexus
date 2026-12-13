# A visitor uploads a data set (SHL-003, SHL-006, SHL-304). The page shows R's
# file input on its Load data page; R unpacks the `.cnx.tar`, checks the
# manifest, and tells the page about the one data set, which then replaces the
# menu. A bad file is explained and the menu stays.

VAPP_UPLOAD_OPEN_MB <- 800
VAPP_UPLOAD_CLOSED_MB <- 6

# The size a request may have, in MB: the app's own limit, at most 6 MB when
# visitors may not upload (the file input is gone then).
vapp_upload_limit_mb <- function(config) {
  mb <- config$max_upload_mb
  if (isTRUE(config$upload_ui)) {
    mb %||% VAPP_UPLOAD_OPEN_MB
  } else {
    min(mb %||% VAPP_UPLOAD_CLOSED_MB, VAPP_UPLOAD_CLOSED_MB)
  }
}

vapp_bad_upload <- function(message) {
  vapp_abort(message, class = "vapp_bad_upload")
}

# The entry of an uploaded file (`name`, `size`, `datapath` as Shiny gives
# them), or an error of class `vapp_bad_upload` saying what is wrong.
vapp_upload_open <- function(file, max_mb) {
  name <- as.character(file$name)[[1]]
  if (!grepl("\\.cnx\\.tar$", name)) {
    vapp_bad_upload(sprintf(
      "%s is not a .cnx.tar file; upload a data set packed by packCerebro()",
      name
    ))
  }
  if (file$size[[1]] > max_mb * 1024^2) {
    vapp_bad_upload(sprintf(
      "%s is larger than the %s MB this app takes",
      name,
      format(max_mb)
    ))
  }
  dir <- tryCatch(
    cnx_resolve_dataset(file$datapath[[1]]),
    cnx_error = function(e) vapp_bad_upload(conditionMessage(e))
  )
  problems <- tryCatch(
    validateCerebro(dir, "manifest")$problems,
    cnx_error = function(e) vapp_bad_upload(conditionMessage(e))
  )
  if (nrow(problems) > 0L) {
    shown <- utils::head(problems$message, 3L)
    vapp_bad_upload(sprintf(
      "%s is not a valid data set: %s%s",
      name,
      paste(shown, collapse = "; "),
      if (nrow(problems) > 3L) {
        sprintf(" (and %d more)", nrow(problems) - 3L)
      } else {
        ""
      }
    ))
  }
  list(
    id = "upload",
    name = sub("\\.cnx\\.tar$", "", name),
    dir = dir,
    fingerprint = cnx_open_dataset(dir)$fingerprint
  )
}

# The file input and the line that says what became of the file; the page
# moves this block to the top of its Data info page, so it is hidden until then.
vapp_upload_ui <- function(config) {
  if (!isTRUE(config$upload_ui)) {
    return(NULL)
  }
  htmltools::tags$div(
    id = "cnx-upload",
    hidden = NA,
    shiny::fileInput(
      "cnx_upload",
      "Select input data (.cnx.tar file)",
      accept = ".tar",
      width = "350px",
      buttonLabel = "Browse...",
      placeholder = "No file selected"
    ),
    shiny::textOutput("cnx_upload_status")
  )
}

# One session's upload: `prefix()` is its address prefix (`NULL` before the
# sign-in), `registry` takes the data set in, `service$add_upload` serves it.
vapp_upload_session <- function(
  input,
  output,
  session,
  config,
  registry,
  service,
  prefix
) {
  status <- shiny::reactiveVal("")
  output$cnx_upload_status <- shiny::renderText(status())
  shiny::observeEvent(input$cnx_upload, {
    if (!isTRUE(config$upload_ui) || is.null(prefix())) {
      status("This app does not take uploads.")
      return()
    }
    entry <- tryCatch(
      vapp_upload_open(input$cnx_upload, vapp_upload_limit_mb(config)),
      vapp_bad_upload = function(e) e
    )
    if (inherits(entry, "error")) {
      status(conditionMessage(entry))
      return()
    }
    registry$add(entry)
    service$add_upload(session, prefix(), entry)
    status(sprintf("%s is open.", entry$name))
  })
  invisible(NULL)
}
