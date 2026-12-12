# The `groupstats` step (spec 6.6): the statistics of a grouping column added
# after the `expression` step wrote its blocks. The column comes from the
# staging fragment and the values from the expression blocks, so the source
# file is not opened. The result is a fragment of its own: the column and its
# statistics under the name of the feature space (`cnx_w_add_group_stats()`).

# How many stored values are read from the blocks at a time. A block takes
# about 60 bytes for each value while it is summed (the values, their rows,
# the sparse matrix made of them and its `!= 0` copy), so 2^25 values are
# about 2 GB, whatever the number of cells is.
ENG_GROUPSTATS_VALUES <- 2^25

# Splits the genes into runs of neighbours whose stored values add up to at
# most `budget` (a gene with more is a run of its own), as 1-based index
# vectors.
eng_groupstats_runs <- function(nnz, budget = ENG_GROUPSTATS_VALUES) {
  runs <- list()
  from <- 1L
  total <- 0
  for (g in seq_along(nnz)) {
    if (g > from && total + nnz[[g]] > budget) {
      runs[[length(runs) + 1L]] <- from:(g - 1L)
      from <- g
      total <- 0
    }
    total <- total + nnz[[g]]
  }
  if (length(nnz)) {
    runs[[length(runs) + 1L]] <- from:length(nnz)
  }
  runs
}

# The column name of a step called "groupstats:<column>".
eng_groupstats_column <- function(name) {
  sub("^groupstats:", "", name)
}

eng_run_groupstats <- function(ctx) {
  column <- eng_groupstats_column(ctx$name)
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
  expression <- staged$expression$name
  stats <- eng_groupstats_compute(ds, values)

  w <- eng_fragment_writer(ctx, ds)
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
  for (at in eng_groupstats_runs(ds$gene_stats()$nnz)) {
    x <- ds$expression(genes[at])
    mean[at, ] <- as.matrix(x %*% indicator)
    pct[at, ] <- as.matrix((x != 0) %*% indicator)
  }
  list(
    mean = sweep(mean, 2L, size, "/"),
    pct = sweep(pct, 2L, size, "/")
  )
}
