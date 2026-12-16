# The recipe (spec 6.5, `inst/cnx/recipe.schema.json`): what the user chose,
# as plain JSON, and nothing read from the sources. Reading, writing (the same
# recipe is always the same bytes), the version check and a pure edit function.
#
# A recipe in R is the list `jsonlite::fromJSON(simplifyVector = FALSE)` gives:
# objects are named lists, arrays are unnamed lists, JSON null is `NULL` inside
# a list. Keys that are absent take the default the engine infers from the
# staging manifest (E-14); the recipe only holds choices.

ENG_RECIPE_VERSION <- 1L

eng_recipe_schema <- function() {
  if (is.null(cnx_schema_cache$recipe)) {
    file <- system.file("cnx", "recipe.schema.json", package = "CerebroNexus")
    if (!nzchar(file)) {
      eng_abort(
        "the recipe schema (inst/cnx/recipe.schema.json) is not installed",
        class = "eng_missing_file"
      )
    }
    cnx_schema_cache$recipe <- jsonlite::fromJSON(file, simplifyVector = FALSE)
  }
  cnx_schema_cache$recipe
}

#' An empty recipe
#'
#' @param name The recipe's name.
#' @return A recipe with no data sets and an empty output section.
#' @noRd
eng_recipe_empty <- function(name = "recipe") {
  eng_recipe_canon(list(
    recipe = ENG_RECIPE_VERSION,
    name = name,
    datasets = list(),
    output = list()
  ))
}

#' A recipe for one data set
#'
#' @param source The data set's source as the schema describes it
#'   (`list(kind = "file", path, format, identity)` and so on).
#' @param name The data set's name; the source file's name without extension
#'   by default.
#' @param output Output choices, a list.
#' @noRd
eng_recipe_single <- function(source, name = NULL, output = list()) {
  if (is.null(name)) {
    name <- if (!is.null(source[["path"]])) {
      tools::file_path_sans_ext(basename(source[["path"]]))
    } else {
      source[["id"]]
    }
  }
  recipe <- eng_recipe_empty(name)
  recipe[["datasets"]] <- list(list(id = "d01", name = name, source = source))
  recipe[["output"]] <- output
  recipe <- eng_recipe_canon(recipe)
  eng_recipe_stop_on_problems(recipe)
  recipe
}

#' Problems of a recipe
#'
#' The schema, then the rules between fields that a schema cannot say: data
#' set ids and names are unique (names ignoring case and surrounding
#' blanks), and `output$initial_dataset` is one of the ids. Whether the choices
#' make sense for the data (a column that exists, a layer that covers all
#' cells) needs the staging manifests and is `eng_issues` (E-15).
#' @return A character vector, one problem each; empty when there are none.
#' @noRd
eng_recipe_check <- function(recipe) {
  schema <- eng_recipe_schema()
  out <- sub(
    "^\\(manifest\\)",
    "(recipe)",
    cnx_schema_errors(recipe, schema, schema)
  )
  if (length(out)) {
    return(out)
  }
  ids <- vapply(recipe[["datasets"]], function(d) d[["id"]], "")
  names <- tolower(trimws(vapply(
    recipe[["datasets"]],
    function(d) d[["name"]],
    ""
  )))
  if (anyDuplicated(ids)) {
    out <- c(
      out,
      sprintf(
        "datasets: the id %s is used twice",
        unique(ids[duplicated(ids)])[[1L]]
      )
    )
  }
  if (anyDuplicated(names)) {
    out <- c(
      out,
      sprintf(
        "datasets: the name '%s' is used twice (ignoring case and blanks)",
        unique(names[duplicated(names)])[[1L]]
      )
    )
  }
  first <- recipe[["output"]][["initial_dataset"]]
  if (!is.null(first) && !first %in% ids) {
    out <- c(
      out,
      sprintf(
        "output.initial_dataset: %s is not a data set of the recipe",
        first
      )
    )
  }
  out <- c(out, eng_recipe_spatial_problems(recipe[["datasets"]], recipe$output$remote_image_hosts))
  output <- recipe[["output"]]
  if (isTRUE(output[["login"]]) && identical(output[["kind"]], "datasets")) {
    out <- c(
      out,
      "output.login: a login needs an app; data sets alone have none"
    )
  }
  out
}

