# Immune repertoire statistics (ST-08, ST-09): Diversity, Clone Sharing,
# Compare, Paired Scatter and Size distribution. No Shiny here. The inputs are
# the vectors `vapp_immune_compute.R` describes: the clone of every row
# (`vapp_immune_clone()`), the sample, and the value of the grouping column.

# The indices clonalDiversity() offers, with immApex's formulas, of a unit's
# clone sizes (positive counts).
vapp_immune_metrics <- local({
  shannon <- function(n) {
    p <- n / sum(n)
    -sum(p * log(p))
  }
  inv_simpson <- function(n) {
    p <- n / sum(n)
    1 / sum(p * p)
  }
  norm_entropy <- function(n) {
    if (length(n) == 1L) 0 else shannon(n) / log(length(n))
  }
  hill <- function(q) {
    function(n) {
      p <- n / sum(n)
      if (q == 1) exp(-sum(p * log(p))) else sum(p^q)^(1 / (1 - q))
    }
  }
  list(
    shannon = shannon,
    inv.simpson = inv_simpson,
    gini.simpson = function(n) 1 - 1 / inv_simpson(n),
    norm.entropy = norm_entropy,
    pielou = norm_entropy,
    ace = function(n) {
      s_obs <- length(n)
      if (s_obs == 0) {
        return(0)
      }
      rare <- n[n <= 10]
      s_rare <- length(rare)
      s_abund <- s_obs - s_rare
      if (s_rare == 0) {
        return(s_obs)
      }
      n_rare <- sum(rare)
      f1 <- sum(rare == 1)
      coverage <- 1 - f1 / n_rare
      if (coverage == 0) {
        return(s_obs)
      }
      den <- coverage * n_rare * (n_rare - 1)
      gamma_sq <- if (den == 0) {
        0
      } else {
        max(0, s_rare * sum(rare * (rare - 1)) / den - 1)
      }
      max(s_obs, s_abund + s_rare / coverage + f1 / coverage * gamma_sq)
    },
    chao1 = function(n) {
      f1 <- sum(n == 1)
      f2 <- sum(n == 2)
      if (f1 > 1 && f2 > 0) {
        length(n) + f1 * (f1 - 1) / (2 * (f2 + 1))
      } else {
        length(n)
      }
    },
    gini = function(n) {
      s <- length(n)
      if (s <= 1) {
        return(0)
      }
      sum((2 * seq_len(s) - s - 1) * sort(n)) / (s * sum(n))
    },
    d50 = function(n) {
      if (!length(n)) {
        return(0)
      }
      which.max(cumsum(sort(n, decreasing = TRUE)) >= sum(n) * 50 / 100)
    },
    hill0 = hill(0),
    hill1 = hill(1),
    hill2 = hill(2)
  )
})

# clonalDiversity(return.boots = TRUE): `n_boots` values of `metric` per unit,
# each of as many cells as the smallest unit has, drawn with replacement from
# the R session's generator. The units are the samples, or with `group` that
# column's levels pooled over the samples; `x_values` (the x-axis column's value
# of every row) gives each unit the x level of its first row. Samples whose
# clones are all NA (`has`) are left out first, rows on another chain (`other`)
# are dropped, and cells without a clone are drawn but not counted. Returns
# `group`, `value`, `metric`, `x.axis`.
vapp_immune_diversity <- function(
  clone,
  sample,
  has,
  other,
  group = NULL,
  x_values = NULL,
  metric = "shannon",
  n_boots = 20L
) {
  diversity <- vapp_immune_metrics[[metric]]
  if (is.null(diversity)) {
    vapp_abort(
      sprintf("`%s` is not a diversity measure", metric),
      class = "vapp_bad_input"
    )
  }
  keep <- sample %in% has & !other
  ids <- clone[keep]
  sample <- sample[keep]
  if (is.null(group)) {
    by <- factor(sample, has)
  } else {
    g <- as.character(group[keep])
    by <- if (is.null(x_values)) {
      factor(g)
    } else {
      interaction(g, as.character(x_values[keep]), drop = TRUE)
    }
  }
  units <- split(ids, by)
  name_of <- split(
    if (is.null(group)) sample else as.character(group[keep]),
    by
  )
  x_of <- if (!is.null(x_values)) split(as.character(x_values[keep]), by)
  full <- lengths(units) > 0L
  units <- units[full]
  name_of <- vapply(name_of[full], function(v) v[[1L]], "")
  x_of <- if (!is.null(x_of)) vapply(x_of[full], function(v) v[[1L]], "")
  if (!length(units)) {
    return(data.frame(
      group = character(),
      value = numeric(),
      metric = character(),
      x.axis = character(),
      stringsAsFactors = FALSE
    ))
  }
  size <- min(lengths(units))
  values <- lapply(units, function(unit) {
    clones <- match(unit, unique(unit[!is.na(unit)]))
    bins <- max(clones, 0L, na.rm = TRUE)
    vapply(
      seq_len(n_boots),
      function(boot) {
        counts <- tabulate(
          clones[sample.int(length(clones), size, replace = TRUE)],
          bins
        )
        diversity(counts[counts > 0L])
      },
      numeric(1)
    )
  })
  data.frame(
    group = rep(unname(name_of), lengths(values)),
    value = unlist(values, use.names = FALSE),
    metric = metric,
    # without an x-axis column the groups are the x levels, as clonalDiversity
    # draws them
    x.axis = rep(unname(if (is.null(x_of)) name_of else x_of), lengths(values)),
    stringsAsFactors = FALSE
  )
}

