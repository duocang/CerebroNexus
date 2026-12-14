# The CNX writer: a temporary directory next to the target, resources written
# the moment they are added, and one atomic rename at the end (spec 5.1).
#
# The writer is an environment of closures. `cnxWriter()` makes it and each
# cnx_w_*() function in the other cnx_writer_*.R files makes one method, so a
# file stays short and a method has one owner.

#' Write a CNX data set
#'
#' `cnxWriter()` opens a writer for a new data set at `path`. Resources are
#' written into a temporary directory beside it as they are added; `finalize()`
#' writes the manifest, checks it, and renames the directory into place in one
#' step. Until then `path` does not exist (or keeps its old content when
#' `overwrite = TRUE`). Any error discards the temporary directory.
#'
#' @param path Where the data set goes, normally ending in `.cnx`.
#' @param cell_names Cell names, one per cell, in row order. Unique and not
#'   empty.
#' @param overwrite Replace an existing data set at `path`.
#' @param fragment Write a fragment (resources plus `fragment.json`) instead of
#'   a data set. Fragments are what the build steps produce.
#' @return A writer: an environment with the methods `dataset()`, `note()`,
#'   `add_meta()`, `set_groups()`, `set_sample_column()`, `add_projection()`, `write_expression()`, `add_group_stats()` (fragments only), `add_section()`,
#'   `set_spatial()`, `add_trajectory()`, `add_table()`,
#'   `add_gene_lists()`, `add_immune()`, `add_hla()`, `add_trekker()`, `set_defaults()`,
#'   `finalize()` and `abort()`, and the `add_*()` methods of the content
#'   types.
#' @export
cnxWriter <- function(path, cell_names, overwrite = FALSE, fragment = FALSE) {
  if (
    !is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path)
  ) {
    cnx_abort("`path` must be one non-empty string", class = "cnx_bad_path")
  }
  path <- normalizePath(path, winslash = "/", mustWork = FALSE)
  parent <- dirname(path)
  if (!dir.exists(parent)) {
    cnx_abort(
      sprintf("the directory %s does not exist", parent),
      class = "cnx_bad_path"
    )
  }
  if (file.exists(path) && !isTRUE(overwrite)) {
    cnx_abort(
      sprintf("%s already exists; use overwrite = TRUE to replace it", path),
      class = "cnx_exists"
    )
  }
  cell_names <- cnx_check_cell_names(cell_names)

  st <- cnx_new_state(path, length(cell_names), overwrite, fragment)
  tmp <- st$tmp
  st$cell_names <- cell_names
  w <- new.env(parent = emptyenv())
  class(w) <- "cnx_writer"
  w$dataset <- cnx_w_dataset(st)
  w$note <- cnx_w_note(st)
  w$add_meta <- cnx_w_add_meta(st)
  w$set_groups <- cnx_w_set_groups(st)
  w$set_sample_column <- cnx_w_set_sample_column(st)
  w$add_projection <- cnx_w_add_projection(st)
  w$write_expression <- cnx_w_write_expression(st)
  w$add_group_stats <- cnx_w_add_group_stats(st)
  w$add_section <- cnx_w_add_section(st)
  w$set_spatial <- cnx_w_set_spatial(st)
  w$add_trajectory <- cnx_w_add_trajectory(st)
  w$add_table <- cnx_w_add_table(st)
  w$add_immune <- cnx_w_add_immune(st)
  w$add_hla <- cnx_w_add_hla(st)
  w$add_trekker <- cnx_w_add_trekker(st)
  w$set_defaults <- cnx_w_set_defaults(st)
  w$add_gene_lists <- cnx_w_add_gene_lists(st)
  w$finalize <- cnx_w_finalize(st)
  w$abort <- cnx_w_abort(st)
  w$n_cells <- st$n_cells

  ok <- FALSE
  on.exit(if (!ok) cnx_discard(st), add = TRUE)
  st$parts$cells <- list(
    names = cnx_write_text(tmp, "cells/names.txt.gz", cell_names)
  )
  ok <- TRUE
  w
}

