# The sample data set `presets.cnx`: 60 cells in three sections, with the
# author's presets (spec 4.8) the Viewer reads when it shows a section or a ROI
# of one, and a picture with an opacity of its own. Small enough to commit; the
# front end's Spatial tests open it from this directory next to `tiny.cnx`.
#
#   cnx_make_presets(path, src)    build it at `path`; `src` is the directory
#                                  with the source pictures (`src/` here)
#
# To rebuild the committed copy: `Rscript tools/make_presets_sample.R`. The
# test `test-cnx-presets.R` fails when the writer starts to write other bytes.
#
# The author's choices, section by section (the data set's own are a point of
# 4 pixels at an opacity of 0.8, a grid of sections):
#
#   tuned    turned 30 degrees and flipped on y, points of 8 pixels at 0.4;
#            R1 turned -45 degrees with points of 3, R2 at an opacity of 0.9,
#            R10 with points of 12 at 0.2
#   plain    nothing; its picture "he" is shown at 0.6, "mask" at the default
#   partial  points of 2.5 pixels, nothing else; ROI R2 turned 90 degrees

cnx_make_presets <- function(path, src, overwrite = FALSE) {
  n <- 60L
  cells <- sprintf("P%03d", seq_len(n))
  idx <- seq_len(n) - 1L
  w <- cnxWriter(path, cells, overwrite = overwrite)
  w$dataset(
    "presets",
    organism = "human",
    description = "Fixed sample of the author's spatial presets",
    date_of_analysis = "2026-12-14",
    observation_unit = "cell",
    source = "synthetic"
  )
  block <- idx %/% 20L + 1L
  w$add_meta("cell_type", c("a", "b")[1 + idx %% 2L], group = TRUE)
  w$add_meta("roi", c("R1", "R2", "R10")[block])
  w$set_groups(main_group = "cell_type")
  w$set_spatial(roi_column = "roi")
  w$add_projection(
    "umap",
    cbind(UMAP_1 = sin(idx / 4), UMAP_2 = cos(idx / 3))
  )

  # the three ROIs lie apart, 20 cells each
  xy <- cbind(c(0, 30, 60)[block] + idx %% 5L, (idx %/% 5L) %% 4L)
  w$add_section(
    "tuned",
    rows = seq_len(n),
    xy = xy,
    presets = list(
      rotation_degrees = 30,
      flip_y = TRUE,
      point_size = 8,
      point_opacity = 0.4,
      rois = list(
        R1 = list(rotation_degrees = -45, point_size = 3),
        R2 = list(point_opacity = 0.9),
        R10 = list(point_size = 12, point_opacity = 0.2)
      )
    )
  )
  w$add_section(
    "plain",
    rows = seq_len(n),
    xy = xy,
    images = list(
      list(
        file = file.path(src, "he.png"),
        label = "he",
        affine = c(0.1, 0, 0, 0.1, 0, 0),
        opacity = 0.6
      ),
      list(
        file = file.path(src, "mask.png"),
        label = "mask",
        affine = c(0.1, 0, 0, 0.1, 0, 0)
      )
    )
  )
  w$add_section(
    "partial",
    rows = seq_len(n %/% 2L),
    xy = xy[seq_len(n %/% 2L), ],
    presets = list(
      point_size = 2.5,
      rois = list(R2 = list(rotation_degrees = 90))
    )
  )
  w$set_defaults(
    projection = "umap",
    color_by = "cell_type",
    point_size = 4,
    point_opacity = 0.8,
    display = list(spatial_layout = "grid")
  )
  w$finalize()
}