# The V;J;CDR3 clonotype of `chain` of every row: the first "_" part of CTgene
# whose first allele names the chain, its first V and J genes and the CDR3 of
# CTaa at the same place. NA when any of them is missing.
vapp_immune_clonotype <- function(x, chain) {
  genes <- strsplit(as.character(x$CTgene), "_", fixed = TRUE)
  cdr3 <- strsplit(as.character(x$CTaa), "_", fixed = TRUE)
  one <- function(parts, aa) {
    first <- sub(";.*$", "", parts)
    at <- which(grepl(chain, first, fixed = TRUE) & first != "NA")[1L]
    if (is.na(at) || at > length(aa)) {
      return(NA_character_)
    }
    gene <- first[[at]]
    loop <- strsplit(gene, ".", fixed = TRUE)[[1L]]
    v <- loop[startsWith(loop, paste0(chain, "V"))][1L]
    j <- loop[startsWith(loop, paste0(chain, "J"))][1L]
    c3 <- sub(";.*$", "", aa[[at]])
    if (anyNA(c(v, j, c3)) || c3 %in% c("NA", "") || !nzchar(v) || !nzchar(j)) {
      return(NA_character_)
    }
    paste(v, j, c3, sep = ";")
  }
  out <- rep(NA_character_, length(genes))
  ok <- lengths(genes) > 0L & lengths(cdr3) > 0L
  out[ok] <- mapply(one, genes[ok], cdr3[ok], USE.NAMES = FALSE)
  out
}

VAPP_IMMUNE_SHARING_3 <- c(
  "Private",
  "Public (within-group)",
  "Public (cross-group)"
)
VAPP_IMMUNE_SHARING_2 <- c("Private", "Public")

# The sharing class of every clonotype from the distinct units and groups its
# rows span: Private (one unit), Public (within-group) (two or more units, one
# group), Public (cross-group) (two or more groups). Without groups only Private
# and Public. NA units and groups do not count. Returns the counts per class:
# `class`, `n`.
vapp_immune_sharing <- function(clonotype, unit, group = NULL) {
  ok <- !is.na(clonotype) & !is.na(unit)
  if (!any(ok)) {
    return(NULL)
  }
  clonotype <- clonotype[ok]
  unit <- as.character(unit[ok])
  distinct <- function(values) {
    keep <- !is.na(values)
    key <- paste(match(clonotype[keep], unique(clonotype)), values[keep])
    tab <- tabulate(
      match(clonotype[keep][!duplicated(key)], unique(clonotype)),
      nbins = length(unique(clonotype))
    )
    tab
  }
  n_units <- distinct(unit)
  if (is.null(group)) {
    class <- ifelse(n_units <= 1, "Private", "Public")
    levels <- VAPP_IMMUNE_SHARING_2
  } else {
    n_groups <- distinct(as.character(group[ok]))
    class <- ifelse(
      n_units <= 1,
      "Private",
      ifelse(n_groups >= 2, "Public (cross-group)", "Public (within-group)")
    )
    levels <- VAPP_IMMUNE_SHARING_3
  }
  counts <- table(factor(class, levels = levels))
  data.frame(
    class = names(counts),
    n = as.integer(counts),
    stringsAsFactors = FALSE
  )
}

