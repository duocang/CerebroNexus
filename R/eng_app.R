# `createShinyApp()`: an app from data sets that are already built (spec 6.7).
#
# The app is the one the build engine's `package` step makes, with the same
# files, the same `config.json` and the same publishing (`eng_publish()`):
#
#   <result_dir>/app.R
#   <result_dir>/config.json
#   <result_dir>/datasets/<name>.cnx/
#   <result_dir>/auth/credentials.sqlite     (with `auth` only)
#
# Nothing of the Viewer is copied into it; `app.R` starts the installed package.

# The pages an app can open on: the identifier of the sidebar (and of `?page=`)
# and the name the page has in a data set's `pages`. `NA` is a page every data
# set has.
ENG_APP_PAGES <- c(
  data_info = NA_character_,
  projection = "projection",
  linked_views = "linked_views",
  groups = NA_character_,
  marker_genes = "markers",
  most_expressed_genes = "most_expressed",
  enriched_pathways = "pathways",
  extra_material = "extra",
  immune_repertoire = "immune",
  trajectory = "trajectory",
  spatial = "spatial",
  trekker = "trekker",
  hla_tcr_motifs = "hla",
  gene_expression = "expression",
  gene_id_conversion = NA_character_,
  color_management = NA_character_,
  about = NA_character_
)

# The page a name stands for, as the Viewer's page id. A recipe's
# `output$initial_page` and a data set's `pages` use the manifest's names
# (`markers`, `expression`, `hla`, ...), the Viewer its own ids
# (`marker_genes`, `gene_expression`, `hla_tcr_motifs`, ...); both are taken,
# and a name that is neither stays as it is for the caller to refuse.
eng_app_page_id <- function(page) {
  if (!eng_app_is_text(page) || page %in% names(ENG_APP_PAGES)) {
    return(page)
  }
  at <- match(page, ENG_APP_PAGES)
  if (is.na(at)) page else names(ENG_APP_PAGES)[[at]]
}

eng_app_abort <- function(...) {
  eng_abort(paste0(...), class = "eng_bad_app")
}

# `x` is one text that is not empty.
eng_app_is_text <- function(x) {
  is.character(x) && length(x) == 1L && !is.na(x) && nzchar(x)
}

# The name a data set gets from its path when it has none: the file or folder
# name without `.cnx` or `.cnx.tar`.
eng_app_default_name <- function(path) {
  sub("\\.cnx(\\.tar)?$", "", basename(path))
}

# The data sets as a list of `name`, `label`, `path` (the folder), `fingerprint`
# and `pages`, in the order given. `datasets` holds folders or `.cnx.tar`
# files; several of them need names.
eng_app_datasets <- function(datasets, dataset_labels) {
  if (is.list(datasets)) {
    ok <- all(vapply(datasets, eng_app_is_text, NA))
    datasets <- if (ok) {
      stats::setNames(as.character(unlist(datasets)), names(datasets))
    } else {
      NULL
    }
  }
  if (!is.character(datasets) || length(datasets) == 0L || anyNA(datasets)) {
    eng_app_abort(
      "`datasets` must be the path of a data set (a .cnx folder or a .cnx.tar file), ",
      "or several of them, in a named vector or list"
    )
  }
  names <- names(datasets)
  if (is.null(names)) {
    if (length(datasets) > 1L) {
      eng_app_abort(
        "`datasets` has several data sets; give each one a name: ",
        "c(name = path, ...)"
      )
    }
    names <- eng_app_default_name(datasets)
  }
  if (anyNA(names) || any(!nzchar(names)) || anyDuplicated(names)) {
    eng_app_abort("the names of `datasets` must be unique and not empty")
  }
  labels <- names
  if (!is.null(dataset_labels)) {
    given <- unlist(dataset_labels)
    if (
      !is.character(given) ||
        is.null(names(given)) ||
        anyNA(given) ||
        any(!nzchar(given)) ||
        !all(names(given) %in% names)
    ) {
      eng_app_abort(
        "`dataset_labels` must be a named vector of texts; each name is the name of one of `datasets`"
      )
    }
    labels[match(names(given), names)] <- unname(given)
  }
  lapply(seq_along(datasets), function(i) {
    handle <- cnx_open_dataset(datasets[[i]])
    list(
      name = names[[i]],
      label = labels[[i]],
      path = handle$path,
      fingerprint = handle$fingerprint,
      pages = handle$pages
    )
  })
}

