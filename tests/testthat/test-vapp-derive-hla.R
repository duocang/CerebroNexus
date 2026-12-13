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
