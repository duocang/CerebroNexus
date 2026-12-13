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

# The cells the statistic is worked out on may be only those of some levels of
# metadata columns (a sample, a ROI, a split level of the panel in view): `only`
# is a list of `column`/`level` pairs, each a categorical column of the data set
# and a level it has. Sorted by column, so that equal requests are equal.
vapp_moran_only <- function(only, dataset) {
  if (is.null(only) || length(only) == 0L) {
    return(NULL)
  }
  if (is.data.frame(only)) {
    only <- lapply(seq_len(nrow(only)), function(i) as.list(only[i, ]))
  }
  categorical <- dataset$meta_names("categorical")
  pairs <- lapply(only, function(p) {
    column <- p$column
    level <- p$level
    ok <- is.list(p) &&
      is.character(column) &&
      length(column) == 1L &&
      !is.na(column) &&
      is.character(level) &&
      length(level) == 1L &&
      !is.na(level)
    if (!ok || !column %in% categorical) {
      vapp_derive_error(
        "`only` must be pairs of a categorical column and one of its levels",
        "vapp_derive_bad_params"
      )
    }
    if (!level %in% levels(dataset$meta(column, rows = 0L))) {
      vapp_derive_error(
        sprintf("the column %s has no level %s", column, level),
        "vapp_derive_bad_params"
      )
    }
    list(column = column, level = level)
  })
  pairs[order(vapply(pairs, function(p) p$column, ""))]
}

# `params` in the form that makes equal requests equal: the section by its id,
# the gene named, and the restriction when there is one.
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
  out <- list(gene = gene, section = section$id, name = section$name)
  only <- vapp_moran_only(params$only, dataset)
  if (!is.null(only)) {
    out$only <- only
  }
  out
}

# The positions in the section's cells that the restriction keeps: all of them
# without one.
vapp_moran_keep <- function(dataset, canonical, rows) {
  keep <- rep(TRUE, length(rows))
  for (p in canonical$only) {
    keep <- keep & as.character(dataset$meta(p$column, rows = rows)) == p$level
  }
  which(keep)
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

# The `k` nearest points of each point as `from`/`to` pairs. Few points: all
# distances. Many: the points go into a grid of buckets and each point looks in
# rings of buckets round its own until the `k`-th nearest is nearer than the next
# ring could hold, so the time is linear in the points. A point that is equally
# near as another is taken in the order of the points (small sets) or of the
# rings (large), and the same ties are broken the same way every time.
vapp_moran_neighbours <- function(x, y, k) {
  n <- length(x)
  from <- integer(n * k)
  to <- integer(n * k)
  rx <- range(x)
  ry <- range(y)
  dx <- rx[2L] - rx[1L]
  dy <- ry[2L] - ry[1L]
  if (n <= 128L || (dx == 0 && dy == 0)) {
    dmat <- as.matrix(stats::dist(cbind(x, y)))
    for (i in seq_len(n)) {
      di <- dmat[i, ]
      di[i] <- Inf
      off <- (i - 1L) * k
      from[off + seq_len(k)] <- i
      to[off + seq_len(k)] <- order(di)[seq_len(k)]
    }
    return(list(from = from, to = to))
  }
  g <- max(2L, as.integer(floor(sqrt(n / max(k, 4L)))))
  gx_n <- if (dx > 0) g else 1L
  gy_n <- if (dy > 0) g else 1L
  cell_w <- if (dx > 0) dx / gx_n else Inf
  cell_h <- if (dy > 0) dy / gy_n else Inf
  min_step <- min(cell_w, cell_h)
  gx <- if (dx > 0) {
    pmin(gx_n, pmax(1L, as.integer(floor((x - rx[1L]) / cell_w)) + 1L))
  } else {
    rep(1L, n)
  }
  gy <- if (dy > 0) {
    pmin(gy_n, pmax(1L, as.integer(floor((y - ry[1L]) / cell_h)) + 1L))
  } else {
    rep(1L, n)
  }
  buckets <- split(
    seq_len(n),
    factor(gx + (gy - 1L) * gx_n, levels = seq_len(gx_n * gy_n))
  )
  max_ring <- max(gx_n, gy_n)
  for (i in seq_len(n)) {
    cx <- gx[[i]]
    cy <- gy[[i]]
    cand <- integer()
    for (r in 0L:max_ring) {
      ids <- vapp_moran_ring(cx, cy, r, gx_n, gy_n)
      added <- unlist(buckets[ids], use.names = FALSE)
      if (r == 0L) {
        added <- added[added != i]
      }
      cand <- c(cand, added)
      if (length(cand) >= k) {
        d2 <- (x[cand] - x[[i]])^2 + (y[cand] - y[[i]])^2
        ord <- order(d2)
        if (r == max_ring || d2[[ord[[k]]]] < (r * min_step)^2) {
          off <- (i - 1L) * k
          from[off + seq_len(k)] <- i
          to[off + seq_len(k)] <- cand[ord[seq_len(k)]]
          break
        }
      }
    }
  }
  list(from = from, to = to)
}

# The buckets at distance `r` (in buckets) from bucket (`cx`, `cy`): the one
# itself for 0, else the square ring round it, cut at the grid's edge.
vapp_moran_ring <- function(cx, cy, r, gx_n, gy_n) {
  if (r == 0L) {
    return(cx + (cy - 1L) * gx_n)
  }
  x0 <- max(1L, cx - r)
  x1 <- min(gx_n, cx + r)
  ids <- integer()
  if (cy - r >= 1L) {
    ids <- c(ids, (x0:x1) + (cy - r - 1L) * gx_n)
  }
  if (cy + r <= gy_n) {
    ids <- c(ids, (x0:x1) + (cy + r - 1L) * gx_n)
  }
  ym0 <- max(1L, cy - r + 1L)
  ym1 <- min(gy_n, cy + r - 1L)
  if (ym0 <= ym1) {
    if (cx - r >= 1L) {
      ids <- c(ids, (cx - r) + (ym0:ym1 - 1L) * gx_n)
    }
    if (cx + r <= gx_n) {
      ids <- c(ids, (cx + r) + (ym0:ym1 - 1L) * gx_n)
    }
  }
  ids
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
  nn <- vapp_moran_neighbours(x, y, k)
  from <- nn$from
  to <- nn$to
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
  kept <- vapp_moran_keep(dataset, canonical, section$rows)
  use <- kept[vapp_moran_sample(length(kept))]
  value <- vapp_morans_i(
    section$xy[use, 1L],
    section$xy[use, 2L],
    values[use]
  )
  list(
    value = if (is.na(value)) NULL else value,
    n = length(use),
    of = length(kept)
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
