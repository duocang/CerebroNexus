# ST-14: the gene id table (spec 7.3), with no Shiny.

test_that("each species has its table, with the same columns (GID-001)", {
  mouse <- vapp_geneid_table("mouse")
  human <- vapp_geneid_table("human")
  columns <- c("gencode", "ensembl", "havana", "symbol", "type")
  expect_equal(names(mouse), columns)
  expect_equal(names(human), columns)
  # the number of genes of the two references
  expect_equal(nrow(mouse), 53379L)
  expect_equal(nrow(human), 58288L)
  expect_true("Xkr4" %in% mouse$symbol)
  expect_match(mouse$ensembl[mouse$symbol == "Xkr4"][[1L]], "^ENSMUSG")
  expect_match(human$ensembl[[1L]], "^ENSG")
  # the table is the file as it is: the same as the old viewer read it
  old <- utils::read.table(
    system.file(
      "extdata",
      "mm10_gene_ID_name.tsv.xz",
      package = "CerebroNexus"
    ),
    sep = "\t",
    header = TRUE,
    stringsAsFactors = FALSE
  )
  expect_equal(mouse, old)
})

test_that("a table is read once per process (GID-001)", {
  a <- vapp_geneid_table("human")
  b <- vapp_geneid_table("human")
  expect_identical(a, b)
})

test_that("a species the page does not have has no table", {
  expect_null(vapp_geneid_table("rat"))
  expect_null(vapp_geneid_table(NULL))
  expect_null(vapp_geneid_table(c("mouse", "human")))
  expect_null(vapp_geneid_table(NA_character_))
})

test_that("the page names the references (GID-005)", {
  info <- vapp_geneid_info()
  expect_match(info, "mouse M16; human 27", fixed = TRUE)
})
