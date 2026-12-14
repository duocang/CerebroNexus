# The `ingest` step (spec 6.6): everything a source holds, written as one
# fragment (the staging data set). Nothing is chosen here: every metadata
# column, every projection, every section and every piece of special content
# goes in. What to keep, rename and recolour is decided when the recipe is
# assembled. The expression matrix is the `expression` step's.
#
# The one exception is a text column that cannot be used for anything but
# being read: a copy of the cell names, or a different long string for nearly
# every cell (the outline of each cell as a string of coordinates). It is
# left out and said so (`eng_ingest_skip_reason()`).
#
# The fragment is built with the same writer calls as any data set, so the
# writer's rules (levels, codes, missing values, types) are the only ones.

#' Write the staging fragment of a source
#'
#' The parts the data set cannot do without (cells, metadata, projections,
#' sections) fail the step when they fail. The optional content (tables,
#' trajectories, immune repertoire, HLA, Trekker, extra material) is
#' written part by part, and a part the writer refuses is left out and said
#' so: the writer discards everything it has when a call fails, so the
#' fragment is written again without that part.
#'
#' @param src An `eng_source`.
#' @param path Where the fragment goes (a directory that does not exist yet).
#' @param spatial `NULL`, or the recipe's `spatial` part: `split_by` and
#'   `reductions` say where a source that does not know its sections takes
#'   them from.
#' @param hla `NULL`, or the recipe's `content.hla`: what the data set declares
#'   of its receptors (`receptor_key`, `tcr_selection`, `tcr_selection_detail`,
#'   `observation_unit`, `lineage_column`), written with the motif network.
#' @return `list(path, notes, invalid_sections)`: the fragment's directory,
#'   what was left out and why (a character vector, one line each; empty when
#'   nothing was), and the sections that cannot be used, each
#'   `list(section, reason, detail)` (`eng_ingest_section_flaw()`).
#' @noRd
eng_ingest <- function(
  src,
  path,
  hooks = eng_hooks_none(),
  spatial = NULL,
  hla = NULL
) {
  skip <- character()
  notes <- character()
  repeat {
    done <- tryCatch(
      eng_ingest_once(src, path, skip, hooks, spatial, hla),
      eng_ingest_part = function(e) e
    )
    if (!inherits(done, "eng_ingest_part")) {
      done$notes <- c(notes, done$notes)
      return(done)
    }
    skip <- c(skip, done$part)
    notes <- c(
      notes,
      sprintf("%s: %s", done$part, conditionMessage(done$parent))
    )
  }
}

eng_ingest_once <- function(
  src,
  path,
  skip,
  hooks = eng_hooks_none(),
  spatial = NULL,
  hla = NULL
) {
  cells <- src$cell_names()
  w <- cnxWriter(path, cells, fragment = TRUE, overwrite = TRUE)
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE)
  left_out <- character()
  note <- function(text) left_out <<- c(left_out, text)
  invalid <- list()
  flag <- function(section, reason, detail) {
    invalid[[length(invalid) + 1L]] <<- list(
      section = section,
      reason = reason,
      detail = detail
    )
  }

  # the parts, with a place to stop and a report between them
  stage <- function(n, phase, expr) {
    hooks$check()
    hooks$progress(n - 1L, 5L, phase)
    expr
  }
  stage(1L, "metadata", eng_ingest_meta(w, src, cells, note))
  sections <- stage(
    2L,
    "spatial",
    eng_ingest_spatial(w, src, cells, note, spatial, flag)
  )
  stage(3L, "projections", eng_ingest_projections(w, src, sections, note))
  stage(4L, "tables", eng_ingest_tables(w, src, skip, note))
  stage(5L, "content", eng_ingest_content(w, src, cells, skip, note, hla))
  hooks$progress(5L, 5L, "writing")

  w$finalize()
  ok <- TRUE
  list(path = path, notes = left_out, invalid_sections = invalid)
}

# Runs one optional part of the fragment. When it fails, the error says which
# part, so `eng_ingest()` can write the fragment again without it.
eng_ingest_part <- function(part, skip, expr) {
  if (part %in% skip) {
    return(invisible(NULL))
  }
  tryCatch(
    expr,
    error = function(e) {
      eng_abort(
        conditionMessage(e),
        class = "eng_ingest_part",
        part = part,
        parent = e
      )
    }
  )
}

# Why a text column is not worth writing, or `NULL` when it is. Two kinds are
# not: one that repeats the cell names (a factor of them has one level per
# cell), and a text column of at least `max_bytes` in memory whose distinct
# values are more than `max_unique` and more than a tenth of the cells: a
# different long string for each cell cannot group anything, and writing it
# costs a sort of its values, the file and the time to read it back. Fewer
# than `min_cells` cells never leave a column out. `uniq` is the distinct
# values of a character column when they are known already.
eng_ingest_skip_reason <- function(
  values,
  cells,
  min_cells = 1000L,
  max_bytes = 16 * 1024^2,
  max_unique = 2000L,
  uniq = NULL
) {
  n_cells <- length(cells)
  if (n_cells < min_cells || !(is.character(values) || is.factor(values))) {
    return(NULL)
  }
  if (
    length(values) == n_cells &&
      (!is.factor(values) || nlevels(values) == n_cells) &&
      identical(as.character(values), unname(as.character(cells)))
  ) {
    return("duplicate cell_barcode")
  }
  if (as.numeric(utils::object.size(values)) >= max_bytes) {
    n_uniq <- if (is.factor(values)) {
      nlevels(values)
    } else {
      length(uniq %||% unique(values))
    }
    if (n_uniq > max(as.integer(max_unique), as.integer(n_cells * 0.1))) {
      return("oversized high-cardinality string column")
    }
  }
  NULL
}