# The state of a writer (or of an assembly): where it writes, what it holds so
# far. Makes the temporary directory.
cnx_new_state <- function(path, n_cells, overwrite = FALSE, fragment = FALSE) {
  st <- new.env(parent = emptyenv())
  st$path <- path
  st$tmp <- cnx_temp_dir(path)
  st$fragment <- isTRUE(fragment)
  st$overwrite <- isTRUE(overwrite)
  st$n_cells <- n_cells
  st$cell_names <- NULL
  st$open <- TRUE
  # manifest pieces, in the order the manifest lists them (cnx_manifest_keys())
  st$dataset <- list()
  st$parts <- list()
  st$notes <- list()
  st$names <- list() # names used so far, per kind, to refuse duplicates
  st$group_codes <- list() # per grouping column: meta id, codes, level count
  dir.create(st$tmp)
  st
}

# What a fragment may not hold: the things only the assembly decides.
cnx_not_in_fragment <- function(st, what) {
  if (isTRUE(st$fragment)) {
    cnx_abort(
      sprintf(
        "%s belongs to the assembly (cnxAssemble()), not to a fragment",
        what
      ),
      class = "cnx_bad_fragment"
    )
  }
}

#' @export
print.cnx_writer <- function(x, ...) {
  cat("<cnx_writer>", x$n_cells, "cells\n")
  invisible(x)
}

cnx_check_cell_names <- function(x) {
  if (!is.character(x)) {
    x <- as.character(x)
  }
  if (!length(x)) {
    cnx_abort("a data set needs at least one cell", class = "cnx_bad_cells")
  }
  if (anyNA(x) || any(!nzchar(x))) {
    cnx_abort("cell names cannot be NA or empty", class = "cnx_bad_cells")
  }
  if (anyDuplicated(x)) {
    cnx_abort(
      sprintf(
        "cell names must be unique; %s is repeated",
        deparse(x[anyDuplicated(x)])
      ),
      class = "cnx_bad_cells"
    )
  }
  if (any(grepl("[\r\n]", x))) {
    cnx_abort("cell names cannot contain line breaks", class = "cnx_bad_cells")
  }
  x
}

# A hidden directory next to the target. Same volume, so the final rename is
# one step.
cnx_temp_dir <- function(path) {
  file.path(
    dirname(path),
    sprintf(
      ".%s.tmp-%d-%s",
      basename(path),
      Sys.getpid(),
      paste(sample(c(letters, 0:9), 8, replace = TRUE), collapse = "")
    )
  )
}

cnx_discard <- function(st) {
  if (isTRUE(st$open)) {
    st$open <- FALSE
    unlink(st$tmp, recursive = TRUE, force = TRUE)
  }
  invisible(NULL)
}

# Run one method. A failure discards the temporary directory and says which
# call and which name failed.
cnx_guard <- function(st, call, expr) {
  if (!isTRUE(st$open)) {
    cnx_abort(
      sprintf("`%s` was called on a writer that is finished", call),
      class = "cnx_writer_closed"
    )
  }
  tryCatch(
    expr,
    error = function(e) {
      cnx_discard(st)
      if (inherits(e, "cnx_error")) {
        e$message <- sprintf("%s: %s", call, conditionMessage(e))
        stop(e)
      }
      cnx_abort(
        sprintf("%s: %s", call, conditionMessage(e)),
        class = "cnx_writer_failed",
        parent = e
      )
    }
  )
}

