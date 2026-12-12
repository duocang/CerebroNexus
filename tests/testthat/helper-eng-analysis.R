# A fragment directory of the `expression` step (and of `ingest`), written by
# hand so the analysis steps can be run on known numbers.
analysis_deps <- function(
  counts,
  groups = NULL,
  layer = "counts",
  stats_for = NULL,
  env = parent.frame()
) {
  root <- withr::local_tempdir(.local_envir = env)
  cells <- colnames(counts)
  expr_dir <- file.path(root, "expression")
  dir.create(expr_dir)
  w <- cnxWriter(file.path(expr_dir, "fragment"), cells, fragment = TRUE)
  for (column in stats_for) {
    w$add_meta(column, groups[[column]], group = TRUE)
  }
  w$write_expression(counts, name = "RNA", layer = layer)
  w$finalize()
  ingest_dir <- file.path(root, "ingest")
  dir.create(ingest_dir)
  v <- cnxWriter(file.path(ingest_dir, "fragment"), cells, fragment = TRUE)
  for (column in names(groups)) {
    v$add_meta(column, groups[[column]])
  }
  v$finalize()
  list(ingest = ingest_dir, expression = expr_dir)
}

analysis_ctx <- function(deps, dataset, name, env = parent.frame()) {
  list(
    name = name,
    dataset = dataset,
    dir = withr::local_tempdir(.local_envir = env),
    deps = deps
  )
}

# Counts with mitochondrial, ribosomal and other genes; the cells of the third
# group have none of the mitochondrial ones.
percent_counts <- function(genes, n_cells = 12L, seed = 1L) {
  set.seed(seed)
  m <- matrix(
    stats::rpois(length(genes) * n_cells, 3),
    length(genes),
    n_cells,
    dimnames = list(genes, paste0("c", seq_len(n_cells)))
  )
  methods::as(methods::as(m, "generalMatrix"), "CsparseMatrix")
}

fragment_dataset <- function(dirs, env = parent.frame()) {
  path <- file.path(withr::local_tempdir(.local_envir = env), "x.cnx")
  cnxAssemble(path, dirs, dataset = list(name = "x"))
  path
}
