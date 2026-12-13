# Makes the 1,024 x 1,024 16-bit lossless JPEG 2000 codestream used by the optional timing test
# (CNX_J2K_BIG=<folder>, see srcts/test/store-tile-browser.test.ts). Needs terra with the
# JP2OpenJPEG driver. Run in the folder that should receive the files:
#   Rscript make-big-j2k.R
# Output: j2k-uint16-1024.j2k (raw codestream, FF4F...) and j2k-uint16-1024.u16 (the expected
# samples, little endian, row-major). Not committed: about 600 KB of generated data.
suppressMessages(library(terra))
set.seed(1)
n <- 1024
x <- matrix(rep(0:(n - 1), n), n, n, byrow = TRUE)
y <- matrix(rep(0:(n - 1), n), n, n)
v <- (x * 37 + y * 11 + 1000 * sin(x / 40) * cos(y / 55)) %% 65536
v <- v + matrix(sample(0:15, n * n, replace = TRUE), n, n)
v <- pmin(65535, pmax(0, round(v)))
r <- rast(nrows = n, ncols = n, nlyrs = 1, vals = as.vector(t(v)))
f <- "j2k-uint16-1024.jp2"
writeRaster(r, f, filetype = "JP2OpenJPEG", datatype = "INT2U",
  gdal = c("QUALITY=100", "REVERSIBLE=YES", "YCBCR420=NO"), overwrite = TRUE)
b <- readBin(f, "raw", file.size(f))
at <- grepRaw("jp2c", b, fixed = TRUE)[1]   # the contiguous codestream box
cs <- b[(at + 4):length(b)]
stopifnot(identical(cs[1:2], as.raw(c(0xff, 0x4f))))
writeBin(cs, "j2k-uint16-1024.j2k")
writeBin(as.integer(as.vector(t(v))), "j2k-uint16-1024.u16", size = 2L, endian = "little")
