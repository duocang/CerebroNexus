# What a data set brings and what the user attaches to it (spec 6.6.7, 6.11;
# capability list `features/builder-input.md` 1.3, 2.7 to 2.11).
#
# The page needs three kinds of facts besides the recipe, and each is read from
# what is on disk, never kept by the page:
#
#   `content`   what the source brought (its trajectories, immune repertoire,
#               HLA typing, Trekker, tables), from the `ingest` result, with
#               what `ingest` left out and why;
#   `files`     the head of each table the recipe attaches (the sheets of a
#               workbook and their columns), so a column can be picked;
#   `attached`  what the `attach` step made of the attachments, from its result.
#
# Adding a file is the one thing the page cannot do alone: the recipe wants the
# file's identity, so the page asks (`attach` by the system dialog, or a typed
# path) and R puts the entry in the recipe through the same edit as any other
# change. Removing an entry, choosing a sheet or a column is an ordinary edit.

# The kinds of file that can be attached: the recipe path of the list they go
# in, and what the dialog offers.
BAPP_ATTACH_KINDS <- list(
  tables = list(
    path = c("attachments", "tables"),
    extensions = c("csv", "tsv", "txt", "xls", "xlsx", "xlsm")
  ),
  markers = list(
    path = c("analyses", "markers"),
    extensions = c("csv", "tsv", "xlsx")
  ),
  immune = list(path = c("attachments", "immune"), extensions = "rds"),
  hla = list(
    path = c("attachments", "hla"),
    extensions = c("rds", "csv", "tsv", "txt")
  )
)

BAPP_WORKBOOK_EXTENSIONS <- c("xls", "xlsx", "xlsm")

#' Give a workspace what it needs to attach files
#'
#' The system dialogs for the kinds of file, the actions, and the places the
#' facts read from disk are kept until what they were read from changes.
#' @noRd
bapp_attach_init <- function(ws) {
  for (kind in names(BAPP_ATTACH_KINDS)) {
    ws$pickers[[paste0("attach_", kind)]] <- bapp_picked_attachment
  }
  ws$actions$attach_paths <- bapp_action_attach_paths
  ws$content_cache <- list()
  ws$attached_cache <- list()
  ws$looks <- list()
  invisible(ws)
}

# -- what the source brought ---------------------------------------------------------

# The texts of a JSON array (`cnx_read_json()` gives lists).
bapp_texts <- function(x) {
  as.list(as.character(unlist(x)))
}

#' What an `ingest` result holds of the special content
#'
#' @param ingest The directory of the `ingest` result.
#' @return `list(trajectories, immune, hla, trekker, tables, gene_lists,
#'   levels, left_out)`; `immune`, `hla` and `trekker` are `NULL` when the source has
#'   none, `levels` is the levels of each category column that can group
#'   (at most 100 of them), and `left_out` is what `ingest` could not take,
#'   as it said so.
#' @noRd
bapp_content_facts <- function(ingest) {
  manifest <- cnx_read_json(file.path(ingest, "fragment", "fragment.json"))
  said <- tryCatch(
    cnx_read_json(file.path(ingest, "ingest.json"))$left_out,
    error = function(e) NULL
  )
  tables <- manifest$tables
  kinds <- vapply(tables, function(t) t$kind, "")
  hla <- manifest$hla
  levels <- list()
  for (column in manifest$meta) {
    if (identical(column$kind, "categorical")) {
      used <- eng_meta_levels_used(column)
      if (length(used) && length(used) <= 100L) {
        levels[[column$name]] <- bapp_texts(used)
      }
    }
  }
  list(
    trajectories = unname(lapply(manifest$trajectories, function(t) {
      list(
        method = t$method,
        name = t$name,
        supported = t$method %in% CNX_TRAJECTORY_METHODS
      )
    })),
    immune = if (!is.null(manifest$immune)) {
      list(
        samples = bapp_texts(manifest$immune$samples),
        receptors = bapp_texts(manifest$immune$receptors)
      )
    },
    hla = if (!is.null(hla) || "hla_typing" %in% kinds) {
      list(
        network = length(hla$chains) > 0L,
        typing = isTRUE(hla$typing) || "hla_typing" %in% kinds
      )
    },
    trekker = if (!is.null(manifest$trekker)) {
      list(nuclei = as.integer(manifest$trekker$n %||% 0L))
    },
    tables = unname(lapply(tables, function(t) {
      list(
        kind = t$kind,
        key = paste(unlist(t$key), collapse = " / ")
      )
    })),
    gene_lists = !is.null(manifest$gene_lists),
    levels = if (length(levels)) {
      levels
    } else {
      structure(list(), names = character())
    },
    left_out = bapp_texts(said)
  )
}

