# The problems of a recipe (spec 6.5, 6.11; capability list
# `features/builder-input.md` section 3).
#
# `eng_issues(recipe, staged)` is a pure function: the recipe, and what is
# known of each data set from its staging (the manifest of the `ingest`
# fragment, the layers the probe found, the feature names, and the facts the
# steps reported). It reads no file and opens no array. It is recomputed on
# every edit, so it must be cheap: one pass over the columns, no loops over
# cells.
#
# A problem has a stable code (`BI-<domain><nn>`, never reused), a level
# (`blocking`: the build is not offered; `warning`: the user may acknowledge it
# and it comes back only when the fact it rests on changes), the data set and
# field it points at, a message, and `fact`, a short text of what it rests on.
# Notes (the `说明` rows of the capability list) are not problems and are not
# produced here.

# The level of each code. A code that is not here is a bug in the caller.
ENG_ISSUE_LEVELS <- c(
  # source and reading
  `BI-S01` = "blocking",
  `BI-S02` = "blocking",
  `BI-S03` = "blocking",
  `BI-S04` = "blocking",
  `BI-S05` = "blocking",
  `BI-S06` = "warning",
  `BI-S07` = "blocking",
  `BI-S08` = "blocking",
  `BI-S09` = "blocking",
  `BI-S10` = "blocking",
  # core
  `BI-C01` = "blocking",
  `BI-C02` = "blocking",
  `BI-C03` = "blocking",
  `BI-C04` = "blocking",
  `BI-C05` = "blocking",
  `BI-C06` = "blocking",
  `BI-C07` = "warning",
  `BI-C09` = "warning",
  # metadata and groups
  `BI-M03` = "blocking",
  `BI-M05` = "blocking",
  `BI-M06` = "blocking",
  `BI-M07` = "blocking",
  `BI-M15` = "blocking",
  # projections
  `BI-J04` = "warning",
  `BI-J05` = "warning",
  `BI-J06` = "blocking",
  # spatial and Trekker
  `BI-P02` = "blocking",
  `BI-P11` = "blocking",
  `BI-P12` = "blocking",
  `BI-P13` = "blocking",
  `BI-P14` = "blocking",
  `BI-P15` = "blocking",
  `BI-P20` = "blocking",
  # immune and HLA
  `BI-I02` = "blocking",
  `BI-I03` = "blocking",
  `BI-I20` = "blocking",
  # tables
  `BI-T12` = "blocking",
  # analyses
  `BI-A10` = "blocking",
  `BI-A11` = "blocking",
  `BI-A13` = "warning",
  # imported markers
  `BI-K10` = "blocking",
  `BI-K11` = "blocking",
  `BI-K12` = "blocking",
  `BI-K13` = "blocking",
  `BI-K14` = "blocking",
  `BI-K15` = "blocking",
  `BI-K16` = "blocking",
  `BI-K17` = "blocking",
  `BI-K18` = "blocking",
  `BI-K19` = "warning",
  # attachments
  `BI-X03` = "blocking",
  `BI-X04` = "blocking"
)

# The kind of content a problem belongs to. A data set that leaves the kind out
# of the build (`content.exclude`) does not have the problem: leaving it out is
# the way out the capability list gives.
ENG_ISSUE_CONTENT <- c(
  `BI-P02` = "spatial",
  `BI-P11` = "spatial",
  `BI-P12` = "spatial",
  `BI-P13` = "spatial",
  `BI-P14` = "spatial",
  `BI-P15` = "spatial",
  `BI-P20` = "trekker",
  `BI-I02` = "immune_repertoire",
  `BI-I03` = "immune_repertoire",
  `BI-I20` = "hla"
)

# Analyses that need the species, and the species they work for.
ENG_ORGANISM_ANALYSES <- c("percent_mt_ribo", "pathways")
ENG_ORGANISMS <- c("hg", "mm")

eng_issue <- function(code, dataset = NULL, field = "", message, fact = "") {
  level <- ENG_ISSUE_LEVELS[code]
  if (is.na(level)) {
    eng_abort(sprintf("no such problem code: %s", code), class = "eng_bad_plan")
  }
  list(
    code = code,
    level = unname(level),
    dataset = dataset %||% NA_character_,
    field = field,
    message = message,
    fact = as.character(fact)[[1L]],
    acknowledged = FALSE
  )
}

