# HLA and TCR motifs, the statistics of the page (ST-10, ST-11): what the Data &
# QC tab shows of the HLA typing and what the Associations tab counts. No Shiny
# here. The typing is the canonical long table the data set keeps in
# `hla_typing` (sample, donor_id, locus, copy, allele, resolution, source_type,
# ...); the receptors are `segments`, one row per cell with a chain: `sample`,
# `cell`, `v_gene`, `j_gene`, `cdr3`. Everything is descriptive: nothing here
# makes a test, and an allele that goes with a motif is a candidate
# co-occurrence, never a restriction.

# The loci the page can analyse. DQ and DP are alpha/beta pairs that need a
# pairing rule, so a lone allele of them is stored and listed but not offered.
VAPP_HLA_LOCI <- c("HLA-A", "HLA-B", "HLA-C", "HLA-DRB1")
VAPP_HLA_STATUSES <- c("carrier", "non-carrier", "untyped")
VAPP_HLA_SOURCES <- c(
  "Directly genotyped" = "genotyped",
  "Imputed" = "imputed",
  "Synthetic (demo)" = "synthetic",
  "Unknown" = "unknown"
)
# what the page says about how the receptors of a data set were chosen, by the
# value the data set declares (HLA-023)
VAPP_HLA_SELECTION <- list(
  "association-conditioned" = list(
    headline = "Positive control - the contrast below is built in.",
    body = paste(
      "This data set's receptors were selected using a published HLA",
      "association, so a carrier/non-carrier difference here is expected by",
      "construction and is not independent evidence."
    ),
    subset = ", which holds a selected subset of receptors"
  ),
  "synthetic" = list(
    headline = "Fabricated fixture - nothing below is a measurement.",
    body = paste(
      "This data set's receptor sequences and their HLA association were",
      "both constructed, so every contrast shown here was put there on",
      "purpose. It demonstrates the page and is not evidence of anything."
    ),
    subset = ", whose receptors are fabricated"
  ),
  "antigen-selected" = list(
    headline = "Selected repertoire - read the contrast as suggestive, not as a test.",
    body = paste(
      "The receptors here were captured by binding to a reagent panel, not",
      "sampled from the donors' repertoires. The HLA genotypes were measured",
      "independently of these cells, so a carrier contrast is not circular,",
      "but which receptors exist to compare was still decided by the panel,",
      "which is itself restricted by particular alleles. Ascertainment and",
      "donor/panel confounding remain."
    ),
    subset = ", which holds only receptors that bound a reagent in the panel"
  )
)

# The warning for the way the data set's receptors were chosen: NULL when the
# data set declares nothing (or something this page does not know), else
# `list(headline, body, subset)`. `detail` replaces the body.
vapp_hla_selection <- function(selection, detail = NULL) {
  if (
    !is.character(selection) ||
      length(selection) != 1L ||
      !selection %in% names(VAPP_HLA_SELECTION)
  ) {
    return(NULL)
  }
  entry <- VAPP_HLA_SELECTION[[selection]]
  if (is.character(detail) && length(detail) == 1L && nzchar(detail)) {
    entry$body <- detail
  }
  entry
}

# --- analysis units and carrier calls

# Which analysis unit each sample counts in: the donor when every sample has
# exactly one donor, else the sample (donors and samples are never mixed).
vapp_hla_unit_map <- function(typing, samples) {
  samples <- unique(as.character(samples))
  empty <- data.frame(
    sample = character(),
    analysis_unit = character(),
    unit_type = character(),
    stringsAsFactors = FALSE
  )
  if (!length(samples)) {
    return(empty)
  }
  rows <- if (hla_is_typing_table(typing)) {
    typing[typing$sample %in% samples, , drop = FALSE]
  } else {
    data.frame(sample = character(), donor_id = character())
  }
  donor <- as.character(rows$donor_id)
  usable <- !is.na(donor) & nzchar(donor)
  donors <- split(donor[usable], as.character(rows$sample[usable]))
  by_sample <- vapply(
    samples,
    function(s) {
      d <- unique(donors[[s]])
      if (length(d) == 1L) d else NA_character_
    },
    ""
  )
  use_donor <- !anyNA(by_sample)
  data.frame(
    sample = samples,
    analysis_unit = if (use_donor) unname(by_sample) else samples,
    unit_type = if (use_donor) "donor" else "sample",
    stringsAsFactors = FALSE
  )
}

