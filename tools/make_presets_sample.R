# Rebuild tests/protocol-samples/presets.cnx (see tests/protocol-samples/make-presets.R).
#
#   Rscript tools/make_presets_sample.R [output directory]
#
# Run from the repository root. The data set is written to
# tests/protocol-samples/presets.cnx unless a directory is given.
args <- commandArgs(TRUE)
out <- if (length(args)) args[[1]] else "tests/protocol-samples/presets.cnx"
suppressMessages(pkgload::load_all(".", quiet = TRUE))
source("tests/protocol-samples/make-presets.R")
fp <- cnx_make_presets(out, "tests/protocol-samples/src", overwrite = TRUE)
cat(fp, "\n")
v <- validateCerebro(out, "full")
print(v)
quit(status = if (v$ok) 0L else 1L)
