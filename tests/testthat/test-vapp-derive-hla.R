# The HLA typing as a derived value (FP-05): the carriers of every allele the
# page offers, the same ones the Associations tab counts.

test_that("the request has no parameters and is the same for every data set (FP-05)", {
  ds <- vapp_stats_sample()
  expect_true("hla_typing" %in% VAPP_DERIVE_KINDS)
  expect_equal(
    vapp_derive_canonical("hla_typing", list(), ds),
    vapp_derive_canonical("hla_typing", list(ignored = 1), ds)
  )
  expect_equal(vapp_derive_ext("hla_typing", list()), "json")
})

test_that("each analysed allele lists its carriers and non-carriers as the Associations tab counts them", {
  ds <- vapp_stats_sample()
  out <- vapp_hla_context_work(ds)
  expect_true(out$typing)
  alleles <- vapply(out$alleles, function(a) a$allele, "")
  summary <- vapp_hla_allele_summary(
    vapp_hla_stored_typing(ds),
    vapp_hla_info(ds)$samples
  )
  expect_setequal(alleles, vapp_hla_allele_choices(summary)$allele)
  for (a in out$alleles) {
    row <- summary[summary$allele == a$allele, ]
    expect_equal(a$n_carrier, row$n_carrier)
    expect_equal(a$n_noncarrier, row$n_noncarrier)
    expect_equal(a$class, hla_locus_class(a$locus))
    # a sample is never both, and the samples are the ones of the data set
    expect_length(intersect(a$carriers, a$non_carriers), 0L)
    expect_true(all(
      c(a$carriers, a$non_carriers) %in% vapp_hla_info(ds)$samples
    ))
  }
})

test_that("the file keeps arrays of one element as arrays and is read back once made", {
  ds <- vapp_stats_sample()
  dir <- withr::local_tempdir()
  key <- vapp_derive_key("fp", "hla_typing", list(context = "hla_typing"))
  file <- vapp_derive_file(dir, key, list())
  first <- vapp_hla_context_result(ds, file, list())
  expect_true(file.exists(file))
  text <- paste(readLines(file, warn = FALSE), collapse = "")
  expect_match(text, '"carriers":\\[', fixed = FALSE)
  expect_equal(vapp_hla_context_result(ds, file, list()), first)
})

test_that("a data set without a typing says so, with no alleles", {
  none <- vapp_stats_fake()
  none$manifest$hla <- list(chains = list(), filters = list(sample = c("s1")))
  none$manifest$immune <- list(samples = list("s1"))
  out <- vapp_hla_context_work(none)
  expect_false(out$typing)
  expect_length(out$alleles, 0L)
})

test_that("the coverage counts the typed samples of the data set and says why no allele can be analysed (FP-05)", {
  typing <- data.frame(
    sample = c("a", "a", "b"),
    locus = c("HLA-A", "HLA-B", "HLA-A"),
    allele = c("HLA-A*02:01", "HLA-B*07:02", "HLA-A*01:01"),
    stringsAsFactors = FALSE
  )
  # an allele can be analysed: only the coverage is given
  ok <- vapp_hla_context_coverage(typing, c("a", "b", "c"), 2L)
  expect_identical(ok$covered, 2L)
  expect_null(ok$reason)
  # no typed name is a name of the data set
  none <- vapp_hla_context_coverage(typing, c("x", "y"), 0L)
  expect_identical(none$covered, 0L)
  expect_match(
    none$reason,
    "None of the 2 typed sample names match this data set's 2 sample names. Matching is exact, never guessed.",
    fixed = TRUE
  )
  # matched, but typed only where the page cannot interpret
  dq <- typing
  dq$locus <- "HLA-DQB1"
  expect_match(
    vapp_hla_context_coverage(dq, c("a", "b"), 0L)$reason,
    "typed only at HLA-DQB1",
    fixed = TRUE
  )
  # matched and interpretable, but no contrast
  expect_match(
    vapp_hla_context_coverage(typing, c("a", "b"), 0L)$reason,
    "no carrier contrast exists",
    fixed = TRUE
  )
})

test_that("the derived typing carries the coverage and the sources the Evidence status needs (FP-05)", {
  ds <- vapp_stats_sample()
  out <- vapp_hla_context_work(ds)
  expect_true(out$stored)
  expect_true(is.numeric(out$covered) && out$covered <= out$n_samples)
  expect_identical(out$n_samples, length(vapp_hla_info(ds)$samples))
  expect_true(length(out$sources) >= 1L)
  expect_null(out$reason)
})

test_that("a motif request is keyed by chain, grouping and a set of valid cells", {
  ds <- list(n_cells = 4L, manifest = list(hla = list(
    chains = list(list(id = "000", chain = "TRA"))
  )))
  canonical <- function(rows, split = TRUE, chain = "000") {
    vapp_derive_canonical(
      "hla_network", list(chain = chain, split = split, rows = rows), ds
    )
  }
  expect_identical(canonical(c(3, 0, 3)), canonical(c(0, 3)))
  expect_false(identical(canonical(0), canonical(0, FALSE)))
  expect_error(canonical(0, chain = "001"), "settings")
  expect_error(canonical(0, split = 1), "settings")
  for (rows in list(NA_real_, Inf, -1, 0.1, 4, "0")) {
    expect_error(canonical(rows), "rows")
  }
  expect_equal(vapp_derive_ext("hla_network", list()), "json")
})
