# Immune repertoire statistics (ST-07): what the Abundance, Homeostasis and
# Isotype tabs count. No Shiny here. The input is one table of the repertoire
# rows, `x`, with the columns `sample`, `cell` (0-based row of the cell in the
# data set, NA when the data set does not have it), `CTgene`, `CTnt`, `CTaa`,
# `CTstrict` and `receptor` (TCR or BCR): the tables the data set keeps per
# sample (`vapp_immune_rows()`), stacked. A clone is the string of one of the
# four definitions; "both" chains is the whole string, a chain is its part of it.

VAPP_IMMUNE_DEFINITIONS <- c(
  gene = "CTgene",
  nt = "CTnt",
  aa = "CTaa",
  strict = "CTstrict"
)
# scRepertoire puts these chains first in a clone, the others second
VAPP_IMMUNE_FIRST_CHAINS <- c("TRA", "TRG", "IGH")
VAPP_IMMUNE_SECOND_CHAINS <- c("TRB", "TRD", "IGK", "IGL")
VAPP_IMMUNE_CHAINS <- c(
  VAPP_IMMUNE_FIRST_CHAINS,
  VAPP_IMMUNE_SECOND_CHAINS
)
VAPP_IMMUNE_HOMEOSTASIS_DEFAULT <- c(
  Rare = 1e-04,
  Small = 0.001,
  Medium = 0.01,
  Large = 0.1,
  Hyperexpanded = 1
)
# the heavy-chain isotypes in class-switch order; any other is "NA"
VAPP_IMMUNE_ISOTYPES <- c(
  "IGHM",
  "IGHD",
  "IGHG1",
  "IGHG2",
  "IGHG3",
  "IGHG4",
  "IGHA1",
  "IGHA2",
  "IGHE"
)

# The first or the second "_" part of each value (NA when it has none).
vapp_immune_part <- function(x, first) {
  out <- rep(NA_character_, length(x))
  rows <- which(!is.na(x) & nzchar(x))
  x <- x[rows]
  if (!first) {
    cut <- regexpr("_", x, fixed = TRUE)
    keep <- cut > 0L
    rows <- rows[keep]
    x <- substr(x[keep], cut[keep] + 1L, .Machine$integer.max)
  }
  stop <- regexpr("_", x, fixed = TRUE) - 1L
  stop[stop < 0L] <- .Machine$integer.max
  out[rows] <- substr(x, 1L, stop)
  out
}

# TRUE where the gene's part at the chain's place names another chain (its
# first three letters; "NA" and "Non" name none): scRepertoire drops those rows.
vapp_immune_other <- function(gene, chain) {
  if (identical(chain, "both")) {
    return(rep(FALSE, length(gene)))
  }
  first <- chain %in% VAPP_IMMUNE_FIRST_CHAINS
  check <- substr(vapp_immune_part(gene, first), 1L, 3L)
  check[check %in% c("NA", "Non")] <- NA_character_
  !is.na(check) & !grepl(chain, check, fixed = TRUE)
}

# The clone of every row under a definition (`gene`, `nt`, `aa`, `strict`) on
# all chains or on one; NA where the row has none there.
vapp_immune_clone <- function(x, definition, chain = "both") {
  column <- VAPP_IMMUNE_DEFINITIONS[[definition]]
  values <- as.character(x[[column]])
  if (identical(chain, "both")) {
    values[!is.na(values) & (!nzchar(values) | values == "NA")] <- NA
    return(values)
  }
  part <- vapp_immune_part(
    values,
    chain %in% VAPP_IMMUNE_FIRST_CHAINS
  )
  part[part %in% c("NA", "")] <- NA_character_
  part[vapp_immune_other(as.character(x$CTgene), chain)] <- NA_character_
  part
}

# The samples with at least one clone on all chains (the others are left out
# first, as scRepertoire does).
vapp_immune_clone_samples <- function(x, definition) {
  clone <- vapp_immune_clone(x, definition)
  unique(x$sample[!is.na(clone)])
}

# The chains the rows name, in the order of VAPP_IMMUNE_CHAINS.
vapp_immune_chains_of <- function(x) {
  genes <- unique(as.character(x$CTgene))
  genes <- genes[!is.na(genes)]
  VAPP_IMMUNE_CHAINS[vapply(
    VAPP_IMMUNE_CHAINS,
    function(chain) any(grepl(chain, genes, fixed = TRUE)),
    NA
  )]
}

# Units in the order of the page: sorted, or by their letters and then their
# number ("alphanumeric"), or in the order the reader gave (IMR-006): `order_by`
# is then the units in that order, the ones it does not name follow, sorted.
vapp_immune_order_units <- function(units, order_by = NULL) {
  units <- sort(unique(as.character(units)))
  if (identical(order_by, "alphanumeric")) {
    units <- units[order(
      gsub("[0-9]", "", units),
      suppressWarnings(as.numeric(gsub("[^0-9]", "", units)))
    )]
  } else if (
    is.character(order_by) &&
      length(order_by) > 0L &&
      !identical(order_by, "data") &&
      !anyNA(order_by)
  ) {
    given <- unique(order_by[order_by %in% units])
    units <- c(given, setdiff(units, given))
  }
  units
}

