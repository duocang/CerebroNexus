# Write the range-only preview and the same section with its final placement.
out <- commandArgs(TRUE)[[1L]]
dir.create(out, recursive = TRUE, showWarnings = FALSE)
pkgload::load_all(".", quiet = TRUE)
img <- file.path(out, "pattern.png")
png::writePNG(array((seq_len(40 * 30 * 3) %% 251) / 250, c(30, 40, 3)), img)
align <- list(
  rotation = 30, flip_x = TRUE, scale_x = 0.8, scale_y = 1.1,
  dx = 2, dy = -1, opacity = 0.7
)
turn <- list(rotation_degrees = 15, flip_y = TRUE)
point <- list(point_size = 7, point_opacity = 0.5)
draft <- list(
  images = list(list(section = "Slide", label = "HE", align = align)),
  transform = list(Slide = turn), point = list(Slide = point)
)
jsonlite::write_json(draft, file.path(out, "draft.json"), auto_unbox = TRUE)
for (side in c("preview", "final")) {
  final <- side == "final"
  a <- c(1, 0, 0, 1, 0, 0)
  if (final) a <- eng_spatial_align(a, 40, 30, align)
  i <- 0:19
  w <- cnxWriter(file.path(out, paste0(side, ".cnx")), paste0("P", i))
  w$dataset("slide", organism = "human", description = "Placement fixture",
    date_of_analysis = "2026-12-14", observation_unit = "cell", source = "synthetic")
  w$add_meta("type", c("a", "b")[1 + i %% 2], group = TRUE)
  w$set_groups(main_group = "type")
  w$add_projection("umap", cbind(x = sin(i), y = cos(i)))
  w$add_section("Slide", rows = seq_along(i), xy = cbind(i %% 5 * 10, i %/% 5 * 10),
    images = list(list(file = img, label = "HE", affine = a, opacity = if (final) align$opacity else 1)),
    presets = if (final) c(turn, point) else NULL)
  w$set_defaults(projection = "umap", color_by = "type")
  w$finalize()
}
