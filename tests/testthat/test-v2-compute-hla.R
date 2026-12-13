# ST-10, ST-11: what the HLA page counts (spec 7.3), with no Shiny. The old
# package functions are the oracle here: the page's numbers must be theirs.

hla_fixture <- function(donors = NULL) {
  typing <- hla_normalize_typing(
    list(
      a = c("A*02:01", "A*01:01", "B*07:02", "B*08:01"),
      b = c("A*02:01", "A*02:01"),
      c = c("A*24:02", "A*01:01"),
      d = c("A*02", "A*03:01"),
      e = "A*01:01",
      f = c("A*03:01", "A*11:01", "DQB1*03:01", "DQB1*06:02")
    ),
    source_type = "genotyped"
  )
  if (!is.null(donors)) {
    typing$donor_id <- unname(donors[typing$sample])
  }
  typing
}

hla_segments_fixture <- function() {
  data.frame(
    sample = rep(c("a", "b", "c", "d", "e", "f", "g"), c(4, 3, 2, 2, 2, 3, 1)),
    cell = seq_len(17) - 1L,
    v_gene = "TRBV1",
    j_gene = "TRBJ1",
    cdr3 = c(
      "CASS",
      "CASS",
      "CAST",
      "CASQ", # a
      "CASS",
      "CASR",
      "CASR", # b
      "CAST",
      "CASQ", # c
      "CASS",
      "CASS", # d
      "CASR",
      "CAST", # e
      "CASS",
      "CASQ",
      "CASQ", # f
      "CASS" # g, a repertoire sample with no typing
    ),
    stringsAsFactors = FALSE
  )
}

test_that("a unit is a sample, or a donor when every sample has exactly one (HLA-033)", {
  typing <- hla_fixture()
  map <- vapp_hla_unit_map(typing, c("a", "b", "g"))
  expect_equal(map$analysis_unit, c("a", "b", "g"))
  expect_equal(unique(map$unit_type), "sample")
  donors <- c(a = "D1", b = "D1", c = "D2", d = "D2", e = "D3", f = "D3")
  by_donor <- vapp_hla_unit_map(
    hla_fixture(donors),
    c("a", "b", "c")
  )
  expect_equal(by_donor$analysis_unit, c("D1", "D1", "D2"))
  expect_equal(unique(by_donor$unit_type), "donor")
  # one sample without a donor puts every unit back to samples
  mixed <- vapp_hla_unit_map(hla_fixture(donors), c("a", "b", "g"))
  expect_equal(mixed$analysis_unit, c("a", "b", "g"))
  expect_equal(unique(mixed$unit_type), "sample")
  expect_equal(nrow(vapp_hla_unit_map(typing, character())), 0L)
  # no typing: samples
  expect_equal(
    vapp_hla_unit_map(NULL, c("x", "y"))$unit_type,
    c("sample", "sample")
  )
  # the old function gives the same map
  expect_equal(
    vapp_hla_unit_map(hla_fixture(donors), c("a", "b", "c")),
    hla_analysis_unit_map(hla_fixture(donors), c("a", "b", "c"))
  )
})

test_that("a call is a carrier, a non-carrier of a fully typed locus, or untyped (HLA-026)", {
  typing <- hla_fixture()
  samples <- c("a", "b", "c", "d", "e", "f", "g")
  status <- vapp_hla_status(typing, samples, "HLA-A*02:01")
  call <- stats::setNames(status$hla_status, status$analysis_unit)
  expect_equal(call[["a"]], "carrier")
  expect_equal(call[["b"]], "carrier")
  # typed at both copies of the locus without it
  expect_equal(call[["c"]], "non-carrier")
  expect_equal(call[["f"]], "non-carrier")
  # A*02 is too coarse to say, one copy tells nothing, no typing tells nothing
  expect_equal(call[["d"]], "untyped")
  expect_equal(call[["e"]], "untyped")
  expect_equal(call[["g"]], "untyped")
  # a coarse allele asked for is carried by a finer one
  coarse <- vapp_hla_status(typing, samples, "HLA-A*02")
  expect_equal(
    coarse$hla_status[coarse$analysis_unit %in% c("a", "b", "d")],
    rep("carrier", 3L)
  )
  expect_error(vapp_hla_status(typing, samples, "nonsense"), "recognizable")
  # the old function says the same, allele by allele
  for (a in unique(typing$allele)) {
    expect_equal(
      vapp_hla_status(typing, samples, a),
      hla_allele_status_by_unit(typing, samples, a)
    )
  }
})

