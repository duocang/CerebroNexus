# The materialization step in 99f005820 inst/builder/build.R:2010.
# Use a fresh temporary directory for each pass. No App is exported.
for (src in commandArgs(TRUE)) {
  files <- if (dir.exists(src)) list.files(src, pattern="[.]ome[.]tif$", full.names=TRUE) else src
  stopifnot(length(files)>0, all(file.exists(files)))
  for (i in 1:2) {
    dest <- tempfile()
    stopifnot(dir.create(dest))
    targets <- file.path(dest, basename(files))
    seconds <- system.time({
      for (j in seq_along(files)) stopifnot(file.copy(files[j], targets[j], overwrite=FALSE, copy.mode=TRUE))
    })[["elapsed"]]
    stopifnot(identical(file.size(files), file.size(targets)))
    cat(basename(src), i, sum(file.size(files)), seconds, "\n")
  }
}