# Refuse a second use of a name of the same kind.
cnx_claim_name <- function(st, kind, name) {
  if (
    !is.character(name) || length(name) != 1L || is.na(name) || !nzchar(name)
  ) {
    cnx_abort(
      sprintf("a %s needs a name: one non-empty string", kind),
      class = "cnx_bad_name"
    )
  }
  if (name %in% st$names[[kind]]) {
    cnx_abort(
      sprintf("there is already a %s named %s", kind, deparse(name)),
      class = "cnx_duplicate_name"
    )
  }
  st$names[[kind]] <- c(st$names[[kind]], name)
  invisible(name)
}

# The next id number for a kind of thing (three digits, see cnx_id()).
cnx_next_id <- function(st, kind) {
  n <- length(st$names[[kind]])
  cnx_id(n - 1)
}

cnx_w_dataset <- function(st) {
  function(
    name,
    organism = NULL,
    description = NULL,
    date_of_analysis = NULL,
    observation_unit = "cell",
    source = NULL
  ) {
    cnx_guard(st, "dataset()", {
      cnx_not_in_fragment(st, "the data set's description")
      scalar <- function(x, what) {
        if (is.null(x)) {
          return(NULL)
        }
        if (!is.character(x) || length(x) != 1L || is.na(x)) {
          cnx_abort(
            sprintf("%s must be one string", what),
            class = "cnx_bad_dataset"
          )
        }
        x
      }
      st$dataset <- list(
        name = scalar(name, "name"),
        organism = scalar(organism, "organism"),
        description = scalar(description, "description"),
        date_of_analysis = scalar(date_of_analysis, "date_of_analysis"),
        observation_unit = scalar(observation_unit, "observation_unit"),
        source = scalar(source, "source")
      )
      if (is.null(st$dataset$name)) {
        cnx_abort("a data set needs a name", class = "cnx_bad_dataset")
      }
      invisible(NULL)
    })
  }
}

# Facts about the build that do not belong in the manifest (and so not in the
# fingerprint): they go to build.json.
cnx_w_note <- function(st) {
  function(key, value) {
    cnx_guard(st, "note()", {
      if (
        !is.character(key) || length(key) != 1L || is.na(key) || !nzchar(key)
      ) {
        cnx_abort("a note needs a key", class = "cnx_bad_name")
      }
      st$notes[[key]] <- value
      invisible(NULL)
    })
  }
}

cnx_w_abort <- function(st) {
  function() cnx_discard(st)
}

cnx_w_finalize <- function(st) {
  function() {
    cnx_guard(st, "finalize()", cnx_finalize(st))
  }
}

# Top-level manifest keys in their fixed order (spec 4.5, 4.14).
cnx_manifest_keys <- function() {
  c(
    "format",
    "version",
    "dataset",
    "n_cells",
    "cells",
    "meta",
    "groups",
    "sample_column",
    "projections",
    "expression",
    "gene_lists",
    "spatial",
    "trajectories",
    "immune",
    "hla",
    "trekker",
    "tables",
    "defaults",
    "pages"
  )
}

# Keys that are lists of objects: an empty one is `[]`, not `null`.
cnx_manifest_array_keys <- function() {
  c("meta", "projections", "expression", "trajectories", "tables")
}

cnx_build_manifest <- function(st) {
  parts <- st$parts
  m <- list()
  m$format <- CNX_FORMAT
  m$version <- CNX_VERSION
  m$dataset <- st$dataset
  m$n_cells <- st$n_cells
  for (key in setdiff(cnx_manifest_keys(), names(m))) {
    if (key == "pages") {
      next
    }
    val <- parts[[key]]
    if (key == "groups") {
      val <- cnx_groups_entry(val)
    }
    if (key == "spatial") {
      val <- cnx_spatial_entry(val, parts$expression, isTRUE(st$fragment))
    }
    if (is.null(val) && key %in% cnx_manifest_array_keys()) {
      val <- list()
    }
    # NULL stays as an explicit null for the keys the spec says may be null
    m[key] <- list(val)
  }
  m$pages <- I(cnx_compute_pages(m))
  m
}

