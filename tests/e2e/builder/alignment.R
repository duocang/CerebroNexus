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
  i <- 0:19
  w <- cnxWriter(file.path(out, paste0(side, ".cnx")), paste0("P", i))
  w$dataset("slide", organism = "human", description = "Placement fixture",
    date_of_analysis = "2026-12-14", observation_unit = "cell", source = "synthetic")
  w$add_meta("type", c("a", "b")[1 + i %% 2], group = TRUE)
  w$set_groups(main_group = "type")
  w$add_projection("umap", cbind(x = sin(i), y = cos(i)))
  w$add_section("Slide", rows = seq_along(i), xy = cbind(i %% 5 * 10, i %/% 5 * 10),
    images = list(list(file = img, label = "HE", affine = a, opacity = if (final && !is.null(align$opacity)) align$opacity else 1)),
    presets = if (final) c(turn, point) else NULL)
  w$set_defaults(projection = "umap", color_by = "type")
  w$finalize()
}
