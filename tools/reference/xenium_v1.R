# Build the 10x V1 example from its original Seurat input and the unmodified
# vendor image. The TIFF is local and is never fetched by this script.
# Rscript tools/reference/xenium_v1.R <content-inputs> <morphology.ome.tif> <new-output>
args <- commandArgs(TRUE)
stopifnot(length(args) == 3L, !file.exists(args[3]))
pkgload::load_all(".", quiet = TRUE)
source("tools/reference/content_specs.R")
tif <- normalizePath(args[2], mustWork = TRUE)
stopifnot(
  file.size(tif) == 2136455319,
  unname(tools::md5sum(tif)) == "f4cf6eb8469b95df228c089e63092b7e"
)
key <- "xenium-mouse-brain"
specs <- content_specs(args[1])
base_edits <- specs[[key]]$edits
specs[[key]]$edits <- function(n) {
  edits <- base_edits(n)
  edits$spatial.images[[2L]] <- list(
    section = "fov", label = "Morphology (full resolution)",
    file = list(path = tif, identity = eng_identity(tif))
  )
  edits
}
stopifnot(dir.create(args[3]))
result <- content_build(key, specs, args[1], args[3])
path <- result$datasets[[1]]$path
m <- cnx_read_json(file.path(path, "manifest.json"))
section <- m$spatial$sections[[1L]]
pics <- section$images
print(list(path = path, cells = m$n_cells, boundaries = section$boundaries$n_polygons))
for (pic in pics) {
  print(list(label = pic$label, kind = pic$kind, size = c(pic$width, pic$height),
             affine = unlist(pic$affine), levels = length(pic$levels)))
}
stopifnot(m$n_cells == 2000, length(pics) == 2L)
img <- pics[[2L]]
stopifnot(
  pics[[1L]]$kind == "rgb", img$kind == "tiled",
  img$width == 25640, img$height == 16652,
  length(img$channels) == 1L, length(img$levels) == 7L
)
# Both vendor rasters start at top left. The PNG height is rounded.
low <- pics[[1L]]
stopifnot(isTRUE(all.equal(unname(unlist(img$affine)), c(.2125, 0, 0, -.2125, 0, 0))))
project <- function(pic) {
  level <- pic$levels[[1L]]
  a <- unlist(pic$affine)
  uv <- rbind(c(0, 0), c(0, 1), c(1, 0), c(1, 1), c(.5, .5))
  cbind(uv[, 1] * level$width, uv[, 2] * level$height, 1) %*% matrix(a, 3, 2, byrow = TRUE)
}
stopifnot(max(abs(project(low) - project(img))) < 5448.5 / 1400)
check <- validateCerebro(path, level = "full")
if (!check$ok) print(check$problems)
stopifnot(check$ok)
cat("full validation passed\n")