eng_issue_frame <- function(rows) {
  cols <- c(
    "code",
    "level",
    "dataset",
    "field",
    "message",
    "fact",
    "acknowledged"
  )
  if (!length(rows)) {
    return(data.frame(
      code = character(),
      level = character(),
      dataset = character(),
      field = character(),
      message = character(),
      fact = character(),
      acknowledged = logical(),
      stringsAsFactors = FALSE
    ))
  }
  out <- lapply(cols, function(col) {
    vapply(rows, function(r) r[[col]], if (col == "acknowledged") NA else "")
  })
  names(out) <- cols
  as.data.frame(out, stringsAsFactors = FALSE)
}

#' The problems of a recipe
#'
#' @param recipe A valid recipe (`eng_recipe_check()` finds none).
#' @param staged What is known of each data set, by id; a data set that is
#'   missing from it is known by its recipe alone. Each is a list, every entry
#'   optional:
#'   * `source`: `list(state, detail)`, `state` one of `ok`, `unknown_format`,
#'     `missing`, `directory`, `unreadable`, `empty`, `truncated`,
#'     `missing_package` (`detail` names the packages), `not_single_object`,
#'     `moved`, `changed` (see `eng_source_state()`);
#'   * `manifest`, `layers`, `features`: the staging, as `eng_default_dataset()`
#'     takes them;
#'   * `cells`: `list(missing, duplicated)`, counts;
#'   * `expression`: `list(nonfinite, duplicated_features, empty_features)`,
#'     counts;
#'   * `counts`: `FALSE` when no layer holds whole-number counts;
#'   * `files`: by file path, `list(columns, levels)` of a marker table: its
#'     column names, and for a `multiple` source the values of its level
#'     column;
#'   * `problems`: what the steps found in the content, a list of
#'     `list(code, field, message, fact)`.
#' @return A data frame, one row per problem: `code`, `level`, `dataset`,
#'   `field`, `message`, `fact`, `acknowledged`.
#' @noRd
eng_issues <- function(recipe, staged = list()) {
  datasets <- recipe[["datasets"]]
  rows <- list()
  if (!length(datasets)) {
    rows[[1L]] <- eng_issue(
      "BI-S09",
      field = "datasets",
      message = "the recipe has no data set",
      fact = "0"
    )
    return(eng_issue_frame(rows))
  }
  ids <- vapply(datasets, function(d) d[["id"]], "")
  names <- tolower(trimws(vapply(datasets, function(d) d[["name"]], "")))
  for (i in seq_along(datasets)) {
    d <- datasets[[i]]
    mine <- eng_name_issues(d, names, i)
    st <- staged[[ids[[i]]]]
    rows <- c(rows, mine, eng_dataset_issues(d, st))
  }
  out <- eng_issue_frame(rows)
  eng_issues_acknowledge(out, datasets)
}

# Names: not empty, and not the name of an earlier data set.
eng_name_issues <- function(d, names, i) {
  name <- names[[i]]
  if (!nzchar(name)) {
    return(list(eng_issue(
      "BI-S08",
      d$id,
      "name",
      "the name is empty",
      "empty"
    )))
  }
  if (name %in% names[seq_len(i - 1L)]) {
    return(list(eng_issue(
      "BI-S08",
      d$id,
      "name",
      sprintf("another data set is called '%s' too", trimws(d$name)),
      name
    )))
  }
  list()
}

# A warning is acknowledged when the recipe lists its code with the same fact.
eng_issues_acknowledge <- function(issues, datasets) {
  if (!nrow(issues)) {
    return(issues)
  }
  for (d in datasets) {
    for (a in d[["acknowledged"]]) {
      hit <- issues$dataset %in%
        d$id &
        issues$code == a$code &
        issues$fact == a$fact &
        issues$level == "warning"
      issues$acknowledged[hit] <- TRUE
    }
  }
  issues
}

# -- one data set --------------------------------------------------------------

