# Tree resources (spec 4.3): a directory of files that belongs to the data set
# as one resource. A `tiled` picture keeps the files it was made from this way
# when there is more than one (a folder of per-channel TIFF files, a
# multi-file OME-TIFF, an OME-Zarr store).
#
# The manifest lists the directory as `{path, dtype: "tree", bytes, hash}`.
# `bytes` is the size of all the files together and `hash` the MD5 of the index
# file `<path>.index.json.gz` that sits next to the directory. The index lists
# every file as `{path, bytes, hash}` with the path relative to the directory,
# sorted by the bytes of the path. The names of the files are the names they had
# (a folder of channels, a Zarr store), so they are not held to the rule of
# spec 4.1 (6); they must still stay inside the directory.

cnx_tree_index_path <- function(path) paste0(path, ".index.json.gz")

# A path inside a tree: relative, no `..`, no empty or `.` segment, no
# backslash, no drive letter.
cnx_tree_member_ok <- function(path) {
  is.character(path) &&
    length(path) == 1L &&
    !is.na(path) &&
    nzchar(path) &&
    !grepl("\\\\|^/|^[A-Za-z]:|[[:cntrl:]]", path) &&
    !any(strsplit(path, "/", fixed = TRUE)[[1L]] %in% c("", ".", ".."))
}

# The files under `dir`, relative to it, sorted by the bytes of the path.
cnx_tree_files <- function(dir) {
  files <- list.files(
    dir,
    recursive = TRUE,
    all.files = TRUE,
    include.dirs = FALSE
  )
  sort(files, method = "radix")
}

#' Describe a directory that is already in place as a tree resource: write its
#' index and return the resource.
#'
#' @param root The data set's directory (or the temporary one being written).
#' @param path The directory's path in the data set.
#' @param members `NULL` to measure every file of the directory, or a data
#'   frame with `path`, `bytes` and `hash` (the files were measured while they
#'   were copied).
#' @noRd
cnx_describe_tree <- function(root, path, members = NULL) {
  cnx_check_path(path)
  dir <- cnx_full_path(root, path)
  if (!dir.exists(dir)) {
    cnx_abort(
      sprintf("%s is not a directory", dir),
      class = "cnx_missing_file"
    )
  }
  if (is.null(members)) {
    files <- cnx_tree_files(dir)
    members <- data.frame(
      path = files,
      bytes = file.size(file.path(dir, files)),
      hash = if (length(files)) {
        paste0("md5:", unname(tools::md5sum(file.path(dir, files))))
      } else {
        character()
      },
      stringsAsFactors = FALSE
    )
  } else {
    members <- members[order(members$path, method = "radix"), , drop = FALSE]
  }
  if (!nrow(members)) {
    cnx_abort(sprintf("%s holds no file", path), class = "cnx_bad_resource")
  }
  bad <- members$path[!vapply(members$path, cnx_tree_member_ok, NA)]
  if (length(bad)) {
    cnx_abort(
      sprintf(
        "%s: %s cannot be a path inside a tree",
        path,
        deparse(bad[[1L]])
      ),
      class = "cnx_bad_path"
    )
  }
  if (anyDuplicated(members$path)) {
    cnx_abort(
      sprintf("%s lists a file twice", path),
      class = "cnx_bad_resource"
    )
  }
  entries <- unname(lapply(seq_len(nrow(members)), function(i) {
    list(
      path = members$path[[i]],
      bytes = as.numeric(members$bytes[[i]]),
      hash = members$hash[[i]]
    )
  }))
  index <- cnx_write_json(root, cnx_tree_index_path(path), entries, "gzip")
  cnx_resource(
    path,
    "tree",
    bytes = sum(as.numeric(members$bytes)),
    hash = index$hash,
    codec = "none"
  )
}

