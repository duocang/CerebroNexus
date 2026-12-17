# The `package` step: the files of an app (spec 6.7).
#
#   app.R           a few fixed lines that start the installed package
#   config.json     the data sets, the first page, the interface options
#   datasets/<name>.cnx/
#
# The step writes them into `app/` in its result directory; publishing
# (`eng_publish()`) moves that directory to its place. Nothing of the Viewer is
# copied into the app.

# The version of the installed package, as text.
eng_package_version <- function() {
  as.character(utils::packageVersion("CerebroNexus"))
}

# The lines of `app.R`. They stop with a message that names the version to
# install when the package is older than the one that made the app.
eng_app_text <- function(version) {
  paste0(
    c(
      "# Written by CerebroNexus. It starts the Viewer, which is the installed",
      "# package, on the data sets in datasets/ (see config.json).",
      sprintf("needed <- \"%s\"", version),
      "if (!requireNamespace(\"CerebroNexus\", quietly = TRUE) ||",
      "  utils::packageVersion(\"CerebroNexus\") < needed) {",
      "  stop(",
      "    \"This app needs CerebroNexus \", needed, \" or newer; install it first.\",",
      "    call. = FALSE",
      "  )",
      "}",
      "CerebroNexus:::vapp_app(\"config.json\")"
    ),
    "\n",
    collapse = ""
  )
}

# The names the data sets have as directories in the app, one for each, in the
# order of the recipe.
eng_package_names <- function(recipe) {
  names <- vapply(recipe$datasets, function(d) d$name, "")
  safe <- eng_safe_name(names)
  if (any(!nzchar(safe)) || anyDuplicated(tolower(safe))) {
    eng_abort(
      "the data sets cannot all have their own file name (names are the same ignoring case, or empty)",
      class = "eng_bad_recipe"
    )
  }
  safe
}

# The content of `config.json`, as a list.
eng_package_config <- function(recipe, files, fingerprints, version) {
  out <- recipe$output
  ids <- vapply(recipe$datasets, function(d) d$id, "")
  datasets <- lapply(seq_along(ids), function(i) {
    list(
      id = ids[[i]],
      name = recipe$datasets[[i]]$name,
      path = paste0("datasets/", files[[i]], ".cnx"),
      fingerprint = fingerprints[[i]]
    )
  })
  config <- list(
    config = 1L,
    package_version = version,
    cnx_version = CNX_VERSION,
    name = out$name %||% recipe$name,
    datasets = datasets,
    initial_dataset = out$initial_dataset %||% ids[[1L]],
    initial_page = eng_app_page_id(out$initial_page %||% "projection"),
    welcome = out$welcome,
    host = out$host %||% "127.0.0.1",
    port = out$port,
    upload_ui = isTRUE(out$upload_ui),
    max_upload_mb = out$max_upload_mb,
    login = if (isTRUE(out$login)) {
      list(
        credentials = ENG_LOGIN_DB,
        passphrase_env = ENG_LOGIN_ENV,
        timeout_minutes = out$login_timeout_minutes %||% 15L
      )
    } else {
      FALSE
    }
  )
  # the hosts and folders pictures may come from; none unless the output says so
  config$remote_image_hosts <- out$remote_image_hosts
  config$linked_image_dirs <- out$linked_image_dirs
  config
}

eng_run_package <- function(ctx) {
  recipe <- ctx$recipe
  ids <- vapply(recipe$datasets, function(d) d$id, "")
  app <- file.path(ctx$dir, "app")
  files <- eng_package_names(recipe)
  dir.create(file.path(app, "datasets"), recursive = TRUE)
  fingerprints <- character()
  for (i in seq_along(ids)) {
    dir <- ctx$deps[[paste0(ids[[i]], "/assemble")]]
    eng_app_dataset(
      file.path(dir, "dataset.cnx"),
      file.path(app, "datasets", paste0(files[[i]], ".cnx"))
    )
    fingerprints[[i]] <- cnx_read_json(file.path(
      dir,
      "assemble.json"
    ))$fingerprint
  }
  version <- eng_package_version()
  config <- eng_package_config(recipe, files, fingerprints, version)
  writeBin(
    charToRaw(enc2utf8(paste0(cnx_to_json(config), "\n"))),
    file.path(app, "config.json")
  )
  writeBin(charToRaw(eng_app_text(version)), file.path(app, "app.R"))
  invisible(app)
}

# The problem with an app directory, or `NULL`: the files are there, every data
# set it names is a valid data set with the fingerprint the config gives.
# `passphrase_file` is whether an app that asks for a login must hold the file
# with the database's passphrase: the Builder writes it; an app made from a
# database of the user's own has the passphrase only in the user's environment.
eng_validate_app <- function(dir, level = "manifest", passphrase_file = TRUE) {
  for (f in c("app.R", "config.json")) {
    if (!file.exists(file.path(dir, f))) {
      return(sprintf("%s is missing", f))
    }
  }
  config <- cnx_read_json(file.path(dir, "config.json"))
  if (is.list(config$login)) {
    for (f in c(
      config$login$credentials,
      if (passphrase_file) ENG_LOGIN_ENV_FILE
    )) {
      if (!file.exists(file.path(dir, f))) {
        return(sprintf("%s is missing (the app asks for a login)", f))
      }
    }
  } else if (dir.exists(file.path(dir, "auth"))) {
    return("the app has login files but its config does not ask for a login")
  }
  for (d in config$datasets) {
    path <- file.path(dir, d$path)
    if (!dir.exists(path)) {
      return(sprintf("the data set %s is missing", d$path))
    }
    check <- validateCerebro(path, level = level)
    if (!isTRUE(check$ok)) {
      return(sprintf("the data set %s does not pass validateCerebro()", d$path))
    }
    if (!identical(cnx_open_dataset(path)$fingerprint, d$fingerprint)) {
      return(sprintf("the data set %s is not the one the config names", d$path))
    }
  }
  NULL
}
