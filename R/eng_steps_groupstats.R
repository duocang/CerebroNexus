# The `groupstats` step (spec 6.6): the statistics of a grouping column added
# after the `expression` step wrote its blocks. The column comes from the
# staging fragment and the values from the expression blocks, so the source
# file is not opened. The result is a fragment of its own: the column and its
# statistics under the name of the feature space (`cnx_w_add_group_stats()`).

# How many genes are read from the blocks at a time.
ENG_GROUPSTATS_BLOCK <- 256L

# The column name of a step called "groupstats:<column>".
eng_groupstats_column <- function(name) {
  sub("^groupstats:", "", name)
}

eng_run_groupstats <- function(ctx) {
  column <- eng_groupstats_column(ctx$name)
  scratch <- file.path(ctx$dir, "scratch")
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  dir.create(scratch)
  staged <- file.path(scratch, "staged.cnx")
  cnxAssemble(
    staged,
    list(
      file.path(ctx$deps$ingest, "fragment"),
      file.path(ctx$deps$expression, "fragment")
    ),
    dataset = list(name = "staged")
  )
  ds <- cnx_open_dataset(staged)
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
  expression <- cnx_read_json(file.path(staged, "manifest.json"))$expression[[
    1L
  ]]$name
  stats <- eng_groupstats_compute(ds, values)

  w <- cnxWriter(
    file.path(ctx$dir, "fragment"),
    ds$cell_names(),
    fragment = TRUE,
    overwrite = TRUE
  )
  ok <- FALSE
  on.exit(if (!ok) try(w$abort(), silent = TRUE), add = TRUE, after = FALSE)
  w$add_meta(column, values, group = TRUE)
  w$add_group_stats(expression, column, stats$mean, stats$pct)
  w$finalize()
  ok <- TRUE
  invisible(NULL)
}

# Mean value and share of cells with a value, per gene and level, from the
# blocks: genes x levels, a level without cells is NaN (as the expression
# step writes it).
eng_groupstats_compute <- function(ds, values) {
  genes <- ds$gene_names()
  codes <- as.integer(values)
  n_levels <- nlevels(values)
  indicator <- Matrix::sparseMatrix(
    i = seq_along(codes),
    j = codes,
    x = 1,
    dims = c(length(codes), n_levels)
  )
  size <- tabulate(codes, nbins = n_levels)
  mean <- matrix(0, length(genes), n_levels)
  pct <- matrix(0, length(genes), n_levels)
  for (from in seq(1L, length(genes), by = ENG_GROUPSTATS_BLOCK)) {
    at <- from:min(from + ENG_GROUPSTATS_BLOCK - 1L, length(genes))
    x <- ds$expression(genes[at])
    mean[at, ] <- as.matrix(x %*% indicator)
    pct[at, ] <- as.matrix((x != 0) %*% indicator)
  }
  list(
    mean = sweep(mean, 2L, size, "/"),
    pct = sweep(pct, 2L, size, "/")
  )
}
