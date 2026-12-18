# The `analysis:markers` and `analysis:pathways` steps (spec 6.6.6). Neither
# opens the source. Seurat's own `FindAllMarkers()` needs a Seurat object, so
# the markers step builds the smallest one it can from the staged expression
# (decision 19: the conversion happens inside the analysis, nowhere else).

# The name the marker tables carry as their method, and Seurat's settings for
# them. They are constants of the step (they enter its key).
ENG_MARKER_METHOD <- "cerebro_seurat"
ENG_MARKER_SETTINGS <- list(
  only_pos = TRUE,
  min_pct = 0.70,
  thresh_logFC = 0.25,
  thresh_p_val = 0.01,
  test = "wilcox"
)

# The Enrichr databases the pathways step asks, the adjusted p-value it keeps,
# the most terms it keeps per database and group level.
ENG_ENRICHR_DATABASES <- c(
  "GO_Biological_Process_2026",
  "GO_Cellular_Component_2026",
  "GO_Molecular_Function_2026",
  "KEGG_2026",
  "Reactome_Pathways_2024",
  "WikiPathways_2024_Human",
  "MSigDB_Hallmark_2020",
  "Human_Gene_Atlas",
  "Mouse_Gene_Atlas"
)
ENG_ENRICHR_SETTINGS <- list(adj_p_cutoff = 0.05, max_terms = 100L)

# Where Enrichr is. Not a recipe field and not in the key: the same request
# gives the same answer wherever it is asked (tests point it at a stand-in).
eng_enrichr_url <- function() {
  getOption("cerebro.enrichr_url", "https://maayanlab.cloud/Enrichr")
}

eng_need_package <- function(package, why) {
  if (!requireNamespace(package, quietly = TRUE)) {
    eng_abort(
      sprintf("the package %s is needed %s", package, why),
      class = "eng_missing_package"
    )
  }
  invisible(NULL)
}

# -- analysis:markers --------------------------------------------------------

# A Seurat object of the staged expression and the grouping columns `columns`:
# one assay "RNA" whose `data` layer is the staged layer. Seurat does not take
# underscores in feature names, so they are written as dashes here and put
# back in the results.
eng_seurat_from_staged <- function(ds, columns) {
  genes <- ds$gene_names()
  safe <- gsub("_", "-", genes, fixed = TRUE)
  if (anyDuplicated(safe)) {
    eng_abort(
      sprintf(
        "feature names %s and %s differ only by an underscore; Seurat cannot tell them apart",
        deparse(genes[[which(duplicated(safe))[[1L]]]]),
        deparse(genes[[match(safe[duplicated(safe)][[1L]], safe)]])
      ),
      class = "eng_bad_source"
    )
  }
  cells <- ds$cell_names()
  x <- ds$expression(genes)
  x <- methods::as(methods::as(x, "generalMatrix"), "CsparseMatrix")
  dimnames(x) <- list(safe, cells)
  meta <- data.frame(row.names = cells)
  for (column in columns) {
    meta[[column]] <- ds$meta(column)
  }
  # an assay with a `data` layer only has no counts to total up, which
  # SeuratObject says with a warning
  object <- withCallingHandlers(
    SeuratObject::CreateSeuratObject(
      SeuratObject::CreateAssay5Object(data = x),
      assay = "RNA",
      meta.data = meta
    ),
    warning = function(w) {
      if (grepl("layer", conditionMessage(w))) {
        invokeRestart("muffleWarning")
      }
    }
  )
  list(
    object = object,
    genes = stats::setNames(genes, safe)
  )
}

# The marker table of one grouping column, as `getMarkerGenes()` makes it, or
# NULL when the column has no two levels to compare.
eng_markers_of_column <- function(staged, ds, column, organism) {
  values <- ds$meta(column)
  values[values == CNX_NA_LEVEL] <- NA
  # the cells without a group take no part: they are taken out of the object,
  # not left in it with no identity
  keep <- !is.na(values)
  values <- droplevels(values[keep])
  if (nlevels(values) < 2L) {
    return(NULL)
  }
  object <- staged$object
  if (!all(keep)) {
    object <- object[, which(keep)]
  }
  object[[column]] <- values
  SeuratObject::Idents(object) <- column
  s <- ENG_MARKER_SETTINGS
  # "No DE genes identified" is the answer, not a problem: the table is empty
  res <- withCallingHandlers(
    suppressMessages(Seurat::FindAllMarkers(
      object,
      assay = "RNA",
      only.pos = s$only_pos,
      min.pct = s$min_pct,
      logfc.threshold = s$thresh_logFC,
      return.thresh = s$thresh_p_val,
      test.use = s$test,
      verbose = FALSE
    )),
    warning = function(w) {
      if (
        grepl("No DE genes identified|No features pass", conditionMessage(w))
      ) {
        invokeRestart("muffleWarning")
      }
    }
  )
  rownames(res) <- NULL
  if (!nrow(res)) {
    cols <- c(
      "p_val",
      "avg_log2FC",
      "pct.1",
      "pct.2",
      "p_val_adj"
    )
    res <- data.frame(
      factor(character(), levels = levels(values)),
      character(),
      matrix(numeric(), 0L, length(cols), dimnames = list(NULL, cols))
    )
    names(res)[1:2] <- c(column, "gene")
    return(list(table = res, status = "no_markers_found"))
  }
  res$gene <- unname(staged$genes[res$gene])
  if (organism %in% c("hg", "mm")) {
    res$on_cell_surface <- res$gene %in% cell_surface_genes[[organism]]
  }
  names(res)[names(res) == "cluster"] <- column
  first <- c(column, "gene")
  res <- res[, c(first, setdiff(names(res), first)), drop = FALSE]
  list(table = res, status = "ok")
}