# The call of every analysis unit for one allele. A non-carrier is a unit whose
# locus was called at both copies without the allele; a unit with one copy, no
# typing at the locus, or typing too coarse to decide is untyped (no evidence
# either way), and a unit with the allele on either copy is a carrier. `A*02`
# and `A*02:01` are compared field by field.
vapp_hla_status <- function(typing, samples, allele, unit_map = NULL) {
  allele <- hla_normalize_allele(allele)
  if (is.na(allele)) {
    stop("allele must be a recognizable HLA allele", call. = FALSE)
  }
  if (is.null(unit_map)) {
    unit_map <- vapp_hla_unit_map(typing, samples)
  }
  units <- unique(unit_map[, c("analysis_unit", "unit_type"), drop = FALSE])
  units$hla_status <- rep("untyped", nrow(units))
  if (!hla_is_typing_table(typing) || !nrow(typing) || !nrow(units)) {
    return(units)
  }
  in_scope <- typing[typing$sample %in% unit_map$sample, , drop = FALSE]
  to_unit <- stats::setNames(unit_map$analysis_unit, unit_map$sample)
  locus <- hla_allele_locus(allele)
  at_locus <- in_scope[in_scope$locus == locus, , drop = FALSE]
  state <- hla_locus_call_state(typing, unit_map$sample, locus)
  complete <- unique(unname(to_unit[state$sample[
    state$call_state == "complete"
  ]]))
  call <- vapply(
    as.character(at_locus$allele),
    hla_allele_compare,
    "",
    query_allele = allele,
    USE.NAMES = FALSE
  )
  carrier <- unique(unname(to_unit[at_locus$sample[call == "carrier"]]))
  ambiguous <- unique(unname(to_unit[at_locus$sample[call == "ambiguous"]]))
  units$hla_status[units$analysis_unit %in% complete] <- "non-carrier"
  units$hla_status[units$analysis_unit %in% ambiguous] <- "untyped"
  units$hla_status[units$analysis_unit %in% carrier] <- "carrier"
  units
}

# Every allele of the data set's samples with the number of carriers,
# non-carriers and untyped units, most carried first (the carrier counts are
# the ones of `vapp_hla_status()`, so the picker and the tables agree).
vapp_hla_allele_summary <- function(typing, samples) {
  empty <- data.frame(
    allele = character(),
    locus = character(),
    n_carrier = integer(),
    n_noncarrier = integer(),
    n_untyped = integer(),
    stringsAsFactors = FALSE
  )
  samples <- unique(as.character(samples))
  if (!hla_is_typing_table(typing) || !nrow(typing) || !length(samples)) {
    return(empty)
  }
  in_scope <- typing[typing$sample %in% samples, , drop = FALSE]
  if (!nrow(in_scope)) {
    return(empty)
  }
  unit_map <- vapp_hla_unit_map(typing, samples)
  alleles <- sort(unique(as.character(in_scope$allele)))
  rows <- lapply(alleles, function(a) {
    status <- vapp_hla_status(typing, samples, a, unit_map)
    data.frame(
      allele = a,
      locus = hla_allele_locus(a),
      n_carrier = sum(status$hla_status == "carrier"),
      n_noncarrier = sum(status$hla_status == "non-carrier"),
      n_untyped = sum(status$hla_status == "untyped"),
      stringsAsFactors = FALSE
    )
  })
  out <- do.call(rbind, rows)
  out <- out[order(-out$n_carrier, out$allele), , drop = FALSE]
  rownames(out) <- NULL
  out
}

# The alleles the page offers, the ones that can show most contrast first
# (the size of the smaller group); only the analysed loci. An allele everybody
# or nobody carries sorts last. Columns: allele, label.
vapp_hla_allele_choices <- function(summary) {
  summary <- summary[summary$locus %in% VAPP_HLA_LOCI, , drop = FALSE]
  if (!nrow(summary)) {
    return(data.frame(allele = character(), label = character()))
  }
  contrast <- pmin(summary$n_carrier, summary$n_noncarrier)
  summary <- summary[
    order(-contrast, -summary$n_carrier, summary$allele),
    ,
    drop = FALSE
  ]
  data.frame(
    allele = summary$allele,
    label = sprintf(
      "%s (%d carrier / %d non-carrier)",
      summary$allele,
      summary$n_carrier,
      summary$n_noncarrier
    ),
    stringsAsFactors = FALSE
  )
}

# --- the receptors of one chain

