# Writing an expression matrix (spec 4.6, 6.3): per-gene records gathered into
# gzip chunks, a gene index with each gene's non-zero count, maximum and mean,
# and the list of chunk sizes and checksums.
#
# Every source feeds the same chunker, one gene at a time in gene order, so the
# bytes do not depend on where the values came from (spec 6.3).

# Decides which chunk each gene goes into and writes the chunks. Genes arrive
# in order through `add()`; `finish()` seals the last chunk and returns the
# gene index.
#
# `groups` is a list of `list(codes, n_levels)`: for every grouping column the
# 0-based level of each cell. The same pass then sums the values and counts the
# non-zero values of each gene in each level (spec 6.3).
cnx_expr_chunker <- function(
  root,
  eid,
  n_genes,
  n_cells,
  target = cnx_chunk_bytes(),
  compressor = NULL,
  groups = list()
) {
  st <- new.env(parent = emptyenv())
  st$chunk <- integer(n_genes)
  st$offset <- numeric(n_genes)
  st$nnz <- numeric(n_genes)
  st$max <- numeric(n_genes)
  st$mean <- numeric(n_genes)
  st$k <- 0
  st$pieces <- list()
  st$used <- 0
  st$next_gene <- 1L
  # per group: genes x levels sums of values and counts of non-zero values
  acc <- lapply(groups, function(g) {
    e <- new.env(parent = emptyenv())
    e$sum <- matrix(0, n_genes, g$n_levels)
    e$nnz <- matrix(0, n_genes, g$n_levels)
    e
  })
  # What is known of each gene waits in small matrices (a row per gene) and goes
  # into the long vectors and big matrices a batch of genes at a time. Setting
  # one element of a long vector, or one row of a big matrix, from inside this
  # closure copies the whole of it, whatever it is held in (measured on 17,943
  # genes: 11 s for the sums of one grouping column of 13 levels, as much for
  # its counts, and about 5 s for the five vectors of the gene index).
  batch <- 512L
  pend <- new.env(parent = emptyenv())
  pend_reset <- function(from) {
    pend$from <- from
    # per gene: non-zero count, maximum, mean, chunk, offset in the chunk
    pend$gene <- matrix(0, batch, 5L)
    pend$sum <- lapply(groups, function(g) matrix(0, batch, g$n_levels))
    pend$nnz <- lapply(groups, function(g) matrix(0, batch, g$n_levels))
  }
  pend_reset(1L)
  # the genes `pend$from` to `upto`
  pend_flush <- function(upto) {
    if (upto < pend$from) {
      return(invisible(NULL))
    }
    at <- seq_len(upto - pend$from + 1L)
    to <- pend$from + at - 1L
    st$nnz[to] <- pend$gene[at, 1L]
    st$max[to] <- pend$gene[at, 2L]
    st$mean[to] <- pend$gene[at, 3L]
    st$chunk[to] <- as.integer(pend$gene[at, 4L])
    st$offset[to] <- pend$gene[at, 5L]
    for (k in seq_along(groups)) {
      acc[[k]]$sum[to, ] <- pend$sum[[k]][at, , drop = FALSE]
      acc[[k]]$nnz[to, ] <- pend$nnz[[k]][at, , drop = FALSE]
    }
    pend_reset(upto + 1L)
  }

  if (is.null(compressor)) {
    compressor <- cnx_expr_compressor(root, 1L)
  }

  # Partition using the same two seal conditions as add(). Each worker
  # may write only chunks contained entirely within its gene range.
  plan <- function(counts) {
    compressor$serial()
    ids <- rep.int(NA_integer_, length(counts))
    k <- 0L
    used <- 0
    for (i in which(counts > 0)) {
      size <- 8 * counts[i]
      if (size >= target && used > 0) {
        k <- k + 1L
        used <- 0
      }
      ids[i] <- k
      used <- used + size
      if (used >= target) {
        k <- k + 1L
        used <- 0
      }
    }
    by_chunk <- split(which(counts > 0), ids[counts > 0])
    list(
      genes = by_chunk,
      paths = file.path(normalizePath(root), cnx_chunk_path(eid, seq_along(by_chunk) - 1L))
    )
  }

  seal <- function() {
    if (!is.null(st$written)) {
      stopifnot(!length(st$pieces), st$written$k == st$k, st$written$size == st$used)
      compressor$register(st$k, st$written$info)
      st$written <- NULL
      st$k <- st$k + 1L
      st$used <- 0
      return(invisible(NULL))
    }
    if (!length(st$pieces)) {
      return(invisible(NULL))
    }
    bytes <- if (length(st$pieces) == 1L) {
      st$pieces[[1L]]
    } else {
      unlist(st$pieces, use.names = FALSE)
    }
    compressor$submit(st$k, cnx_chunk_path(eid, st$k), bytes)
    st$k <- st$k + 1
    st$pieces <- list()
    st$used <- 0
    invisible(NULL)
  }

  add <- function(g, rows, vals, record = NULL) {
    if (g != st$next_gene || g > n_genes) {
      cnx_abort(
        sprintf("gene %s arrived out of order", format(g)),
        class = "cnx_bad_expression"
      )
    }
    st$next_gene <- g + 1L
    if (g - pend$from >= batch) {
      pend_flush(g - 1L)
    }
    n <- if (is.null(record)) length(rows) else record$n
    if (!n) {
      # (its row of `pend$gene` stays zero: no values, chunk 0, offset 0)
      return(invisible(NULL))
    }
    i <- g - pend$from + 1L
    if (is.null(record)) {
      record <- cnx_gene_record(rows, vals, n_cells, groups)
    }
    for (k in seq_along(groups)) {
      part <- record$groups[[k]]
      pend$sum[[k]][i, part$at] <- part$sum
      pend$nnz[[k]][i, ] <- part$nnz
    }
    size <- 8 * n
    if (size >= target && st$used > 0) {
      seal()
    }
    pend$gene[i, ] <- c(n, record$max, record$mean, st$k, st$used)
    if (!is.null(record$written)) st$written <- record$written
    if (!is.null(record$bytes)) st$pieces[[length(st$pieces) + 1L]] <- record$bytes
    st$used <- st$used + size
    if (st$used >= target) {
      seal()
    }
    invisible(NULL)
  }

  finish <- function() {
    if (st$next_gene != n_genes + 1L) {
      cnx_abort(
        sprintf(
          "the expression ended after %d of %d genes",
          st$next_gene - 1L,
          n_genes
        ),
        class = "cnx_bad_expression"
      )
    }
    seal()
    pend_flush(n_genes)
    written <- compressor$finish()
    list(
      chunk = st$chunk,
      offset = st$offset,
      nnz = st$nnz,
      max = st$max,
      mean = st$mean,
      n_chunks = st$k,
      chunk_sizes = written$sizes,
      chunk_hashes = written$hashes,
      group_sums = lapply(acc, function(e) e$sum),
      group_nnz = lapply(acc, function(e) e$nnz)
    )
  }

  list(add = add, finish = finish, plan = plan)
}