ENG_SOURCE_STATES <- list(
  unknown_format = list(
    "BI-S01",
    "the file is in a format the Builder does not read"
  ),
  missing = list("BI-S02", "the file does not exist"),
  directory = list("BI-S02", "the path is a directory, not a file"),
  unreadable = list("BI-S02", "the file cannot be read"),
  empty = list(
    "BI-S03",
    "the file is empty (a copy or an upload may not have finished)"
  ),
  truncated = list(
    "BI-S03",
    "the file is cut short (a copy or an upload may not have finished)"
  ),
  missing_package = list(
    "BI-S04",
    "a package this format needs is not installed"
  ),
  not_single_object = list(
    "BI-S05",
    "the file does not hold one single-cell object"
  ),
  moved = list("BI-S07", "the file is no longer where the recipe says"),
  changed = list(
    "BI-S06",
    "the file has changed since it was read; read it again"
  )
)

eng_dataset_issues <- function(d, st) {
  id <- d$id
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }

  state <- st$source$state %||% "ok"
  if (!identical(state, "ok")) {
    known <- ENG_SOURCE_STATES[[state]]
    if (is.null(known)) {
      eng_abort(
        sprintf("no such source state: %s", state),
        class = "eng_bad_plan"
      )
    }
    detail <- st$source$detail
    add(
      known[[1L]],
      "source",
      paste0(
        known[[2L]],
        if (length(detail)) paste0(": ", paste(detail, collapse = ", "))
      ),
      state
    )
    if (ENG_ISSUE_LEVELS[[known[[1L]]]] == "blocking") {
      return(rows)
    }
  }

  manifest <- st$manifest
  rows <- c(rows, eng_problem_rows(d, st$problems))
  if (is.null(manifest)) {
    return(rows)
  }
  if (identical(as.numeric(manifest$n_cells), 0)) {
    add("BI-S10", "source", "the file has no cells", "0")
    return(rows)
  }

  cells <- st$cells
  if (length(cells$missing) && cells$missing > 0) {
    add(
      "BI-C01",
      "source",
      sprintf("%d cell names are missing or empty", cells$missing),
      sprintf("missing:%d", cells$missing)
    )
  }
  if (length(cells$duplicated) && cells$duplicated > 0) {
    add(
      "BI-C01",
      "source",
      sprintf("%d cell names are used more than once", cells$duplicated),
      sprintf("duplicated:%d", cells$duplicated)
    )
  }

  defaults <- eng_default_dataset(
    manifest,
    st$layers,
    st$features,
    exclude_meta = unlist(d$meta$exclude),
    exclude_projections = unlist(d$projections$exclude)
  )
  defaults$blocked <- NULL
  eff <- eng_fill_defaults(d, defaults)

  rows <- c(
    rows,
    eng_expression_issues(id, eff, st),
    eng_organism_issues(id, eff),
    eng_meta_issues(id, d, eff, manifest),
    eng_projection_issues(id, eff, manifest),
    eng_spatial_issues(id, eff, manifest),
    eng_analysis_issues(id, eff, st),
    eng_marker_issues(id, eff, manifest, st)
  )
  rows
}

# What the steps found in the content (spatial sections, immune and HLA
# tables, Trekker, extra tables, marker tables, images, failed analyses). A
# data set that leaves the content out does not have these.
eng_problem_rows <- function(d, problems) {
  out <- list()
  for (p in problems) {
    kind <- p$content %||% ENG_ISSUE_CONTENT[p$code]
    if (!is.na(kind) && kind %in% unlist(d$content$exclude)) {
      next
    }
    out[[length(out) + 1L]] <- eng_issue(
      p$code,
      d$id,
      p$field %||% "",
      p$message,
      p$fact %||% ""
    )
  }
  out
}

# -- expression ----------------------------------------------------------------