# What a schema cannot say about the spatial choices, and the recipe alone
# decides (`BI-P14`, `BI-P15`): a section named twice in `spatial.sections`, and
# a picture the source has (no `file`) that is given a `range` or a `region`:
# only its alignment can be changed. What needs the data (a section that is not
# in the file, a column that is not there) is `eng_issues()`.
eng_recipe_spatial_problems <- function(datasets, hosts = NULL) {
  out <- character()
  for (d in datasets) {
    sp <- d[["spatial"]]
    sections <- unlist(sp[["sections"]])
    if (anyDuplicated(sections)) {
      out <- c(
        out,
        sprintf(
          "datasets.%s.spatial.sections: the section '%s' is named twice",
          d[["id"]],
          sections[duplicated(sections)][[1L]]
        )
      )
    }
    for (img in sp[["images"]]) {
      if (!is.null(img$url)) {
        if (!is.null(img$file) || isTRUE(img$link)) {
          out <- c(out, "spatial.images: url cannot be combined with file or link")
        }
        if (grepl("^https?://[^/]*@", img$url, ignore.case = TRUE)) {
          out <- c(out, "spatial.images [image_url]: credentials in an image URL are not allowed")
        } else if (!img_host_allowed(img$url, unlist(hosts))) {
          out <- c(out, "spatial.images [image_host]: invalid URL or host outside remote_image_hosts")
        }
      }
      if (!is.null(img$registration) && !is.null(img$range)) {
        out <- c(out, "spatial.images: choose either registration or range")
      }
      if (is.null(img$file) && is.null(img$url) &&
          any(c("registration", "channels", "link") %in% names(img))) {
        out <- c(out, "spatial.images: source pictures take only alignment")
      }
      if (
        is.null(img[["file"]]) && is.null(img$url) &&
          (!is.null(img[["range"]]) || !is.null(img[["region"]]))
      ) {
        out <- c(
          out,
          sprintf(
            "datasets.%s.spatial.images: the picture '%s' of section '%s' is one the source has; only its alignment can be changed, not its range or region",
            d[["id"]],
            img[["label"]],
            img[["section"]]
          )
        )
      }
    }
  }
  out
}

eng_recipe_stop_on_problems <- function(recipe) {
  problems <- eng_recipe_check(recipe)
  if (length(problems)) {
    eng_abort(
      paste(
        c(
          "the recipe is not valid:",
          paste0("  - ", utils::head(problems, 10L))
        ),
        collapse = "\n"
      ),
      class = "eng_bad_recipe",
      problems = problems
    )
  }
  invisible(recipe)
}

# -- canonical form ----------------------------------------------------------

#' The canonical form of a recipe
#'
#' Keys in the order of the schema (map keys sorted), arrays as unnamed lists,
#' empty optional objects dropped. It does not complain about what does not fit
#' the schema; `eng_recipe_check()` does.
#' @noRd
eng_recipe_canon <- function(recipe) {
  schema <- eng_recipe_schema()
  eng_canon(recipe, schema, schema)
}

eng_canon_ref <- function(schema, root) {
  while (!is.null(schema[["$ref"]])) {
    schema <- root[["$defs"]][[sub("^#/\\$defs/", "", schema[["$ref"]])]]
  }
  schema
}

eng_canon <- function(x, schema, root) {
  schema <- eng_canon_ref(schema, root)
  if (!is.null(schema[["oneOf"]])) {
    for (branch in schema[["oneOf"]]) {
      y <- eng_canon(x, branch, root)
      if (!length(cnx_schema_errors(y, branch, root))) {
        return(y)
      }
    }
    return(x)
  }
  want <- unlist(schema[["type"]])
  if (identical(want, "array")) {
    if (is.null(x)) {
      return(list())
    }
    items <- schema[["items"]]
    return(lapply(unname(as.list(x)), eng_canon, items, root))
  }
  if (!is.list(x) || !"object" %in% want) {
    return(x)
  }
  props <- schema[["properties"]]
  if (!is.null(props)) {
    keys <- as.character(names(x))
    known <- names(props)[names(props) %in% keys]
    extra <- sort(setdiff(keys, names(props)), method = "radix")
    out <- list()
    for (k in c(known, extra)) {
      v <- x[[k]]
      child <- if (k %in% known) {
        eng_canon(v, props[[k]], root)
      } else {
        v
      }
      empty <- is.list(child) &&
        !length(child) &&
        !is.null(names(child)) &&
        !k %in% unlist(schema[["required"]])
      if (!empty) {
        out[k] <- list(child)
      }
    }
    return(eng_named(out))
  }
  extra_schema <- schema[["additionalProperties"]]
  keys <- sort(as.character(names(x)), method = "radix")
  out <- list()
  for (k in keys) {
    child <- if (is.list(extra_schema)) {
      eng_canon(x[[k]], extra_schema, root)
    } else {
      x[[k]]
    }
    if (!(is.list(child) && !length(child) && !is.null(names(child)))) {
      out[k] <- list(child)
    }
  }
  eng_named(out)
}

# An empty list that prints as `{}`.
eng_named <- function(x) {
  if (!length(x)) {
    return(structure(list(), names = character()))
  }
  x
}

# -- reading and writing -------------------------------------------------------

#' The recipe as JSON text
#' @noRd
eng_recipe_json <- function(recipe) {
  recipe <- eng_recipe_canon(recipe)
  eng_recipe_stop_on_problems(recipe)
  paste0(cnx_to_json(recipe), "\n")
}