test_that("the alleles are listed by how much contrast they show, in the analysed loci only (HLA-012, HLA-014)", {
  typing <- hla_fixture()
  samples <- c("a", "b", "c", "d", "e", "f")
  summary <- vapp_hla_allele_summary(typing, samples)
  old <- hla_allele_carrier_summary(typing, samples)
  expect_equal(summary$allele, old$allele)
  expect_equal(summary$n_carrier, old$n_carrier)
  expect_equal(summary$n_noncarrier, old$n_noncarrier)
  expect_equal(summary$n_untyped, old$n_untyped)
  choices <- vapp_hla_allele_choices(summary)
  # DQB1 is stored and counted, not offered
  expect_true(any(grepl("DQB1", summary$allele)))
  expect_false(any(grepl("DQB1", choices$allele)))
  # the smaller group decides: A*01:01 has 3 carriers and 3 non-carriers
  expect_equal(choices$allele[[1L]], "HLA-A*01:01")
  expect_match(choices$label[[1L]], "3 carrier / 3 non-carrier", fixed = TRUE)
  contrast <- pmin(
    summary$n_carrier[match(choices$allele, summary$allele)],
    summary$n_noncarrier[match(choices$allele, summary$allele)]
  )
  expect_false(is.unsorted(rev(contrast)))
  expect_equal(
    nrow(vapp_hla_allele_choices(vapp_hla_allele_summary(NULL, "a"))),
    0L
  )
  # typing of another cohort matches nothing
  expect_equal(nrow(vapp_hla_allele_summary(typing, c("x", "y"))), 0L)
})

test_that("the overlap of a feature has the numbers of the old function, unit by unit (HLA-026, HLA-027)", {
  typing <- hla_fixture()
  seg <- hla_segments_fixture()
  samples <- c(unique(seg$sample), "h")
  feature <- c("CASS", "CAST")
  ours <- vapp_hla_overlap(typing, seg, samples, "HLA-A*02:01", feature)
  old <- hla_descriptive_feature_overlap(
    typing,
    seg,
    samples,
    "HLA-A*02:01",
    feature
  )
  expect_equal(ours, old)
  a <- ours[ours$analysis_unit == "a", ]
  expect_equal(a$n_cells, 4L)
  expect_equal(a$n_feature_cells, 3L)
  expect_equal(a$n_unique_clonotypes, 3L)
  expect_equal(a$n_feature_clonotypes, 2L)
  expect_equal(a$cell_fraction, 0.75)
  # a unit with no row of the chain in the data set has no fraction
  expect_true(is.na(ours$cell_fraction[ours$analysis_unit == "h"]))
  # by V gene and CDR3
  seg$v_gene[seg$cdr3 == "CASS" & seg$sample == "a"] <- "TRBV9"
  by_v <- vapp_hla_overlap(typing, seg, samples, "HLA-A*02:01", "CASS", "TRBV1")
  old_v <- hla_descriptive_feature_overlap(
    typing,
    seg,
    samples,
    "HLA-A*02:01",
    "CASS",
    feature_v_gene = "TRBV1"
  )
  expect_equal(by_v, old_v)
  expect_equal(by_v$n_feature_cells[by_v$analysis_unit == "a"], 0L)
  # the summary is three rows that add up to the units
  summary <- vapp_hla_summary(ours)
  expect_equal(summary[["HLA status"]], c("carrier", "non-carrier", "untyped"))
  expect_equal(sum(summary[["Analysis units"]]), nrow(ours))
  expect_equal(sum(summary[["Units with feature"]]), sum(ours$feature_present))
  expect_match(summary[["Observed feature prevalence"]][[1L]], "^[0-9.]+%$")
  # a group with no unit has a dash, not 0%
  none <- vapp_hla_summary(ours[ours$hla_status != "non-carrier", ])
  expect_equal(none[["Observed feature prevalence"]][[2L]], "\u2014")
})

