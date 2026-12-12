#!/usr/bin/env Rscript
# SP-06: Moran's I of a gene on a section, worked out by the OLD function
# `morans_i()` (inst/viewer/spatial/func_spatial_helpers.R, extracted by name,
# never sourced as a whole) on the cells and coordinates of a CNX data set, with
# the old page's rule for large sections: more than 2000 cells are cut to 2000
# with `set.seed(42); sort(sample(...))`.
#
# Usage:
#   Rscript tools/reference/capture_moran.R <repo root> <folder of .cnx data sets> <out dir> [name ...]
#
# Writes <out dir>/<data set>.json: for up to three sections of the data set
# (the section with the most of the fixed reference cells of
# tests/reference/<name>.json, the first, and the last), the gene with the most
# non-zero cells among the reference genes, and the old score (7 digits).
# The reference the browser and R must agree with to 1e-6 (SPT-C-07).
#
# The old page took the cells of a section in the order of its coordinate table;
# here a section's cells are in ascending row order, which is the order the new
# page samples in, so on a section of more than 2000 cells the two can differ
# when the old order was not ascending (the data sets here were written from the
# old tables in that order).

suppressMessages({
  library(jsonlite)
})

args <- commandArgs(trailingOnly = TRUE)
if (length(args) < 3L) {
  stop("usage: capture_moran.R <repo root> <cnx folder> <out dir> [name ...]")
}
root <- args[[1L]]
folder <- args[[2L]]
out <- args[[3L]]
names_ <- if (length(args) > 3L) {
  args[-(1:3)]
} else {
  c(
    "visium-breast",
    "visium-dlpfc",
    "visium-mouse_brain",
    "visium-prostate",
    "xenium-prime",
    "cosmx",
    "ms",
    "eae",
    "allen"
  )
}

# the old function, by name
old <- new.env()
for (e in parse(
  file.path(root, "inst", "viewer", "spatial", "func_spatial_helpers.R"),
  keep.source = FALSE
)) {
  if (
    is.call(e) &&
      identical(e[[1L]], as.name("<-")) &&
      identical(as.character(e[[2L]]), "morans_i")
  ) {
    eval(e, old)
  }
}
stopifnot(is.function(old$morans_i))

suppressMessages(pkgload::load_all(root, quiet = TRUE))
dir.create(out, recursive = TRUE, showWarnings = FALSE)

for (name in names_) {
  ds <- cnx_open_dataset(file.path(folder, paste0(name, ".cnx")))
  ref <- jsonlite::fromJSON(
    file.path(root, "tests", "reference", paste0(name, ".json")),
    simplifyVector = FALSE
  )
  fixed <- unlist(ref$expression$cell_index_1based) - 1L
  nnz <- vapply(
    ref$expression$genes,
    function(g) {
      ref$expression$values[[g]]$nnz
    },
    0
  )
  gene <- unlist(ref$expression$genes)[which.max(nnz)]
  secs <- ds$manifest$spatial$sections
  hits <- vapply(
    secs,
    function(s) sum(fixed %in% ds$read(s$rows)),
    0L
  )
  pick <- unique(c(which.max(hits), 1L, length(secs)))
  rows_out <- list()
  for (i in pick) {
    s <- ds$section(secs[[i]]$name)
    values <- ds$expression(
      gene,
      rows = s$rows,
      form = "dense",
      expr = s$expr_id
    )[1L, ]
    n <- length(values)
    idx <- seq_len(n)
    if (n > 2000L) {
      set.seed(42)
      idx <- sort(sample(idx, 2000L))
    }
    score <- old$morans_i(s$xy[idx, 1L], s$xy[idx, 2L], values[idx], k = 6)
    cat(sprintf(
      "%s section %s (%s) gene %s: n=%d used=%d I=%s\n",
      name,
      s$id,
      s$name,
      gene,
      n,
      length(idx),
      format(score, digits = 10)
    ))
    rows_out[[length(rows_out) + 1L]] <- list(
      section = s$id,
      section_name = s$name,
      gene = gene,
      of = n,
      n = length(idx),
      value = if (is.na(score)) NULL else score
    )
  }
  writeLines(
    jsonlite::toJSON(
      list(dataset = name, moran = rows_out),
      auto_unbox = TRUE,
      digits = NA,
      null = "null",
      pretty = TRUE
    ),
    file.path(out, paste0(name, ".json"))
  )
}