# The directory of a step of a data set, when it has been run: `list(key,
# dir)` or `NULL`.
bapp_ws_step_dir <- function(ws, id, step) {
  nodes <- ws$plan_nodes
  if (is.null(ws$jobs) || is.null(nodes) || !nrow(nodes)) {
    return(NULL)
  }
  key <- nodes$key[nodes$dataset %in% id & nodes$step == step]
  if (!length(key) || !eng_result_exists(ws$jobs$cache, key[[1L]])) {
    return(NULL)
  }
  list(key = key[[1L]], dir = eng_result_dir(ws$jobs$cache, key[[1L]]))
}

# One thing read from a step's result, kept while the result is the same.
bapp_ws_read_step <- function(ws, store, id, step, read) {
  hit <- bapp_ws_step_dir(ws, id, step)
  if (is.null(hit)) {
    ws[[store]][[id]] <- NULL
    return(NULL)
  }
  kept <- ws[[store]][[id]]
  if (is.null(kept) || !identical(kept$key, hit$key)) {
    kept <- list(
      key = hit$key,
      value = tryCatch(read(hit$dir), error = function(e) NULL)
    )
    ws[[store]][[id]] <- kept
  }
  kept$value
}

#' What each data set's source brought, by id (`NULL` where `ingest` is not done)
#' @noRd
bapp_ws_contents <- function(ws) {
  if (!is.null(ws$given_facts)) {
    return(lapply(ws$given_facts, function(f) f$content))
  }
  out <- list()
  for (d in ws$recipe$datasets) {
    out[[d$id]] <- bapp_ws_read_step(
      ws,
      "content_cache",
      d$id,
      "ingest",
      bapp_content_facts
    )
  }
  out
}

# -- what the attach step made -----------------------------------------------------------

#' What the `attach` step made of the attachments
#'
#' @param attach The directory of the `attach` result.
#' @noRd
bapp_attached_facts <- function(attach) {
  info <- tryCatch(
    cnx_read_json(file.path(attach, "analysis.json")),
    error = function(e) list()
  )
  manifest <- cnx_read_json(file.path(attach, "fragment", "fragment.json"))
  hla <- manifest$hla
  kinds <- vapply(manifest$tables, function(t) t$kind, "")
  list(
    tables = unname(lapply(names(info$tables), function(name) {
      one <- info$tables[[name]]
      list(
        name = name,
        file = one$file,
        rows = as.integer(one$rows),
        columns = as.integer(one$columns)
      )
    })),
    markers = if (!is.null(info$markers)) {
      list(
        method = info$markers$method,
        group = info$markers$group,
        rows = as.integer(info$markers$rows),
        levels = bapp_texts(info$markers$levels)
      )
    },
    immune = if (!is.null(manifest$immune)) {
      list(samples = bapp_texts(manifest$immune$samples))
    },
    hla = if (!is.null(hla) || "hla_typing" %in% kinds) {
      list(
        network = length(hla$chains) > 0L,
        typing = isTRUE(hla$typing) || "hla_typing" %in% kinds
      )
    },
    notes = bapp_texts(info$left_out)
  )
}

#' What each data set's attachments came to, by id (`NULL` where `attach` is not done)
#' @noRd
bapp_ws_attached <- function(ws) {
  if (!is.null(ws$given_facts)) {
    return(lapply(ws$given_facts, function(f) f$attached))
  }
  out <- list()
  for (d in ws$recipe$datasets) {
    out[[d$id]] <- bapp_ws_read_step(
      ws,
      "attached_cache",
      d$id,
      "attach",
      bapp_attached_facts
    )
  }
  out
}

# -- the head of a table ---------------------------------------------------------------------

