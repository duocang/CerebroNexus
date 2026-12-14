# Ordered CSR streaming. Workers get plain data and functions, never the
# writer, its progress callbacks or an open connection.
cnx_gene_record <- function(rows, vals, n_cells, groups) {
  n <- length(rows)
  if (!n) {
    return(list(n = 0L))
  }
  list(
    n = n,
    max = if (n < n_cells) max(0, max(vals)) else max(vals),
    mean = sum(vals) / n_cells,
    groups = lapply(groups, function(group) {
      level <- group$codes[rows + 1L]
      by <- rowsum(vals, level, reorder = FALSE)
      list(
        at = as.integer(rownames(by)) + 1L,
        sum = by[, 1L],
        nnz = tabulate(level + 1L, nbins = group$n_levels)
      )
    }),
    bytes = cnx_expr_encode_record(rows, vals)
  )
}

cnx_stream_partition <- function(job, plan) {
  src <- plan$source
  from <- job$from
  counts <- numeric(src$n_vars)
  while (from <= job$to) {
    # Use exact CSR offsets instead of extrapolating through a dense region.
    end <- src$indptr[from] + plan$target
    to <- min(job$to, max(from, findInterval(end, src$indptr) - 1L))
    if (src$indptr[to + 1L] > src$indptr[from]) {
      block <- read_block(src, from, to)
      x <- cnx_expr_block(block, src$n_vars, to - from + 1L, plan$what)
      counts <- counts + tabulate(x$gene + 1L, nbins = src$n_vars)
      below <- findInterval(plan$boundaries, x$gene)
      for (i in which(diff(below) > 0L)) {
        at <- (below[i] + 1L):below[i + 1L]
        cnx_slice_append(
          plan$files[job$id, i],
          x$gene[at],
          x$cell[at] + (from - 1L),
          x$x[at]
        )
      }
      rm(x, block)
    }
    from <- to + 1L
  }
  counts
}

cnx_stream_merge <- function(job, plan) {
  # Column-major order is slice, then ascending cell range. Stable sorting
  # preserves that order for every gene, even when jobs finish out of order.
  parts <- lapply(plan$files[, job$slices], cnx_slice_read)
  gene <- unlist(lapply(parts, function(x) x$gene), use.names = FALSE)
  cell <- unlist(lapply(parts, function(x) x$cell), use.names = FALSE)
  vals <- unlist(lapply(parts, function(x) x$x), use.names = FALSE)
  rm(parts)
  ord <- order(gene, method = "radix")
  ends <- c(0, cumsum(tabulate(gene + 2L - job$from, nbins = job$n)))
  records <- lapply(seq_len(job$n), function(i) {
    if (ends[i] == ends[i + 1L]) {
      return(list(n = 0L))
    }
    at <- ord[(ends[i] + 1L):ends[i + 1L]]
    cnx_gene_record(cell[at], vals[at], plan$source$n_obs, plan$groups)
  })
  for (k in job$chunks) {
    pos <- plan$chunks$genes[[k]] - job$from + 1L
    bytes <- unlist(lapply(records[pos], function(x) x$bytes), use.names = FALSE)
    info <- cnx_gz_task(list(file = plan$chunks$paths[k], bytes = bytes))
    for (i in pos) records[[i]]$bytes <- NULL
    records[[pos[1L]]]$written <- list(k = k - 1L, size = length(bytes), info = info)
  }
  records
}

