# ST-10, ST-11: the HLA & TCR motifs module (spec 7.3) in a Shiny test session.

hla_args <- function(ds, uploads = FALSE) {
  list(
    dataset = shiny::reactive(ds),
    selection = shiny::reactive(NULL),
    palette = shiny::reactive(NULL),
    config = list(upload_ui = uploads)
  )
}

# a typing every sample of the sample data set has at both copies of HLA-A
hla_upload_file <- function(envir = parent.frame()) {
  file <- withr::local_tempfile(fileext = ".csv", .local_envir = envir)
  utils::write.csv(
    data.frame(
      sample = rep(c("s1", "s2", "s3"), each = 2L),
      locus = "HLA-A",
      allele = c(
        "A*02:01",
        "A*01:01", # s1
        "A*03:01",
        "A*24:02", # s2
        "A*02:01",
        "A*02:01" # s3
      )
    ),
    file,
    row.names = FALSE
  )
  file
}

test_that("a data set with a motif network gets the page, one without says why not (HLA-001)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$flushReact()
    expect_equal(output$has_hla, "yes")
    expect_equal(output$message, "")
    expect_equal(output$has_typing, "yes")
  })
  none <- vapp_stats_fake()
  shiny::testServer(vapp_hla_server, args = hla_args(none), {
    session$flushReact()
    expect_equal(output$has_hla, "no")
    expect_match(output$message, "no TRA or TRB chain")
  })
})

test_that("the page says what it is: the subtitle is the fixed sentence (HLA-035)", {
  expect_equal(
    VAPP_HLA_SUBTITLE,
    "Exploratory HLA context and association — not inferred restriction."
  )
  html <- as.character(vapp_hla_ui("hla"))
  expect_match(html, VAPP_HLA_SUBTITLE, fixed = TRUE)
  # nothing on the page says an allele restricts a motif
  expect_false(grepl("restricts|restricted by this", html))
})

test_that("the chain is TRB first, and the alleles follow the typing (HLA-002, HLA-012)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$flushReact()
    expect_equal(chain_names(), c("TRB", "TRA"))
    expect_equal(chain(), "TRB")
    session$setInputs(chain = "TRA")
    expect_equal(chain(), "TRA")
    session$setInputs(chain = "nope")
    expect_equal(chain(), "TRB")
    expect_setequal(
      allele_choices()$allele,
      c("HLA-A*01:01", "HLA-A*02:01", "HLA-B*07:02")
    )
    session$setInputs(allele = "HLA-B*07:02")
    expect_equal(allele(), "HLA-B*07:02")
    session$setInputs(allele = "HLA-DQB1*03:01")
    expect_equal(allele(), allele_choices()$allele[[1L]])
  })
})

test_that("a motif or a CDR3 is locked, and the tables count it (HLA-025, HLA-026, HLA-027)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$setInputs(
      tab = "associations",
      chain = "TRB",
      feature_type = "motif",
      allele = "HLA-A*02:01"
    )
    session$flushReact()
    # the biggest motif first
    expect_equal(unname(shown_features()), c("M13_3", "M13_1"))
    session$setInputs(feature = "M13_3")
    o <- overlap()
    expect_equal(o$analysis_unit, c("s1", "s2", "s3"))
    expect_equal(o$n_feature_cells[1:2], c(30L, 30L))
    expect_equal(o$n_cells[3], 0L)
    s <- summary_data()
    expect_equal(sum(s[["Analysis units"]]), 3L)
    # one node of it
    session$setInputs(feature_type = "node", feature = "CASSLGQAYEQYF")
    expect_equal(feature_type(), "node")
    expect_equal(members()$node_id, "CASSLGQAYEQYF")
    expect_equal(overlap()$n_feature_cells[1:2], c(10L, 10L))
    # the id of the old type is no feature of the new one: nothing is drawn
    session$setInputs(feature_type = "motif")
    expect_error(members(), class = "shiny.silent.error")
    session$setInputs(feature = "M13_1")
    expect_equal(nrow(members()), 2L)
    # search narrows the list
    session$setInputs(feature_type = "node", search = "rdrg")
    expect_equal(unname(shown_features()), c("CASRDRGNTEAFF", "CASRDRGNTEAFY"))
    session$setInputs(search = "")
    expect_equal(length(shown_features()), 5L)
  })
})

test_that("the breadth table is named for the unit of the data set (HLA-037)", {
  expect_equal(
    vapp_hla_breadth_headers("cell")[c(5, 6, 10)],
    c("n_cells", "n_feature_cells", "cell_fraction")
  )
  expect_equal(
    vapp_hla_breadth_headers("analysis unit")[c(5, 6, 10)],
    c("n_analysis_units", "n_feature_analysis_units", "analysis_unit_fraction")
  )
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$flushReact()
    expect_equal(output$breadth_title, "Per-unit breadth and cell fraction")
    expect_match(output$breadth_note, "fabricated", fixed = TRUE)
    expect_match(
      output$breadth_note,
      "not of the unit's full repertoire",
      fixed = TRUE
    )
  })
})

test_that("how the receptors were chosen is said above the tables (HLA-023)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$flushReact()
    expect_equal(output$has_selection, "yes")
    expect_equal(
      output$selection_headline,
      "Fabricated fixture - nothing below is a measurement."
    )
    expect_match(output$selection_body, "constructed")
  })
})

