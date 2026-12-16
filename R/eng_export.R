# The export functions as thin entries of the engine (spec 6.2).
#
# `exportFromSeurat()` and its relatives check their arguments, make the recipe
# of one data set whose source is the object they were given, and have the
# engine build it in this process, without a cache. Nothing here writes a file:
# the engine writes the data set and puts it in its place.

# `file` as the directory of the data set: the parent and the name.
eng_export_target <- function(file) {
  if (
    !is.character(file) || length(file) != 1L || is.na(file) || !nzchar(file)
  ) {
    eng_abort(
      "`file` must be the path of a .cnx directory",
      class = "eng_bad_args"
    )
  }
  if (!grepl("\\.cnx$", file, ignore.case = TRUE)) {
    eng_abort(
      sprintf(
        "`file` must end in .cnx (it is the directory of the data set): %s",
        file
      ),
      class = "eng_bad_args"
    )
  }
  list(
    dir = normalizePath(dirname(file), winslash = "/", mustWork = FALSE),
    name = sub("\\.cnx$", "", basename(file), ignore.case = TRUE)
  )
}

eng_export_text <- function(x, what, allow_null = FALSE) {
  if (is.null(x) && allow_null) {
    return(NULL)
  }
  if (!is.character(x) || length(x) != 1L || is.na(x) || !nzchar(x)) {
    eng_abort(
      sprintf("`%s` must be one non-empty text", what),
      class = "eng_bad_args"
    )
  }
  x
}

# The columns of the data set that the recipe leaves out, when only the ones
# the caller named are wanted.
eng_export_exclude <- function(columns, keep) {
  setdiff(columns, keep)
}

# The `projections` part of the recipe for the names the caller asked for.
# `NULL` leaves it to the defaults; an empty vector asks for none.
eng_export_projections <- function(wanted, have) {
  if (is.null(wanted)) {
    return(NULL)
  }
  wanted <- as.character(wanted)
  unknown <- setdiff(wanted, have)
  if (length(unknown)) {
    eng_abort(
      sprintf(
        "`projections` names reductions the object does not have: %s",
        paste(unknown, collapse = ", ")
      ),
      class = "eng_bad_args"
    )
  }
  out <- list(exclude = as.list(setdiff(have, wanted)))
  if (length(wanted)) {
    out$default <- wanted[[1L]]
  }
  out
}

# The `spatial` part of the recipe for pictures given as files, by section.
eng_export_images <- function(spatial_images) {
  if (is.null(spatial_images)) {
    return(NULL)
  }
  if (
    !is.list(spatial_images) ||
      is.null(names(spatial_images)) ||
      anyNA(names(spatial_images))
  ) {
    eng_abort(
      "`spatial_images` must be a named list (the section names)",
      class = "eng_bad_args"
    )
  }
  lapply(names(spatial_images), function(section) {
    x <- spatial_images[[section]]
    path <- if (is.list(x)) x$path else x
    if (is.list(x) && !is.null(x$bounds)) {
      eng_abort(
        "`spatial_images` no longer takes bounds; the picture is placed by the recipe's `range` and `align`",
        class = "eng_bad_args"
      )
    }
    if (!is.character(path) || length(path) != 1L || !file.exists(path)) {
      eng_abort(
        sprintf("the picture of %s does not exist", section),
        class = "eng_bad_args"
      )
    }
    list(
      section = section,
      label = section,
      file = list(
        path = normalizePath(path, winslash = "/"),
        identity = eng_identity(path)
      )
    )
  })
}

# The transforms of the sections as the recipe holds them.
eng_export_transforms <- function(transforms) {
  if (is.null(transforms) || !length(transforms)) {
    return(NULL)
  }
  if (
    !is.list(transforms) ||
      is.null(names(transforms)) ||
      anyNA(names(transforms))
  ) {
    eng_abort(
      "`spatial_coordinate_transforms` must be a named list (the section names)",
      class = "eng_bad_args"
    )
  }
  lapply(transforms, function(x) {
    out <- list()
    if (!is.null(x$rotation_degrees)) {
      out$rotation_degrees <- as.numeric(x$rotation_degrees)
    }
    if (!is.null(x$scale)) {
      out$scale <- as.numeric(x$scale)
    }
    out
  })
}