cnx_stream_pool <- function(
  chunker,
  src,
  budget,
  scratch,
  what,
  groups,
  workers
) {
  watch <- cnx_expr_watch(src)
  watch$check()
  # Limit aggregate heap usage while the CSR readers and their sparse
  # blocks coexist. Smaller user budgets still win.
  workers <- min(workers, 3L)
  target <- max(1, min(3.5 * 2^20, floor(budget / (4 * workers))))
  if (is.function(src$check)) {
    target <- min(target, CNX_EXPR_WATCHED_BLOCK)
  }
  n <- src$n_genes
  slices <- cnx_gene_slices(n, min(n, 512L))
  first <- c(1L, which(diff(slices) > 0) + 1L, n + 1L)
  dirs <- file.path(normalizePath(scratch), seq_len(workers))
  for (dir in dirs) {
    dir.create(dir)
  }
  files <- outer(dirs, sprintf("s%05d.bin", seq_len(max(slices))), file.path)
  plan <- list(
    source = src$csr,
    target = target,
    what = what,
    files = files,
    boundaries = first - 2L,
    groups = groups
  )
  profile <- paste0("cnx-stream-", Sys.getpid(), "-", sample.int(1e9, 1L))
  mirai::daemons(workers, dispatcher = TRUE, .compute = profile)
  tasks <- pending <- list()
  on.exit({
    # Signal outstanding work before closing this pool on cancellation.
    for (task in c(tasks, lapply(pending, function(item) item$task))) {
      if (mirai::unresolved(task)) {
        tryCatch(mirai::stop_mirai(task), error = function(e) NULL)
      }
    }
    mirai::daemons(0, .compute = profile)
  })
  helpers <- c(
    src$csr_helpers,
    list(
      cnx_gz_task = cnx_gz_task,
      partition = cnx_stream_partition,
      merge_slices = cnx_stream_merge,
      cnx_expr_block = cnx_expr_block,
      cnx_slice_append = cnx_slice_append,
      cnx_slice_read = cnx_slice_read,
      cnx_gene_record = cnx_gene_record,
      cnx_expr_encode_record = cnx_expr_encode_record,
      cnx_round_f32 = cnx_round_f32,
      cnx_abort = cnx_abort
    )
  )
  for (i in seq_along(helpers)) {
    environment(helpers[[i]]) <- globalenv()
  }
  mirai::everywhere(
    {
      .libPaths(paths)
      loadNamespace("Matrix")
      list2env(helpers, envir = globalenv())
      NULL
    },
    helpers = helpers,
    plan = plan,
    paths = .libPaths(),
    .compute = profile
  )

  collect <- function(task) {
    while (mirai::unresolved(task)) {
      watch$check()
      Sys.sleep(0.02)
    }
    value <- task$data
    if (mirai::is_error_value(value)) {
      cnx_abort(
        paste("CSR stream worker failed:", paste(value, collapse = " ")),
        class = "cnx_worker_failed"
      )
    }
    value
  }
  bounds <- floor(seq(0, src$n_cells, length.out = workers + 1L))
  tasks <- lapply(seq_len(workers), function(i) {
    job <- list(id = i, from = bounds[i] + 1L, to = bounds[i + 1L])
    mirai::mirai(partition(job, plan), job = job, .compute = profile)
  })
  counts <- numeric(n)
  for (i in seq_along(tasks)) {
    counts <- counts + collect(tasks[[i]])
    watch$report(0.5 * i / workers)
  }
  # Release the CSR reader, Matrix namespace and partition heaps before
  # starting compression. The merge only needs slice paths and cell counts.
  tasks <- list()
  mirai::daemons(0, .compute = profile)
  watch$check()
  chunks <- chunker$plan(counts)
  starts <- vapply(chunks$genes, function(g) g[1L], 1L)
  ends <- vapply(chunks$genes, function(g) g[length(g)], 1L)
  mirai::daemons(workers, dispatcher = TRUE, .compute = profile)
  mirai::everywhere(
    {
      .libPaths(paths)
      list2env(helpers, envir = globalenv())
      NULL
    },
    helpers = helpers,
    plan = list(
      chunks = chunks,
      source = list(n_obs = src$csr$n_obs),
      groups = groups,
      files = files
    ),
    paths = .libPaths(),
    .compute = profile
  )
  totals <- vapply(split(counts, slices), sum, 0)
  next_slice <- 1L
  while (next_slice <= length(totals) || length(pending)) {
    watch$check()
    while (next_slice <= length(totals) && length(pending) < 2L * workers) {
      s <- next_slice
      held <- totals[s]
      e <- s
      while (e < length(totals) && held + totals[e + 1L] <= target) {
        e <- e + 1L
        held <- held + totals[e]
      }
      next_slice <- e + 1L
      job <- list(slices = s:e, from = first[s], n = first[e + 1L] - first[s])
      job$chunks <- which(starts >= job$from & ends < job$from + job$n)
      task <- mirai::mirai(
        merge_slices(job, plan),
        job = job,
        .compute = profile
      )
      pending[[length(pending) + 1L]] <- list(job = job, task = task)
    }
    entry <- pending[[1L]]
    records <- collect(entry$task)
    pending <- pending[-1L]
    for (i in seq_along(records)) {
      chunker$add(entry$job$from + i - 1L, NULL, NULL, records[[i]])
    }
    rm(records)
    unlink(files[, entry$job$slices], force = TRUE)
    watch$report(0.5 + 0.5 * max(entry$job$slices) / length(totals))
  }
  invisible(NULL)
}