# The matrix (cells already in the writer's order) as a gene-major sparse
# structure (row pointers, cell rows, values), values rounded to f32 and zeros
# dropped. Matrix keeps the cell rows of a gene ascending and free of repeats (a
# dgRMatrix that is not is invalid), so they are not checked again.
cnx_expr_from_matrix <- function(mat, what = "expression") {
  bad <- function(why) {
    cnx_abort(paste0(what, ": ", why), class = "cnx_bad_expression")
  }
  if (is.data.frame(mat)) {
    mat <- as.matrix(mat)
  }
  if (!inherits(mat, "Matrix")) {
    mat <- Matrix::Matrix(as.matrix(mat), sparse = TRUE)
  }
  csr <- methods::as(
    methods::as(methods::as(mat, "dMatrix"), "generalMatrix"),
    "RsparseMatrix"
  )
  x <- csr@x
  if (!all(is.finite(x))) {
    bad("the values contain NA, NaN or Inf")
  }
  x <- cnx_round_f32(x)
  if (!all(is.finite(x))) {
    bad("a value is too large for an f32")
  }
  p <- csr@p
  j <- csr@j
  n_genes <- nrow(csr)
  keep <- x != 0
  if (!all(keep)) {
    row_of <- rep.int(seq_len(n_genes), diff(p))
    p <- c(0L, cumsum(tabulate(row_of[keep], nbins = n_genes)))
    j <- j[keep]
    x <- x[keep]
  }
  list(p = p, j = j, x = x, n_genes = n_genes)
}