eng_run_markers <- function(ctx) {
  eng_need_package("Seurat", "to find marker genes")
  groups <- as.character(unlist(ctx$dataset$meta$groups))
  if (!length(groups)) {
    eng_abort(
      "marker genes need at least one grouping column (meta.groups)",
      class = "eng_bad_recipe"
    )
  }
  organism <- ctx$dataset$organism %||% "other"
  stage <- eng_staged_open(ctx)
  on.exit(unlink(stage$scratch, recursive = TRUE), add = TRUE)
  ds <- stage$ds
  absent <- setdiff(groups, ds$meta_names())
  if (length(absent)) {
    eng_abort(
      sprintf(
        "the staged data has no column %s",
        paste(absent, collapse = ", ")
      ),
      class = "eng_bad_recipe"
    )
  }
  for (column in groups) {
    if (!is.factor(ds$meta(column))) {
      eng_abort(
        sprintf("column %s is numeric and cannot be a grouping column", column),
        class = "eng_bad_recipe"
      )
    }
  }
  staged <- eng_seurat_from_staged(ds, character())
  results <- list()
  notes <- character()
  for (column in groups) {
    found <- eng_markers_of_column(staged, ds, column, organism)
    if (is.null(found)) {
      notes <- c(
        notes,
        sprintf("%s has fewer than two groups; no marker genes", column)
      )
    } else {
      results[[column]] <- found
    }
  }

  w <- eng_fragment_writer(ctx, ds)
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)
  for (column in names(results)) {
    w$add_table(
      "marker_genes",
      list(method = ENG_MARKER_METHOD, group = column),
      results[[column]]$table,
      status = results[[column]]$status,
      group_by = column
    )
  }
  w$finalize()
  ok <- TRUE
  eng_write_analysis_json(ctx, list(layer = stage$expression$layer), notes)
  invisible(NULL)
}

# What a step tells beside its fragment: a few facts and what it left out.
eng_write_analysis_json <- function(ctx, facts, notes) {
  writeBin(
    charToRaw(enc2utf8(paste0(
      cnx_to_json(c(facts, list(left_out = I(notes)))),
      "\n"
    ))),
    file.path(ctx$dir, "analysis.json")
  )
  invisible(NULL)
}

# -- analysis:pathways -------------------------------------------------------

# The table of one group level from Enrichr: the databases' terms that pass
# the adjusted p-value, at most `max_terms` of each database.
eng_enrichr_terms <- function(answer, databases, settings) {
  parts <- lapply(names(answer), function(db) {
    kept <- answer[[db]][
      answer[[db]]$Adjusted.P.value <= settings$adj_p_cutoff,
      ,
      drop = FALSE
    ]
    if (!nrow(kept)) {
      return(NULL)
    }
    kept$db <- db
    if (nrow(kept) > settings$max_terms) {
      ord <- order(kept$Adjusted.P.value, na.last = NA)
      if (settings$max_terms < 1L) {
        ord <- integer()
      } else if (length(ord) > settings$max_terms) {
        cutoff <- kept$Adjusted.P.value[ord[settings$max_terms]]
        ord <- ord[kept$Adjusted.P.value[ord] <= cutoff]
      }
      kept <- kept[ord, , drop = FALSE]
    }
    kept
  })
  parts <- Filter(Negate(is.null), parts)
  if (length(parts)) do.call(rbind, parts) else NULL
}

# Ask Enrichr about `genes`: up to three attempts, each answer checked. An
# unreachable server or a wrong answer is an error that names the address; it
# never turns into "no pathways".
eng_enrichr_ask <- function(genes, databases, url) {
  last <- NULL
  for (attempt in 1:3) {
    answer <- tryCatch(
      .send_enrichr_query(genes, databases = databases, URL_API = url),
      error = function(e) e
    )
    if (inherits(answer, "error")) {
      last <- conditionMessage(answer)
      next
    }
    if (
      is.list(answer) &&
        identical(names(answer), databases) &&
        all(vapply(
          answer,
          function(a) "Adjusted.P.value" %in% colnames(a),
          NA
        ))
    ) {
      return(answer)
    }
    last <- "the answer is not in the expected format"
  }
  eng_abort(
    sprintf("Enrichr at %s did not answer: %s", url, last),
    class = "eng_enrichr_failed"
  )
}