# The names a delimited file's header gives; what `read.table()` of the step
# will see (a tab file is read without quotes, then the quotes are taken off).
bapp_table_header <- function(path, extension) {
  separator <- eng_table_delimiter(path, extension)
  tab <- identical(separator, "\t")
  line <- readLines(path, n = 1L, warn = FALSE)
  if (!length(line) || !nzchar(line)) {
    return(character())
  }
  fields <- scan(
    text = line,
    what = "",
    sep = separator,
    quote = if (tab) "" else "\"",
    comment.char = "",
    quiet = TRUE,
    strip.white = FALSE
  )
  if (tab) {
    quoted <- grepl("^\".*\"$", fields)
    fields[quoted] <- gsub(
      "\"\"",
      "\"",
      substr(fields[quoted], 2L, nchar(fields[quoted]) - 1L),
      fixed = TRUE
    )
  }
  fields
}

# The columns of one sheet of a workbook, or of a delimited file.
bapp_table_columns <- function(path, sheet = NULL) {
  extension <- eng_attach_extension(path)
  if (extension %in% BAPP_WORKBOOK_EXTENSIONS) {
    return(names(readxl::read_excel(path, sheet = sheet, n_max = 0L)))
  }
  bapp_table_header(path, extension)
}

#' The head of a table file: its sheets and the columns of each
#'
#' Only the first line of a text table and the header of each sheet of a
#' workbook are read, so this is cheap whatever the size; whether the rows are
#' sound is for the `attach` step to say, with the line.
#' @return `list(path, error, sheets)`; `sheets` is a list of `list(name,
#'   columns)`, `name` is `NULL` for a text table; `error` is the text of why
#'   the file cannot be read, or `NULL`.
#' @noRd
bapp_look_table <- function(path) {
  tryCatch(
    {
      if (!file.exists(path) || dir.exists(path)) {
        eng_bad_attachment(path, "the file is not there")
      }
      extension <- eng_attach_extension(path)
      sheets <- if (extension %in% BAPP_WORKBOOK_EXTENSIONS) {
        lapply(eng_table_sheets(path), function(sheet) {
          list(
            name = sheet,
            columns = bapp_texts(bapp_table_columns(path, sheet))
          )
        })
      } else if (extension %in% c("csv", "tsv", "txt")) {
        list(list(name = NULL, columns = bapp_texts(bapp_table_columns(path))))
      } else {
        eng_bad_attachment(
          path,
          sprintf(
            "tables are CSV, TSV, TXT, XLS, XLSX or XLSM files%s",
            if (nzchar(extension)) paste0(", not .", extension) else ""
          )
        )
      }
      list(path = path, error = NULL, sheets = sheets)
    },
    error = function(e) {
      list(path = path, error = conditionMessage(e), sheets = list())
    }
  )
}

# The look of a file, kept while the file is as it was.
bapp_ws_look <- function(ws, ref) {
  path <- ref$path
  stamp <- paste(
    path,
    paste(unlist(eng_identity_safe(path)), collapse = "|"),
    sep = "|"
  )
  kept <- ws$looks[[stamp]]
  if (is.null(kept)) {
    kept <- bapp_look_table(path)
    ws$looks[[stamp]] <- kept
  }
  kept
}

# The identity of a file, or its absence: a file that is not there has none.
eng_identity_safe <- function(path) {
  tryCatch(eng_identity(path), error = function(e) list())
}

# The files of a data set the page needs the head of: the extra tables and the
# marker tables.
bapp_table_refs <- function(d) {
  c(
    lapply(d$attachments$tables, function(e) e$file),
    lapply(d$analyses$markers$sources, function(e) e$file)
  )
}

#' The heads of the table files of each data set, by id
#' @noRd
bapp_ws_files <- function(ws) {
  out <- list()
  for (d in ws$recipe$datasets) {
    refs <- bapp_table_refs(d)
    paths <- unique(vapply(refs, function(r) r$path, ""))
    refs <- refs[match(paths, vapply(refs, function(r) r$path, ""))]
    out[[d$id]] <- unname(lapply(refs, function(r) bapp_ws_look(ws, r)))
  }
  out
}

# What `eng_issues()` is told of the tables of a marker import: the columns of
# the table, and for a source that names a column of levels, the levels in it.
bapp_marker_files <- function(ws, d) {
  m <- d$analyses$markers
  if (!identical(m$mode, "import")) {
    return(NULL)
  }
  out <- list()
  for (s in m$sources) {
    look <- bapp_ws_look(ws, s$file)
    if (!is.null(look$error)) {
      next
    }
    sheet <- s$sheet
    pick <- Filter(function(x) identical(x$name, sheet), look$sheets)
    columns <- if (length(pick)) {
      unlist(pick[[1L]]$columns)
    } else {
      unlist(look$sheets[[1L]]$columns)
    }
    entry <- list(columns = columns, levels = NULL)
    if (identical(s$mapping, "multiple") && s$column %in% columns) {
      entry$levels <- bapp_marker_levels(ws, s)
    }
    out[[s$file$path]] <- entry
  }
  out
}

