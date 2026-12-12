# The two analysis steps that read only the expression blocks (spec 6.6.5):
# `analysis:percent_mt_ribo` (the share of each cell's transcripts that comes
# from mitochondrial and ribosomal genes) and `analysis:most_expressed` (the
# genes that make up most of the expression of each group). Neither opens the
# source: they read the fragments of the steps they depend on, assembled into a
# staged data set in a scratch directory.

# How many genes a group's most expressed table lists.
ENG_MOST_EXPRESSED_TOP <- 100L

# The metadata columns and gene lists of the percent step, by kind of gene.
ENG_PERCENT_KINDS <- list(
  mt = list(
    column = "percent_mt",
    list = "mitochondrial_genes",
    label = "mitochondrial"
  ),
  ribo = list(
    column = "percent_ribo",
    list = "ribosomal_genes",
    label = "ribosomal"
  )
)

# The fragments of `deps` (the step's dependencies, by name) assembled into a
# data set in `<dir>/scratch`. The caller removes `scratch` when done.
eng_staged_open <- function(ctx, deps = c("ingest", "expression")) {
  scratch <- file.path(ctx$dir, "scratch")
  dir.create(scratch, showWarnings = FALSE)
  staged <- file.path(scratch, "staged.cnx")
  cnxAssemble(
    staged,
    lapply(deps, function(d) file.path(ctx$deps[[d]], "fragment")),
    dataset = list(name = "staged")
  )
  manifest <- cnx_read_json(file.path(staged, "manifest.json"))
  list(
    ds = cnx_open_dataset(staged),
    scratch = scratch,
    expression = if (length(manifest$expression)) manifest$expression[[1L]]
  )
}

# A fragment writer for the cells of `ds`, closed again if `abort` is called.
eng_fragment_writer <- function(ctx, ds) {
  cnxWriter(
    file.path(ctx$dir, "fragment"),
    ds$cell_names(),
    fragment = TRUE,
    overwrite = TRUE
  )
}

# -- analysis:percent_mt_ribo ------------------------------------------------

# The gene names of a kind ("mt" or "ribo") for an organism and a nomenclature
# (`name`, or `id` for Ensembl identifiers).
eng_percent_genes <- function(kind, organism, nomenclature) {
  file <- sprintf(
    "genes_%s_%s_%s.tsv.gz",
    kind,
    organism,
    if (identical(nomenclature, "id")) "ensembl" else "name"
  )
  path <- system.file("extdata", file, package = "CerebroNexus")
  if (!nzchar(path)) {
    eng_abort(
      sprintf("the gene list %s is not in the package", file),
      class = "eng_bad_recipe"
    )
  }
  utils::read.delim(
    path,
    sep = "\t",
    header = FALSE,
    stringsAsFactors = FALSE
  )[[1L]]
}

# The rows of `features` that are genes of `list`: in the order of the list,
# the first feature of each name. Identifiers are compared without their
# version suffix.
eng_percent_rows <- function(features, list, nomenclature) {
  key <- if (identical(nomenclature, "id")) {
    sub("\\.[0-9]+$", "", features)
  } else {
    features
  }
  match(intersect(list, key), key)
}

# For each cell the sum over `rows[[kind]]` of the counts divided by the sum
# over all genes, from the blocks. The values must be counts (whole numbers):
# anything else makes the ratio mean nothing.
eng_percent_compute <- function(ds, rows, layer) {
  genes <- ds$gene_names()
  n_cells <- length(ds$cell_names())
  total <- numeric(n_cells)
  part <- lapply(rows, function(r) numeric(n_cells))
  step <- ENG_GROUPSTATS_BLOCK
  for (from in seq(1L, length(genes), by = step)) {
    at <- from:min(from + step - 1L, length(genes))
    x <- ds$expression(genes[at])
    v <- if (methods::is(x, "sparseMatrix")) {
      methods::as(methods::as(x, "generalMatrix"), "CsparseMatrix")@x
    } else {
      as.vector(x)
    }
    if (any(v < 0 | v != round(v))) {
      eng_abort(
        sprintf(
          "the expression layer %s holds values that are not counts; set expression.layer to a layer of raw counts, or switch percent_mt_ribo off",
          deparse(layer)
        ),
        class = "eng_bad_recipe"
      )
    }
    total <- total + as.numeric(Matrix::colSums(x))
    for (kind in names(rows)) {
      mine <- match(rows[[kind]], at, nomatch = 0L)
      mine <- mine[mine > 0L]
      if (length(mine)) {
        part[[kind]] <- part[[kind]] +
          as.numeric(Matrix::colSums(x[mine, , drop = FALSE]))
      }
    }
  }
  lapply(part, function(p) ifelse(total > 0, p / total, NA_real_))
}