# Stops with a clear message when `url` cannot be reached, before any query.
eng_enrichr_check <- function(url) {
  reached <- tryCatch(
    {
      httr::HEAD(url, httr::timeout(15))
      TRUE
    },
    error = function(e) conditionMessage(e)
  )
  if (!isTRUE(reached)) {
    eng_abort(
      sprintf(
        "Enrichr at %s cannot be reached (is there a network connection?): %s",
        url,
        reached
      ),
      class = "eng_enrichr_unreachable"
    )
  }
  invisible(NULL)
}

# The marker tables of `method` in a fragment: `tables`, a list by group of
# list(table, status), and the `cells` of the fragment.
eng_marker_tables <- function(fragment, method, scratch) {
  path <- file.path(scratch, "markers.cnx")
  cnxAssemble(path, list(fragment), dataset = list(name = "markers"))
  ds <- cnx_open_dataset(path)
  tables <- cnx_read_json(file.path(path, "manifest.json"))$tables
  out <- list()
  for (t in tables) {
    if (identical(t$kind, "marker_genes") && identical(t$key$method, method)) {
      out[[t$key$group]] <- list(
        table = ds$table(
          "marker_genes",
          list(method = method, group = t$key$group)
        ),
        status = t$status %||% "ok"
      )
    }
  }
  list(tables = out, cells = ds$cell_names())
}

eng_run_pathways <- function(ctx) {
  eng_need_package("httr", "to ask Enrichr")
  markers <- ctx$dataset$analyses$markers
  from <- if (identical(markers$mode, "import")) {
    "attach"
  } else {
    "analysis:markers"
  }
  method <- if (identical(markers$mode, "import")) {
    markers$method
  } else {
    ENG_MARKER_METHOD
  }
  dir <- ctx$deps[[from]]
  if (is.null(dir)) {
    eng_abort(
      "enriched pathways need marker genes: compute them or import a table",
      class = "eng_bad_recipe"
    )
  }
  scratch <- file.path(ctx$dir, "scratch")
  dir.create(scratch, showWarnings = FALSE)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  staged <- eng_marker_tables(file.path(dir, "fragment"), method, scratch)
  found <- staged$tables
  if (!length(found)) {
    eng_abort(
      sprintf("there are no marker genes of method %s to look up", method),
      class = "eng_bad_recipe"
    )
  }
  url <- eng_enrichr_url()
  databases <- ENG_ENRICHR_DATABASES
  settings <- ENG_ENRICHR_SETTINGS
  results <- list()
  checked <- FALSE
  for (column in names(found)) {
    table <- found[[column]]$table
    levels <- if (is.factor(table[[column]])) {
      lv <- levels(table[[column]])
      lv[lv %in% table[[column]]]
    } else {
      unique(as.character(table[[column]]))
    }
    if (!identical(found[[column]]$status, "ok") || !length(levels)) {
      results[[column]] <- list(table = NULL, levels = levels)
      next
    }
    if (!checked) {
      eng_enrichr_check(url)
      checked <- TRUE
    }
    per_level <- list()
    for (level in levels) {
      genes <- table$gene[as.character(table[[column]]) == level]
      answer <- eng_enrichr_ask(genes, databases, url)
      terms <- eng_enrichr_terms(answer, databases, settings)
      if (!is.null(terms)) {
        terms[[column]] <- level
        per_level[[level]] <- terms
      }
    }
    results[[column]] <- list(
      table = if (length(per_level)) {
        do.call(rbind, per_level)
      },
      levels = levels
    )
  }

  w <- cnxWriter(
    file.path(ctx$dir, "fragment"),
    staged$cells,
    fragment = TRUE,
    overwrite = TRUE
  )
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)
  for (column in names(results)) {
    table <- results[[column]]$table
    status <- if (is.null(table)) "no_pathways_found" else "ok"
    if (is.null(table)) {
      table <- data.frame(
        factor(character(), levels = results[[column]]$levels),
        factor(character(), levels = databases)
      )
      names(table) <- c(column, "db")
    } else {
      present <- results[[column]]$levels[
        results[[column]]$levels %in% table[[column]]
      ]
      table[[column]] <- factor(table[[column]], levels = present)
      table[["db"]] <- factor(table[["db"]], levels = databases)
      first <- c(column, "db")
      table <- table[, c(first, setdiff(names(table), first)), drop = FALSE]
      rownames(table) <- NULL
    }
    w$add_table(
      "enriched_pathways",
      list(method = paste0(method, "_enrichr"), group = column),
      table,
      status = status,
      group_by = column
    )
  }
  w$finalize()
  ok <- TRUE
  eng_write_analysis_json(ctx, list(url = url), character())
  invisible(NULL)
}
