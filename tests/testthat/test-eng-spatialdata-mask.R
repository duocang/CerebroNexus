test_that("mask centroids combine partial chunks and follow table instance ids", {
  directory <- withr::local_tempdir()
  writeLines(
    '{"zarr_format":2,"shape":[2,3],"chunks":[2,2],"dtype":"|u1","compressor":null,"fill_value":0,"order":"C","filters":null}',
    file.path(directory, ".zarray")
  )
  writeBin(as.raw(c(5, 5, 0, 7)), file.path(directory, "0.0"))
  writeBin(as.raw(c(5, 7, 7, 7)), file.path(directory, "0.1"))
  xy <- eng_sd_mask_centres(directory, c(7, 5, 0, 99, 5))
  expect_equal(xy[1, ], c(1.5, 1))
  expect_equal(xy[2, ], c(1, 0))
  expect_true(all(is.na(xy[3:4, ])))
  expect_equal(xy[2, ], xy[5, ])
})

test_that("a table joins two masks by instance id in a common coordinate system", {
  skip_if_not_installed("SingleCellExperiment")
  path <- withr::local_tempdir()
  make <- function(group, attrs) {
    directory <- file.path(path, group)
    dir.create(directory, recursive = TRUE)
    writeLines('{"zarr_format":2}', file.path(directory, ".zgroup"))
    writeLines(attrs, file.path(directory, ".zattrs"))
    directory
  }
  make("tables/table", '{"instance_key":"id","region_key":"region"}')
  for (name in c("a", "b", "stain")) {
    folder <- if (name == "stain") "images" else "labels"
    dir <- make(file.path(folder, name), paste0(
      '{"multiscales":[{"axes":[{"name":"y"},{"name":"x"}],',
      '"datasets":[{"path":"0"}],"coordinateTransformations":[',
      '{"type":"translation","translation":[100,200],"output":{"name":"private_', name, '"}},',
      '{"type":"translation","translation":[2,', if (name == "b") 10 else 0,
      '],"output":{"name":"slide"}}]}]}'
    ))
    dir.create(file.path(dir, "0"))
    writeLines(
      '{"zarr_format":2,"shape":[2,2],"chunks":[2,2],"dtype":"|u1","compressor":null,"fill_value":0,"order":"C","filters":null}',
      file.path(dir, "0", ".zarray")
    )
    writeBin(as.raw(c(1, 0, 0, 7)), file.path(dir, "0", "0.0"))
  }
  sce <- SingleCellExperiment::SingleCellExperiment(
    assays = list(counts = matrix(1, 2, 3)),
    colData = data.frame(region = c("b", "a", "a"), id = c(7, 7, 1))
  )
  got <- eng_sd_labels(sce, path)
  expect_equal(unname(SingleCellExperiment::reducedDim(got, "spatial")), cbind(c(11, 1, 0), c(-3, -3, -2)))
  expect_equal(SummarizedExperiment::colData(got)$library_id, rep("slide", 3))
  refs <- got@metadata$cerebro_spatial_images$slide
  expect_setequal(names(refs), c("a", "b", "stain"))
  expect_equal(unlist(refs$b$registration), c(1, 0, 0, 1, 10, 2))
  part <- eng_sd_labels(sce, path, "a", FALSE)
  expect_equal(ncol(part), 2)
  expect_null(part@metadata$cerebro_spatial_images)
})

test_that("affine rows and columns follow their own named axes", {
  entry <- list(
    type = "affine", input = list(axes = c("y", "x")),
    output = list(axes = list(list(name = "x"), list(name = "y"))),
    affine = list(c(0, 3, 10), c(2, 0, 5))
  )
  expect_equal(.sdAffine(list(entry), c("y", "x")) %*% c(2, 4, 1), matrix(c(16, 13, 1)))
  entry$affine[[1]] <- c(1, 2)
  expect_null(.sdAffine(list(entry), c("x", "y")))
})