# The order the reader dragged the groups into: the text the list keeps (a JSON
# array of the groups, as `[]` for none) as a vector, empty when it says none.
vapp_immune_custom_order <- function(text) {
  if (!is.character(text) || length(text) != 1L || !nzchar(text)) {
    return(character())
  }
  parsed <- tryCatch(
    jsonlite::fromJSON(text, simplifyVector = TRUE),
    error = function(e) character()
  )
  if (is.character(parsed)) parsed else character()
}

# The values of a grouping column for the rows: the level of the cell the row
# belongs to, NA for a row whose cell the data set does not have.
vapp_immune_row_values <- function(x, values) {
  out <- as.character(values)[x$cell + 1L]
  out[is.na(x$cell)] <- NA_character_
  out
}

# The size of every clone in every sample: `sample`, `clone`, `size` (cells),
# the table clonalAbundance(exportTable = TRUE) returns. NA clones are left out.
vapp_immune_clone_sizes <- function(clone, sample) {
  keep <- !is.na(clone)
  sample <- sample[keep]
  clone <- clone[keep]
  pair <- paste(match(sample, unique(sample)), match(clone, unique(clone)))
  first <- !duplicated(pair)
  data.frame(
    sample = sample[first],
    clone = clone[first],
    size = tabulate(match(pair, pair[first])),
    stringsAsFactors = FALSE
  )
}

# Clone-size histogram as clonalAbundance() draws it: one row per (unit,
# abundance) with the number of clones of that size. The units are the samples,
# or with `group` (the grouping value of every row) that column's levels: a
# clone keeps its size in its sample and counts once for every group its cells
# fall in. NA clones are not counted; a unit without a clone has no row.
vapp_immune_abundance <- function(clone, sample, group = NULL) {
  empty <- data.frame(
    unit = character(),
    abundance = integer(),
    n_clones = integer(),
    stringsAsFactors = FALSE
  )
  keep <- !is.na(clone)
  if (!any(keep)) {
    return(empty)
  }
  sizes <- vapp_immune_clone_sizes(clone, sample)
  if (is.null(group)) {
    counts <- as.data.frame(
      table(unit = sizes$sample, abundance = sizes$size),
      stringsAsFactors = FALSE
    )
  } else {
    # a clone of a sample counts once for each group its cells fall in
    g <- as.character(group[keep])
    pair <- paste(
      match(sample[keep], unique(sample[keep])),
      match(clone[keep], unique(clone[keep]))
    )
    index <- match(pair, unique(pair))
    both <- paste(index, g)
    first <- !duplicated(both) & !is.na(g)
    counts <- as.data.frame(
      table(unit = g[first], abundance = sizes$size[index[first]]),
      stringsAsFactors = FALSE
    )
  }
  counts <- counts[counts$Freq > 0L, , drop = FALSE]
  if (!nrow(counts)) {
    return(empty)
  }
  out <- data.frame(
    unit = counts$unit,
    abundance = as.integer(as.character(counts$abundance)),
    n_clones = as.integer(counts$Freq),
    stringsAsFactors = FALSE
  )
  out <- out[order(out$unit, out$abundance, method = "radix"), , drop = FALSE]
  rownames(out) <- NULL
  out
}

# clonalAbundance()'s scale = TRUE: the density of log10(abundance) over the
# clones of a unit (bandwidth 0.5, 512 points across every unit's range),
# scaled to a maximum of 1.
vapp_immune_density <- function(counts, units) {
  x <- log10(counts$abundance)
  span <- range(x)
  if (diff(span) == 0) {
    span <- span + c(-0.5, 0.5)
  }
  lapply(units, function(unit) {
    index <- which(counts$unit == unit)
    weights <- counts$n_clones[index]
    density <- stats::density(
      x[index],
      weights = weights / sum(weights),
      bw = 0.5,
      from = span[[1L]],
      to = span[[2L]],
      n = 512L
    )
    list(x = 10^density$x, y = density$y / max(density$y))
  })
}

# Homeostasis histograms as clonalHomeostasis() counts them: per sample, or with
# `group` per level of that column pooled across the samples (NA left out), the
# clone sizes of the unit's clonal cells. Samples whose clones are all NA are
# left out first (`has`). Returns `unit`, `abundance`, `n_clones`.
vapp_immune_homeostasis_counts <- function(clone, sample, has, group = NULL) {
  histogram <- function(ids, unit) {
    ids <- ids[!is.na(ids)]
    if (!length(ids)) {
      return(data.frame(unit = unit, abundance = 0L, n_clones = 0L))
    }
    bins <- tabulate(tabulate(match(ids, unique(ids))))
    abundance <- which(bins > 0L)
    data.frame(
      unit = unit,
      abundance = abundance,
      n_clones = bins[abundance],
      stringsAsFactors = FALSE
    )
  }
  rows <- sample %in% has
  clone <- clone[rows]
  if (is.null(group)) {
    by <- split(clone, factor(sample[rows], has))
  } else {
    by <- split(clone, as.character(group[rows]))
  }
  if (!length(by)) {
    return(data.frame(
      unit = character(),
      abundance = integer(),
      n_clones = integer()
    ))
  }
  do.call(rbind, Map(histogram, by, names(by)))
}

