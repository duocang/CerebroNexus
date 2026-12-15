# Same cell locations and TIFF for the local preview and the assembled panel.
out <- commandArgs(TRUE)[[1]]
pkgload::load_all(".", quiet = TRUE)
source("tests/testthat/helper-img-tiff.R")
img <- file.path(out, "planes.ome.tif")
write_test_tiff(img, tiff_test_planes(40L, 30L, 2L), tile = 64L)
for (side in c("preview", "final")) {
  final <- side == "final"
  i <- 0:19
  w <- cnxWriter(file.path(out, paste0(side, ".cnx")), paste0("P", i))
  w$dataset("slide", organism = "human", description = "Placement fixture",
    date_of_analysis = "2026-12-14", observation_unit = "cell", source = "synthetic")
  w$add_meta("type", c("a", "b")[1 + i %% 2], group = TRUE)
  w$set_groups(main_group = "type")
  w$add_projection("umap", cbind(x = sin(i), y = cos(i)))
  w$add_section("Slide", rows = seq_along(i), xy = cbind(i %% 5 * 10, i %/% 5 * 10),
    images = if (final) list(list(file = img, label = "HE", affine = c(1,0,0,1,0,0))) else list())
  w$set_defaults(projection = "umap", color_by = "type")
  w$finalize()
}
facts <- c(list(section="Slide", label="HE"), bapp_image_facts(img))
ds <- cnx_open_dataset(file.path(out,"final.cnx"))
sec <- ds$manifest$spatial$sections[[1L]]
facts <- bapp_tile_place(facts, list(section="Slide",label="HE"), ds)
jsonlite::write_json(facts,file.path(out,"picture.json"),auto_unbox=TRUE,null="null",digits=NA)
rt <- vapp_tile_runtime(ds,sec$id,sec$images[[1L]]$id,NULL)
for (l in 0:2) {
  for (cs in c("0","1","0,1")) {
    p <- vapp_tile_params(sprintf("l=%d&x=0&y=0&c=%s",l,cs))
    writeBin(vapp_tile_encode(vapp_tile_local_chunks(rt,p)), file.path(out,sprintf("block-%d-%s",l,cs)))
  }
}
