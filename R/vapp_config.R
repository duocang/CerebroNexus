# The settings of a Viewer app: `config.json` as the `package` step writes it
# (spec 6.7.1), read, checked and with the data set folders made absolute.

VAPP_CONFIG_VERSION <- 1L

vapp_abort <- function(message, ..., class = NULL, call = NULL) {
  rlang::abort(message, class = c(class, "vapp_error"), ..., call = call)
}

vapp_bad_config <- function(...) {
  vapp_abort(paste0(...), class = "vapp_bad_config")
}

# `x` is one text, not empty.
vapp_is_text <- function(x) {
  is.character(x) && length(x) == 1L && !is.na(x) && nzchar(x)
}

# Reads `config_file` and checks it. Returns `list(config=, root=)`: the
# settings, and the folder the data set paths are relative to.
vapp_read_config <- function(config_file) {
  if (!vapp_is_text(config_file) || !file.exists(config_file)) {
    vapp_bad_config("there is no config file at ", deparse(config_file))
  }
  config <- tryCatch(
    cnx_read_json(config_file),
    error = function(e) {
      vapp_bad_config(
        "config.json cannot be read as JSON: ",
        conditionMessage(e)
      )
    }
  )
  root <- normalizePath(dirname(config_file), winslash = "/", mustWork = TRUE)
  list(config = vapp_check_config(config, root), root = root)
}

# The settings made from data set folders, for starting the Viewer by hand.
vapp_config_from_paths <- function(
  paths,
  name = "CerebroNexus",
  initial_page = "projection",
  host = "127.0.0.1",
  port = NULL,
  remote_image_hosts = NULL,
  linked_image_dirs = NULL
) {
  if (!is.character(paths) || length(paths) == 0L || anyNA(paths)) {
    vapp_bad_config("give the path of at least one .cnx folder")
  }
  labels <- names(paths)
  paths <- normalizePath(paths, winslash = "/", mustWork = FALSE)
  names <- sub("\\.cnx$", "", basename(paths))
  if (!is.null(labels)) {
    named <- !is.na(labels) & nzchar(trimws(labels))
    names[named] <- labels[named]
  }
  datasets <- lapply(seq_along(paths), function(i) {
    list(
      id = sprintf("d%02d", i),
      name = names[[i]],
      path = paths[[i]],
      fingerprint = cnx_open_dataset(paths[[i]])$fingerprint
    )
  })
  config <- list(
    config = VAPP_CONFIG_VERSION,
    package_version = eng_package_version(),
    cnx_version = CNX_VERSION,
    name = name,
    datasets = datasets,
    initial_dataset = "d01",
    initial_page = initial_page,
    welcome = NULL,
    host = host,
    port = port,
    upload_ui = FALSE,
    max_upload_mb = NULL,
    login = FALSE,
    remote_image_hosts = remote_image_hosts,
    linked_image_dirs = linked_image_dirs
  )
  list(config = vapp_check_config(config, getwd()), root = getwd())
}

vapp_is_absolute <- function(path) {
  grepl("^([A-Za-z]:[/\\\\]|/|\\\\\\\\)", path)
}

