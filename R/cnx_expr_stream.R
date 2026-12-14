# Writing an expression matrix that is read in pieces (spec 6.3).
#
# A source is anything that can hand out a block of cells at a time as a sparse
# genes x cells matrix: a matrix in memory, or later a file read cell by cell
# (an h5ad, a 10x file). When all its non-zero values fit the budget the whole
# matrix is read once and written from memory (cnx_expr_from_matrix()). When
# they do not, the cells are read in blocks; each block is sorted by gene and
# appended to the scratch file of its slice of genes; then the slices are read
# back in groups that fit the budget, and each group is fed to the chunker gene
# by gene. Both paths end in the same chunker with the same values in the same
# order, so the files do not depend on which one ran.

CNX_EXPR_BUDGET_DEFAULT <- 2^26

# The most values of a block of cells read while the write can be cancelled.
CNX_EXPR_WATCHED_BLOCK <- 2^23

# Number of non-zero values the memory path may hold (option
# `cerebro.cnx_expr_budget`). The stream path keeps about a quarter of it in a
# block and a quarter in a merge group.
cnx_expr_budget <- function() {
  v <- getOption("cerebro.cnx_expr_budget", CNX_EXPR_BUDGET_DEFAULT)
  if (!is.numeric(v) || length(v) != 1L || is.na(v) || v < 4) {
    cnx_abort(
      "option cerebro.cnx_expr_budget must be a number of values, at least 4",
      class = "cnx_bad_option"
    )
  }
  v
}

#' A source of expression values that is read a block of cells at a time.
#'
#' @param n_cells,n_genes Size of the genes x cells matrix.
#' @param read `function(from, to)`: cells `from` to `to` (1-based, inclusive,
#'   in the writer's cell order) as a sparse or dense genes x cells matrix with
#'   `n_genes` rows and `to - from + 1` columns. Column names are ignored.
#' @param nnz Number of non-zero values, if known (a count of stored entries is
#'   fine); `NA` when not. It decides between the memory and the stream path
#'   and the size of the first blocks.
#' @param genes Gene names, if the source has them.
#' @noRd
cnx_cell_source <- function(
  n_cells,
  n_genes,
  read,
  nnz = NA_real_,
  genes = NULL
) {
  structure(
    list(
      n_cells = n_cells,
      n_genes = n_genes,
      read = read,
      nnz = nnz,
      genes = genes
    ),
    class = "cnx_cell_source"
  )
}

# A matrix in memory as a source. The cells are put in the writer's order here
# (by column name when it has names), and checked.
cnx_source_from_matrix <- function(mat, cell_names, what = "expression") {
  bad <- function(why) {
    cnx_abort(paste0(what, ": ", why), class = "cnx_bad_expression")
  }
  if (is.data.frame(mat)) {
    mat <- as.matrix(mat)
  }
  if (length(dim(mat)) != 2L) {
    bad("the source must be a genes by cells matrix")
  }
  if (ncol(mat) != length(cell_names)) {
    bad(
      sprintf(
        "the matrix has %d columns but the data set has %d cells",
        ncol(mat),
        length(cell_names)
      )
    )
  }
  cn <- colnames(mat)
  at <- NULL
  if (!is.null(cn) && !identical(cn, cell_names)) {
    at <- match(cell_names, cn)
    if (anyNA(at)) {
      bad(
        sprintf(
          "the column names do not match the cells (%d cells have no column)",
          sum(is.na(at))
        )
      )
    }
  }
  # a count of stored entries is enough here; counting the non-zero ones would
  # make a copy of the values
  nnz <- if (methods::.hasSlot(mat, "x")) {
    length(mat@x)
  } else if (inherits(mat, "Matrix")) {
    Matrix::nnzero(mat)
  } else {
    length(mat)
  }
  cnx_cell_source(
    n_cells = ncol(mat),
    n_genes = nrow(mat),
    read = function(from, to) {
      cols <- seq.int(from, to)
      if (!is.null(at)) {
        cols <- at[cols]
      }
      mat[, cols, drop = FALSE]
    },
    nnz = nnz,
    genes = rownames(mat)
  )
}

