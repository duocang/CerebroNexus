# The `attach` step (spec 6.6.7): what the user hands in beside the source.
# Each kind is read and checked here and written into one fragment:
#   attachments.tables   extra tables              -> `extra_table`
#   analyses.markers     imported marker tables    -> `marker_genes`
#   attachments.immune   immune repertoire (.rds)  -> the immune repertoire
#   attachments.hla      HLA typing                -> the motif network, or
#                                                     `hla_typing` as a table
#   attachments.images   pictures                  -> checked, not written
# A file that cannot be read stops the step with its name (and line).

# The path of an attached file, once it is known to be the one the recipe
# saw.
eng_attach_path <- function(ref) {
  path <- ref$path
  if (!(is.character(path) && length(path) == 1L && nzchar(path))) {
    eng_abort("an attached file has no path", class = "eng_bad_recipe")
  }
  if (!file.exists(path)) {
    eng_bad_attachment(path, "the file is not there")
  }
  changed <- eng_identity_changed(path, ref$identity)
  if (length(changed)) {
    eng_abort(
      sprintf(
        "the file %s changed since it was added (%s)",
        path,
        paste(changed, collapse = ", ")
      ),
      class = "eng_source_changed",
      path = path,
      changed = changed
    )
  }
  path
}

# -- extra tables ------------------------------------------------------------

eng_attach_tables <- function(w, entries, notes) {
  taken <- character()
  out <- list()
  for (entry in entries) {
    path <- eng_attach_path(entry$file)
    sheet <- entry$sheet
    sheet <- if (is.character(sheet) && nzchar(sheet)) sheet else NULL
    table <- eng_read_table(path, sheet)
    label <- paste0(
      basename(path),
      if (!is.null(sheet)) paste0(" (", sheet, ")") else ""
    )
    if (!nrow(table) || !ncol(table)) {
      notes <- c(notes, sprintf("%s has no rows; not attached", label))
      next
    }
    name <- eng_table_name(entry$name, path, sheet, taken)
    taken <- c(taken, name)
    w$add_table("extra_table", list(name = name), table)
    out[[name]] <- list(
      file = basename(path),
      rows = nrow(table),
      columns = ncol(table)
    )
  }
  if (length(entries) && !length(out)) {
    eng_abort(
      "none of the attached tables has any rows",
      class = "eng_bad_attachment"
    )
  }
  list(info = out, notes = notes)
}

# -- imported marker genes ---------------------------------------------------

# One source of an import: the table of a file (or sheet) with the grouping
# column in front. A "single" source is one level of the group; a "multiple"
# source names the column that holds the level of each row.
eng_attach_marker_source <- function(source, group) {
  path <- eng_attach_path(source$file)
  sheet <- source$sheet
  sheet <- if (is.character(sheet) && nzchar(sheet)) sheet else NULL
  table <- eng_read_table(path, sheet, limits = TRUE)
  if (!nrow(table) || !ncol(table)) {
    eng_bad_attachment(path, "the table has no rows")
  }
  if (identical(source$mapping, "single")) {
    levels <- rep(trimws(source$level), nrow(table))
  } else {
    column <- source$column
    if (!(is.character(column) && column %in% names(table))) {
      eng_bad_attachment(
        path,
        sprintf(
          "there is no column %s to say which group a row is in",
          deparse(column)
        )
      )
    }
    levels <- trimws(as.character(table[[column]]))
    if (anyNA(levels) || any(!nzchar(levels))) {
      eng_bad_attachment(
        path,
        sprintf("column %s has rows without a group", column),
        which(is.na(levels) | !nzchar(levels))[[1L]] + 1L
      )
    }
    table[[column]] <- NULL
  }
  table[[group]] <- NULL
  table <- cbind(stats::setNames(data.frame(levels), group), table)
  rownames(table) <- NULL
  list(table = table, file = path)
}

eng_attach_markers <- function(w, markers, ds, notes) {
  if (!identical(markers$mode, "import")) {
    return(list(info = NULL, notes = notes))
  }
  group <- markers$group
  if (!(group %in% ds$meta_names())) {
    eng_abort(
      sprintf(
        "the marker import names the column %s, which the data does not have",
        group
      ),
      class = "eng_bad_recipe"
    )
  }
  known <- ds$meta(group)
  known <- if (is.factor(known)) {
    levels(known)
  } else {
    sort(unique(as.character(known)))
  }
  sources <- lapply(markers$sources, eng_attach_marker_source, group = group)
  names_of <- lapply(sources, function(s) sort(names(s$table)))
  for (i in seq_along(sources)[-1L]) {
    if (!identical(names_of[[i]], names_of[[1L]])) {
      eng_bad_attachment(
        sources[[i]]$file,
        sprintf(
          "the columns differ from those of %s",
          basename(sources[[1L]]$file)
        )
      )
    }
  }
  single <- Filter(function(s) identical(s$mapping, "single"), markers$sources)
  levels <- unique(unlist(lapply(sources, function(s) s$table[[group]])))
  unknown <- setdiff(levels, known)
  if (length(unknown)) {
    eng_abort(
      sprintf(
        "the marker import has rows for %s, which %s does not have",
        paste(deparse(unknown[[1L]]), collapse = ""),
        group
      ),
      class = "eng_bad_attachment"
    )
  }
  seen <- character()
  for (i in seq_along(markers$sources)) {
    s <- markers$sources[[i]]
    if (identical(s$mapping, "single")) {
      level <- trimws(s$level)
      if (level %in% seen) {
        eng_bad_attachment(
          sources[[i]]$file,
          sprintf("two files are given for the group %s", deparse(level))
        )
      }
      seen <- c(seen, level)
    }
  }
  merged <- do.call(rbind, lapply(sources, function(s) s$table))
  rownames(merged) <- NULL
  merged[[group]] <- factor(
    merged[[group]],
    levels = known[known %in% merged[[group]]]
  )
  missing <- setdiff(known, levels)
  if (length(missing)) {
    notes <- c(
      notes,
      sprintf(
        "no imported marker rows for %s",
        paste(missing, collapse = ", ")
      )
    )
  }
  w$add_table(
    "marker_genes",
    list(method = markers$method, group = group),
    merged,
    group_by = group
  )
  list(
    info = list(
      method = markers$method,
      group = group,
      rows = nrow(merged),
      levels = I(levels(merged[[group]]))
    ),
    notes = notes
  )
}