eng_expression_issues <- function(id, eff, st) {
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  layers <- st$layers
  if (!is.null(layers)) {
    assays <- layers$assays
    usable <- Filter(
      function(a) length(unlist(a$logical %||% a$layers)) > 0L,
      assays
    )
    if (!length(usable)) {
      add("BI-C02", "expression", "the file has no expression matrix", "none")
    } else {
      assay <- eff$expression$assay
      if (!is.null(assay) && is.null(assays[[assay]])) {
        add(
          "BI-C03",
          "expression.assay",
          sprintf(
            "the file has no assay '%s'; it has %s",
            assay,
            paste(names(assays), collapse = ", ")
          ),
          assay
        )
      } else if (!is.null(assay)) {
        have <- unlist(assays[[assay]]$logical %||% assays[[assay]]$layers)
        layer <- eff$expression$layer
        if (!is.null(layer) && !layer %in% have) {
          add(
            "BI-C04",
            "expression.layer",
            sprintf(
              "'%s' is not a layer of '%s' that covers every cell; choose one of %s",
              layer,
              assay,
              paste(have, collapse = ", ")
            ),
            paste(assay, layer, sep = "/")
          )
        }
      }
    }
  }
  e <- st$expression
  bad <- c(
    nonfinite = "values that are not finite numbers",
    duplicated_features = "feature names used more than once",
    empty_features = "empty feature names"
  )
  for (k in names(bad)) {
    n <- e[[k]]
    if (length(n) && n > 0) {
      add(
        "BI-C05",
        "expression",
        sprintf("the matrix has %d %s", n, bad[[k]]),
        sprintf("%s:%d", k, n)
      )
    }
  }
  rows
}

eng_organism_issues <- function(id, eff) {
  organism <- eff$organism
  analyses <- eff$analyses
  wanted <- vapply(
    ENG_ORGANISM_ANALYSES,
    function(a) isTRUE(analyses[[a]]),
    NA
  )
  if (is.null(organism)) {
    if (any(wanted)) {
      return(list(eng_issue(
        "BI-C06",
        id,
        "organism",
        sprintf(
          "the species is not recognised; choose it for %s",
          paste(ENG_ORGANISM_ANALYSES[wanted], collapse = " and ")
        ),
        "unknown"
      )))
    }
    return(list(eng_issue(
      "BI-C07",
      id,
      "organism",
      "the species is not recognised; the share of mitochondrial and ribosomal genes will not be computed",
      "unknown"
    )))
  }
  if (any(wanted) && !organism %in% ENG_ORGANISMS) {
    return(list(eng_issue(
      "BI-A10",
      id,
      "organism",
      sprintf(
        "%s need human or mouse, not '%s'",
        paste(ENG_ORGANISM_ANALYSES[wanted], collapse = " and "),
        organism
      ),
      organism
    )))
  }
  list()
}

# -- metadata ------------------------------------------------------------------