# The picture a data set's Trekker page lays behind the nuclei in place of the
# one inside the data set (TRK-010): `file` is a PNG or JPEG relative to the app
# folder, `label` names it, `bounds` is where it lies in the coordinates of the
# nuclei (`[xmin, xmax, ymin, ymax]`); without bounds it is fitted to the
# nuclei. Returns the entry with `file` made absolute.
vapp_check_trekker_image <- function(image, id, root) {
  where <- sprintf("config.json: the trekker_image of %s", id)
  if (!is.list(image) || !vapp_is_text(image[["file"]])) {
    vapp_bad_config(where, " has no `file`")
  }
  file <- image[["file"]]
  absolute <- vapp_is_absolute(file)
  if (!absolute && any(strsplit(file, "[/\\\\]")[[1]] == "..")) {
    vapp_bad_config(where, " leaves the app folder: ", file)
  }
  path <- if (absolute) file else file.path(root, file)
  if (!file.exists(path)) {
    vapp_bad_config(where, " is missing: ", file)
  }
  if (!grepl("\\.(png|jpe?g)$", file, ignore.case = TRUE)) {
    vapp_bad_config(where, " is not a PNG or JPEG file: ", file)
  }
  label <- image[["label"]]
  if (!is.null(label) && !vapp_is_text(label)) {
    vapp_bad_config(where, ": `label` is not a text")
  }
  limits <- function(field) {
    value <- image[[field]]
    if (is.null(value)) return(NULL)
    x <- unlist(value, use.names = FALSE)
    if (!is.numeric(x) || length(x) != 4L || any(!is.finite(x)) ||
        x[1L] >= x[2L] || x[3L] >= x[4L]) {
      vapp_bad_config(where, ": `", field, "` is not [xmin, xmax, ymin, ymax] with min below max")
    }
    as.numeric(x)
  }
  align <- image[["align"]]
  allowed <- c("dx", "dy", "rotation", "scale_x", "scale_y", "flip_x", "flip_y", "opacity")
  if (!is.null(align)) {
    if (!is.list(align) || !length(align) || is.null(names(align)) ||
        anyDuplicated(names(align)) || !all(names(align) %in% allowed)) {
      vapp_bad_config(where, ": invalid align settings")
    }
    for (field in names(align)) {
      x <- align[[field]]
      valid <- if (field %in% c("flip_x", "flip_y")) {
        is.logical(x) && length(x) == 1L && !is.na(x)
      } else {
        is.numeric(x) && length(x) == 1L && is.finite(x) &&
          (!startsWith(field, "scale_") || x > 0) &&
          (field != "opacity" || (x >= 0 && x <= 1))
      }
      if (!valid) vapp_bad_config(where, ": invalid align.", field)
    }
  }
  list(
    file = normalizePath(path, winslash = "/", mustWork = TRUE),
    label = label,
    bounds = limits("bounds"),
    viewport_bounds = limits("viewport_bounds"),
    align = align
  )
}

