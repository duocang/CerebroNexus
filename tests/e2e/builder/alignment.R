# Write the range-only preview and the same section with its final placement.
args <- commandArgs(TRUE)
out <- args[[1L]]
mode <- if (length(args) > 1L) args[[2L]] else "combined"
width <- if (mode == "large") 8200L else 40L
height <- if (mode == "large") 300L else 30L
dir.create(out, recursive = TRUE, showWarnings = FALSE)
pkgload::load_all(".", quiet = TRUE)
img <- file.path(out, "pattern.png")
png::writePNG(array((seq_len(width * height * 3) %% 251) / 250, c(height, width, 3)), img)
align <- list(
  rotation = 30, flip_x = TRUE, scale_x = 0.8, scale_y = 1.1,
  dx = 2, dy = -1, opacity = 0.7
)
align <- switch(mode,
  rotate = list(rotation = 30),
  flip = list(flip_y = TRUE),
  scale = list(scale_x = 0.8, scale_y = 1.1),
  shift = list(dx = 2, dy = -1),
  align
)
if (mode %in% c("visium", "xenium")) {
  x <- mode == "xenium"
  folder <- file.path("inst/builder/fixtures", if (x) "xenium_mouse_brain" else "spatial_alignment")
  rds <- file.path(folder, if (x) "xenium_mouse_brain.rds" else "visium_breast_cancer.rds")
  stain <- file.path(folder, if (x) "xenium_mouse_brain_dapi.png" else "visium_breast_cancer_he.jpg")
  source_file <- function(file) list(path = normalizePath(file), identity = eng_identity(file))
  recipe <- eng_recipe_single(c(list(kind = "file", format = "seurat_rds"), source_file(rds)))
  cache <- tempfile()
  dir.create(cache)
  done <- eng_run(eng_plan(recipe), cache, targets = c("d01/probe", "d01/ingest"))
  defaults <- eng_defaults_from_cache(recipe$datasets[[1]], done[["d01/ingest"]]$dir, done[["d01/probe"]]$dir)
  picture <- list(section = if (x) "fov" else "visium_breast", label = if (x) "DAPI" else "HE",
    file = source_file(stain), range = list(mode = "fit"))
  for (side in c("preview", "final")) {
    if (side == "final") picture$align <- align
    edited <- eng_recipe_edit(recipe, c("datasets", "d01", "spatial", "images"), list(picture))
    plan <- eng_plan_with_cache(eng_recipe_resolve(edited, list(d01 = defaults)), cache)
    res <- eng_run(plan, cache, targets = "d01/assemble")
    src <- file.path(res[["d01/assemble"]]$dir, "dataset.cnx")
    manifest <- cnx_read_json(file.path(src, "manifest.json"))
    section <- manifest$spatial$sections[[1L]]
    stopifnot(
      validateCerebro(src, "full")$ok,
      section$n == (if (x) 2000L else 405L),
      identical(section$images[[1L]]$label, picture$label)
    )
    dest <- file.path(out, paste0(side, ".cnx"))
    dir.create(dest)
    stopifnot(all(file.copy(list.files(src, full.names = TRUE), dest, recursive = TRUE)))
  }
  picture$file <- NULL
  jsonlite::write_json(list(images = list(picture)), file.path(out, "draft.json"), auto_unbox = TRUE)
  quit(save = "no")
}
turn <- if (mode == "combined") list(rotation_degrees = 15, flip_y = TRUE)
point <- if (mode == "combined") list(point_size = 7, point_opacity = 0.5)
draft <- list(
  images = list(list(section = "Slide", label = "HE", align = align)),
  transform = if (length(turn)) list(Slide = turn), point = if (length(point)) list(Slide = point)
)
jsonlite::write_json(draft, file.path(out, "draft.json"), auto_unbox = TRUE)
for (side in c("preview", "final")) {
  final <- side == "final"
  a <- c(40 / width, 0, 0, 30 / height, 0, 0)
  if (final) a <- eng_spatial_align(a, width, height, align)
  sections <- if (mode == "multi") c("Slide", "Second", "Third") else "Slide"
  i <- seq_len(20L * length(sections)) - 1L
  w <- cnxWriter(file.path(out, paste0(side, ".cnx")), paste0("P", i))
  w$dataset("slide", organism = "human", description = "Placement fixture",
    date_of_analysis = "2026-12-14", observation_unit = "cell", source = "synthetic")
  w$add_meta("type", c("a", "b")[1 + i %% 2], group = TRUE)
  w$set_groups(main_group = "type")
  w$add_projection("umap", cbind(x = sin(i), y = cos(i)))
  for (j in seq_along(sections)) {
    rows <- seq_len(20L) + (j - 1L) * 20L
    k <- i[rows] %% 20L
    image <- list(file = img, label = "HE", affine = if (j == 1L) a else c(1, 0, 0, 1, j, j))
    if (mode == "roi") image$roi <- c(3, 37, 2, 28)
    if (final && j == 1L && !is.null(align$opacity)) image$opacity <- align$opacity
    w$add_section(sections[[j]], rows = rows, xy = cbind(k %% 5 * 10, k %/% 5 * 10),
      images = list(image), presets = if (final) c(turn, point) else NULL)
  }
  w$set_defaults(projection = "umap", color_by = "type")
  w$finalize()
}