# clonalCompare(exportTable = TRUE) for the compared units only: the cells of
# every clone in a unit, or their share of the unit's clonal cells, kept for the
# clones among any unit's `top_clones` largest (ties by clone name). `unit` is
# the unit of every row (the sample, or the grouping column's value), `units`
# the ones compared. Samples whose clones are all NA (`has`) are left out first.
# Returns `clones`, `Proportion` or `Count`, `Sample`; NULL when nothing is left.
vapp_immune_compare <- function(
  clone,
  sample,
  unit,
  units,
  has,
  top_clones = NULL,
  proportion = TRUE
) {
  keep <- !is.na(clone) & sample %in% has & unit %in% units
  clone <- clone[keep]
  unit <- unit[keep]
  by_unit <- lapply(units, function(u) {
    n <- table(clone[unit == u])
    if (!length(n)) {
      return(list(clone = character(), value = numeric()))
    }
    n <- n[order(-as.integer(n), names(n), method = "radix")]
    value <- as.numeric(n)
    if (isTRUE(proportion) && length(value)) {
      value <- value / sum(value)
    }
    list(clone = names(n), value = value)
  })
  if (length(top_clones) == 1L && !is.na(top_clones)) {
    top <- unique(unlist(lapply(by_unit, function(r) {
      utils::head(r$clone, top_clones)
    })))
    by_unit <- lapply(by_unit, function(r) {
      at <- r$clone %in% top
      list(clone = r$clone[at], value = r$value[at])
    })
  }
  sizes <- vapply(by_unit, function(r) length(r$clone), 1L)
  if (!sum(sizes)) {
    return(NULL)
  }
  out <- data.frame(
    clones = unlist(lapply(by_unit, `[[`, "clone"), use.names = FALSE),
    value = unlist(lapply(by_unit, `[[`, "value"), use.names = FALSE),
    Sample = rep(units, sizes),
    stringsAsFactors = FALSE
  )
  names(out)[[2L]] <- if (isTRUE(proportion)) "Proportion" else "Count"
  out
}

# clonalScatter(exportTable = TRUE) for two units: per clone its cells in X and
# in Y, their fractions, its class and its dot size (cells in both, or in X or Y
# alone). The point is a clone, not a cell.
vapp_immune_scatter <- function(
  clone,
  sample,
  unit,
  x,
  y,
  has,
  dot_size = "total"
) {
  counts <- vapp_immune_compare(
    clone,
    sample,
    unit,
    units = c(x, y),
    has = has,
    proportion = FALSE
  )
  if (is.null(counts)) {
    return(NULL)
  }
  clones <- unique(counts$clones)
  cells_in <- function(u) {
    rows <- counts$Sample == u
    n <- counts$Count[rows][match(clones, counts$clones[rows])]
    n[is.na(n)] <- 0
    n
  }
  x_n <- cells_in(x)
  y_n <- cells_in(y)
  class <- rep(NA_character_, length(clones))
  class[x_n == 1 & y_n == 0] <- paste0(x, ".singlet")
  class[x_n > 1 & y_n == 0] <- paste0(x, ".expanded")
  class[y_n == 1 & x_n == 0] <- paste0(y, ".singlet")
  class[y_n > 1 & x_n == 0] <- paste0(y, ".expanded")
  class[x_n >= 1 & y_n >= 1] <- "dual.expanded"
  data.frame(
    clone = clones,
    x_n = x_n,
    y_n = y_n,
    x_fraction = x_n / sum(x_n),
    y_fraction = y_n / sum(y_n),
    class = class,
    size = switch(dot_size, x = x_n, y = y_n, x_n + y_n),
    stringsAsFactors = FALSE
  )
}

# The exact clone-size profile of every unit: the clones counted per sample (or
# per level of `group`), in log2 bins, as a share of the unit's clones. Clones
# of fewer than `threshold` cells are left out. NULL when nothing is left.
vapp_immune_size_profiles <- function(
  clone,
  sample,
  group = NULL,
  threshold = 1
) {
  threshold <- suppressWarnings(as.integer(threshold))
  if (length(threshold) != 1L || is.na(threshold) || threshold < 1L) {
    threshold <- 1L
  }
  unit <- if (is.null(group)) sample else as.character(group)
  keep <- !is.na(clone) & !is.na(unit) & nzchar(unit)
  if (!any(keep)) {
    return(NULL)
  }
  counts <- tapply(clone[keep], unit[keep], function(ids) {
    n <- as.integer(table(ids))
    n[n >= threshold]
  })
  counts <- counts[lengths(counts) > 0L]
  if (!length(counts)) {
    return(NULL)
  }
  max_bin <- floor(log2(max(unlist(counts, use.names = FALSE))))
  profile <- matrix(
    0,
    nrow = length(counts),
    ncol = max_bin + 1L,
    dimnames = list(names(counts), as.character(0:max_bin))
  )
  for (u in names(counts)) {
    profile[u, ] <- tabulate(
      floor(log2(counts[[u]])) + 1L,
      nbins = ncol(profile)
    )
  }
  list(
    profile = profile / pmax(rowSums(profile), 1),
    threshold = threshold
  )
}