# The thresholds typed on the page ("0.0001, 0.001, 0.01, 0.1, 1"): five
# increasing numbers, else the default.
vapp_immune_thresholds <- function(text) {
  default <- VAPP_IMMUNE_HOMEOSTASIS_DEFAULT
  if (is.null(text) || length(text) != 1L || is.na(text)) {
    return(default)
  }
  values <- suppressWarnings(as.numeric(trimws(strsplit(text, ",")[[1L]])))
  if (
    length(values) != length(default) ||
      anyNA(values) ||
      any(values <= 0) ||
      is.unsorted(values, strictly = TRUE)
  ) {
    return(default)
  }
  stats::setNames(values, names(default))
}

# The share of each unit's clonal cells that sits in clones of each size class:
# rows are units, columns the classes `(lower < X <= upper)` of the share a
# clone has of the unit's cells.
vapp_immune_homeostasis <- function(counts, thresholds) {
  units <- unique(counts$unit)
  bounds <- c(0, unname(thresholds))
  labels <- paste0(
    names(thresholds),
    " (",
    utils::head(bounds, -1),
    " < X <= ",
    utils::tail(bounds, -1),
    ")"
  )
  result <- matrix(
    0,
    length(units),
    length(thresholds),
    dimnames = list(units, labels)
  )
  for (k in seq_along(units)) {
    rows <- counts[counts$unit == units[[k]], , drop = FALSE]
    total <- sum(as.double(rows$abundance) * rows$n_clones)
    if (total == 0) {
      next
    }
    fraction <- rows$abundance / total
    for (i in seq_along(thresholds)) {
      keep <- fraction > bounds[[i]] & fraction <= bounds[[i + 1L]]
      result[k, i] <- sum(fraction[keep] * rows$n_clones[keep])
    }
  }
  result
}

# The isotype of each heavy-chain gene string: the constant gene after the "."
# of the first IGH part (IGHA, IGHD, IGHE, IGHG, IGHM only), else NA.
vapp_immune_isotype <- function(genes) {
  genes <- as.character(genes)
  parts <- strsplit(genes, "_", fixed = TRUE)
  values <- as.character(unlist(parts, use.names = FALSE))
  owners <- rep.int(seq_along(parts), lengths(parts))
  hits <- which(startsWith(values, "IGH"))
  hits <- hits[!duplicated(owners[hits])]
  igh <- rep(NA_character_, length(genes))
  igh[owners[hits]] <- values[hits]
  isotype <- ifelse(
    !is.na(igh) & grepl(".", igh, fixed = TRUE),
    sub("^.*\\.", "", igh),
    NA_character_
  )
  ifelse(grepl("^IGH[ADEGM]", isotype), isotype, NA_character_)
}

# Isotype counts per unit: `unit`, `isotype`, `n` for the rows that have an
# isotype and a unit, units in the order they first appear. NULL when no row has
# one (a data set without BCR).
vapp_immune_isotype_counts <- function(genes, unit) {
  isotype <- vapp_immune_isotype(genes)
  unit <- as.character(unit)
  keep <- !is.na(isotype) & !is.na(unit)
  if (!any(keep)) {
    return(NULL)
  }
  pairs <- data.frame(
    unit = unit[keep],
    isotype = isotype[keep],
    stringsAsFactors = FALSE
  )
  units <- unique(pairs$unit)
  key <- paste(pairs$unit, pairs$isotype)
  first <- !duplicated(key)
  data.frame(
    unit = pairs$unit[first],
    isotype = pairs$isotype[first],
    n = tabulate(match(key, key[first])),
    stringsAsFactors = FALSE
  )[order(match(pairs$unit[first], units)), , drop = FALSE]
}

# The per-sample numbers of the reference (tests/reference/stats/<name>/
# immune-repertoire.json): cells, cells with an amino-acid clone, distinct
# clones, the largest one and the clones of one cell.
vapp_immune_per_sample <- function(x) {
  per <- lapply(split(x, x$sample), function(d) {
    aa <- d$CTaa[!is.na(d$CTaa) & d$CTaa != "NA"]
    tab <- table(aa)
    tab <- tab[order(-as.integer(tab), names(tab), method = "radix")]
    data.frame(
      sample = d$sample[[1L]],
      n_cells = nrow(d),
      n_with_clonotype = length(aa),
      n_clonotypes = length(tab),
      top_clonotype = if (length(tab)) names(tab)[[1L]] else NA_character_,
      top_count = if (length(tab)) as.integer(tab[[1L]]) else 0L,
      singletons = sum(tab == 1L),
      stringsAsFactors = FALSE
    )
  })
  out <- do.call(rbind, per)
  out <- out[order(out$sample, method = "radix"), , drop = FALSE]
  rownames(out) <- NULL
  out
}