test_that("the matrix has a row per unit and a column per allele: 1, 0 or blank (HLA-028)", {
  typing <- hla_fixture()
  samples <- c("a", "b", "c", "d", "e", "f", "g")
  m <- vapp_hla_matrix(typing, samples)
  expect_equal(m, hla_unit_allele_matrix(typing, samples))
  expect_equal(nrow(m), length(samples))
  expect_equal(ncol(m), 2L + length(unique(typing$allele)))
  expect_equal(m[m$analysis_unit == "a", "HLA-A*02:01"], 1L)
  expect_equal(m[m$analysis_unit == "c", "HLA-A*02:01"], 0L)
  expect_true(is.na(m[m$analysis_unit == "g", "HLA-A*02:01"]))
  expect_equal(ncol(vapp_hla_matrix(NULL, samples)), 2L)
})

test_that("a chain's segments are the slot that names the chain, as the old parser reads them (HLA-002)", {
  x <- data.frame(
    sample = c("s1", "s1", "s2", "s2", "s2"),
    cell = 0:4,
    CTgene = c(
      "TRAV1.TRAJ2.TRAC_TRBV3.TRBJ1.TRBC1",
      "NA_TRBV4.TRBJ2.TRBC2",
      "TRAV9.TRAJ1.TRAC_NA",
      "TRBV7.TRBJ2.TRBC2",
      "IGHV1.IGHJ1.IGHM_IGKV1.IGKJ1.IGKC"
    ),
    CTaa = c("CAAA_CASSF", "NA_CASRG", "CAVV_NA", "CASSQ", "CARR_CQQ"),
    stringsAsFactors = FALSE
  )
  trb <- vapp_hla_segments(x, "TRB")
  expect_equal(trb$cdr3, c("CASSF", "CASRG", "CASSQ"))
  expect_equal(trb$v_gene, c("TRBV3", "TRBV4", "TRBV7"))
  expect_equal(trb$j_gene, c("TRBJ1", "TRBJ2", "TRBJ2"))
  expect_equal(trb$cell, c(0L, 1L, 3L))
  tra <- vapp_hla_segments(x, "TRA")
  expect_equal(tra$cdr3, c("CAAA", "CAVV"))
  expect_equal(nrow(vapp_hla_segments(x, "TRG")), 0L)
  expect_equal(nrow(vapp_hla_segments(NULL, "TRB")), 0L)
  old <- hla_parse_ir_segments(
    split(
      data.frame(
        barcode = x$cell,
        CTgene = x$CTgene,
        CTaa = x$CTaa,
        sample = x$sample
      ),
      x$sample
    ),
    "TRB"
  )
  expect_equal(old$cdr3, trb$cdr3)
  expect_equal(old$v_gene, trb$v_gene)
  expect_equal(old$j_gene, trb$j_gene)
})