test_that("there is no analysis without typing, and the page says which of the two cases (HLA-030)", {
  ds <- vapp_stats_sample()
  # a copy of the handle (an environment) whose manifest keeps no typing table
  stripped <- as.list.environment(ds, all.names = TRUE)
  stripped$manifest$tables <- Filter(
    function(t) !identical(t$kind, "hla_typing"),
    stripped$manifest$tables
  )
  shiny::testServer(vapp_hla_server, args = hla_args(stripped), {
    session$flushReact()
    expect_equal(output$has_typing, "no")
    expect_match(output$no_typing, "No HLA typing is stored in this data set")
    expect_equal(output$source, "Active HLA source: none")
  })
  shiny::testServer(
    vapp_hla_server,
    args = hla_args(stripped, uploads = TRUE),
    {
      session$flushReact()
      expect_equal(output$uploads, "yes")
      expect_match(output$no_typing, "Upload HLA typing in Data & QC")
    }
  )
})

test_that("Data & QC says where the typing is from, who is covered and what is wrong (HLA-032, HLA-034)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$setInputs(tab = "data_qc")
    session$flushReact()
    expect_equal(output$source, "Active HLA source: stored (unknown)")
    expect_equal(output$sample_count, "Immune-repertoire samples: 3")
    expect_equal(output$uploads, "no")
    expect_equal(vapp_hla_coverage(typing())$sample, c("s1", "s2"))
    expect_equal(output$untyped_note, "IR samples without HLA typing: s3")
    expect_equal(output$unmatched_note, "")
    # the typing was written with the source unknown: that is the one warning
    expect_equal(output$qc_message, "")
    expect_match(qc()$issue, "descriptive context only", fixed = TRUE)
  })
})

test_that("an upload replaces the typing for the session, and clearing brings the stored one back (HLA-031)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds, uploads = TRUE), {
    session$setInputs(tab = "data_qc", source_type = "genotyped")
    session$flushReact()
    expect_equal(output$uploads, "yes")
    session$setInputs(
      upload = list(datapath = hla_upload_file(), name = "typing.csv")
    )
    expect_equal(
      output$upload_message,
      "Loaded 4 alleles for 3 samples (session only)."
    )
    expect_equal(
      output$source,
      "Active HLA source: session override (genotyped)"
    )
    expect_equal(output$untyped_note, "")
    # the alleles and the calls follow at once
    expect_true("HLA-A*24:02" %in% allele_choices()$allele)
    session$setInputs(
      tab = "associations",
      chain = "TRB",
      allele = "HLA-A*02:01"
    )
    s <- vapp_hla_status(typing(), samples(), "HLA-A*02:01")
    expect_equal(s$hla_status, c("carrier", "non-carrier", "carrier"))
    session$setInputs(clear = 1)
    expect_equal(output$upload_message, "Session HLA override cleared.")
    expect_equal(output$source, "Active HLA source: stored (unknown)")
    # a file that is no typing leaves the page on what it had
    bad <- withr::local_tempfile(fileext = ".csv")
    writeLines("a,b\n1,2", bad)
    session$setInputs(upload = list(datapath = bad, name = "bad.csv"))
    expect_equal(
      output$upload_message,
      "No valid HLA alleles found after normalization. Check the format."
    )
    expect_equal(output$source, "Active HLA source: stored (unknown)")
  })
})

test_that("an upload is refused where the app does not take uploads (HLA-031)", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds, uploads = FALSE), {
    session$setInputs(tab = "data_qc")
    session$setInputs(
      upload = list(datapath = hla_upload_file(), name = "typing.csv")
    )
    expect_equal(output$uploads, "no")
    expect_equal(output$source, "Active HLA source: stored (unknown)")
    expect_equal(output$upload_message, "")
  })
})

test_that("the typing of an upload goes with the data set it was given for", {
  ds <- vapp_stats_sample()
  other <- vapp_stats_fake()
  current <- shiny::reactiveVal(ds)
  shiny::testServer(
    vapp_hla_server,
    args = list(
      dataset = current,
      selection = shiny::reactive(NULL),
      palette = shiny::reactive(NULL),
      config = list(upload_ui = TRUE)
    ),
    {
      session$setInputs(tab = "data_qc")
      session$setInputs(
        upload = list(datapath = hla_upload_file(), name = "typing.csv")
      )
      expect_match(output$source, "session override")
      current(other)
      session$flushReact()
      expect_equal(
        output$upload_message,
        "Data set changed - the uploaded HLA typing was cleared."
      )
      current(ds)
      session$flushReact()
      expect_equal(output$source, "Active HLA source: stored (unknown)")
    }
  )
})

test_that("the downloads are the normalized typing and a template", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds, uploads = TRUE), {
    session$flushReact()
    normalized <- utils::read.csv(output$normalized, na.strings = "")
    expect_equal(nrow(normalized), 3L)
    expect_equal(
      names(normalized),
      c(
        "sample",
        "donor_id",
        "locus",
        "copy",
        "allele",
        "resolution",
        "source_type",
        "typing_method",
        "source_reference",
        "confidence"
      )
    )
    template <- utils::read.csv(output$template)
    expect_equal(unique(template$sample), c("s1", "s2", "s3"))
    expect_equal(names(template), c("sample", "locus", "allele"))
  })
})

test_that("the matrix and the three tables exist for the page the reader is on", {
  ds <- vapp_stats_sample()
  shiny::testServer(vapp_hla_server, args = hla_args(ds), {
    session$setInputs(
      tab = "associations",
      chain = "TRB",
      feature_type = "motif",
      allele = "HLA-A*02:01"
    )
    session$flushReact()
    session$setInputs(feature = "M13_3")
    expect_false(is.null(output[["summary-table"]]))
    expect_false(is.null(output[["breadth-table"]]))
    expect_false(is.null(output[["matrix-table"]]))
    m <- vapp_hla_matrix(typing(), samples())
    expect_equal(nrow(m), 3L)
  })
})
