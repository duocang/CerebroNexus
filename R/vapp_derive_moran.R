# Moran's I of one gene over the cells of one spatial section (spec 9.3).
#
# How clustered the gene's expression is in the plane: close to +1 when high and
# low cells sit in patches, close to 0 for a random pattern. The weights are the
# symmetric `k` nearest neighbours of each cell, each cell's weights summing to
# one. The neighbour search is quadratic, so a section of more than
# `VAPP_MORAN_MAX_CELLS` cells is cut down to that many, chosen with a fixed seed
# so that the same request has the same answer.

VAPP_MORAN_MAX_CELLS <- 2000L
VAPP_MORAN_K <- 6L
VAPP_MORAN_SEED <- 42L

# `params` in the form that makes equal requests equal: the section by its id,
# the gene named.
vapp_moran_canonical <- function(params, dataset) {
  sections <- dataset$manifest$spatial$sections
  gene <- params$gene
  at <- if (is.character(params$section) && length(params$section) == 1L) {
    match(
      params$section,
      c(
        vapply(sections, function(s) s$id, ""),
        vapply(sections, function(s) s$name, "")
      )
    )
  } else {
    NA_integer_
  }
  if (is.na(at) || length(sections) == 0L) {
    vapp_derive_error(
      "`section` must be the id or the name of a spatial section",
      "vapp_derive_bad_params"
    )
  }
  section <- sections[[(at - 1L) %% length(sections) + 1L]]
  if (!is.character(gene) || length(gene) != 1L || is.na(gene)) {
    vapp_derive_error("`gene` must be one gene name", "vapp_derive_bad_params")
  }
  if (!gene %in% dataset$gene_names(section$expr_id)) {
    vapp_derive_error(
      sprintf("the gene %s is not in the section's features", gene),
      "vapp_derive_bad_params"
    )
  }
  list(gene = gene, section = section$id, name = section$name)
}

# The cells the statistic is worked out on: all, or a sample in the section's
# own order. The random generator of the process is left as it was found.
vapp_moran_sample <- function(n) {
  if (n <= VAPP_MORAN_MAX_CELLS) {
    return(seq_len(n))
  }
  had <- exists(".Random.seed", envir = globalenv(), inherits = FALSE)
  old <- if (had) get(".Random.seed", envir = globalenv())
  on.exit(
    if (had) {
      assign(".Random.seed", old, envir = globalenv())
    } else if (exists(".Random.seed", envir = globalenv(), inherits = FALSE)) {
      rm(".Random.seed", envir = globalenv())
    },
    add = TRUE
  )
  set.seed(VAPP_MORAN_SEED)
  sort(sample.int(n, VAPP_MORAN_MAX_CELLS))
}

# Moran's I of `values` at the points (`x`, `y`). `NA` when there are too few
# points for `k` neighbours, 0 when the values are all equal.
vapp_morans_i <- function(x, y, values, k = VAPP_MORAN_K) {
  ok <- is.finite(x) & is.finite(y) & is.finite(values)
  x <- as.numeric(x[ok])
  y <- as.numeric(y[ok])
  values <- as.numeric(values[ok])
  n <- length(values)
  if (n < k + 1L) {
    return(NA_real_)
  }
  if (stats::sd(values) == 0) {
    return(0)
  }
  d <- (outer(x, x, "-"))^2 + (outer(y, y, "-"))^2
  diag(d) <- Inf
  # the k nearest of each cell, the nearer first, equals by position
  near <- t(apply(d, 1L, function(r) order(r)[seq_len(k)]))
  from <- rep(seq_len(n), times = k)
  to <- as.vector(near)
  # an edge from either side is one edge
  lo <- pmin(from, to)
  hi <- pmax(from, to)
  keep <- !duplicated(as.numeric(lo) + (as.numeric(hi) - 1) * n)
  lo <- lo[keep]
  hi <- hi[keep]
  deg <- tabulate(c(lo, hi), nbins = n)
  inv <- ifelse(deg > 0L, 1 / deg, 0)
  z <- values - mean(values)
  (n / sum(deg > 0L)) * sum((inv[lo] + inv[hi]) * z[lo] * z[hi]) / sum(z^2)
}

# The answer as the page receives it: `value` (`null` when there are too few
# cells), `n` cells used and `of` cells in the section.
vapp_moran_work <- function(dataset, canonical) {
  section <- dataset$section(canonical$name)
  values <- dataset$expression(
    canonical$gene,
    rows = section$rows,
    form = "dense",
    expr = section$expr_id
  )[1L, ]
  use <- vapp_moran_sample(length(section$rows))
  value <- vapp_morans_i(
    section$xy[use, 1L],
    section$xy[use, 2L],
    values[use]
  )
  list(
    value = if (is.na(value)) NULL else value,
    n = length(use),
    of = length(section$rows)
  )
}

# The answer, from the file it is kept in when it was worked out before.
vapp_moran_result <- function(dataset, file, canonical) {
  if (!file.exists(file)) {
    dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
    tmp <- paste0(file, ".tmp")
    on.exit(unlink(tmp), add = TRUE)
    writeLines(
      as.character(jsonlite::toJSON(
        vapp_moran_work(dataset, canonical),
        auto_unbox = TRUE,
        digits = NA,
        null = "null"
      )),
      tmp
    )
    if (!file.rename(tmp, file)) {
      vapp_derive_error("cannot write the result")
    }
  }
  jsonlite::fromJSON(file, simplifyVector = TRUE)
}
