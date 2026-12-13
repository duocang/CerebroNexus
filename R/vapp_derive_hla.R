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

vapp_hla_context_work <- function(dataset) {
  info <- vapp_hla_info(dataset)
  typing <- vapp_hla_stored_typing(dataset)
  samples <- as.character(info$samples)
  empty <- list(
    typing = FALSE,
    source_type = NULL,
    unit = "sample",
    alleles = list()
  )
  if (!hla_is_typing_table(typing) || !nrow(typing) || !length(samples)) {
    return(empty)
  }
  choices <- vapp_hla_allele_choices(vapp_hla_allele_summary(typing, samples))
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
    typing = TRUE,
    source_type = if (length(source) == 1L && !is.na(source)) {
      source
    } else {
      "mixed"
    },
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
        vapp_hla_context_work(dataset),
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
