# A Builder that starts empty, with the stand-in dialogs of add.R, and the
# picture files of the test written into the folder CNX_E2E_PICS (they must be
# where a typed path may be read from, so that folder is a read root too):
#   ok.png, ok.jpg      whole pictures (40 x 30 and 24 x 16 pixels)
#   cut.png             a PNG without its end
#   disguised.png       a JPEG named .png
#   padded.jpg          a JPEG whose end marker is not in its last 64 kB: only
#                       the process that looks at the whole file knows
#   t.tif               a small pyramidal TIFF
source(file.path(root, "tests", "testthat", "helper-img-tiff.R"), local = TRUE)
pics <- Sys.getenv("CNX_E2E_PICS")
dir.create(pics, showWarnings = FALSE, recursive = TRUE)
pixels <- function(width, height) {
  array((seq_len(height * width * 3L) %% 251L) / 250, c(height, width, 3L))
}
png::writePNG(pixels(40L, 30L), file.path(pics, "ok.png"))
jpeg::writeJPEG(pixels(24L, 16L), file.path(pics, "ok.jpg"), quality = 0.9)
bytes <- readBin(file.path(pics, "ok.png"), "raw", 1e6)
writeBin(bytes[seq_len(length(bytes) - 30L)], file.path(pics, "cut.png"))
file.copy(file.path(pics, "ok.jpg"), file.path(pics, "disguised.png"))
jpg <- readBin(file.path(pics, "ok.jpg"), "raw", 1e6)
entropy <- bapp_image_head(file.path(pics, "ok.jpg"))$entropy
writeBin(
  c(jpg[seq_len(entropy + 20L)], as.raw(rep(0L, 100000L))),
  file.path(pics, "padded.jpg")
)
write_test_tiff(file.path(pics, "t.tif"), tiff_test_planes(40L, 30L, 2L))
roots <- c(root, dirname(scratch), pics)
add <- source(file.path(root, "tests", "e2e", "builder", "add.R"), local = TRUE)
options(cerebro.builder.read_roots = roots)
add$value