# The choices of the app, checked: one list that goes into `config.json`'s
# `output` part. `initial` is the data set the app opens on.
eng_app_output <- function(
  name,
  initial,
  max_request_size,
  port,
  host,
  welcome_message,
  upload_ui,
  initial_page,
  remote_image_hosts,
  linked_image_dirs
) {
  if (!is.null(port)) {
    ok <- is.numeric(port) &&
      length(port) == 1L &&
      !is.na(port) &&
      port == round(port) &&
      port >= 1 &&
      port <= 65535
    if (!ok) {
      eng_app_abort("`port` must be a whole number from 1 to 65535, or NULL")
    }
    port <- as.integer(port)
  }
  if (!eng_app_is_text(host)) {
    eng_app_abort("`host` must be one text, such as \"127.0.0.1\"")
  }
  if (identical(tolower(host), "localhost")) {
    host <- "127.0.0.1"
  }
  if (
    !is.numeric(max_request_size) ||
      length(max_request_size) != 1L ||
      !is.finite(max_request_size) ||
      max_request_size <= 0
  ) {
    eng_app_abort("`max_request_size` must be one positive number (MB)")
  }
  if (!is.logical(upload_ui) || length(upload_ui) != 1L || is.na(upload_ui)) {
    eng_app_abort("`upload_ui` must be TRUE or FALSE")
  }
  if (
    !is.null(welcome_message) &&
      !(is.character(welcome_message) &&
        length(welcome_message) == 1L &&
        !is.na(welcome_message))
  ) {
    eng_app_abort("`welcome_message` must be one text, or NULL")
  }
  if (!is.null(initial_page)) {
    initial_page <- eng_app_page_id(initial_page)
    if (
      !eng_app_is_text(initial_page) || !initial_page %in% names(ENG_APP_PAGES)
    ) {
      eng_app_abort(
        "`initial_page` must be one of: ",
        paste(names(ENG_APP_PAGES), collapse = ", ")
      )
    }
    needs <- ENG_APP_PAGES[[initial_page]]
    if (!is.na(needs) && !needs %in% initial$pages) {
      eng_app_abort(
        "the data set ",
        initial$name,
        " has no page ",
        initial_page,
        "; it shows ",
        paste(
          names(ENG_APP_PAGES)[
            is.na(ENG_APP_PAGES) | ENG_APP_PAGES %in% initial$pages
          ],
          collapse = ", "
        )
      )
    }
  } else {
    initial_page <- if ("projection" %in% initial$pages) {
      "projection"
    } else {
      "data_info"
    }
  }
  hosts <- tryCatch(
    img_check_hosts(remote_image_hosts),
    img_bad_hosts = function(e) eng_app_abort(conditionMessage(e))
  )
  dirs <- NULL
  if (length(linked_image_dirs)) {
    dirs <- unlist(linked_image_dirs, use.names = FALSE)
    if (!is.character(dirs) || anyNA(dirs) || any(!nzchar(dirs))) {
      eng_app_abort("`linked_image_dirs` must be a vector of folders")
    }
  }
  list(
    name = name,
    initial_page = initial_page,
    welcome = welcome_message,
    host = host,
    port = port,
    upload_ui = upload_ui,
    # a closed app takes at most 6 MB (the Viewer enforces it); the number is
    # only kept where it means something
    max_upload_mb = if (upload_ui) max_request_size,
    remote_image_hosts = if (length(hosts)) hosts,
    linked_image_dirs = dirs
  )
}

# Where the app goes is either not there or an app this package made: another
# folder is not replaced.
eng_app_check_target <- function(target) {
  if (!file.exists(target)) {
    return(invisible(NULL))
  }
  config <- file.path(target, "config.json")
  ours <- dir.exists(target) &&
    file.exists(file.path(target, "app.R")) &&
    file.exists(config) &&
    !is.null(tryCatch(cnx_read_json(config)$config, error = function(e) NULL))
  if (!ours) {
    eng_app_abort(
      target,
      " exists and is not an app made by this package; choose another `result_dir`, or remove it"
    )
  }
  invisible(NULL)
}

# What `createShinyApp()` takes from `auth`: where the database is and what it
# is called in the app. The shape is the one `createShinyApp()` always had: the
# database file, the name of the environment variable that holds its
# passphrase, and the minutes before a sign-in times out.
eng_app_auth <- function(auth) {
  if (is.null(auth)) {
    return(NULL)
  }
  checked <- .compileViewerAuth(auth)
  list(
    source = checked$source,
    passphrase_env = checked$passphrase_env,
    timeout_minutes = checked$timeout_minutes
  )
}