test_that("the segments of the sample data set are the cells of the network (HLA-003)", {
  ds <- cnx_open_dataset(vapp_test_sample())
  info <- vapp_hla_info(ds)
  expect_true(info$available)
  expect_equal(names(info$chains), c("TRB", "TRA"))
  seg <- vapp_hla_segments(vapp_immune_rows(ds), "TRB")
  expect_equal(nrow(seg), info$chains$TRB$n_segments)
  catalog <- vapp_hla_catalog(ds, info$chains$TRB)
  # the nodes drawn at the opening size: those of a motif of at least 2
  expect_equal(nrow(catalog), info$chains$TRB$n_shown)
  expect_true(all(catalog$cdr3 %in% seg$cdr3))
  expect_equal(sort(unique(catalog$motif_group)), c("M13_1", "M13_3"))
  # a chain with no motif has no feature
  expect_equal(nrow(vapp_hla_catalog(ds, info$chains$TRA)), 0L)
  expect_equal(nrow(vapp_hla_catalog(ds, NULL)), 0L)
})

test_that("the features are motifs, largest first, or CDR3 nodes (HLA-025)", {
  catalog <- data.frame(
    node_id = c("A1", "A2", "B1", "B2", "B3", "C1"),
    cdr3 = c("A1", "A2", "B1", "B2", "B3", "C1"),
    v_gene = c("TRBV1", "TRBV1", "TRBV2", "TRBV2", "TRBV2", "TRBV3"),
    motif_group = c("M1", "M1", "M2", "M2", "M2", "M3"),
    stringsAsFactors = FALSE
  )
  motifs <- vapp_hla_feature_choices(catalog, "motif")
  expect_equal(names(motifs), c("M2 (3 CDR3)", "M1 (2 CDR3)", "M3 (1 CDR3)"))
  expect_equal(unname(motifs), c("M2", "M1", "M3"))
  nodes <- vapp_hla_feature_choices(catalog, "node", by_v = TRUE)
  expect_equal(names(nodes)[[1L]], "A1 [TRBV1]")
  expect_equal(names(vapp_hla_feature_choices(catalog, "node"))[[1L]], "A1")
  expect_equal(length(vapp_hla_feature_choices(catalog[0L, ], "motif")), 0L)
  expect_equal(
    vapp_hla_feature_members(catalog, "motif", "M2")$cdr3,
    c("B1", "B2", "B3")
  )
  expect_equal(vapp_hla_feature_members(catalog, "node", "C1")$cdr3, "C1")
  # an id of the other type is no feature
  expect_equal(nrow(vapp_hla_feature_members(catalog, "node", "M2")), 0L)
  expect_equal(nrow(vapp_hla_feature_members(catalog, "motif", NULL)), 0L)
})

test_that("how the receptors were chosen is warned about as the data set declares it (HLA-023)", {
  for (kind in c("association-conditioned", "synthetic", "antigen-selected")) {
    w <- vapp_hla_selection(kind)
    expect_true(nzchar(w$headline))
    expect_true(nzchar(w$body))
    expect_true(nzchar(w$subset))
  }
  expect_match(
    vapp_hla_selection("association-conditioned")$headline,
    "Positive control - the contrast below is built in.",
    fixed = TRUE
  )
  expect_match(
    vapp_hla_selection("synthetic")$headline,
    "Fabricated fixture - nothing below is a measurement.",
    fixed = TRUE
  )
  expect_match(
    vapp_hla_selection("antigen-selected")$headline,
    "Selected repertoire - read the contrast as suggestive, not as a test.",
    fixed = TRUE
  )
  expect_equal(
    vapp_hla_selection("synthetic", "Made by hand.")$body,
    "Made by hand."
  )
  # a data set that declares nothing, or something unknown, gets no warning
  expect_null(vapp_hla_selection(NULL))
  expect_null(vapp_hla_selection("unselected"))
  expect_null(vapp_hla_selection(c("synthetic", "synthetic")))
})