# The levels a source names in its column, read from the whole table once.
bapp_marker_levels <- function(ws, s) {
  stamp <- paste(
    "levels",
    s$file$path,
    s$sheet %||% "",
    s$column,
    paste(unlist(eng_identity_safe(s$file$path)), collapse = "|"),
    sep = "|"
  )
  kept <- ws$looks[[stamp]]
  if (is.null(kept)) {
    kept <- list(
      levels = tryCatch(
        {
          table <- eng_read_table(s$file$path, s$sheet, limits = TRUE)
          values <- trimws(as.character(table[[s$column]]))
          unique(values[!is.na(values) & nzchar(values)])
        },
        error = function(e) NULL
      )
    )
    ws$looks[[stamp]] <- kept
  }
  kept$levels
}

#' What the problem list is told of the attached files
#'
#' `staged` is what `bapp_ws_staged()` found; each data set that imports marker
#' tables gets `files`.
#' @noRd
bapp_staged_with_files <- function(ws, staged) {
  for (d in ws$recipe$datasets) {
    files <- bapp_marker_files(ws, d)
    if (!is.null(files)) {
      staged[[d$id]] <- c(staged[[d$id]], list(files = files))
    }
  }
  staged
}

# -- adding files ---------------------------------------------------------------------------------

# The reference to a file the recipe holds: its path, and what it was when it was
# added.
bapp_file_ref <- function(path) {
  path <- normalizePath(path.expand(path), winslash = "/", mustWork = FALSE)
  list(path = path, identity = eng_identity(path))
}

# A file the page may attach: it is there, it can be read, it is not a folder, and
# its extension is one of the kind.
bapp_check_attachable <- function(path, kind) {
  name <- basename(path)
  if (!file.exists(path) || dir.exists(path)) {
    bapp_refuse(sprintf("%s is not a file", name))
  }
  if (file.access(path, 4L) != 0L) {
    bapp_refuse(sprintf("%s cannot be read (check its permissions)", name))
  }
  allowed <- BAPP_ATTACH_KINDS[[kind]]$extensions
  extension <- eng_attach_extension(path)
  if (!extension %in% allowed) {
    bapp_refuse(sprintf(
      "%s is not a %s file: it is one of %s",
      name,
      kind,
      paste0(".", allowed, collapse = ", ")
    ))
  }
  invisible(path)
}

# The entries one table file gives: one text table, or one for each sheet of a
# workbook (BI-X01).
bapp_table_entries <- function(ws, path) {
  ref <- bapp_file_ref(path)
  look <- bapp_ws_look(ws, ref)
  if (!is.null(look$error)) {
    bapp_refuse(look$error)
  }
  lapply(look$sheets, function(s) {
    entry <- list(file = ref)
    if (!is.null(s$name)) {
      entry$sheet <- s$name
    }
    entry
  })
}

# The same file and sheet are not attached twice.
bapp_attached_before <- function(existing, entry) {
  any(vapply(
    existing,
    function(e) {
      identical(e$file$path, entry$file$path) &&
        identical(e$sheet %||% "", entry$sheet %||% "")
    },
    NA
  ))
}

# The list of entries a kind of file adds to: the recipe's, plus what the files make.
bapp_attach_entries <- function(ws, d, kind, paths) {
  have <- d$attachments[[kind]]
  added <- list()
  refused <- character()
  for (path in paths) {
    made <- tryCatch(
      {
        bapp_check_attachable(path, kind)
        if (identical(kind, "tables")) {
          bapp_table_entries(ws, path)
        } else {
          list(list(file = bapp_file_ref(path)))
        }
      },
      bapp_refused = function(e) e
    )
    if (inherits(made, "bapp_refused")) {
      refused <- c(refused, conditionMessage(made))
      next
    }
    for (entry in made) {
      if (bapp_attached_before(c(have, added), entry)) {
        refused <- c(
          refused,
          sprintf(
            "%s%s is attached already",
            basename(entry$file$path),
            if (!is.null(entry$sheet)) paste0(" (", entry$sheet, ")") else ""
          )
        )
      } else {
        added[[length(added) + 1L]] <- entry
      }
    }
  }
  # one HLA typing: a new file replaces the one there was
  if (identical(kind, "hla") && length(added)) {
    added <- added[length(added)]
    have <- list()
  }
  list(entries = c(have, added), added = length(added), refused = refused)
}

