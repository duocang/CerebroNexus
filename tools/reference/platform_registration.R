# Compare the 8.8.0 registration reader with exported pixel-to-display maps.
# Arguments: 8.8.0 source, folder of the two exports, Lung13 source.
args <- commandArgs(TRUE)
stopifnot(length(args) == 3L)
old <- new.env()
sys.source(file.path(args[1], "R/spatial_image_manifest.R"), old)
sections <- function(dataset) {
  path <- file.path(args[2], paste0(dataset, ".cnx"), "manifest.json")
  jsonlite::read_json(path)$spatial$sections
}
check <- function(mapping, image) {
  pixel <- solve(old$.spatialImageAlignment(mapping, "reference"))
  expected <- as.vector(pixel[1:2, ])
  stopifnot(isTRUE(all.equal(expected, as.numeric(unlist(image$affine)), tolerance = 1e-7)))
}
# The platform CSV maps pixel to pixel. Account for the display Y flip.
csv <- tempfile(fileext = ".csv")
write.table(diag(c(1, -1, 1)), csv, sep = ",", row.names = FALSE, col.names = FALSE)
check(csv, sections("xenium-prime")[[1L]]$images[[1L]])
unlink(csv)
cat("Xenium Prime focus: registration matches\n")
where <- list.files(args[3], "fov_positions_file[.]csv$", full.names = TRUE)
stopifnot(length(where) == 1L)
pos <- read.csv(where)
lung <- Filter(function(s) s$name == "Lung13", sections("cosmx"))[[1L]]
ids <- vapply(lung$images, function(image) {
  id <- as.integer(sub("^.* ", "", image$label))
  row <- pos[pos$fov == id, ]
  stopifnot(nrow(row) == 1L)
  map <- diag(3)
  map[1:2, 3] <- c(-row$x_global_px, row$y_global_px + 3648)
  check(map, image)
  id
}, 0L)
stopifnot(length(unique(ids)) == 20L)
cat("CosMx Lung13: 20 distinct FOV registrations match\n")