eng_meta_issues <- function(id, d, eff, manifest) {
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  columns <- vapply(manifest$meta, function(m) m$name, "")
  groups <- unlist(eff$meta$groups)
  excluded <- unlist(eff$meta$exclude)
  cand <- eng_group_candidates(manifest)

  if (!length(cand$candidates)) {
    reasons <- unique(cand$blocked)
    add(
      "BI-M07",
      "meta.groups",
      sprintf(
        "no column can be a grouping column%s",
        if (length(reasons)) {
          paste0(" (", paste(reasons, collapse = "; "), ")")
        } else {
          ""
        }
      ),
      "none"
    )
  } else if (!length(groups)) {
    add("BI-M03", "meta.groups", "no grouping column is chosen", "none")
  }

  roles <- eff$meta$roles
  used <- c(
    stats::setNames(as.list(groups), rep("meta.groups", length(groups))),
    if (!is.null(eff$meta$main_group) && !eff$meta$main_group %in% groups) {
      list(meta.main_group = eff$meta$main_group)
    },
    if (!is.null(roles$nUMI)) list(`meta.roles.nUMI` = roles$nUMI),
    if (!is.null(roles$nGene)) list(`meta.roles.nGene` = roles$nGene),
    if (!is.null(roles$sample)) list(`meta.roles.sample` = roles$sample),
    stats::setNames(
      as.list(unlist(roles$cell_cycle)),
      rep("meta.roles.cell_cycle", length(unlist(roles$cell_cycle)))
    ),
    if (!is.null(eff$appearance$variable_to_compare)) {
      list(
        `appearance.variable_to_compare` = eff$appearance$variable_to_compare
      )
    }
  )
  for (k in seq_along(used)) {
    col <- used[[k]]
    field <- names(used)[[k]]
    if (!col %in% columns) {
      add(
        "BI-M05",
        field,
        sprintf("the column '%s' is not in the file", col),
        paste0("absent:", col)
      )
    } else if (col %in% excluded) {
      add(
        "BI-M05",
        field,
        sprintf("the column '%s' is used here and also left out", col),
        paste0("excluded:", col)
      )
    } else if (field == "meta.groups" && !col %in% cand$candidates) {
      add(
        "BI-M05",
        field,
        sprintf(
          "the column '%s' cannot be a grouping column: %s",
          col,
          cand$blocked[[col]] %||% "not a candidate"
        ),
        paste0("not_candidate:", col)
      )
    }
  }
  main <- eff$meta$main_group
  if (!is.null(main) && length(groups) && !main %in% groups) {
    add(
      "BI-M05",
      "meta.main_group",
      sprintf("the main group '%s' is not one of the grouping columns", main),
      paste0("main:", main)
    )
  }

  for (col in names(eff$meta$level_order)) {
    why <- eng_level_order_fault(
      col,
      as.character(unlist(eff$meta$level_order[[col]])),
      manifest$meta[match(col, columns)][[1L]],
      col %in% excluded
    )
    if (!is.null(why)) {
      add(
        "BI-M15",
        "meta.level_order",
        sprintf("the order of the levels of '%s': %s", col, why[[2L]]),
        paste0(why[[1L]], ":", col)
      )
    }
  }

  lacking <- c(nUMI = is.null(roles$nUMI), nGene = is.null(roles$nGene))
  if (any(lacking)) {
    add(
      "BI-C09",
      "meta.roles",
      sprintf(
        "no column for %s; the quality plots lack it",
        paste(names(lacking)[lacking], collapse = " and ")
      ),
      paste(names(lacking)[lacking], collapse = ",")
    )
  }

  rename <- eff$meta$rename
  kept <- setdiff(columns, excluded)
  final <- kept
  if (length(rename)) {
    hit <- match(names(rename), kept, nomatch = 0L)
    final[hit[hit > 0L]] <- unlist(rename)[hit > 0L]
  }
  blank <- !nzchar(trimws(final))
  if (any(blank)) {
    add(
      "BI-M06",
      "meta.rename",
      sprintf("the column '%s' is renamed to an empty name", kept[blank][[1L]]),
      paste0("empty:", kept[blank][[1L]])
    )
  }
  dup <- unique(final[duplicated(final)])
  for (name in dup) {
    add(
      "BI-M06",
      "meta.rename",
      sprintf("two columns are called '%s'", name),
      paste0("duplicate:", name)
    )
  }
  rows
}

# What is wrong with the order given for the levels of a column: `NULL`, or
# the fact and the words. A column that is left out is not looked at (as for
# its colours).
eng_level_order_fault <- function(col, wanted, entry, left_out) {
  if (is.null(entry)) {
    return(c("absent", "the column is not in the file"))
  }
  if (left_out) {
    return(NULL)
  }
  if (!identical(entry$kind, "categorical")) {
    return(c("not_categorical", "the column is not a category column"))
  }
  have <- eng_meta_orderable(entry)
  if (is.null(have)) {
    return(c(
      "too_many",
      "the column has more levels than can be put in order here"
    ))
  }
  if (setequal(wanted, have)) {
    return(NULL)
  }
  extra <- setdiff(wanted, have)
  if (length(extra)) {
    return(c(
      paste0("unknown:", extra[[1L]]),
      sprintf("'%s' is not a level of the column", extra[[1L]])
    ))
  }
  lost <- setdiff(have, wanted)
  c(
    paste0("missing:", lost[[1L]]),
    sprintf("the level '%s' is not in the order", lost[[1L]])
  )
}

# -- projections ---------------------------------------------------------------