# A file typed in must be under the folders the Builder may read from (spec 6.13).
bapp_typed_outside <- function(ws, paths) {
  roots <- bapp_read_roots(ws$recipe)
  paths[
    !vapply(
      paths,
      function(p) any(vapply(roots, function(r) bapp_path_under(p, r), NA)),
      NA
    )
  ]
}

#' Attach files to a data set
#'
#' @param kind `tables`, `immune`, `hla` or `markers`.
#' @param params For `markers`: `level`, `method`, `group` (see
#'   `bapp_ws_attach_markers()`).
#' @return `list(added, refused)`: how many entries were added and why the
#'   others were not.
#' @noRd
bapp_ws_attach <- function(
  ws,
  id,
  kind,
  paths,
  typed = FALSE,
  params = list()
) {
  ids <- vapply(ws$recipe$datasets, function(d) d$id, "")
  if (!is.character(id) || length(id) != 1L || !id %in% ids) {
    return(list(added = 0L, refused = "there is no such data set"))
  }
  if (
    !is.character(kind) ||
      length(kind) != 1L ||
      !kind %in% names(BAPP_ATTACH_KINDS)
  ) {
    return(list(added = 0L, refused = "that is not something to attach"))
  }
  d <- ws$recipe$datasets[[match(id, ids)]]
  paths <- normalizePath(
    path.expand(paths),
    winslash = "/",
    mustWork = FALSE
  )
  outside <- if (typed) bapp_typed_outside(ws, paths) else character()
  if (length(outside)) {
    return(list(
      added = 0L,
      refused = sprintf(
        "%s is outside the folders the Builder may read from (%s)",
        outside,
        paste(bapp_read_roots(ws$recipe), collapse = ", ")
      )
    ))
  }
  made <- if (identical(kind, "markers")) {
    bapp_attach_markers(ws, d, paths, params)
  } else {
    bapp_attach_entries(ws, d, kind, paths)
  }
  if (made$added > 0L) {
    value <- if (identical(kind, "markers")) {
      made$markers
    } else {
      made$entries
    }
    edited <- tryCatch(
      eng_recipe_edit(
        ws$recipe,
        c("datasets", id, BAPP_ATTACH_KINDS[[kind]]$path),
        value
      ),
      error = function(e) e
    )
    if (inherits(edited, "error")) {
      return(list(added = 0L, refused = conditionMessage(edited)))
    }
    bapp_ws_replace(ws, edited)
  }
  list(added = made$added, refused = made$refused)
}

# The reply to a request that attached files: it worked when one was added; what
# was refused is said either way.
bapp_attach_reply <- function(done) {
  list(
    ok = done$added > 0L,
    error = if (length(done$refused)) paste(done$refused, collapse = "\n"),
    scope = "all"
  )
}

# The parameters of the request that are for the markers.
bapp_attach_params <- function(message) {
  keep <- c("level", "method", "group")
  message[intersect(keep, names(message))]
}

#' `attach_paths`: paths typed in
#' @noRd
bapp_action_attach_paths <- function(ws, message, origin) {
  paths <- unlist(message$paths)
  if (!is.character(paths) || !length(paths)) {
    return(list(ok = FALSE, error = "`paths` is a list of file paths"))
  }
  bapp_attach_reply(bapp_ws_attach(
    ws,
    message$dataset,
    message$kind,
    paths,
    typed = TRUE,
    params = bapp_attach_params(message)
  ))
}

# What a dialog's answer does: the files go to the data set the request named.
bapp_picked_attachment <- function(ws, paths, error = NULL, pick = list()) {
  if (!length(paths)) {
    return(NULL)
  }
  kind <- sub("^attach_", "", pick$kind)
  done <- bapp_attach_reply(bapp_ws_attach(
    ws,
    pick$params$dataset,
    kind,
    paths,
    params = bapp_attach_params(pick$params)
  ))
  bapp_reply(NULL, done$ok, done$error)
}