# One block of a source as sparse triplets sorted by gene, then by cell:
# 0-based gene, 0-based cell within the block, f32 value; zeros dropped.
cnx_expr_block <- function(m, n_genes, n_cells, what) {
  bad <- function(why) {
    cnx_abort(paste0(what, ": ", why), class = "cnx_bad_expression")
  }
  if (is.data.frame(m)) {
    m <- as.matrix(m)
  }
  if (!identical(as.integer(dim(m)), as.integer(c(n_genes, n_cells)))) {
    bad(
      sprintf(
        "a block has %s rows and %s columns, expected %d and %d",
        format(nrow(m)),
        format(ncol(m)),
        n_genes,
        n_cells
      )
    )
  }
  if (!inherits(m, "Matrix")) {
    m <- Matrix::Matrix(as.matrix(m), sparse = TRUE)
  }
  csc <- methods::as(
    methods::as(methods::as(m, "dMatrix"), "generalMatrix"),
    "CsparseMatrix"
  )
  x <- csc@x
  if (!all(is.finite(x))) {
    bad("the values contain NA, NaN or Inf")
  }
  x <- cnx_round_f32(x)
  if (!all(is.finite(x))) {
    bad("a value is too large for an f32")
  }
  cell <- rep.int(seq_len(n_cells) - 1L, diff(csc@p))
  gene <- csc@i
  keep <- x != 0
  if (!all(keep)) {
    gene <- gene[keep]
    cell <- cell[keep]
    x <- x[keep]
  }
  # a stable sort by gene keeps the cells of a gene ascending
  ord <- order(gene, method = "radix")
  list(gene = gene[ord], cell = cell[ord], x = x[ord])
}

# Scratch files, one per slice of genes. A group in a file is
# n (i32), then n genes (i32), n cells (i32), n values (f32).
cnx_slice_append <- function(file, gene, cell, x) {
  con <- base::file(file, "ab")
  on.exit(close(con))
  writeBin(length(gene), con, size = 4L, endian = "little")
  writeBin(as.integer(gene), con, size = 4L, endian = "little")
  writeBin(as.integer(cell), con, size = 4L, endian = "little")
  writeBin(as.double(x), con, size = 4L, endian = "little")
  invisible(NULL)
}

cnx_slice_read <- function(file) {
  empty <- list(gene = integer(), cell = integer(), x = double())
  if (!file.exists(file)) {
    return(empty)
  }
  con <- base::file(file, "rb")
  on.exit(close(con))
  genes <- list()
  cells <- list()
  xs <- list()
  repeat {
    n <- readBin(con, "integer", n = 1L, size = 4L, endian = "little")
    if (!length(n)) {
      break
    }
    genes[[length(genes) + 1L]] <- readBin(
      con,
      "integer",
      n = n,
      size = 4L,
      endian = "little"
    )
    cells[[length(cells) + 1L]] <- readBin(
      con,
      "integer",
      n = n,
      size = 4L,
      endian = "little"
    )
    xs[[length(xs) + 1L]] <- readBin(
      con,
      "double",
      n = n,
      size = 4L,
      endian = "little"
    )
  }
  if (!length(genes)) {
    return(empty)
  }
  list(
    gene = unlist(genes, use.names = FALSE),
    cell = unlist(cells, use.names = FALSE),
    x = unlist(xs, use.names = FALSE)
  )
}

# The slice of genes (1-based) that each gene belongs to: contiguous, balanced.
cnx_gene_slices <- function(n_genes, n_slices) {
  floor((seq_len(n_genes) - 1) * n_slices / n_genes) + 1L
}

