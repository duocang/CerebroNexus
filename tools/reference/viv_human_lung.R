# Run from the checkout. Arguments: 10x preview folder and a new test .cnx.
args <- commandArgs(TRUE)
stopifnot(length(args) == 2L)
pkgload::load_all(".", quiet = TRUE)
stem <- file.path(normalizePath(args[1]), "Xenium_V1_humanLung_Cancer_FFPE")
image <- paste0(stem, "_he_image.ome.tif")
cells <- read.csv(paste0(stem, "_cells.csv.gz"))
xy <- as.matrix(cells[c("x_centroid", "y_centroid")])
reg <- eng_platform_registration(image, NULL)
stopifnot(nrow(xy) == 162254L, identical(reg$format, "xenium"))
affine <- eng_image_registration(reg)
matrix_lines <- readLines(paste0(stem, "_he_imagealignment.csv"), warn = FALSE)
expected <- as.matrix(read.csv(text = matrix_lines, header = FALSE))
expected[1:2, ] <- expected[1:2, ] * 0.2125
stopifnot(isTRUE(all.equal(affine, as.numeric(expected[1:2, ]))))
pixels <- t(solve(expected, t(cbind(xy, 1))))
info <- readOmeTiffInfo(image)
stopifnot(info$width == 11580, info$height == 45087)
inside <- pixels[, 1] >= 0 & pixels[, 1] < info$width & pixels[, 2] >= 0 & pixels[, 2] < info$height
print(table(inside))
print(info$levels)
w <- cnxWriter(args[2], cells$cell_id)
w$dataset("Human lung")
w$add_projection("xy", xy)
w$add_section(
  "lung", rows = seq_len(nrow(xy)), xy = xy,
  images = list(list(file = image, label = "H&E", placement = list(
    registration = affine, axis = "down", box = c(range(xy[, 1]), range(xy[, 2]))
  )))
)
w$finalize()
stored <- cnx_read_json(file.path(args[2], "manifest.json"))$spatial$sections[[1]]$images[[1]]
actual <- matrix(unlist(stored$affine), 2)
error <- max(abs(t(actual %*% t(pixels)) - xy))
print(error)
stopifnot(error < 1e-6, mean(inside) > 0.9, validateCerebro(args[2], level = "full")$ok)