#' The index of a tree resource as a data frame (`path`, `bytes`, `hash`), or a
#' string saying why it cannot be used.
#' @noRd
cnx_read_tree_index <- function(dir, res) {
  file <- file.path(dir, cnx_tree_index_path(res[["path"]]))
  if (!file.exists(file)) {
    return(NULL)
  }
  entries <- tryCatch(
    cnx_read_json(file, "gzip"),
    error = function(e) conditionMessage(e)
  )
  if (is.character(entries)) {
    return(sprintf("cannot be read: %s", entries))
  }
  if (!is.list(entries) || !length(entries) || !is.null(names(entries))) {
    return("is not a list of files")
  }
  ok <- vapply(
    entries,
    function(e) {
      is.list(e) &&
        identical(sort(names(e)), c("bytes", "hash", "path")) &&
        cnx_tree_member_ok(e[["path"]]) &&
        is.numeric(e[["bytes"]]) &&
        length(e[["bytes"]]) == 1L &&
        is.finite(e[["bytes"]]) &&
        e[["bytes"]] >= 0 &&
        is.character(e[["hash"]]) &&
        length(e[["hash"]]) == 1L &&
        grepl("^md5:[0-9a-f]{32}$", e[["hash"]])
    },
    NA
  )
  if (!all(ok)) {
    return(sprintf(
      "has a bad entry (number %d): each file needs a relative `path`, `bytes` and an md5 `hash`",
      which(!ok)[[1L]]
    ))
  }
  out <- data.frame(
    path = vapply(entries, function(e) e[["path"]], ""),
    bytes = vapply(entries, function(e) as.numeric(e[["bytes"]]), 0),
    hash = vapply(entries, function(e) e[["hash"]], ""),
    stringsAsFactors = FALSE
  )
  if (anyDuplicated(out$path)) {
    return("lists a file twice")
  }
  if (!identical(order(out$path, method = "radix"), seq_len(nrow(out)))) {
    return("is not sorted by path")
  }
  out
}

#' Replace the tree resources of a list of resources by the files they stand
#' for: the index file and every file it lists. A tree whose index is missing or
#' wrong stands for the files that are there, so that those are not reported as
#' strangers as well.
#'
#' @return `list(resources, problems)`; `problems` is a data frame (`resource`,
#'   `check`, `message`) of what is wrong with the trees themselves.
#' @noRd
cnx_expand_trees <- function(dir, resources) {
  out <- list()
  problems <- list()
  add_problem <- function(resource, check, message) {
    problems[[length(problems) + 1L]] <<- data.frame(
      resource = resource,
      check = check,
      message = message,
      stringsAsFactors = FALSE
    )
  }
  for (r in resources) {
    if (!identical(r[["dtype"]], "tree")) {
      out[[length(out) + 1L]] <- r
      next
    }
    path <- r[["path"]]
    index_path <- cnx_tree_index_path(path)
    index_file <- file.path(dir, index_path)
    tree_dir <- file.path(dir, path)
    present <- if (dir.exists(tree_dir)) {
      cnx_tree_files(tree_dir)
    } else {
      character()
    }
    if (!dir.exists(tree_dir)) {
      add_problem(path, "missing", sprintf("missing: %s", path))
    }
    index <- cnx_read_tree_index(dir, r)
    if (is.null(index)) {
      add_problem(index_path, "missing", sprintf("missing: %s", index_path))
    } else {
      out[[length(out) + 1L]] <- list(
        path = index_path,
        bytes = file.size(index_file),
        hash = r[["hash"]]
      )
    }
    if (is.character(index)) {
      add_problem(index_path, "tree", sprintf("%s %s", index_path, index))
      index <- NULL
    }
    if (is.null(index)) {
      # the files that are there stand for the tree
      for (f in present) {
        out[[length(out) + 1L]] <- list(
          path = paste0(path, "/", f),
          bytes = file.size(file.path(tree_dir, f)),
          hash = NA_character_
        )
      }
      next
    }
    if (sum(index$bytes) != r[["bytes"]]) {
      add_problem(
        path,
        "size",
        sprintf(
          "size differs: the files of %s add up to %s bytes, manifest says %s",
          path,
          format(sum(index$bytes), scientific = FALSE),
          format(r[["bytes"]], scientific = FALSE)
        )
      )
    }
    for (i in seq_len(nrow(index))) {
      out[[length(out) + 1L]] <- list(
        path = paste0(path, "/", index$path[[i]]),
        bytes = index$bytes[[i]],
        hash = index$hash[[i]]
      )
    }
  }
  list(
    resources = out,
    problems = if (length(problems)) {
      do.call(rbind, problems)
    } else {
      data.frame(
        resource = character(),
        check = character(),
        message = character(),
        stringsAsFactors = FALSE
      )
    }
  )
}