eng_projection_issues <- function(id, eff, manifest) {
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  names <- vapply(manifest$projections, function(p) p$name, "")
  kept <- setdiff(names, unlist(eff$projections$exclude))
  if (!length(kept)) {
    add(
      "BI-J05",
      "projections",
      "the data set has no projection; it will have no Projection page",
      "none"
    )
    return(rows)
  }
  if (length(kept) == 1L && grepl("pca", kept, ignore.case = TRUE)) {
    add(
      "BI-J04",
      "projections",
      sprintf("the only projection left is '%s', a PCA", kept),
      kept
    )
  }
  default <- eff$projections$default
  if (!is.null(default) && !default %in% kept) {
    add(
      "BI-J06",
      "projections.default",
      sprintf("the first projection '%s' is not one that is kept", default),
      default
    )
  }
  linked <- unlist(eff$projections$linked)
  lost <- setdiff(linked, kept)
  if (length(lost)) {
    add(
      "BI-J06",
      "projections.linked",
      sprintf("the linked projection '%s' is not one that is kept", lost[[1L]]),
      paste(lost, collapse = ",")
    )
  }
  rows
}

# -- spatial -------------------------------------------------------------------

eng_spatial_issues <- function(id, eff, manifest) {
  sp <- eff$spatial
  if (!length(sp) || "spatial" %in% unlist(eff$content$exclude)) {
    return(list())
  }
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  have <- unlist(lapply(manifest$spatial$sections, function(s) {
    c(s$id, s$name)
  }))
  known <- if (length(unlist(sp$sections))) unlist(sp$sections) else have
  refs <- c(
    stats::setNames(
      lapply(sp$images, function(i) i$section),
      rep("spatial.images", length(sp$images))
    ),
    stats::setNames(
      as.list(names(sp$transform)),
      rep("spatial.transform", length(sp$transform))
    ),
    stats::setNames(
      as.list(names(sp$point)),
      rep("spatial.point", length(sp$point))
    ),
    stats::setNames(as.list(names(sp$roi)), rep("spatial.roi", length(sp$roi)))
  )
  asked <- unlist(sp$sections)
  for (s in setdiff(asked, have)) {
    if (length(have)) {
      add(
        "BI-P15",
        "spatial.sections",
        sprintf("the file has no section '%s'", s),
        paste0("section:", s)
      )
    }
  }
  if (length(have)) {
    for (k in seq_along(refs)) {
      s <- refs[[k]]
      if (!s %in% known) {
        add(
          "BI-P15",
          names(refs)[[k]],
          sprintf("'%s' is not a section that is kept", s),
          paste0("section:", s)
        )
      }
    }
  }
  if (length(sp$images)) {
    section <- vapply(sp$images, function(i) i$section, "")
    label <- trimws(vapply(sp$images, function(i) i$label, ""))
    key <- paste(section, label, sep = "\r")
    if (any(!nzchar(label))) {
      add(
        "BI-P12",
        "spatial.images",
        "an image has no label",
        "empty"
      )
    }
    for (k in unique(key[duplicated(key)])) {
      at <- which(key == k)[[1L]]
      add(
        "BI-P12",
        "spatial.images",
        sprintf(
          "two images of section '%s' are both called '%s'",
          section[[at]],
          label[[at]]
        ),
        paste(section[[at]], label[[at]], sep = "/")
      )
    }
  }
  rows
}

# -- analyses ------------------------------------------------------------------

eng_analysis_issues <- function(id, eff, st) {
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  a <- eff$analyses
  mode <- a$markers$mode %||% "none"
  if (isTRUE(a$pathways) && identical(mode, "none")) {
    add(
      "BI-A10",
      "analyses.pathways",
      "pathway analysis needs marker genes: compute them or import them first",
      "markers:none"
    )
  }
  if (isTRUE(a$percent_mt_ribo) && identical(st$counts, FALSE)) {
    add(
      "BI-A10",
      "analyses.percent_mt_ribo",
      "the share of mitochondrial and ribosomal genes needs a layer of whole-number counts, and the file has none",
      "counts:none"
    )
  }
  rows
}

# -- imported markers ------------------------------------------------------------