test_that("an upload is read as a long or a wide table, and its provenance is what the visitor says (HLA-031)", {
  long <- withr::local_tempfile(fileext = ".csv")
  utils::write.csv(
    data.frame(
      sample = c("s1", "s1", "s2", "s2"),
      locus = "HLA-A",
      allele = c("A*02:01", "A*01:01", "HLA-A*03:01", "A*24:02")
    ),
    long,
    row.names = FALSE
  )
  r <- vapp_hla_read_upload(long, "typing.csv", "imputed")
  expect_null(r$error)
  expect_equal(
    sort(unique(r$typing$allele)),
    c("HLA-A*01:01", "HLA-A*02:01", "HLA-A*03:01", "HLA-A*24:02")
  )
  expect_equal(unique(r$typing$source_type), "imputed")
  expect_equal(unique(r$typing$typing_method), "session upload")
  # the wide table keeps the HLA-*_1 names the normalizer looks for
  wide <- withr::local_tempfile(fileext = ".tsv")
  utils::write.table(
    data.frame(
      sample = c("s1", "s2"),
      "HLA-A_1" = c("A*02:01", "A*03:01"),
      "HLA-A_2" = c("A*01:01", "A*24:02"),
      check.names = FALSE
    ),
    wide,
    sep = "\t",
    row.names = FALSE,
    quote = FALSE
  )
  w <- vapp_hla_read_upload(wide, "typing.tsv", "genotyped")
  expect_null(w$error)
  expect_equal(nrow(w$typing), 4L)
  expect_equal(unique(w$typing$source_type), "genotyped")
  # never guessed from the format: no or a wrong provenance is "unknown"
  expect_equal(
    unique(vapp_hla_read_upload(long, "typing.csv")$typing$source_type),
    "unknown"
  )
  expect_equal(
    unique(
      vapp_hla_read_upload(long, "typing.csv", "bogus")$typing$source_type
    ),
    "unknown"
  )
  # a file that is not a table, and a table with no allele
  junk <- withr::local_tempfile(fileext = ".csv")
  writeLines(character(), junk)
  expect_equal(
    vapp_hla_read_upload(junk, "typing.csv")$error,
    "Could not read the uploaded file as CSV/TSV."
  )
  empty <- withr::local_tempfile(fileext = ".csv")
  utils::write.csv(
    data.frame(sample = "s1", locus = "HLA-A", allele = "garbage"),
    empty,
    row.names = FALSE
  )
  expect_equal(
    vapp_hla_read_upload(empty, "typing.csv")$error,
    "No valid HLA alleles found after normalization. Check the format."
  )
  expect_equal(
    vapp_hla_read_upload(file.path(tempdir(), "none.csv"), "none.csv")$error,
    "Could not read the uploaded file as CSV/TSV."
  )
})

test_that("coverage and sample names are counted by exact name (HLA-032)", {
  typing <- hla_fixture()
  cov <- vapp_hla_coverage(typing)
  expect_equal(cov$sample, c("a", "b", "c", "d", "e", "f"))
  expect_equal(cov$n_alleles[cov$sample == "a"], 4L)
  expect_equal(cov$n_alleles[cov$sample == "b"], 1L)
  expect_equal(cov$loci[cov$sample == "a"], "HLA-A, HLA-B")
  expect_equal(cov, hla_coverage_by_sample(typing), ignore_attr = TRUE)
  expect_equal(nrow(vapp_hla_coverage(NULL)), 0L)
  check <- vapp_hla_sample_check(typing, c("a", "b", "A", "g"))
  expect_equal(check$untyped, c("A", "g"))
  expect_equal(check$unmatched, c("c", "d", "e", "f"))
  expect_equal(vapp_hla_sample_check(NULL, c("x", "y"))$untyped, c("x", "y"))
})

test_that("the template is a long table the upload takes as it is (HLA-031)", {
  template <- vapp_hla_template(c("s1", "s2"))
  expect_equal(names(template), c("sample", "locus", "allele"))
  expect_equal(nrow(template), 4L)
  file <- withr::local_tempfile(fileext = ".csv")
  utils::write.csv(template, file, row.names = FALSE)
  expect_null(vapp_hla_read_upload(file, "t.csv")$error)
  expect_equal(
    unique(vapp_hla_template(character())$sample),
    c("sample_1", "sample_2")
  )
})