#' Write a recipe
#'
#' UTF-8, LF, keys in a fixed order: the same recipe is the same bytes. The
#' file appears whole or not at all.
#' @noRd
eng_recipe_write <- function(recipe, file) {
  json <- eng_recipe_json(recipe)
  tmp <- paste0(file, ".tmp-", Sys.getpid())
  on.exit(unlink(tmp), add = TRUE)
  writeBin(charToRaw(enc2utf8(json)), tmp)
  if (!file.rename(tmp, file)) {
    if (file.exists(file)) {
      unlink(file)
    }
    if (!file.rename(tmp, file)) {
      eng_abort(
        sprintf("cannot write the recipe to %s", file),
        class = "eng_write_failed"
      )
    }
  }
  invisible(file)
}

#' Read a recipe
#'
#' A recipe of another version is refused; there is no migration (spec 6.5).
#' @param file A path, or JSON text.
#' @noRd
eng_recipe_read <- function(file) {
  recipe <- tryCatch(
    jsonlite::fromJSON(file, simplifyVector = FALSE),
    error = function(e) {
      eng_abort(
        sprintf("cannot read the recipe: %s", conditionMessage(e)),
        class = "eng_bad_recipe"
      )
    }
  )
  version <- recipe[["recipe"]]
  if (!is.list(recipe) || !identical(as.integer(version), ENG_RECIPE_VERSION)) {
    eng_abort(
      sprintf(
        "this is a recipe of version %s; this build reads version %d only",
        if (is.null(version)) "(none)" else format(version),
        ENG_RECIPE_VERSION
      ),
      class = "eng_recipe_version"
    )
  }
  recipe <- eng_recipe_canon(recipe)
  eng_recipe_stop_on_problems(recipe)
  recipe
}

# -- editing -------------------------------------------------------------------

#' Set one value of a recipe
#'
#' A pure function: the recipe it is given is not changed, the new one is
#' returned, canonical and checked. `path` is a character vector of keys; a
#' data set is addressed by its id (`c("datasets", "d01", "meta",
#' "main_group")`) and a map by its key (`c(..., "colors", "sample", "B")`).
#' An array is replaced whole. `value = NULL` removes the key (the default
#' applies again), or the data set. A data set that does not exist yet is
#' appended.
#' @noRd
eng_recipe_edit <- function(recipe, path, value) {
  if (
    !is.character(path) || !length(path) || anyNA(path) || !all(nzchar(path))
  ) {
    eng_abort(
      "the path of an edit is a character vector of keys",
      class = "eng_bad_edit"
    )
  }
  out <- if (identical(path[[1L]], "datasets")) {
    eng_edit_datasets(recipe, path, value)
  } else {
    eng_edit_in(recipe, path, value)
  }
  # Clearing the last optional output field must keep its required container.
  if (length(path) > 1L && path[[1L]] == "output" && is.null(out$output)) {
    out$output <- list()
  }
  out <- eng_recipe_canon(out)
  eng_recipe_stop_on_problems(out)
  out
}

eng_edit_in <- function(x, path, value) {
  key <- path[[1L]]
  if (length(path) == 1L) {
    if (is.null(value)) {
      x[[key]] <- NULL
    } else {
      x[key] <- list(value)
    }
    return(x)
  }
  inner <- x[[key]]
  if (!is.list(inner)) {
    inner <- list()
  }
  inner <- eng_edit_in(inner, path[-1L], value)
  if (!length(inner)) {
    x[[key]] <- NULL
  } else {
    x[[key]] <- inner
  }
  x
}

eng_edit_datasets <- function(recipe, path, value) {
  if (length(path) < 2L) {
    eng_abort(
      "name the data set to edit by its id",
      class = "eng_bad_edit"
    )
  }
  sets <- recipe[["datasets"]]
  ids <- vapply(sets, function(d) d[["id"]], "")
  at <- match(path[[2L]], ids)
  if (length(path) == 2L) {
    if (is.null(value)) {
      if (!is.na(at)) {
        sets <- sets[-at]
        # no dangling initial data set
        if (identical(recipe[["output"]][["initial_dataset"]], path[[2L]])) {
          recipe[["output"]][["initial_dataset"]] <- NULL
        }
      }
    } else if (is.na(at)) {
      sets <- c(sets, list(value))
    } else {
      sets[[at]] <- value
    }
  } else {
    if (is.na(at)) {
      eng_abort(
        sprintf("the recipe has no data set %s", path[[2L]]),
        class = "eng_bad_edit"
      )
    }
    # Builder addresses an existing picture by its zero-based array index.
    if (length(path) == 6L && identical(path[3:4], c("spatial", "images")) &&
        path[[6L]] == "align") {
      images <- sets[[at]]$spatial$images
      index <- suppressWarnings(as.numeric(path[[5L]]))
      if (!grepl("^(0|[1-9][0-9]*)$", path[[5L]]) || !is.finite(index) ||
          index >= length(images)) {
        eng_abort("no such section picture", class = "eng_bad_edit")
      }
      images[[index + 1L]]$align <- value
      sets[[at]]$spatial$images <- images
    } else {
      sets[[at]] <- eng_edit_in(sets[[at]], path[-(1:2)], value)
    }
  }
  recipe[["datasets"]] <- sets
  recipe
}
