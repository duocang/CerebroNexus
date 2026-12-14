# Importing marker tables a user already has (spec 6.6.7; capability list
# `features/builder-input.md` 2.9, BI-K01 to BI-K05). Every table of every file
# (every sheet of a workbook) is a source; each source says which level of the
# grouping column its rows are for, either as one level (`single`) or as a
# column that holds the level of each row (`multiple`). The mapping is written
# into the recipe with the source: it is the user's choice, and the problem list
# (BI-K13 to BI-K19) judges it, so nothing is kept anywhere else.
#
# When files are added the mapping is worked out for them from their names and
# columns. A table the rules cannot place is refused with what to do; the page
# also adds a file for a named level, which needs no guessing.

# The key a name is compared by: letters and digits, lower case (BI-K04).
bapp_marker_key <- function(x) {
  tolower(gsub("[^[:alnum:]]", "", x))
}

#' The level a name stands for
#'
#' The one level whose key is the name's key, else the one level whose key is
#' inside the name's key. Several, or none, say nothing.
#' @return A level, or `NULL`.
#' @noRd
bapp_marker_level_of <- function(name, levels) {
  key <- bapp_marker_key(name)
  keys <- bapp_marker_key(levels)
  if (!nzchar(key)) {
    return(NULL)
  }
  exact <- which(keys == key)
  if (length(exact) == 1L) {
    return(levels[[exact]])
  }
  inside <- which(
    nzchar(keys) &
      vapply(keys, function(k) grepl(k, key, fixed = TRUE), NA)
  )
  if (!length(exact) && length(inside) == 1L) levels[[inside]] else NULL
}

# The column of a table that holds the levels of the rows: one named like the
# group or like "cluster" or "group", whose values are all levels of the group.
bapp_marker_level_column <- function(ws, ref, sheet, columns, group, levels) {
  wanted <- bapp_marker_key(c(group, "cluster", "group", "level"))
  for (column in columns) {
    if (!bapp_marker_key(column) %in% wanted) {
      next
    }
    values <- bapp_marker_levels(
      ws,
      list(file = ref, sheet = sheet, column = column)
    )
    if (length(values) && all(values %in% levels)) {
      return(column)
    }
  }
  NULL
}

# The source of one table of a file, or the reason there is none.
bapp_marker_source <- function(ws, ref, sheet, columns, group, levels, level) {
  name <- basename(ref$path)
  source <- list(file = ref, sheet = sheet)
  if (!is.null(level)) {
    if (!level %in% levels) {
      bapp_refuse(sprintf("%s is not a level of %s", deparse(level), group))
    }
    return(c(source, list(mapping = "single", level = level)))
  }
  for (named in c(sheet, tools::file_path_sans_ext(name))) {
    hit <- bapp_marker_level_of(named, levels)
    if (!is.null(hit)) {
      return(c(source, list(mapping = "single", level = hit)))
    }
  }
  column <- bapp_marker_level_column(ws, ref, sheet, columns, group, levels)
  if (!is.null(column)) {
    return(c(source, list(mapping = "multiple", column = column)))
  }
  bapp_refuse(sprintf(
    paste0(
      "%s%s: cannot tell which %s its rows are for. Name the file after the ",
      "level, give the table a column of levels, or add it for a level from ",
      "the list"
    ),
    name,
    if (!is.null(sheet)) paste0(" (", sheet, ")") else "",
    group
  ))
}

# The method and the group of an import: what it has, else what was asked,
# else the defaults.
bapp_marker_setup <- function(ws, d, have, params) {
  groups <- unlist(d$meta$groups)
  if (!length(groups)) {
    bapp_refuse(
      "the data set has no grouping column yet; wait until it is read"
    )
  }
  group <- have$group %||% params$group %||% d$meta$main_group %||% groups[[1L]]
  if (!group %in% groups) {
    bapp_refuse(sprintf(
      "%s is not one of the grouping columns",
      deparse(group)
    ))
  }
  content <- bapp_ws_contents(ws)[[d$id]]
  levels <- unlist(content$levels[[group]])
  if (is.null(content) || !length(levels)) {
    bapp_refuse(sprintf(
      "the levels of %s are not known (the data set is not read yet, or it has more than 100)",
      group
    ))
  }
  method <- have$method %||% params$method %||% "imported"
  method <- trimws(method)
  if (!nzchar(method)) {
    bapp_refuse("the method needs a name")
  }
  if (is.null(have)) {
    keys <- vapply(
      Filter(function(t) identical(t$kind, "marker_genes"), content$tables),
      function(t) t$key,
      ""
    )
    if (paste(method, group, sep = " / ") %in% keys) {
      bapp_refuse(sprintf(
        "the data set has marker genes of the method %s for %s already",
        deparse(method),
        group
      ))
    }
  }
  list(group = group, method = method, levels = levels)
}

#' The import of marker tables with files added
#'
#' @param params `level` (the file is for that level, and it is one table),
#'   `method`, `group`; an import that exists keeps its own method and group.
#' @return `list(markers, added, refused)`; `markers` is the new value of the
#'   recipe's `analyses.markers`.
#' @noRd
bapp_attach_markers <- function(ws, d, paths, params) {
  m <- d$analyses$markers
  have <- if (identical(m$mode, "import")) m else NULL
  setup <- tryCatch(
    bapp_marker_setup(ws, d, have, params),
    bapp_refused = function(e) e
  )
  if (inherits(setup, "bapp_refused")) {
    return(list(added = 0L, refused = conditionMessage(setup)))
  }
  sources <- have$sources
  added <- 0L
  refused <- character()
  level <- params$level
  if (!is.null(level) && length(paths) != 1L) {
    return(list(added = 0L, refused = "a level goes with one file"))
  }
  for (path in paths) {
    result <- tryCatch(
      {
        bapp_check_attachable(path, "markers")
        ref <- bapp_file_ref(path)
        look <- bapp_ws_look(ws, ref)
        if (!is.null(look$error)) {
          bapp_refuse(look$error)
        }
        if (!is.null(level) && length(look$sheets) != 1L) {
          bapp_refuse(sprintf(
            "%s has %d sheets; a level goes with one table",
            basename(path),
            length(look$sheets)
          ))
        }
        lapply(look$sheets, function(s) {
          bapp_marker_source(
            ws,
            ref,
            s$name,
            unlist(s$columns),
            setup$group,
            setup$levels,
            level
          )
        })
      },
      bapp_refused = function(e) e
    )
    if (inherits(result, "bapp_refused")) {
      refused <- c(refused, conditionMessage(result))
      next
    }
    for (source in result) {
      if (bapp_attached_before(sources, source)) {
        refused <- c(
          refused,
          sprintf("%s is attached already", basename(source$file$path))
        )
      } else {
        sources[[length(sources) + 1L]] <- source
        added <- added + 1L
      }
    }
  }
  list(
    markers = list(
      mode = "import",
      method = setup$method,
      group = setup$group,
      sources = sources
    ),
    added = added,
    refused = refused
  )
}