# The way the copy next to the target is made: the two files, the data sets
# (hard-linked where the volume allows, else copied) and the login database.
eng_app_link <- function(dirs, files, auth) {
  force(dirs)
  force(files)
  force(auth)
  function(from, to) {
    eng_link_tree(from, to)
    for (i in seq_along(dirs)) {
      eng_app_dataset(
        dirs[[i]],
        file.path(to, "datasets", paste0(files[[i]], ".cnx"))
      )
    }
    if (!is.null(auth)) {
      folder <- file.path(to, dirname(ENG_LOGIN_DB))
      dir.create(folder, mode = "0700")
      Sys.chmod(folder, "0700", use_umask = FALSE)
      db <- file.path(to, ENG_LOGIN_DB)
      if (!file.copy(auth$source, db)) {
        eng_abort(
          "cannot copy the login database",
          class = "eng_write_failed"
        )
      }
      Sys.chmod(db, "0600", use_umask = FALSE)
    }
    invisible(to)
  }
}

#' Create an app from CNX data sets
#'
#' Writes a CerebroNexus app into `result_dir`: the folder the Builder makes for
#' "App" output, with the same files. It holds `app.R` (a few lines that start
#' the installed package), `config.json` (the data sets, the page the app opens
#' on, the welcome text and the interface options) and the data sets in
#' `datasets/`. No Viewer code is copied: the machine that runs the app needs
#' this package, in the version written into `config.json` or a newer one.
#' Run it with `runApp(result_dir)`, or put the folder where Shiny Server, Posit
#' Connect or shinyapps.io runs apps from.
#'
#' The folder is put together next to `result_dir`, checked (every data set must
#' pass [validateCerebro()] and be the one `config.json` names) and then renamed
#' into place; an app that was there is kept as `<result_dir>.previous` until the
#' new one is in. If the run stops between the two renames, the next run of this
#' function (or of the Builder) puts the old app back. A folder at `result_dir`
#' that is not an app made by this package is never replaced. Data set files are
#' hard-linked into the app where the volume allows, else copied.
#'
#' @param datasets The data sets: the path of a `.cnx` folder or a `.cnx.tar`
#'   file, or several of them in a named vector or list. The names identify the
#'   data sets (they appear in links) and must be unique; one data set may go
#'   without a name.
#' @param result_dir The folder of the app, which is created. Its last part is
#'   the name of the app and must be a name every system accepts for a folder.
#' @param max_request_size The largest upload in MB, for an app that takes
#'   uploads (`upload_ui = TRUE`). A closed app takes at most 6 MB.
#' @param port The port the app listens on when it is started with `runApp()`
#'   without a port; `NULL` for none. A host that starts the app itself
#'   (Shiny Server, Posit Connect) chooses its own and this is ignored.
#' @param host The address the app binds to; `"localhost"` means `"127.0.0.1"`.
#' @param welcome_message Text, which may hold HTML, shown at the top of the
#'   Data info page. `NULL` shows the Viewer's own sentence.
#' @param upload_ui Whether visitors may upload their own data sets (an open
#'   app) or not (a closed app).
#' @param auth `NULL` for an app anyone can open. To ask for a sign-in, a list
#'   with `credentials` (the path of an encrypted database made with
#'   `shinymanager::create_db()`), `passphrase_env` (the name of the environment
#'   variable that holds its passphrase, which must be set while this function
#'   runs and again where the app runs) and, optionally, `timeout_minutes`
#'   (1 to 1440, default 15). The database is copied into the app as
#'   `auth/credentials.sqlite`; the passphrase is not written anywhere.
#' @param dataset_labels Optional named character vector of the names the app
#'   shows for data sets: the names are those of `datasets`. They must end up
#'   unique, because each becomes the name of the data set's folder in the app.
#' @param initial_dataset The name (in `datasets`) of the data set the app opens
#'   on; the first by default.
#' @param initial_page The page the app opens on: `"data_info"`, `"projection"`,
#'   `"linked_views"`, `"groups"`, `"marker_genes"`, `"most_expressed_genes"`,
#'   `"enriched_pathways"`, `"extra_material"`, `"immune_repertoire"`,
#'   `"trajectory"`, `"spatial"`, `"trekker"`, `"hla_tcr_motifs"`,
#'   `"gene_expression"`, `"gene_id_conversion"`, `"color_management"` or
#'   `"about"`. It must be a page the initial data set has. The default is
#'   `"projection"`, or `"data_info"` when the initial data set has no
#'   projection. The names a data set's manifest gives its pages (`"markers"`,
#'   `"expression"`, `"hla"`, ...) are taken for the same pages.
#' @param remote_image_hosts Host names (such as `"images.example.org"`) the app
#'   may fetch images from, for data sets whose images are web addresses. None
#'   by default.
#' @param linked_image_dirs Folders the app may read images from, for data sets
#'   whose images are paths into those folders. Absolute, or relative to the
#'   app folder. None by default.
#'
#' @return The path of the app folder, invisibly.
#'
#' @examples
#' if (interactive()) {
#'   demo <- downloadDemoData()
#'   app <- createShinyApp(
#'     demo,
#'     result_dir = file.path(tempdir(), "demo-app"),
#'     welcome_message = "<h3>Demo data</h3>"
#'   )
#'   # run it with runApp(app) from the shiny package
#' }
#'
#' @export
createShinyApp <- function(
  datasets,
  result_dir,
  max_request_size = 8000,
  port = 8080,
  host = "127.0.0.1",
  welcome_message = NULL,
  upload_ui = FALSE,
  auth = NULL,
  dataset_labels = NULL,
  initial_dataset = NULL,
  initial_page = NULL,
  remote_image_hosts = NULL,
  linked_image_dirs = NULL
) {
  if (!eng_app_is_text(result_dir)) {
    eng_app_abort("`result_dir` must be one folder path")
  }
  parent <- dirname(normalizePath(result_dir, winslash = "/", mustWork = FALSE))
  name <- basename(normalizePath(result_dir, winslash = "/", mustWork = FALSE))
  if (!nzchar(name) || !identical(eng_safe_name(name), name)) {
    eng_app_abort(
      "the last part of `result_dir` (",
      deparse(name),
      ") is not a name every system accepts for a folder"
    )
  }
  target <- file.path(parent, name)
  items <- eng_app_datasets(datasets, dataset_labels)
  identities <- vapply(items, function(d) d$name, "")
  if (is.null(initial_dataset)) {
    initial_dataset <- identities[[1L]]
  }
  if (!eng_app_is_text(initial_dataset) || !initial_dataset %in% identities) {
    eng_app_abort(
      "`initial_dataset` must be the name of one of the data sets: ",
      paste(identities, collapse = ", ")
    )
  }
  at <- match(initial_dataset, identities)
  output <- eng_app_output(
    name,
    items[[at]],
    max_request_size,
    port,
    host,
    welcome_message,
    upload_ui,
    initial_page,
    remote_image_hosts,
    linked_image_dirs
  )
  login <- eng_app_auth(auth)
  output$initial_dataset <- sprintf("d%02d", at)
  output$login <- !is.null(login)
  output$login_timeout_minutes <- login$timeout_minutes
  recipe <- list(
    name = name,
    datasets = lapply(seq_along(items), function(i) {
      list(id = sprintf("d%02d", i), name = items[[i]]$label)
    }),
    output = output
  )
  files <- eng_package_names(recipe)
  eng_app_check_target(target)
  eng_output_precheck(parent, name, files, "app")

  config <- eng_package_config(
    recipe,
    files,
    vapply(items, function(d) d$fingerprint, ""),
    eng_package_version()
  )
  if (!is.null(login)) {
    config$login$passphrase_env <- login$passphrase_env
  }
  stage <- tempfile("cnx-app-")
  dir.create(stage)
  on.exit(unlink(stage, recursive = TRUE), add = TRUE)
  writeBin(
    charToRaw(enc2utf8(paste0(cnx_to_json(config), "\n"))),
    file.path(stage, "config.json")
  )
  writeBin(
    charToRaw(eng_app_text(config$package_version)),
    file.path(stage, "app.R")
  )
  dir.create(parent, recursive = TRUE, showWarnings = FALSE)
  eng_publish(
    stage,
    target,
    validate = function(dir) eng_validate_app(dir, passphrase_file = FALSE),
    link = eng_app_link(
      vapply(items, function(d) d$path, ""),
      files,
      login
    )
  )
  invisible(normalizePath(target, winslash = "/"))
}
