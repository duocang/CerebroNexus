pkgload::load_all(".", quiet = TRUE)
url <- "https://viv-demo.storage.googleapis.com/Vanderbilt-Spraggins-Kidney-MxIF.ome.tif"
host <- "viv-demo.storage.googleapis.com"
image <- img_tiff_open_remote(url, host)
tryCatch({
  stopifnot(image$width == 52660, image$height == 36040, length(image$channels) == 4L)
  index <- img_tiff_index_parts(image, NULL)
  level <- image$levels[[1]]
  for (channel in 0:3) {
    range <- img_tiff_tile_ranges(index, channel * length(image$levels), level, floor(image$width / level$tile_w / 2),
                                   floor(image$height / level$tile_h / 2))
    bytes <- img_remote_fetch_tile(url, host, 8448652550, range$offsets, range$counts)
    print(lengths(bytes))
    stopifnot(sum(lengths(bytes)) == sum(range$counts), sum(range$counts) > 0)
  }
}, finally = image$close())

args <- commandArgs(TRUE)
if (length(args)) {
  source("tests/testthat/helper-cnx.R")
  options(cerebro.remote_image_hosts = host)
  w <- cnxWriter(file.path(args[[1]], "kidney.cnx"), cnx_test_cells(20L))
  w$dataset("kidney")
  w$add_projection("umap", cbind(seq_len(20L), sin(seq_len(20L))))
  w$add_section(
    "s", rows = seq_len(20L),
    xy = cbind(seq(0, 52660, length.out = 20), seq(0, 36040, length.out = 20)),
    images = list(list(url = url, label = "kidney"))
  )
  w$finalize()
}