#' The recipe of an export, and the build of it
#'
#' @param object A Seurat or SingleCellExperiment object, or the path of a file
#'   the engine reads.
#' @param lenient The name, the organism and the groups may be left out: the
#'   engine's defaults take over. Always so for a file.
#' @param file The `.cnx` directory to write.
#' @param ... The choices of the export (see `exportFromSeurat()`).
#' @return The path of the data set, invisibly.
#' @noRd
eng_export_build <- function(
  object,
  file,
  experiment_name,
  organism,
  groups,
  main_group = NULL,
  cell_cycle = NULL,
  nUMI = NULL,
  nGene = NULL,
  nUMI_given = TRUE,
  nGene_given = TRUE,
  add_all_meta_data = TRUE,
  assay = NULL,
  layer = NULL,
  projections = NULL,
  spatial_images = NULL,
  spatial_coordinate_transforms = NULL,
  spatial_reductions = NULL,
  spatial_split_by = NULL,
  verbose = FALSE,
  lenient = FALSE
) {
  target <- eng_export_target(file)
  from_file <- is.character(object) && length(object) == 1L
  lenient <- lenient || from_file
  name <- eng_export_text(experiment_name, "experiment_name", lenient)
  if (
    !(is.null(organism) && lenient) &&
      (!is.character(organism) ||
        length(organism) != 1L ||
        !organism %in% c("hg", "mm", "other"))
  ) {
    eng_abort(
      "`organism` must be \"hg\", \"mm\" or \"other\"",
      class = "eng_bad_args"
    )
  }
  # a file is read once, for what this function asks of it and for the steps
  eng_read_cache_begin()
  on.exit(eng_read_cache_end(), add = TRUE)
  if (from_file) {
    src <- eng_source(object)
    source <- list(
      kind = "file",
      path = normalizePath(object, winslash = "/"),
      format = src$format(),
      identity = eng_identity(object)
    )
  } else {
    source <- eng_object_register(object)
    on.exit(eng_object_release(source$id), add = TRUE)
    src <- eng_source(object)
  }
  columns <- names(src$meta())
  groups <- as.character(groups)
  # the usual names of the two counts are only asked for when they exist
  if (!nUMI_given && !nUMI %in% columns) {
    nUMI <- NULL
  }
  if (!nGene_given && !nGene %in% columns) {
    nGene <- NULL
  }
  absent <- setdiff(c(groups, main_group, cell_cycle, nUMI, nGene), columns)
  if (length(absent)) {
    eng_abort(
      sprintf(
        "the metadata of the object has no column %s",
        paste(shQuote(absent), collapse = ", ")
      ),
      class = "eng_bad_args"
    )
  }
  if (!length(groups) && !lenient) {
    eng_abort("`groups` needs at least one column", class = "eng_bad_args")
  }
  if (!is.null(main_group) && !main_group %in% groups) {
    eng_abort("`main_group` must be one of `groups`", class = "eng_bad_args")
  }
  roles <- list(nUMI = nUMI, nGene = nGene)
  if (length(cell_cycle)) {
    roles$cell_cycle <- as.list(as.character(cell_cycle))
  }
  roles <- roles[!vapply(roles, is.null, NA)]
  meta <- list(
    groups = if (length(groups)) as.list(groups),
    main_group = main_group,
    roles = roles
  )
  if (!isTRUE(add_all_meta_data)) {
    meta$exclude <- as.list(eng_export_exclude(
      columns,
      c(groups, main_group, cell_cycle, nUMI, nGene)
    ))
  }
  meta <- meta[!vapply(meta, is.null, NA) & lengths(meta) > 0L]
  recipe <- eng_recipe_single(
    source,
    name = name,
    output = list(dir = target$dir, name = target$name, kind = "datasets")
  )
  edit <- function(path, value) {
    if (!is.null(value)) {
      recipe <<- eng_recipe_edit(recipe, c("datasets", "d01", path), value)
    }
  }
  edit("organism", organism)
  edit(c("meta"), meta)
  edit(c("expression", "assay"), assay)
  edit(c("expression", "layer"), layer)
  edit(
    "projections",
    eng_export_projections(projections, names(src$embeddings()))
  )
  edit(c("spatial", "images"), eng_export_images(spatial_images))
  transforms <- eng_export_transforms(spatial_coordinate_transforms)
  scales <- Filter(Negate(is.null), lapply(transforms, function(x) x$scale))
  if (length(scales)) {
    edit(c("spatial", "coordinate_scale"), scales)
  }
  views <- Filter(length, lapply(transforms, function(x) {
    x$scale <- NULL
    x
  }))
  if (length(views)) {
    edit(c("spatial", "transform"), views)
  }
  edit(c("spatial", "split_by"), spatial_split_by)
  if (length(spatial_reductions)) {
    edit(c("spatial", "reductions"), as.list(as.character(spatial_reductions)))
  }
  built <- buildCerebro(recipe, cache = NULL, progress = isTRUE(verbose))
  if (isTRUE(verbose) && nrow(built$issues)) {
    for (i in seq_len(nrow(built$issues))) {
      message(built$issues$code[[i]], ": ", built$issues$message[[i]])
    }
  }
  invisible(built$datasets[[1L]]$path)
}

# The organism as the recipe names it: the long names of the old functions
# ("Human", "Mouse") are taken too. `NULL` is left to the engine.
eng_export_organism <- function(organism) {
  if (is.null(organism)) {
    return(NULL)
  }
  if (!is.character(organism) || length(organism) != 1L || is.na(organism)) {
    eng_abort("`organism` must be one text", class = "eng_bad_args")
  }
  switch(
    tolower(organism),
    human = "hg",
    mouse = "mm",
    organism
  )
}

# What a convert function was given as its source: an object of the class, or
# the path of one file. Anything else is a bad call.
eng_export_input <- function(x, what, class) {
  if (inherits(x, class)) {
    return(x)
  }
  if (is.character(x) && length(x) == 1L && !is.na(x) && file.exists(x)) {
    return(x)
  }
  eng_abort(
    sprintf(
      "`%s` must be a %s object or the path of an existing file",
      what,
      class
    ),
    class = "eng_bad_args"
  )
}