#' Feed a source to the chunker, one gene at a time in gene order, reading it
#' once in blocks of cells.
#' @param budget Values the blocks and the merge groups may hold.
#' @param scratch Directory for the slice files (made and removed here).
#' @param groups Group codes used to compute per-gene summaries in parallel.
#' @noRd
cnx_expr_feed_stream <- function(
  chunker,
  src,
  budget,
  scratch,
  what,
  groups = list()
) {
  n_genes <- src$n_genes
  n_cells <- src$n_cells
  dir.create(scratch, recursive = TRUE, showWarnings = FALSE)
  on.exit(unlink(scratch, recursive = TRUE, force = TRUE), add = TRUE)
  if (!is.null(src$csr)) {
    workers <- cnx_expr_workers(n_cells)
    if (workers > 1L) {
      return(cnx_stream_pool(
        chunker,
        src,
        budget,
        scratch,
        what,
        groups,
        workers
      ))
    }
  }
  watch <- cnx_expr_watch(src)
  n_slices <- min(n_genes, 1024L)
  slice_of <- cnx_gene_slices(n_genes, n_slices)
  slice_file <- function(s) file.path(scratch, sprintf("s%05d.bin", s))
  # the first gene (1-based) of each slice
  first_gene <- c(1L, which(diff(slice_of) > 0) + 1L)
  target <- max(1, floor(budget / 4))
  # a task that can be cancelled looks between blocks, so its blocks are small
  # enough for a cancel request to be met within a few seconds
  if (is.function(src$check)) {
    target <- min(target, CNX_EXPR_WATCHED_BLOCK)
  }
  gene_nnz <- numeric(n_genes)

  # pass 1: cells in blocks, each split over the slice files
  per_cell <- if (is.na(src$nnz)) NA_real_ else src$nnz / n_cells
  seen_cells <- 0
  seen_nnz <- 0
  from <- 1
  while (from <= n_cells) {
    k <- if (is.na(per_cell)) {
      64
    } else {
      max(1, floor(target / max(per_cell, 1e-9)))
    }
    to <- min(n_cells, from + k - 1)
    blk <- cnx_expr_block(src$read(from, to), n_genes, to - from + 1, what)
    n <- length(blk$gene)
    if (n) {
      gene_nnz <- gene_nnz + tabulate(blk$gene + 1L, nbins = n_genes)
      # the values are sorted by gene, so each slice's values are a run; its
      # ends are found among the genes, not by walking over every value
      below <- findInterval(c(first_gene, n_genes + 1L) - 2L, blk$gene)
      for (r in which(diff(below) > 0L)) {
        at <- (below[r] + 1L):below[r + 1L]
        cnx_slice_append(
          slice_file(r),
          blk$gene[at],
          blk$cell[at] + (from - 1),
          blk$x[at]
        )
      }
    }
    seen_cells <- seen_cells + (to - from + 1)
    seen_nnz <- seen_nnz + n
    watch$check()
    watch$report(0.5 * seen_cells / n_cells)
    # next blocks follow the densest cells seen, so a dense stretch cannot
    # fill the memory
    per_cell <- max(
      if (is.na(per_cell)) 0 else per_cell,
      seen_nnz / seen_cells,
      n / (to - from + 1)
    )
    from <- to + 1
  }

  # pass 2: groups of slices that fit the budget, each fed in gene order
  slice_nnz <- vapply(
    split(gene_nnz, factor(slice_of, levels = seq_len(n_slices))),
    sum,
    0
  )
  s <- 1L
  while (s <= n_slices) {
    e <- s
    held <- slice_nnz[s]
    while (e < n_slices && held + slice_nnz[e + 1L] <= target) {
      e <- e + 1L
      held <- held + slice_nnz[e]
    }
    g_from <- first_gene[s]
    g_to <- if (e < n_slices) first_gene[e + 1L] - 1L else n_genes
    parts <- lapply(s:e, function(i) cnx_slice_read(slice_file(i)))
    gene <- unlist(lapply(parts, `[[`, "gene"), use.names = FALSE)
    cell <- unlist(lapply(parts, `[[`, "cell"), use.names = FALSE)
    x <- unlist(lapply(parts, `[[`, "x"), use.names = FALSE)
    rm(parts)
    if (length(gene)) {
      ord <- order(gene, method = "radix")
      cell <- cell[ord]
      x <- x[ord]
      ends <- cumsum(tabulate(
        gene[ord] + 2L - g_from,
        nbins = g_to - g_from + 1L
      ))
      rm(gene, ord)
    } else {
      ends <- integer(g_to - g_from + 1L)
    }
    begin <- 0L
    for (g in g_from:g_to) {
      stop_at <- ends[g - g_from + 1L]
      if (stop_at > begin) {
        at <- (begin + 1L):stop_at
        chunker$add(g, cell[at], x[at])
      } else {
        chunker$add(g, integer(), double())
      }
      begin <- stop_at
    }
    unlink(vapply(s:e, slice_file, ""), force = TRUE)
    s <- e + 1L
    watch$check()
    watch$report(0.5 + 0.5 * (s - 1L) / n_slices)
  }
  watch$report(1)
  invisible(NULL)
}
