# The HLA typing of a data set for the Motif Network (spec 9.3, FP-05): which
# samples carry which allele. The typing table is a qs2 only R can read, so the
# browser asks for it here and does the rest (the scope, the cohort, the colours)
# on the cells it already holds. The answer is the same for every request of a
# data set, so the request has no parameters.
#
# Only the loci the page analyses are listed (`VAPP_HLA_LOCI`), the ones that
# can show the most contrast first (`vapp_hla_allele_choices()`), and a carrier
# is decided as the Associations tab decides it (`vapp_hla_status()`), so the
# two tabs count the same samples. The typing is the stored one: a typing a
# visitor uploaded on the Data & QC tab is kept in that tab's session and does
# not reach the Motif Network.

vapp_hla_context_canonical <- function(params, dataset) {
  list(context = "hla_typing")
}

# The samples of one allele by their call. `status` is the call per analysis
# unit (a donor or a sample); `unit_map` says which samples a unit holds.
vapp_hla_context_samples <- function(status, unit_map, call) {
  units <- status$analysis_unit[status$hla_status == call]
  sort(unique(as.character(unit_map$sample[unit_map$analysis_unit %in% units])))
}

# How far the stored typing covers the samples of the data set, and, when no
# allele can be analysed, why (the old page's `hla_no_allele_reason`): the typed
# samples that are samples of the data set, and the sentence for the reader.
vapp_hla_context_coverage <- function(typing, samples, n_choices) {
  typed <- unique(as.character(typing$sample))
  covered <- sum(samples %in% typed)
  reason <- NULL
  if (n_choices == 0L) {
    matched <- intersect(typed, samples)
    if (!length(matched)) {
      reason <- sprintf(
        paste(
          "None of the %d typed sample names match this data set's %d sample",
          "names. Matching is exact, never guessed."
        ),
        length(typed),
        length(samples)
      )
    } else {
      loci <- sort(unique(as.character(typing$locus[
        typing$sample %in% matched
      ])))
      reason <- if (!any(loci %in% HLA_MVP_LOCI)) {
        sprintf(
          paste(
            "The matched samples are typed only at %s. This page can interpret",
            "%s; DQ and DP are alpha/beta heterodimers and are not",
            "independently interpretable without pairing."
          ),
          paste(loci, collapse = ", "),
          paste(HLA_MVP_LOCI, collapse = ", ")
        )
      } else {
        paste(
          "The matched, interpretable alleles are carried by every sample or",
          "by none, so no carrier contrast exists in this data set."
        )
      }
    }
  }
  list(covered = covered, reason = reason)
}

vapp_hla_context_work <- function(
  dataset,
  typing = vapp_hla_stored_typing(dataset)
) {
  info <- vapp_hla_info(dataset)
  samples <- as.character(info$samples)
  empty <- list(
    typing = FALSE,
    stored = FALSE,
    source_type = NULL,
    unit = "sample",
    alleles = list()
  )
  if (!hla_is_typing_table(typing) || !nrow(typing) || !length(samples)) {
    return(empty)
  }
  choices <- vapp_hla_allele_choices(vapp_hla_allele_summary(typing, samples))
  coverage <- vapp_hla_context_coverage(typing, samples, nrow(choices))
  unit_map <- vapp_hla_unit_map(typing, samples)
  summary <- vapp_hla_allele_summary(typing, samples)
  alleles <- lapply(choices$allele, function(a) {
    status <- vapp_hla_status(typing, samples, a, unit_map)
    row <- summary[match(a, summary$allele), , drop = FALSE]
    list(
      allele = a,
      locus = row$locus,
      class = hla_locus_class(row$locus),
      n_carrier = row$n_carrier,
      n_noncarrier = row$n_noncarrier,
      n_untyped = row$n_untyped,
      carriers = I(vapp_hla_context_samples(status, unit_map, "carrier")),
      non_carriers = I(vapp_hla_context_samples(
        status,
        unit_map,
        "non-carrier"
      ))
    )
  })
  source <- unique(as.character(typing$source_type))
  list(
    typing = length(alleles) > 0L,
    stored = TRUE,
    source_type = if (length(source) == 1L && !is.na(source)) {
      source
    } else {
      "mixed"
    },
    sources = I(source[!is.na(source)]),
    covered = coverage$covered,
    n_samples = length(samples),
    reason = coverage$reason,
    unit = unit_map$unit_type[[1L]],
    alleles = alleles
  )
}