# -- immune repertoire and HLA typing ----------------------------------------

eng_attach_immune <- function(w, entries, cells) {
  samples <- list()
  for (entry in entries) {
    path <- eng_attach_path(entry$file)
    if (!identical(eng_attach_extension(path), "rds")) {
      eng_bad_attachment(
        path,
        "an immune repertoire is an .rds file holding a named list with one table per sample"
      )
    }
    one <- tryCatch(
      {
        x <- .loadImmuneRepertoireData(path, "immune", FALSE)
        .validateImmuneRepertoire(x, source_label = basename(path))
        x
      },
      error = function(e) eng_bad_attachment(path, conditionMessage(e))
    )
    clash <- intersect(names(one), names(samples))
    if (length(clash)) {
      eng_bad_attachment(
        path,
        sprintf(
          "the sample %s is also in an earlier file",
          deparse(clash[[1L]])
        )
      )
    }
    samples <- c(samples, one)
  }
  if (!length(samples)) {
    return(NULL)
  }
  samples <- .dropEmptyRepertoireSamples(samples)
  samples <- .normalizeImmuneRepertoire(
    samples,
    cell_barcodes = cells,
    source_label = "the attached immune repertoire"
  )
  w$add_immune(samples)
  samples
}

eng_attach_hla <- function(
  w,
  entries,
  repertoire,
  declared = NULL,
  ds = NULL,
  groups = NULL
) {
  if (!length(entries)) {
    return(invisible(NULL))
  }
  if (length(entries) > 1L) {
    eng_abort(
      "one HLA typing file can be attached; the typing of several files goes in one",
      class = "eng_bad_recipe"
    )
  }
  path <- eng_attach_path(entries[[1L]]$file)
  extension <- eng_attach_extension(path)
  typing <- tryCatch(
    {
      raw <- if (identical(extension, "rds")) {
        readRDS(path)
      } else if (extension %in% c("csv", "tsv", "txt")) {
        hla_read_typing_file(path)
      } else {
        stop("an HLA typing is an .rds, .csv or .tsv file", call. = FALSE)
      }
      if (hla_is_typing_table(raw)) raw else hla_normalize_typing(raw)
    },
    error = function(e) eng_bad_attachment(path, conditionMessage(e))
  )
  if (length(repertoire)) {
    # the grouping columns go with the lineage column: the page colours the
    # network by them (the writer here is a fragment, so it has no groups)
    groups <- groups %||% ds$manifest[["groups"]][["columns"]]
    groups <- if (length(groups)) as.character(unlist(groups)) else character()
    args <- eng_hla_declared(declared, function() {
      columns <- unique(c(declared$lineage_column, groups))
      if (length(columns)) ds$meta_table(columns)
    })
    if (!is.null(args$metadata)) {
      args$groups <- groups
    }
    do.call(w$add_hla, c(list(repertoire, typing = typing), args))
  } else {
    w$add_table("hla_typing", NULL, typing)
  }
  invisible(NULL)
}

# -- pictures ----------------------------------------------------------------

# Checks a picture and says what it is. Nothing is written: a picture is used
# as the background of a section where the recipe's `spatial.images` names it.
eng_attach_images <- function(entries) {
  out <- list()
  for (entry in entries) {
    path <- eng_attach_path(entry$file)
    if (eng_attach_extension(path) %in% c("tif", "tiff")) {
      eng_bad_attachment(
        path,
        "TIFF pictures are not read; save the picture as PNG or JPEG first"
      )
    }
    info <- tryCatch(
      cnx_image_info(path),
      error = function(e) eng_bad_attachment(path, conditionMessage(e))
    )
    name <- entry$name
    name <- if (is.character(name) && nzchar(name)) name else basename(path)
    out[[name]] <- list(
      file = basename(path),
      format = info$format,
      width = info$width,
      height = info$height,
      bytes = length(info$bytes)
    )
  }
  out
}

# -- the step ----------------------------------------------------------------

eng_run_attach <- function(ctx) {
  dataset <- ctx$dataset
  attachments <- dataset$attachments
  stage <- eng_staged_open(ctx, "ingest")
  on.exit(unlink(stage$scratch, recursive = TRUE), add = TRUE)
  ds <- stage$ds
  w <- eng_fragment_writer(ctx, ds)
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)

  notes <- character()
  tables <- eng_attach_tables(w, attachments$tables, notes)
  notes <- tables$notes
  markers <- eng_attach_markers(w, dataset$analyses$markers, ds, notes)
  notes <- markers$notes
  repertoire <- eng_attach_immune(w, attachments$immune, ds$cell_names())
  eng_attach_hla(
    w,
    attachments$hla,
    repertoire,
    dataset$content$hla,
    ds,
    dataset$meta$groups
  )
  images <- eng_attach_images(attachments$images)
  w$finalize()
  ok <- TRUE
  eng_write_analysis_json(
    ctx,
    list(
      tables = tables$info,
      markers = markers$info,
      images = images
    ),
    notes
  )
  invisible(NULL)
}