# One row per cell that has the chain: the cell, its sample and the V gene, J
# gene and CDR3 of the chain's slot. `x` is the stacked repertoire
# (`vapp_immune_rows()`). A cell's string holds one slot per chain, joined by
# "_"; the chain is the first slot whose first gene names it, and the CDR3 is the
# same slot of `CTaa`. A row needs a V gene and a CDR3; the J gene may be NA.
vapp_hla_segments <- function(x, chain) {
  empty <- data.frame(
    sample = character(),
    cell = integer(),
    v_gene = character(),
    j_gene = character(),
    cdr3 = character(),
    stringsAsFactors = FALSE
  )
  if (is.null(x) || !nrow(x) || !is.character(chain) || !nzchar(chain)) {
    return(empty)
  }
  genes <- strsplit(as.character(x$CTgene), "_", fixed = TRUE)
  size <- lengths(genes)
  row <- rep.int(seq_along(genes), size)
  slot <- sequence(size)
  gene <- sub(";.*$", "", unlist(genes, use.names = FALSE))
  hit <- which(grepl(chain, gene, fixed = TRUE) & gene != "NA")
  hit <- hit[!duplicated(row[hit])]
  if (!length(hit)) {
    return(empty)
  }
  row <- row[hit]
  slot <- slot[hit]
  gene <- gene[hit]
  aa <- strsplit(as.character(x$CTaa)[row], "_", fixed = TRUE)
  aa_size <- lengths(aa)
  aa_flat <- unlist(aa, use.names = FALSE)
  start <- cumsum(c(1L, utils::head(aa_size, -1L)))
  cdr3 <- rep(NA_character_, length(row))
  has <- slot <= aa_size
  cdr3[has] <- aa_flat[start[has] + slot[has] - 1L]
  cdr3[is.na(cdr3) | cdr3 == "NA" | !nzchar(cdr3)] <- NA_character_
  cdr3 <- sub(";.*$", "", cdr3)
  parts <- strsplit(gene, ".", fixed = TRUE)
  token_row <- rep.int(seq_along(parts), lengths(parts))
  token_flat <- unlist(parts, use.names = FALSE)
  # the first token of each slot that starts with the chain and `prefix`
  token <- function(prefix) {
    hit <- which(startsWith(token_flat, paste0(chain, prefix)))
    hit <- hit[!duplicated(token_row[hit])]
    found <- rep(NA_character_, length(parts))
    found[token_row[hit]] <- token_flat[hit]
    found
  }
  v_gene <- token("V")
  keep <- !is.na(v_gene) & !is.na(cdr3) & nzchar(cdr3)
  data.frame(
    sample = as.character(x$sample)[row[keep]],
    cell = x$cell[row[keep]],
    v_gene = v_gene[keep],
    j_gene = token("J")[keep],
    cdr3 = cdr3[keep],
    stringsAsFactors = FALSE
  )
}

# --- the overlap of a feature with an allele

# One row per analysis unit: its call for `allele`, and how much of what the
# data set holds for the unit the feature covers. A feature is a set of CDR3
# strings (`feature_cdr3`), or of V gene and CDR3 pairs when `feature_v_gene` is
# given. The fractions are of the rows and clonotypes of this data set for the
# unit, not of the unit's whole repertoire.
vapp_hla_overlap <- function(
  typing,
  segments,
  samples,
  allele,
  feature_cdr3,
  feature_v_gene = NULL
) {
  unit_map <- vapp_hla_unit_map(typing, samples)
  status <- vapp_hla_status(typing, samples, allele, unit_map)
  to_unit <- stats::setNames(unit_map$analysis_unit, unit_map$sample)
  seg <- segments[segments$sample %in% unit_map$sample, , drop = FALSE]
  key <- if (is.null(feature_v_gene)) {
    seg$cdr3
  } else {
    paste(seg$v_gene, seg$cdr3, sep = "::")
  }
  members <- if (is.null(feature_v_gene)) {
    unique(as.character(feature_cdr3))
  } else {
    unique(paste(feature_v_gene, feature_cdr3, sep = "::"))
  }
  unit <- factor(
    unname(to_unit[seg$sample]),
    levels = unique(unit_map$analysis_unit)
  )
  in_feature <- key %in% members
  n <- as.integer(table(unit))
  n_feature <- as.integer(table(unit[in_feature]))
  clones <- split(key, unit)
  n_clones <- vapply(clones, function(k) length(unique(k)), 1L)
  n_feature_clones <- vapply(
    split(key[in_feature], unit[in_feature]),
    function(k) length(unique(k)),
    1L
  )
  out <- data.frame(
    analysis_unit = levels(unit),
    stringsAsFactors = FALSE
  )
  out <- merge(
    status,
    cbind(
      out,
      feature_present = n_feature > 0L,
      n_cells = n,
      n_feature_cells = n_feature,
      n_unique_clonotypes = unname(n_clones),
      n_feature_clonotypes = unname(n_feature_clones),
      unique_clonotype_fraction = ifelse(
        n_clones > 0L,
        n_feature_clones / n_clones,
        NA_real_
      ),
      cell_fraction = ifelse(n > 0L, n_feature / n, NA_real_)
    ),
    by = "analysis_unit",
    all.x = TRUE,
    sort = FALSE
  )
  out <- out[match(levels(unit), out$analysis_unit), , drop = FALSE]
  rownames(out) <- NULL
  out
}