# Every metadata column, in the source's order, except the text columns
# `eng_ingest_skip_reason()` names. The source's default colours of a grouping
# column go with it.
eng_ingest_meta <- function(w, src, cells, note) {
  meta <- src$meta()
  colors <- src$group_colors()
  for (name in names(meta)) {
    values <- meta[[name]]
    usable <- is.numeric(values) ||
      is.character(values) ||
      is.factor(values) ||
      is.logical(values) ||
      inherits(values, c("Date", "POSIXt"))
    if (!usable || !is.null(dim(values))) {
      note(sprintf(
        "metadata column %s is of class %s; left out",
        name,
        class(values)[[1L]]
      ))
      next
    }
    reason <- eng_ingest_skip_reason(values, cells)
    if (!is.null(reason)) {
      note(sprintf("metadata column %s left out: %s", name, reason))
      next
    }
    if (is.null(colors[[name]])) {
      w$add_meta(name, values)
      next
    }
    tryCatch(
      w$add_meta(name, values, colors = eng_ingest_colors(colors[[name]])),
      cnx_bad_meta = function(e) {
        note(sprintf("the colours of column %s do not fit its levels", name))
        w$add_meta(name, values)
      }
    )
  }
  invisible(NULL)
}

# Source colours: a named character vector, level to colour. The writer wants
# `#RRGGBB`; a colour it cannot read stays unset.
eng_ingest_colors <- function(colors) {
  colors <- unlist(colors)
  if (!is.character(colors)) {
    return(NULL)
  }
  ok <- grepl("^#[0-9A-Fa-f]{6}$", colors)
  colors[!ok] <- NA_character_
  colors[ok] <- toupper(colors[ok])
  colors
}

# Every embedding, except the one a section was made from: its coordinates are
# the section's, and the section keeps them (a copy as a projection would be
# the same numbers twice).
eng_ingest_projections <- function(w, src, sections, note) {
  embeddings <- src$embeddings()
  from <- unlist(lapply(sections, function(s) s$embedding))
  for (name in names(embeddings)) {
    if (name %in% from) {
      next
    }
    coords <- embeddings[[name]]
    if (!is.matrix(coords) || !(ncol(coords) %in% 2:3)) {
      # the writer keeps what a page can draw: two or three dimensions
      note(sprintf(
        "embedding %s has %d dimensions; only 2 or 3 are kept as projections",
        name,
        if (is.matrix(coords)) ncol(coords) else 0L
      ))
      next
    }
    w$add_projection(name, coords)
  }
  invisible(NULL)
}

# The tables of results the source carries. Each is one table of the writer's
# `kind` and key. Means per group are not tables (they come from the
# expression), so `mean_expression` is not written.
eng_ingest_tables <- function(w, src, skip, note) {
  tables <- src$tables()
  add <- function(kind, key, data) {
    eng_ingest_table(w, kind, key, data, skip, note)
  }
  for (kind in c("marker_genes", "enriched_pathways")) {
    for (method in names(tables[[kind]])) {
      by_group <- tables[[kind]][[method]]
      for (group in names(by_group)) {
        add(kind, list(method = method, group = group), by_group[[group]])
      }
    }
  }
  for (group in names(tables[["most_expressed_genes"]])) {
    add(
      "most_expressed_genes",
      list(group = group),
      tables[["most_expressed_genes"]][[group]]
    )
  }
  for (group in names(tables[["trees"]])) {
    add("tree", list(group = group), tables[["trees"]][[group]])
  }
  if (!is.null(tables[["mean_expression"]])) {
    note("mean_expression tables are not kept; the expression gives them")
  }
  invisible(NULL)
}

eng_ingest_table <- function(w, kind, key, data, skip, note) {
  part <- paste0(kind, " ", paste(unlist(key), collapse = "/"))
  if (is.character(data) && length(data) == 1L) {
    # the source's own words for "nothing found" (a message instead of a table)
    status <- switch(
      kind,
      marker_genes = "no_markers_found",
      enriched_pathways = "no_pathways_found",
      NA_character_
    )
    note(sprintf("%s: %s", part, data))
    if (is.na(status)) {
      return(invisible(NULL))
    }
    return(eng_ingest_part(
      part,
      skip,
      w$add_table(kind, key, data.frame(), status = status)
    ))
  }
  eng_ingest_part(part, skip, w$add_table(kind, key, data))
}
