# Rebuild from the local Seurat input and the four focus planes in outs.zip.
# Rscript tools/reference/xenium_focus.R <large-examples> <focus-folder> <new.cnx> [outs.zip]
args <- commandArgs(TRUE)
stopifnot(length(args) %in% 3:4, !file.exists(args[3]))
pkgload::load_all(".", quiet = TRUE)
source_file <- file.path(args[1], "xenium-prime/builder/xenium_prime_seurat.rds")
planes <- file.path(args[2], sprintf("morphology_focus_%04d.ome.tif", 0:3))
stopifnot(all(file.exists(planes)), length(list.files(args[2])) == 4L)
print(tools::md5sum(planes))
# The small source object keeps centroids only. Use the vendor table as
# a Seurat segmentation before ingest, keeping the centroid layer first.
with_boundaries <- function(path, archive) {
  work <- tempfile("cnx-prime-")
  dir.create(work)
  on.exit(unlink(work, recursive = TRUE), add = TRUE)
  csv <- utils::unzip(archive, files = "cell_boundaries.csv.gz", exdir = work)
  stopifnot(length(csv) == 1L, file.exists(csv))
  vertices <- utils::read.csv(
    csv, colClasses = c("character", "numeric", "numeric", "NULL")
  )
  stopifnot(identical(names(vertices), c("cell_id", "vertex_x", "vertex_y")))
  object <- readRDS(path)
  fov <- object[["fov"]]
  centers <- SeuratObject::GetTissueCoordinates(fov)
  names(vertices) <- c("cell", "x", "y")
  vertices <- vertices[vertices$cell %in% centers$cell, ]
  stopifnot(
    !anyDuplicated(centers$cell), setequal(centers$cell, vertices$cell),
    all(is.finite(vertices$x)), all(is.finite(vertices$y)),
    all(table(vertices$cell) >= 3L)
  )
  fov[["segmentation"]] <- SeuratObject::CreateSegmentation(vertices)
  object[["fov"]] <- fov
  object
}
input <- if (length(args) == 4L) with_boundaries(source_file, args[4]) else source_file
eng_export_build(
  input, args[3],
  experiment_name = "Mouse brain (Xenium Prime 5K)",
  organism = "mm", groups = "cluster", assay = "Xenium",
  nUMI = "nCount_Xenium", nGene = "nFeature_Xenium",
  spatial_images = list(fov = args[2])
)
check <- validateCerebro(args[3], level = "full")
if (!check$ok) print(check$problems)
stopifnot(check$ok)
m <- cnx_read_json(file.path(args[3], "manifest.json"))
section <- m$spatial$sections[[1L]]
pics <- Filter(function(img) identical(img$kind, "tiled"), section$images)
stopifnot(m$n_cells == 63162L, length(pics) == 1L, length(pics[[1L]]$channels) == 4L)
if (length(args) == 4L) {
  b <- section$boundaries
  print(list(polygons = b$n_polygons, vertices = b$n_vertices))
  stopifnot(isTRUE(b$n_polygons == m$n_cells), isTRUE(b$n_vertices == 1577979))
}
pic <- pics[[1L]]
print(list(
  valid = check$ok, cells = m$n_cells, section = section$name,
  dimensions = c(pic$width, pic$height), channels = length(pic$channels),
  levels = length(pic$levels), affine = unlist(pic$affine),
  manifest_md5 = unname(tools::md5sum(file.path(args[3], "manifest.json")))
))
