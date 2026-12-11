# docs/rebuild/cnx-format.md is the format as a stand-alone text. Its JSON
# examples are real writer output, each marked with the schema definition it
# is an instance of (```json def=<name>); they must keep matching the schema.
doc_file <- function() {
  testthat::test_path("..", "..", "docs", "rebuild", "cnx-format.md")
}

doc_blocks <- function(lines) {
  start <- grep("^```json def=", lines)
  lapply(start, function(i) {
    end <- i + which(lines[(i + 1L):length(lines)] == "```")[[1L]]
    list(
      def = sub("^```json def=", "", lines[[i]]),
      text = paste(lines[(i + 1L):(end - 1L)], collapse = "\n"),
      line = i
    )
  })
}

test_that("every JSON example of the format document matches the schema", {
  skip_if_not(file.exists(doc_file()), "the docs are not part of the package")
  lines <- readLines(doc_file(), encoding = "UTF-8", warn = FALSE)
  blocks <- doc_blocks(lines)
  expect_gte(length(blocks), 12L)
  schema <- cnx_manifest_schema()
  for (b in blocks) {
    want <- if (identical(b$def, "manifest")) {
      schema
    } else {
      list(`$ref` = sprintf("#/$defs/%s", b$def))
    }
    x <- jsonlite::fromJSON(b$text, simplifyVector = FALSE)
    problems <- cnx_schema_errors(x, want, schema)
    expect_identical(
      problems,
      character(),
      info = sprintf("line %d (%s)", b$line, b$def)
    )
  }
})

test_that("the format document says something about every part of the manifest", {
  skip_if_not(file.exists(doc_file()), "the docs are not part of the package")
  txt <- paste(
    readLines(doc_file(), encoding = "UTF-8", warn = FALSE),
    collapse = "\n"
  )
  for (key in cnx_manifest_keys()) {
    expect_true(grepl(sprintf("`%s`", key), txt, fixed = TRUE), info = key)
  }
  for (kind in names(CNX_TABLE_KINDS)) {
    expect_true(grepl(sprintf("`%s`", kind), txt, fixed = TRUE), info = kind)
  }
  for (page in unlist(cnx_manifest_schema()$properties$pages$items$enum)) {
    expect_true(grepl(sprintf("`%s`", page), txt, fixed = TRUE), info = page)
  }
})