# The answer as a file kept next to the other derived values, read back for the
# reply.
vapp_hla_context_result <- function(dataset, file, canonical) {
  if (!file.exists(file)) {
    dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
    tmp <- paste0(file, ".tmp")
    on.exit(unlink(tmp), add = TRUE)
    writeLines(
      as.character(jsonlite::toJSON(
        if (is.null(canonical$chain)) {
          vapp_hla_context_work(dataset)
        } else {
          vapp_hla_network_work(dataset, canonical)
        },
        auto_unbox = TRUE,
        null = "null"
      )),
      tmp
    )
    if (!file.rename(tmp, file)) {
      vapp_derive_error("cannot write the result")
    }
  }
  jsonlite::fromJSON(file, simplifyVector = FALSE)
}

# Only dataset rows cross the bridge. Reconstruct the annotated input exactly
# as the writer does, without applying its opening sample limit a second time.
vapp_hla_network_canonical <- function(params, dataset) {
  chains <- dataset$manifest$hla$chains
  id <- params$chain
  ids <- vapply(chains, function(x) x$id, character(1))
  if (!is.character(id) || length(id) != 1L || !id %in% ids ||
      !is.logical(params$split) || length(params$split) != 1L ||
      is.na(params$split)) {
    vapp_derive_error("invalid motif network settings")
  }
  rows <- unlist(params$rows, use.names = FALSE)
  if (length(rows) && (!is.numeric(rows) || any(!is.finite(rows)) ||
      any(rows != floor(rows) | rows < 0 | rows >= dataset$n_cells))) {
    vapp_derive_error("invalid motif network rows")
  }
  list(
    chain = chains[[match(id, ids)]]$chain,
    split = params$split,
    rows = sort(unique(as.integer(rows)))
  )
}

vapp_hla_network_work <- function(ds, spec) {
  entries <- Filter(
    function(t) identical(t$kind, "immune_repertoire"),
    ds$manifest$tables
  )
  if (!length(entries)) {
    vapp_derive_error("The source repertoire is missing.")
  }
  frames <- lapply(entries, function(t) ds$table(t$kind, t$key))
  names(frames) <- vapply(entries, function(t) t$key$sample, character(1))
  hla <- ds$manifest$hla
  groups <- intersect(names(hla$filters), ds$meta_names())
  cols <- intersect(unique(c(groups, hla$lineage_column)), ds$meta_names())
  cells <- ds$cell_names()
  md <- data.frame(cell_barcode = cells)
  if (length(cols)) {
    md[cols] <- ds$meta_table(cols)
  }
  ir <- hla_annotate_ir_metadata(frames, md)
  seg <- cnx_hla_segments(ir, spec$chain, cells)
  seg <- seg[seg$cell_index %in% (spec$rows + 1L), , drop = FALSE]
  if (!nrow(seg)) {
    return(list(empty = TRUE))
  }
  frame <- cnx_hla_first_frame(
    seg, groups, hla$lineage_column, spec$split, limit = FALSE
  )
  if (!hla_motif_graph_ok(frame$graph)) {
    guard <- attr(frame$graph, "guard")
    if (!is.null(guard)) {
      vapp_derive_error(guard)
    }
    return(list(empty = TRUE))
  }
  cnx_hla_write_chain(NULL, NULL, frame, spec$split, seg$cell_index)
}
