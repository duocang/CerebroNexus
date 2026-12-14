# F-24: from a WSL checkout, Rscript tools/perf/build/chunks.R <cnx-dir> <scratch-dir> <sample> ...
# The input is decoded once. Time the regular chunker with each compression setting.
args <- commandArgs(TRUE)
stopifnot(length(args) >= 3L)
pkgload::load_all(".", quiet = TRUE)
root <- args[[2L]]
dir.create(root, showWarnings = FALSE, recursive = TRUE)
now <- function() proc.time()[["elapsed"]]

sink_for <- function(dir, level) {
  sizes <- numeric()
  hashes <- character()
  submit <- function(k, path, bytes) {
    dest <- file.path(dir, path)
    dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
    if (level == 6L) {
      info <- cnx_gz_task(list(file = dest, bytes = bytes))
    } else {
      con <- if (level) gzfile(dest, "wb", compression = level) else file(dest, "wb")
      tryCatch(writeBin(bytes, con), finally = close(con))
      info <- list(bytes = file.size(dest), hash = unname(tools::md5sum(dest)))
    }
    sizes[k + 1L] <<- info$bytes
    hashes[k + 1L] <<- info$hash
    invisible(NULL)
  }
  list(submit = submit, finish = function() list(sizes = sizes, hashes = hashes))
}

measure <- function(sample) {
  path <- file.path(args[[1L]], paste0(sample, ".cnx"))
  source <- cnx_expr_open(path, cnx_read_json(file.path(path, "manifest.json")))
  genes <- cnx_expr_genes(source)
  index <- cnx_expr_index(source)
  nonempty <- which(index$nnz > 0)
  stopifnot(length(nonempty) >= 200L)
  chosen <- genes[nonempty[round(seq(1, length(nonempty), length.out = 200L))]]
  one <- chosen[100L]
  reference <- cnx_expr_expression_mean(source, chosen)
  single <- cnx_expr_expression(source, one, form = "dense")
  records <- new.env(hash = TRUE, parent = emptyenv())
  cnx_expr_each_gene(source, seq_along(genes), function(i, rows, values) {
    records[[as.character(i)]] <- list(rows, values)
  })
  benchmark <- function(mib, level) {
    dir <- tempfile("chunks-", tmpdir = root)
    stopifnot(dir.create(dir))
    on.exit(unlink(dir, recursive = TRUE))
    gc()
    start <- now()
    writer <- cnx_expr_chunker(
      dir, source$entry$id, length(genes), source$n_cells,
      target = mib * 1024^2, compressor = sink_for(dir, level)
    )
    for (i in seq_along(genes)) {
      rec <- records[[as.character(i)]]
      writer$add(i, rec[[1L]], rec[[2L]])
    }
    idx <- writer$finish()
    elapsed <- now() - start
    stopifnot(all(idx$nnz == index$nnz), length(idx$chunk_sizes) == idx$n_chunks)
    fs <- source
    fs$dir <- dir
    fs$entry$n_chunks <- idx$n_chunks
    fs$cache <- new.env(parent = emptyenv())
    fs$cache$index <- idx
    fs$cache$genes <- genes
    # gzfile also accepts uncompressed input. Verify the values before timing.
    take <- function() cnx_expr_expression(fs, one, form = "dense")
    average <- function() cnx_expr_expression_mean(fs, chosen)
    stopifnot(identical(take(), single), isTRUE(all.equal(average(), reference, tolerance = 1e-12)))
    time_ms <- function(f, n) {
      median(replicate(3L, {
        t <- now()
        for (i in seq_len(n)) f()
        (now() - t) * 1000 / n
      }))
    }
    row <- data.frame(
      sample, mib, level, bytes = sum(idx$chunk_sizes), files = idx$n_chunks,
      write_s = elapsed, gene_ms = time_ms(take, 10L), mean200_ms = time_ms(average, 1L)
    )
    print(row)
    file <- file.path(root, paste0(sample, ".csv"))
    append <- file.exists(file)
    write.table(row, file, sep = ",", append = append, row.names = FALSE, col.names = !append)
  }
  # A single combination can be repeated after an interrupted measurement.
  target <- Sys.getenv("CNX_CHUNK_REPEAT", "")
  for (mib in c(0.5, 1, 2, 4)) {
    for (level in c(0L, 1L, 6L)) {
      if (!nzchar(target) || identical(target, paste(mib, level, sep = "/"))) {
        benchmark(mib, level)
      }
    }
  }
}

for (sample in args[-c(1L, 2L)]) {
  cat("Preparing", sample, "\n")
  measure(sample)
  gc()
}