eng_marker_issues <- function(id, eff, manifest, st) {
  m <- eff$analyses$markers
  if (!identical(m$mode, "import")) {
    return(list())
  }
  rows <- list()
  add <- function(code, field, message, fact = "") {
    rows[[length(rows) + 1L]] <<- eng_issue(code, id, field, message, fact)
  }
  groups <- unlist(eff$meta$groups)
  group <- m$group
  if (!nzchar(trimws(m$method))) {
    add("BI-K15", "analyses.markers.method", "the method has no name", "empty")
  }
  if (!length(m$sources)) {
    add(
      "BI-K17",
      "analyses.markers.sources",
      "the method has no source",
      "none"
    )
    return(rows)
  }
  if (!group %in% groups) {
    add(
      "BI-K16",
      "analyses.markers.group",
      sprintf("'%s' is not one of the grouping columns", group),
      group
    )
    return(rows)
  }
  col <- Filter(function(c) identical(c$name, group), manifest$meta)[[1L]]
  levels <- eng_meta_levels_used(col)

  single <- Filter(function(s) identical(s$mapping, "single"), m$sources)
  multiple <- Filter(function(s) identical(s$mapping, "multiple"), m$sources)
  given <- vapply(single, function(s) s$level, "")
  if (!is.null(levels)) {
    for (lv in setdiff(given, levels)) {
      add(
        "BI-K13",
        "analyses.markers.sources",
        sprintf("'%s' is not a level of '%s'", lv, group),
        lv
      )
    }
  }
  for (lv in unique(given[duplicated(given)])) {
    add(
      "BI-K18",
      "analyses.markers.sources",
      sprintf("two sources are both for the level '%s'", lv),
      lv
    )
  }
  sets <- list()
  covered <- given
  known <- TRUE
  for (s in multiple) {
    f <- st$files[[s$file$path]]
    if (is.null(f)) {
      known <- FALSE
      next
    }
    if (!s$column %in% f$columns) {
      add(
        "BI-K14",
        "analyses.markers.sources",
        sprintf(
          "the table %s has no column '%s'",
          basename(s$file$path),
          s$column
        ),
        paste0(s$file$path, ":", s$column)
      )
    }
    sets[[length(sets) + 1L]] <- sort(unlist(f$columns))
    covered <- c(covered, unlist(f$levels))
  }
  if (
    length(sets) > 1L &&
      length(unique(lapply(sets, paste, collapse = "\r"))) > 1L
  ) {
    add(
      "BI-K14",
      "analyses.markers.sources",
      "the tables do not all have the same columns",
      "mismatched"
    )
  }
  if (known && !is.null(levels)) {
    missing <- setdiff(levels, covered)
    if (length(missing)) {
      shown <- utils::head(missing, 10L)
      add(
        "BI-K19",
        "analyses.markers.sources",
        sprintf(
          "No imported rows for: %s%s",
          paste(shown, collapse = ", "),
          if (length(missing) > 10L) ", ..." else ""
        ),
        paste(missing, collapse = ",")
      )
    }
  }
  rows
}

# -- the state of a source file --------------------------------------------------

#' The state of a source for `eng_issues()`, from the file system alone.
#'
#' @param source The recipe's `source`.
#' @param read_before `TRUE` when the data set was read once already, so a
#'   file that is gone has been moved rather than never been there.
#' @return `list(state, detail)`.
#' @noRd
eng_source_state <- function(source, read_before = FALSE) {
  if (identical(source$kind, "object")) {
    return(list(state = if (eng_object_exists(source$id)) "ok" else "missing"))
  }
  if (identical(source$kind, "example")) {
    return(list(state = "ok"))
  }
  path <- source$path
  if (!file.exists(path)) {
    return(list(state = if (read_before) "moved" else "missing"))
  }
  info <- file.info(path)
  if (isTRUE(info$isdir)) {
    if (!identical(source$format, "spatialdata")) {
      return(list(state = "directory"))
    }
  } else if (isTRUE(info$size == 0)) {
    return(list(state = "empty"))
  }
  if (file.access(path, 4L) != 0L) {
    return(list(state = "unreadable"))
  }
  if (length(eng_identity_changed(path, source$identity))) {
    return(list(state = "changed"))
  }
  list(state = "ok")
}
