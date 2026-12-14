# Writes the tile protocol samples (docs/rebuild/tile-service.md): two small
# TIFF files and, for some requests, the body the tile route answers with.
# `tests/testthat/test-vapp-tile.R` asks the route again and compares it with
# these files; `srcts/test/tile-samples.test.ts` parses the same files.
#
#   Rscript tests/protocol-samples/tile/make-tile-samples.R   (from the package root)
args <- commandArgs(TRUE)
root <- normalizePath(".", winslash = "/")
stopifnot(file.exists(file.path(root, "DESCRIPTION")))
pkgload::load_all(root, quiet = TRUE)
for (f in c("helper-cnx.R", "helper-img-tiff.R", "helper-vapp-tile.R")) {
  source(file.path(root, "tests", "testthat", f), local = TRUE)
}
out <- file.path(root, "tests", "protocol-samples", "tile")

planes <- tiff_test_planes(40L, 30L, 3L)
write_test_tiff(
  file.path(out, "tiles.ome.tif"),
  planes,
  levels = 3L,
  names = c("DAPI", "CD3", "CD8")
)
# 16 strips of 16 rows make a virtual tile; 70 rows fill 5 of them
write_test_tiff(
  file.path(out, "strips.ome.tif"),
  tiff_test_planes(40L, 70L, 3L),
  levels = 2L,
  names = c("DAPI", "CD3", "CD8"),
  strips = TRUE
)

# a stack: 2 channels, 3 z planes and 2 time points in the order XYCZT, the
# plane of channel c at (z, t) being plane c + 2 * (z + 3 * t) of the file
# (VIV-15; the tests of the page ask for these planes by name)
write_test_tiff(
  file.path(out, "stack.ome.tif"),
  tiff_test_planes(40L, 30L, 2L * 3L * 2L),
  levels = 3L,
  ome = tiff_test_stack_xml(2L, 3L, 2L, "XYCZT")
)

cases <- list(
  list(
    name = "tiles-two-channels",
    image = "tiles",
    query = "l=0&x=1&y=0&c=0,2"
  ),
  list(name = "tiles-edge", image = "tiles", query = "l=0&x=2&y=1&c=1"),
  list(
    name = "tiles-coarse-level",
    image = "tiles",
    query = "l=2&x=0&y=0&c=0,1,2"
  ),
  list(name = "strips-first", image = "strips", query = "l=0&x=0&y=0&c=0,1"),
  list(name = "strips-one-channel", image = "strips", query = "l=1&x=0&y=0&c=2"),
  list(
    name = "stack-first-plane",
    image = "stack",
    query = "l=0&x=1&y=0&c=0,1&z=0&t=0"
  ),
  list(
    name = "stack-z2-t1",
    image = "stack",
    query = "l=0&x=1&y=0&c=0,1&z=2&t=1"
  ),
  list(
    name = "stack-z1-t0-coarse",
    image = "stack",
    query = "l=2&x=0&y=0&c=1&z=1&t=0"
  )
)

services <- list()
for (image in c("tiles", "strips", "stack")) {
  env <- environment()
  path <- vt_dataset(
    list(list(file = file.path(out, paste0(image, ".ome.tif")), label = image)),
    envir = env
  )
  services[[image]] <- vt_service(path)
}

md5 <- function(bytes) {
  f <- tempfile()
  writeBin(bytes, f)
  on.exit(unlink(f))
  unname(tools::md5sum(f))
}

described <- lapply(cases, function(case) {
  s <- services[[case$image]]
  response <- vt_get(s, case$query)
  stopifnot(identical(response$status, 200L))
  writeBin(response$content, file.path(out, paste0(case$name, ".bin")))
  chunks <- vt_chunks(response$content)
  img <- s$dataset$manifest$spatial$sections[[1L]]$images[[1L]]
  level <- img$levels[[
    as.integer(sub("^l=([0-9]+).*", "\\1", case$query)) + 1L
  ]]
  list(
    name = case$name,
    image = case$image,
    query = case$query,
    body = paste0(case$name, ".bin"),
    dtype = img$dtype,
    tile_w = level$tile_w,
    tile_h = level$tile_h,
    strips = level$strips,
    chunk_bytes = I(unlist(lapply(chunks, length))),
    chunk_md5 = I(unlist(lapply(chunks, function(b) {
      if (length(b)) md5(b) else NA_character_
    }))),
    # the samples of an uncompressed chunk, row by row (u16, little endian)
    values = lapply(chunks, function(b) {
      if (length(b)) {
        as.integer(readBin(
          b,
          "integer",
          n = length(b) %/% 2L,
          size = 2L,
          signed = FALSE,
          endian = "little"
        ))
      }
    })
  )
})
jsonlite::write_json(
  list(
    note = "bodies of the tile route (docs/rebuild/tile-service.md); regenerate with make-tile-samples.R",
    cases = described
  ),
  file.path(out, "samples.json"),
  auto_unbox = TRUE,
  null = "null",
  pretty = TRUE,
  na = "null"
)
cat("wrote", length(described), "samples\n")
