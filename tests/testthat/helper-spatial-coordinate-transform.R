## Undoes a coordinate transform from its normalized provenance (rotation,
## scale and pivot), so a test can check that a transform round trip keeps
## the coordinate fingerprint. Only tests invert transforms; the shipped
## runtime never does.
spatial_test_invert_coordinate_transform <- function(coordinates, transform) {
  pivot <- transform$pivot
  angle <- transform$rotation_degrees * pi / 180
  scaled_x <- (coordinates$x - pivot[["x"]]) / transform$scale
  scaled_y <- (coordinates$y - pivot[["y"]]) / transform$scale
  coordinates$x <- pivot[["x"]] + cos(angle) * scaled_x + sin(angle) * scaled_y
  coordinates$y <- pivot[["y"]] - sin(angle) * scaled_x + cos(angle) * scaled_y
  coordinates
}