# Checks the settings and adds `dir` (absolute) to every data set. Stops with
# class `vapp_bad_config` and a message that names the field.
vapp_check_config <- function(config, root) {
  if (!is.list(config)) {
    vapp_bad_config("config.json is not an object")
  }
  version <- config[["config"]]
  if (!identical(as.integer(version), VAPP_CONFIG_VERSION)) {
    vapp_bad_config(
      "config.json has version ",
      deparse(version),
      "; this package reads version ",
      VAPP_CONFIG_VERSION
    )
  }
  if (
    !identical(as.integer(config[["cnx_version"]]), as.integer(CNX_VERSION))
  ) {
    vapp_bad_config(
      "the data sets are CNX version ",
      deparse(config[["cnx_version"]]),
      "; this package reads version ",
      CNX_VERSION
    )
  }
  for (field in c("name", "initial_dataset", "initial_page", "host")) {
    if (!vapp_is_text(config[[field]])) {
      vapp_bad_config("config.json: `", field, "` is not a text")
    }
  }
  port <- config[["port"]]
  if (!is.null(port)) {
    if (
      !is.numeric(port) ||
        length(port) != 1L ||
        is.na(port) ||
        port != round(port) ||
        port < 1 ||
        port > 65535
    ) {
      vapp_bad_config("config.json: `port` is not a port number or null")
    }
  }
  if (
    !is.logical(config[["upload_ui"]]) || length(config[["upload_ui"]]) != 1L
  ) {
    vapp_bad_config("config.json: `upload_ui` is not true or false")
  }
  mb <- config[["max_upload_mb"]]
  if (!is.null(mb) && !(is.numeric(mb) && length(mb) == 1L && mb > 0)) {
    vapp_bad_config(
      "config.json: `max_upload_mb` is not a positive number or null"
    )
  }
  login <- config[["login"]]
  if (!identical(login, FALSE)) {
    if (
      !is.list(login) ||
        !all(c("credentials", "passphrase_env") %in% names(login))
    ) {
      vapp_bad_config(
        "config.json: `login` is neither false nor an object with `credentials` and `passphrase_env`"
      )
    }
  }
  datasets <- config[["datasets"]]
  if (!is.list(datasets) || length(datasets) == 0L) {
    vapp_bad_config("config.json: `datasets` is empty")
  }
  ids <- character()
  pages <- character()
  checked_handles <- new.env(parent = emptyenv())
  for (i in seq_along(datasets)) {
    d <- datasets[[i]]
    for (field in c("id", "name", "path", "fingerprint")) {
      if (!is.list(d) || !vapp_is_text(d[[field]])) {
        vapp_bad_config(
          "config.json: datasets[",
          i,
          "].",
          field,
          " is not a text"
        )
      }
    }
    if (d$id %in% ids) {
      vapp_bad_config("config.json: the data set id ", d$id, " is used twice")
    }
    ids <- c(ids, d$id)
    absolute <- vapp_is_absolute(d$path)
    if (!absolute && any(strsplit(d$path, "[/\\\\]")[[1]] == "..")) {
      vapp_bad_config(
        "config.json: the path of ",
        d$id,
        " leaves the app folder: ",
        d$path
      )
    }
    dir <- if (absolute) d$path else file.path(root, d$path)
    if (!dir.exists(dir)) {
      vapp_bad_config("the data set folder of ", d$id, " is missing: ", d$path)
    }
    datasets[[i]]$dir <- normalizePath(dir, winslash = "/", mustWork = TRUE)
    datasets[[i]][["tile_dir"]] <- NULL
    index <- file.path(paste0(dir, ".tiles"), "pictures.txt")
    if (!absolute && file.exists(index) && identical(readLines(index, n = 1L), d$fingerprint)) {
      datasets[[i]]$tile_dir <- normalizePath(paste0(dir, ".tiles"), winslash = "/")
    }
    if (!is.null(d$trekker_image)) {
      datasets[[i]]$trekker_image <- vapp_check_trekker_image(
        d$trekker_image,
        d$id,
        root
      )
    }
    checked <- tryCatch(
      cnx_open_dataset(datasets[[i]]$dir),
      error = function(e) {
        vapp_bad_config(
          "the data set ",
          d$id,
          " cannot be opened: ",
          conditionMessage(e)
        )
      }
    )
    pages <- base::union(pages, checked$pages)
    found <- checked$fingerprint
    if (!identical(found, d$fingerprint)) {
      vapp_bad_config(
        "the data set ",
        d$id,
        " is not the one config.json names (fingerprint ",
        found,
        " instead of ",
        d$fingerprint,
        ")"
      )
    }
    # Match the registry's first entry for a repeated fingerprint.
    if (is.null(checked_handles[[found]])) checked_handles[[found]] <- checked
  }
  attr(config, "checked_handles") <- checked_handles
  if (!config[["initial_dataset"]] %in% ids) {
    vapp_bad_config(
      "config.json: `initial_dataset` ",
      config[["initial_dataset"]],
      " is not one of the data sets"
    )
  }
  attr(config, "available_pages") <- pages
  config[["datasets"]] <- datasets
  config[["root"]] <- root
  # the hosts of config.json, or else the option the old versions had
  given_hosts <- config[["remote_image_hosts"]]
  if (length(given_hosts) == 0L) {
    given_hosts <- getOption("cerebro.remote_image_hosts")
  }
  config[["remote_image_hosts"]] <- tryCatch(
    img_check_hosts(given_hosts),
    img_bad_hosts = function(e) {
      vapp_bad_config("config.json: ", conditionMessage(e))
    }
  )
  config[["linked_image_dirs"]] <- vapp_check_linked_dirs(
    config[["linked_image_dirs"]],
    root
  )
  config
}

# The folders pictures may be linked from (`linked_image_dirs`): texts, absolute
# or relative to the app folder, made absolute; none by default.
vapp_check_linked_dirs <- function(dirs, root) {
  if (is.null(dirs) || length(dirs) == 0L) {
    return(character())
  }
  dirs <- unlist(dirs, use.names = FALSE)
  if (!is.character(dirs) || anyNA(dirs) || any(!nzchar(dirs))) {
    vapp_bad_config("config.json: `linked_image_dirs` is not a list of folders")
  }
  made <- ifelse(vapp_is_absolute(dirs), dirs, file.path(root, dirs))
  normalizePath(made, winslash = "/", mustWork = FALSE)
}
