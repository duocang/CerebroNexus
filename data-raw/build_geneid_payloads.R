# Run from the repository root after changing either bundled reference.
source("R/vapp_geneid_compute.R")

copy_reference <- function(species, genome) {
  input <- xzfile(
    file.path("inst", "extdata", VAPP_GENEID_FILES[[species]]),
    "rb"
  )
  on.exit(close(input), add = TRUE)
  output <- gzfile(
    file.path("inst", "web", "geneid", paste0(genome, ".tsv.gz")),
    "wb"
  )
  on.exit(close(output), add = TRUE)
  repeat {
    bytes <- readBin(input, "raw", n = 1048576L)
    if (!length(bytes)) {
      break
    }
    writeBin(bytes, output)
  }
}

copy_reference("mouse", "mm10")
copy_reference("human", "hg38")