# Feed the chunker from a gene-major structure made by cnx_expr_from_matrix().
cnx_expr_feed_matrix <- function(chunker, m, watch = cnx_expr_watch(NULL)) {
  for (g in seq_len(m$n_genes)) {
    if (g %% 256L == 0L) {
      watch$check()
      watch$report(g / m$n_genes)
    }
    a <- m$p[g]
    b <- m$p[g + 1L]
    if (b > a) {
      at <- (a + 1L):b
      chunker$add(g, m$j[at], m$x[at])
    } else {
      chunker$add(g, integer(), double())
    }
  }
  watch$report(1)
  invisible(NULL)
}

# What a caller that runs the writer in a task can ask of it: `check()` stops
# the write when cancelling was asked for (it errors), `report(fraction)` says
# how far the write is. A cell source may carry both; without them they do
# nothing.
cnx_expr_watch <- function(src) {
  list(
    check = if (is.function(src$check)) src$check else function() NULL,
    report = if (is.function(src$report)) {
      src$report
    } else {
      function(fraction) NULL
    }
  )
}

# Gene names: one per gene, not empty, not repeated.
cnx_check_gene_names <- function(genes, n_genes) {
  if (!is.character(genes)) {
    genes <- as.character(genes)
  }
  if (length(genes) != n_genes) {
    cnx_abort(
      sprintf(
        "there are %d gene names for %d genes",
        length(genes),
        n_genes
      ),
      class = "cnx_bad_expression"
    )
  }
  if (anyNA(genes) || any(!nzchar(genes))) {
    cnx_abort("gene names cannot be NA or empty", class = "cnx_bad_expression")
  }
  if (anyDuplicated(genes)) {
    cnx_abort(
      sprintf(
        "gene names must be unique; %s is repeated",
        deparse(genes[anyDuplicated(genes)])
      ),
      class = "cnx_bad_expression"
    )
  }
  genes
}

# Write the gene list, the index and the chunk list, and describe the feature
# space for the manifest.
cnx_expr_publish <- function(
  root,
  eid,
  genes,
  result,
  name,
  assay,
  layer,
  groups = list()
) {
  genes_res <- cnx_write_text(root, sprintf("expr/%s/genes.txt.gz", eid), genes)
  index_res <- cnx_write_packed(
    root,
    sprintf("expr/%s/index.bin", eid),
    list(
      chunk = list(x = result$chunk, dtype = "u32"),
      offset = list(x = result$offset, dtype = "u32"),
      nnz = list(x = result$nnz, dtype = "u32"),
      max = list(x = result$max, dtype = "f32"),
      mean = list(x = result$mean, dtype = "f32")
    )
  )
  chunks_res <- cnx_write_text(
    root,
    sprintf("expr/%s/chunks.txt.gz", eid),
    sprintf("%.0f %s", result$chunk_sizes, result$chunk_hashes)
  )
  # per grouping column: mean value and fraction of cells with a value, per
  # gene and level, as genes x levels f32 (a level with no cell gives NaN)
  stats <- lapply(seq_along(groups), function(k) {
    size <- tabulate(groups[[k]]$codes + 1L, nbins = groups[[k]]$n_levels)
    per_level <- function(m) sweep(m, 2L, size, "/")
    path <- function(what) {
      sprintf("groupstats/%s/%s.%s.f32", eid, groups[[k]]$id, what)
    }
    list(
      id = groups[[k]]$id,
      mean = cnx_write_array(
        root,
        path("mean"),
        per_level(result$group_sums[[k]]),
        "f32"
      ),
      pct = cnx_write_array(
        root,
        path("pct"),
        per_level(result$group_nnz[[k]]),
        "f32"
      )
    )
  })
  entry <- list(
    id = eid,
    name = name,
    assay = assay,
    layer = layer,
    n_genes = length(genes),
    value_dtype = "f32",
    codec = "gzip",
    n_chunks = result$n_chunks,
    genes = genes_res,
    index = index_res,
    chunks = chunks_res,
    chunk_path = cnx_chunk_template(eid),
    groupstats = unname(stats)
  )
  entry
}

