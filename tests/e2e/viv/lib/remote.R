# Build three small datasets and keep the range server alive for the browser.
args <- commandArgs(TRUE)
root <- args[[1]]
dir <- args[[2]]
pkgload::load_all(root, quiet = TRUE)
for (file in c("cnx", "img-tiff", "img-remote", "img-zarr")) {
  source(file.path(root, "tests/testthat", paste0("helper-", file, ".R")))
}
local({
  web <- file.path(dir, "web")
  dir.create(web)
  planes <- tiff_test_planes(40L, 30L, 2L)
  write_test_tiff(
    file.path(web, "one.ome.tif"),
    tiff_test_planes(40L, 30L, 8L),
    ome = tiff_test_stack_xml(2L, 2L, 2L)
  )
  write_test_tiff(file.path(web, "master.ome.tif"), planes[1], ome = tiff_test_master_xml())
  write_test_tiff(file.path(web, "part.ome.tif"), planes[2], ome = tiff_test_binary_only_xml())
  write_test_zarr(
    file.path(web, "image.zarr"),
    array(as.integer(seq_len(2400) %% 1000), c(2L, 30L, 40L)),
    version = 3L
  )
  srv <- img_test_server(web)
  withr::local_options(cerebro.remote_image_hosts = "127.0.0.1")
  files <- c(single = "one.ome.tif", multi = "master.ome.tif", store = "image.zarr")
  for (id in names(files)) {
    w <- cnxWriter(file.path(dir, paste0(id, ".cnx")), cnx_test_cells(20L))
    w$dataset(id)
    w$add_projection("umap", cbind(seq_len(20L), sin(seq_len(20L))))
    w$add_section(
      "s", rows = seq_len(20L),
      xy = cbind(seq(0, 40, length.out = 20), seq(0, 30, length.out = 20)),
      images = list(list(url = paste0(srv$base, "/", files[[id]]), label = id))
    )
    w$finalize()
  }
  file.create(file.path(dir, "ready"))
  end <- Sys.time() + 360
  while (!file.exists(file.path(dir, "done")) && Sys.time() < end) Sys.sleep(0.25)
  writeLines(srv$log(), file.path(dir, "requests"))
})