# Which pages a data set can show, computed from what it holds, once, here
# (spec 4.10). The Viewer and the Builder only read this list. Pages that are
# always there (info, groups, gene ids, colours, about) are not listed.
cnx_compute_pages <- function(m) {
  has <- function(x) !is.null(x) && length(x) > 0
  kinds <- vapply(m$tables, function(t) t$kind %||% "", "")
  pages <- character()
  add <- function(cond, id) if (isTRUE(cond)) pages <<- c(pages, id)
  add(has(m$projections), "projection")
  add(has(m$expression), "expression")
  add(has(m$projections) || has(m$spatial$sections), "linked_views")
  add(has(m$spatial$sections), "spatial")
  supported <- vapply(
    m$trajectories,
    function(t) t$method %in% CNX_TRAJECTORY_METHODS,
    NA
  )
  add(any(supported), "trajectory")
  add(has(m$immune), "immune")
  add(has(m$hla), "hla")
  add(has(m$trekker), "trekker")
  add("marker_genes" %in% kinds, "markers")
  add("most_expressed_genes" %in% kinds, "most_expressed")
  add("enriched_pathways" %in% kinds, "pathways")
  add(any(c("extra_table", "extra_plot") %in% kinds), "extra")
  pages
}

# Every resource description in a manifest: any object that has path, bytes and
# hash (`chunk_path` templates and the like are not resources).
cnx_collect_resources <- function(x) {
  out <- list()
  walk <- function(v) {
    if (!is.list(v)) {
      return(invisible(NULL))
    }
    nm <- names(v)
    if (!is.null(nm) && all(c("path", "bytes", "hash") %in% nm)) {
      out[[length(out) + 1L]] <<- v
      return(invisible(NULL))
    }
    for (el in v) {
      walk(el)
    }
  }
  walk(x)
  out
}

# The expression chunks. The manifest does not list them one by one; each
# feature space has a text resource with one line per chunk, "<bytes> <md5>".
# Returns them as resources, plus the problems found reading the lists.
cnx_chunk_resources <- function(dir, manifest) {
  resources <- list()
  problems <- character()
  for (e in manifest$expression) {
    list_res <- e[["chunks"]]
    if (is.null(list_res)) {
      next
    }
    f <- file.path(dir, list_res$path)
    if (!file.exists(f)) {
      next # reported as a missing resource by the caller
    }
    lines <- cnx_read_text(f, list_res$codec)
    if (length(lines) != e$n_chunks) {
      problems <- c(
        problems,
        stats::setNames(
          sprintf(
            "feature space %s lists %d chunks, the manifest says %d",
            e$id,
            length(lines),
            e$n_chunks
          ),
          list_res$path
        )
      )
      next
    }
    ok <- grepl("^[0-9]+ [0-9a-f]{32}$", lines)
    if (!all(ok)) {
      problems <- c(
        problems,
        stats::setNames(
          sprintf("feature space %s: malformed chunk list", e$id),
          list_res$path
        )
      )
      next
    }
    k <- seq_along(lines) - 1
    sizes <- as.numeric(sub(" .*$", "", lines))
    hashes <- paste0("md5:", sub("^[0-9]+ ", "", lines))
    paths <- cnx_chunk_path(e$id, k)
    resources <- c(
      resources,
      lapply(seq_along(lines), function(i) {
        list(path = paths[i], bytes = sizes[i], hash = hashes[i])
      })
    )
  }
  list(resources = resources, problems = problems)
}

# Manifest-level check of a directory (spec 4.13): every listed file is there
# with the size the manifest gives, and there is no other file. Returns a
# character vector of problems; empty means fine. The table with the resource
# of each problem is cnx_file_problems() in cnx_validate.R.
cnx_check_files <- function(
  dir,
  manifest,
  extra_ok = c("manifest.json", "build.json", "fragment.json")
) {
  cnx_file_problems(dir, manifest, extra_ok)$message
}