# The three rows of the summary: the units of each call, the units whose
# repertoire holds the feature, and the share (one decimal, "\u2014" for no unit).
vapp_hla_summary <- function(overlap) {
  rows <- lapply(VAPP_HLA_STATUSES, function(s) {
    d <- overlap[overlap$hla_status == s, , drop = FALSE]
    data.frame(
      "HLA status" = s,
      "Analysis units" = nrow(d),
      "Units with feature" = sum(d$feature_present),
      "Observed feature prevalence" = if (nrow(d)) {
        sprintf("%.1f%%", 100 * mean(d$feature_present))
      } else {
        "\u2014"
      },
      check.names = FALSE,
      stringsAsFactors = FALSE
    )
  })
  do.call(rbind, rows)
}

# Analysis units by alleles: 1 a carrier, 0 a non-carrier of a typed locus, NA
# an untyped locus.
vapp_hla_matrix <- function(typing, samples) {
  unit_map <- vapp_hla_unit_map(typing, samples)
  out <- unique(unit_map[, c("analysis_unit", "unit_type"), drop = FALSE])
  if (!hla_is_typing_table(typing) || !nrow(typing) || !nrow(out)) {
    return(out)
  }
  alleles <- sort(unique(as.character(
    typing$allele[typing$sample %in% unit_map$sample]
  )))
  values <- c("carrier" = 1L, "non-carrier" = 0L, "untyped" = NA_integer_)
  for (allele in alleles) {
    status <- vapp_hla_status(typing, samples, allele, unit_map)
    out[[allele]] <- unname(values[
      status$hla_status[match(out$analysis_unit, status$analysis_unit)]
    ])
  }
  out
}

# --- the Data & QC tab

# One row per sample: the number of alleles and the loci typed.
vapp_hla_coverage <- function(typing) {
  empty <- data.frame(
    sample = character(),
    n_alleles = integer(),
    loci = character(),
    stringsAsFactors = FALSE
  )
  if (!hla_is_typing_table(typing) || !nrow(typing)) {
    return(empty)
  }
  by_sample <- split(typing, as.character(typing$sample))
  rows <- lapply(by_sample, function(d) {
    data.frame(
      sample = as.character(d$sample[[1L]]),
      n_alleles = length(unique(d$allele)),
      loci = paste(sort(unique(d$locus)), collapse = ", "),
      stringsAsFactors = FALSE
    )
  })
  out <- do.call(rbind, rows)
  rownames(out) <- NULL
  out
}

# The samples the typing and the repertoire do not share, by exact name (no
# fuzzy match): repertoire samples without a typing, typing samples without a
# repertoire.
vapp_hla_sample_check <- function(typing, samples) {
  typed <- if (hla_is_typing_table(typing)) {
    unique(as.character(typing$sample))
  } else {
    character()
  }
  samples <- unique(as.character(samples))
  list(
    untyped = setdiff(samples, typed),
    unmatched = setdiff(typed, samples)
  )
}

# The typing of an uploaded file, in the canonical table: `list(typing, error)`
# with exactly one of them NULL. The provenance is what the visitor declares;
# it is never taken from the format of the file.
vapp_hla_read_upload <- function(path, name, source_type = "unknown") {
  if (!isTRUE(source_type %in% VAPP_HLA_SOURCES)) {
    source_type <- "unknown"
  }
  raw <- tryCatch(hla_read_typing_file(path, name = name), error = function(e) {
    NULL
  })
  if (is.null(raw) || !nrow(raw)) {
    return(list(
      typing = NULL,
      error = "Could not read the uploaded file as CSV/TSV."
    ))
  }
  typing <- tryCatch(
    hla_normalize_typing(
      raw,
      source_type = source_type,
      typing_method = "session upload"
    ),
    error = function(e) NULL
  )
  if (is.null(typing) || !nrow(typing)) {
    return(list(
      typing = NULL,
      error = "No valid HLA alleles found after normalization. Check the format."
    ))
  }
  list(typing = typing, error = NULL)
}

# The template a visitor fills in: a long table the upload takes as it is.
vapp_hla_template <- function(samples) {
  samples <- as.character(samples)
  if (!length(samples)) {
    samples <- c("sample_1", "sample_2")
  }
  data.frame(
    sample = rep(samples, each = 2L),
    locus = "HLA-A",
    allele = c("HLA-A*02:01", "HLA-A*01:01"),
    stringsAsFactors = FALSE
  )
}
