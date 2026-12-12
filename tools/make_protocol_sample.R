# Rebuild tests/protocol-samples/tiny.cnx (see tests/protocol-samples/make-tiny.R).
#
#   Rscript tools/make_protocol_sample.R [output directory]
#
# Run from the repository root. The data set is written to
# tests/protocol-samples/tiny.cnx unless a directory is given.
args <- commandArgs(TRUE)
out <- if (length(args)) args[[1]] else "tests/protocol-samples/tiny.cnx"
suppressMessages(pkgload::load_all(".", quiet = TRUE))
source("tests/protocol-samples/make-tiny.R")
fp <- cnx_make_tiny(out, "tests/protocol-samples/src", overwrite = TRUE)
cat(fp, "\n")
source("tests/protocol-samples/make-expected.R")
jsonlite::write_json(
  cnx_make_expected(out),
  file.path(dirname(out), "expected.json"),
  auto_unbox = TRUE,
  digits = NA,
  na = "null"
)
v <- validateCerebro(out, "full")
print(v)
quit(status = if (v$ok) 0L else 1L)
