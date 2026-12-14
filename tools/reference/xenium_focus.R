# Rebuild from the local Seurat input and the four focus planes in outs.zip.
# Rscript tools/reference/xenium_focus.R <large-examples> <focus-folder> <new.cnx>
args <- commandArgs(TRUE)
stopifnot(length(args) == 3L, !file.exists(args[3]))
pkgload::load_all(".", quiet = TRUE)
source_file <- file.path(args[1], "xenium-prime/builder/xenium_prime_seurat.rds")
planes <- file.path(args[2], sprintf("morphology_focus_%04d.ome.tif", 0:3))
stopifnot(all(file.exists(planes)), length(list.files(args[2])) == 4L)
print(tools::md5sum(planes))
eng_export_build(
  source_file, args[3],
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
pic <- pics[[1L]]
print(list(
  valid = check$ok, cells = m$n_cells, section = section$name,
  dimensions = c(pic$width, pic$height), channels = length(pic$channels),
  levels = length(pic$levels), affine = unlist(pic$affine),
  manifest_md5 = unname(tools::md5sum(file.path(args[3], "manifest.json")))
))