# The grouping columns to write statistics for: all that were added with
# `group = TRUE` when `group_columns` is NULL, none for `character()`, else the
# ones named.
cnx_expr_groups <- function(st, group_columns, what) {
  known <- st$group_codes
  if (is.null(group_columns)) {
    group_columns <- names(known) %||% character()
  }
  if (!is.character(group_columns) || anyNA(group_columns)) {
    cnx_abort(
      paste0(what, ": `group_columns` must be column names"),
      class = "cnx_bad_expression"
    )
  }
  unknown <- setdiff(group_columns, names(known))
  if (length(unknown)) {
    cnx_abort(
      sprintf(
        "%s: %s is not a grouping column; add it with group = TRUE first",
        what,
        deparse(unknown[1])
      ),
      class = "cnx_bad_expression"
    )
  }
  unname(known[unique(group_columns)])
}

cnx_w_write_expression <- function(st) {
  function(
    source,
    gene_names = NULL,
    name = "RNA",
    assay = NULL,
    layer = NULL,
    group_columns = NULL
  ) {
    cnx_guard(st, sprintf("write_expression(%s)", deparse(name)), {
      cnx_claim_name(st, "expression", name)
      eid <- cnx_next_id(st, "expression")
      what <- sprintf("expression %s", deparse(name))
      src <- if (inherits(source, "cnx_cell_source")) {
        source
      } else {
        cnx_source_from_matrix(source, st$cell_names, what)
      }
      if (src$n_cells != st$n_cells) {
        cnx_abort(
          sprintf(
            "%s: the source has %d cells but the data set has %d",
            what,
            src$n_cells,
            st$n_cells
          ),
          class = "cnx_bad_expression"
        )
      }
      genes <- gene_names %||% src$genes
      if (is.null(genes)) {
        cnx_abort(
          paste0(what, ": the genes have no names; give `gene_names`"),
          class = "cnx_bad_expression"
        )
      }
      genes <- cnx_check_gene_names(genes, src$n_genes)
      groups <- cnx_expr_groups(st, group_columns, what)
      budget <- cnx_expr_budget()
      # worker processes only pay off when there are chunks enough to share
      target <- cnx_chunk_bytes()
      expected_chunks <- if (is.na(src$nnz)) Inf else 8 * src$nnz / target
      compressor <- cnx_expr_compressor(
        st$tmp,
        if (expected_chunks < 8) 1L else cnx_expr_workers(expected_chunks)
      )
      on.exit(compressor$close(), add = TRUE)
      chunker <- cnx_expr_chunker(
        st$tmp,
        eid,
        src$n_genes,
        st$n_cells,
        target = target,
        compressor = compressor,
        groups = groups
      )
      if (is.na(src$nnz) || src$nnz > budget) {
        cnx_expr_feed_stream(
          chunker,
          src,
          budget,
          paste0(st$tmp, ".scratch-", eid),
          what,
          groups
        )
      } else {
        m <- cnx_expr_from_matrix(src$read(1L, st$n_cells), what)
        cnx_expr_feed_matrix(chunker, m, cnx_expr_watch(src))
      }
      entry <- cnx_expr_publish(
        st$tmp,
        eid,
        genes,
        chunker$finish(),
        name,
        assay,
        layer,
        groups
      )
      st$parts$expression[[length(st$parts$expression) + 1L]] <- entry
      invisible(eid)
    })
  }
}