cnx_write_build_json <- function(st) {
  info <- c(
    list(
      tool = "CerebroNexus",
      tool_version = as.character(utils::packageVersion("CerebroNexus")),
      r_version = paste(R.version$major, R.version$minor, sep = "."),
      qs2_version = as.character(utils::packageVersion("qs2")),
      platform = R.version$platform,
      created = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
      fragment = st$fragment
    ),
    st$notes
  )
  file <- file.path(st$tmp, "build.json")
  writeBin(charToRaw(paste0(cnx_to_json(info), "\n")), file)
}

# Put the finished directory in place with one rename. With overwrite the old
# data set is moved aside first and removed after, and put back if the rename
# fails.
cnx_publish_dir <- function(tmp, path, overwrite) {
  old <- NULL
  if (file.exists(path)) {
    if (!overwrite) {
      cnx_abort(
        sprintf("%s appeared while writing", path),
        class = "cnx_exists"
      )
    }
    old <- paste0(path, ".replaced-", Sys.getpid())
    if (!file.rename(path, old)) {
      cnx_abort(sprintf("cannot move %s aside", path), class = "cnx_publish")
    }
  }
  if (!file.rename(tmp, path)) {
    if (!is.null(old)) {
      file.rename(old, path)
    }
    cnx_abort(
      sprintf("cannot rename the new data set to %s", path),
      class = "cnx_publish"
    )
  }
  if (!is.null(old)) {
    unlink(old, recursive = TRUE, force = TRUE)
  }
  invisible(path)
}

cnx_finalize <- function(st) {
  if (st$fragment) {
    frag <- cnx_build_manifest(st)
    frag$pages <- NULL
    frag$format <- "cnx-fragment"
    cnx_write_json(st$tmp, "fragment.json", frag)
    cnx_write_build_json(st)
    problems <- cnx_check_files(st$tmp, frag)
    if (length(problems)) {
      cnx_abort(
        paste(
          "the fragment is not consistent:",
          paste(problems, collapse = "; ")
        ),
        class = "cnx_invalid"
      )
    }
    cnx_publish_dir(st$tmp, st$path, st$overwrite)
    st$open <- FALSE
    return(invisible(NULL))
  }
  # `dataset()` is optional: whatever it was not given is explicit null
  ds <- st$dataset
  st$dataset <- list(
    name = ds$name %||% sub("\\.cnx$", "", basename(st$path)),
    organism = ds$organism,
    description = ds$description,
    date_of_analysis = ds$date_of_analysis,
    observation_unit = ds$observation_unit %||% "cell",
    source = ds$source
  )
  cnx_check_image_regions(st)
  manifest <- cnx_build_manifest(st)
  json <- paste0(cnx_to_json(manifest), "\n")
  # the writer and the schema must agree on every manifest it makes
  schema_problems <- cnx_schema_check(json)
  if (!length(schema_problems)) {
    again <- jsonlite::fromJSON(json, simplifyVector = FALSE)
    schema_problems <- c(cnx_tiled_problems(again), cnx_preset_problems(again))
  }
  if (length(schema_problems)) {
    cnx_abort(
      paste(
        "the manifest does not match its schema:",
        paste(utils::head(schema_problems, 10L), collapse = "; ")
      ),
      class = "cnx_invalid"
    )
  }
  mfile <- file.path(st$tmp, "manifest.json")
  writeBin(charToRaw(enc2utf8(json)), mfile)
  fingerprint <- paste0(CNX_FINGERPRINT_PREFIX, unname(tools::md5sum(mfile)))
  cnx_write_build_json(st)
  problems <- cnx_check_files(st$tmp, manifest)
  if (length(problems)) {
    cnx_abort(
      paste(
        "the data set is not consistent:",
        paste(problems, collapse = "; ")
      ),
      class = "cnx_invalid"
    )
  }
  cnx_publish_dir(st$tmp, st$path, st$overwrite)
  st$open <- FALSE
  fingerprint
}