eng_run_percent_mt_ribo <- function(ctx) {
  organism <- ctx$dataset$organism
  if (
    !(is.character(organism) && length(organism) == 1L) ||
      !(organism %in% c("hg", "mm"))
  ) {
    eng_abort(
      sprintf(
        "percent_mt_ribo has gene lists for human (hg) and mouse (mm) only; the organism is %s",
        if (is.null(organism)) "not set" else deparse(organism)
      ),
      class = "eng_bad_recipe"
    )
  }
  nomenclature <- ctx$dataset$expression$nomenclature %||% "name"
  staged <- eng_staged_open(ctx, "expression")
  on.exit(unlink(staged$scratch, recursive = TRUE), add = TRUE)
  ds <- staged$ds
  features <- ds$gene_names()
  found <- lapply(names(ENG_PERCENT_KINDS), function(kind) {
    eng_percent_rows(
      features,
      eng_percent_genes(kind, organism, nomenclature),
      nomenclature
    )
  })
  names(found) <- names(ENG_PERCENT_KINDS)
  has <- vapply(found, length, 0L) > 0L
  notes <- character()
  for (kind in names(found)[!has]) {
    notes <- c(
      notes,
      sprintf(
        "no %s genes in the data set; no %s column",
        ENG_PERCENT_KINDS[[kind]]$label,
        ENG_PERCENT_KINDS[[kind]]$column
      )
    )
  }
  values <- if (any(has)) {
    eng_percent_compute(ds, found[has], staged$expression$layer)
  } else {
    list()
  }

  w <- eng_fragment_writer(ctx, ds)
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)
  lists <- list()
  for (kind in names(values)) {
    w$add_meta(ENG_PERCENT_KINDS[[kind]]$column, values[[kind]])
    lists[[ENG_PERCENT_KINDS[[kind]]$list]] <- features[found[[kind]]]
  }
  if (length(lists)) {
    w$add_gene_lists(lists)
  }
  w$finalize()
  ok <- TRUE
  writeBin(
    charToRaw(enc2utf8(paste0(
      cnx_to_json(list(
        layer = staged$expression$layer,
        genes_found = as.list(vapply(found, length, 0L)),
        left_out = I(notes)
      )),
      "\n"
    ))),
    file.path(ctx$dir, "analysis.json")
  )
  invisible(NULL)
}

# -- analysis:most_expressed -------------------------------------------------

# The table of a group: for each level that has cells, the `top` genes with the
# largest share of the level's summed expression (the mean over the level's
# cells of a gene, divided by the sum of those means over all genes). For a
# layer of raw counts this is the share of the level's transcripts. Ties keep
# the order of the genes.
eng_most_expressed_table <- function(
  mean,
  genes,
  levels,
  column,
  top = ENG_MOST_EXPRESSED_TOP
) {
  parts <- list()
  kept <- character()
  for (j in seq_along(levels)) {
    m <- mean[, j]
    total <- sum(m)
    if (is.na(total) || total <= 0) {
      next
    }
    share <- m / total
    pick <- utils::head(order(-share, seq_along(share)), top)
    kept <- c(kept, levels[[j]])
    parts[[length(parts) + 1L]] <- data.frame(
      level = rep(levels[[j]], length(pick)),
      gene = genes[pick],
      pct = share[pick],
      stringsAsFactors = FALSE
    )
  }
  out <- if (length(parts)) {
    do.call(rbind, parts)
  } else {
    data.frame(level = character(), gene = character(), pct = numeric())
  }
  out$level <- factor(out$level, levels = kept)
  names(out)[[1L]] <- column
  out
}

eng_run_most_expressed <- function(ctx) {
  column <- ctx$dataset$meta$main_group
  if (!(is.character(column) && length(column) == 1L)) {
    eng_abort(
      "most_expressed needs the main grouping column (meta.main_group)",
      class = "eng_bad_recipe"
    )
  }
  staged <- eng_staged_open(ctx)
  on.exit(unlink(staged$scratch, recursive = TRUE), add = TRUE)
  ds <- staged$ds
  if (!(column %in% ds$meta_names())) {
    eng_abort(
      sprintf("the staged data has no column %s", column),
      class = "eng_bad_recipe"
    )
  }
  values <- ds$meta(column)
  if (!is.factor(values)) {
    eng_abort(
      sprintf("column %s is numeric and cannot be a grouping column", column),
      class = "eng_bad_recipe"
    )
  }
  # the statistics the expression pass counted, else counted from the blocks
  mean <- tryCatch(
    ds$group_stats(column, "mean"),
    cnx_missing_stats = function(e) NULL
  )
  if (is.null(mean)) {
    mean <- eng_groupstats_compute(ds, values)$mean
    kept <- !is.na(mean)
    mean[kept] <- cnx_round_f32(mean[kept])
  }
  table <- eng_most_expressed_table(
    mean,
    ds$gene_names(),
    levels(values),
    column
  )

  w <- eng_fragment_writer(ctx, ds)
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)
  w$add_table(
    "most_expressed_genes",
    list(group = column),
    table,
    metric = "share_of_expression",
    group_by = column
  )
  w$finalize()
  ok <- TRUE
  invisible(NULL)
}
