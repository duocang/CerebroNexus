# Reading expression back (spec 5.2, 4.6). These are the internal functions the
# dataset handle `ds$gene_names()`, `ds$gene_stats()`, `ds$expression()`,
# `ds$expression_mean()` and `ds$group_stats()` wrap (TODO F-19).
#
# A feature space is opened once with `cnx_expr_open(dir, manifest, expr)`; the
# gene names and the gene index are read on first use and kept in the returned
# object. Nothing here holds the expression matrix: a call reads the chunks of
# the genes it was asked for and returns just those.
#
# Rows are 0-based cell rows, unique, in the order the caller wants them back.
# Fields of the manifest are taken with `[[` so that `levels` can never match
# `levels_res`.

#' Open one feature space of a data set.
#' @param dir Directory of the data set.
#' @param manifest The parsed `manifest.json` (`cnx_read_json()`).
#' @param expr Name or id of the feature space; `NULL` when there is only one.
#' @noRd
cnx_expr_open <- function(dir, manifest, expr = NULL) {
  spaces <- manifest[["expression"]]
  if (!length(spaces)) {
    cnx_abort("the data set has no expression", class = "cnx_no_expression")
  }
  ids <- vapply(spaces, function(e) e[["id"]], "")
  names_ <- vapply(spaces, function(e) e[["name"]], "")
  if (is.null(expr)) {
    if (length(spaces) > 1L) {
      cnx_abort(
        sprintf(
          "the data set has %d feature spaces (%s); say which with `expr`",
          length(spaces),
          paste(names_, collapse = ", ")
        ),
        class = "cnx_no_expression"
      )
    }
    at <- 1L
  } else {
    at <- match(expr, c(ids, names_))
    if (is.na(at)) {
      cnx_abort(
        sprintf(
          "there is no feature space %s; the data set has %s",
          deparse(expr),
          paste(names_, collapse = ", ")
        ),
        class = "cnx_no_expression"
      )
    }
    at <- (at - 1L) %% length(spaces) + 1L
  }
  structure(
    list(
      dir = dir,
      manifest = manifest,
      entry = spaces[[at]],
      n_cells = manifest[["n_cells"]],
      cache = new.env(parent = emptyenv())
    ),
    class = "cnx_expr_space"
  )
}

cnx_expr_genes <- function(fs) {
  if (is.null(fs$cache$genes)) {
    res <- fs$entry[["genes"]]
    fs$cache$genes <- cnx_read_text(
      file.path(fs$dir, res[["path"]]),
      res[["codec"]]
    )
  }
  fs$cache$genes
}

# The gene index as list(chunk, offset, nnz, max, mean), each of length
# n_genes.
cnx_expr_index <- function(fs) {
  if (is.null(fs$cache$index)) {
    res <- fs$entry[["index"]]
    idx <- cnx_read_packed(
      file.path(fs$dir, res[["path"]]),
      res[["parts"]],
      res[["codec"]]
    )
    fs$cache$index <- idx
  }
  fs$cache$index
}

# Per gene: number of cells with a value, maximum, mean (spec 4.6).
cnx_expr_gene_stats <- function(fs) {
  idx <- cnx_expr_index(fs)
  data.frame(
    gene = cnx_expr_genes(fs),
    nnz = idx[["nnz"]],
    max = idx[["max"]],
    mean = idx[["mean"]],
    stringsAsFactors = FALSE
  )
}

# Positions of `genes` among the feature space's genes; an unknown gene is an
# error that names the first few.
cnx_expr_gene_positions <- function(fs, genes) {
  if (!is.character(genes) || anyNA(genes)) {
    cnx_abort("genes must be gene names", class = "cnx_bad_genes")
  }
  at <- match(genes, cnx_expr_genes(fs))
  if (anyNA(at)) {
    cnx_abort(
      sprintf(
        "the data set has no gene %s",
        paste(deparse(utils::head(genes[is.na(at)], 3)), collapse = "")
      ),
      class = "cnx_bad_genes"
    )
  }
  at
}

# A lookup from cell row to place in the answer: 0 for a cell not asked for.
cnx_expr_row_lookup <- function(fs, rows) {
  n <- fs$n_cells
  if (is.null(rows)) {
    return(NULL)
  }
  if (
    !is.numeric(rows) ||
      anyNA(rows) ||
      any(rows != floor(rows)) ||
      (length(rows) && (min(rows) < 0 || max(rows) >= n))
  ) {
    cnx_abort(
      sprintf("rows must be whole numbers from 0 to %s", format(n - 1)),
      class = "cnx_bad_rows"
    )
  }
  if (anyDuplicated(rows)) {
    cnx_abort("rows must not repeat", class = "cnx_bad_rows")
  }
  pos <- integer(n)
  pos[rows + 1] <- seq_along(rows)
  pos
}

# Decode the genes at positions `at` (1-based, may repeat) and call
# `use(gene_position, rows, vals)` for each, one gene at a time, reading every
# chunk once and only as far as the last record wanted in it.
# With sum_length, use returns one-based positions and weighted values.
# Keep the accumulator local so R can update it without copying it per gene.
cnx_expr_each_gene <- function(fs, at, use, sum_length = NULL) {
  if (!is.null(sum_length)) total <- numeric(sum_length)
  idx <- cnx_expr_index(fs)
  wanted <- unique(at)
  has_values <- wanted[idx[["nnz"]][wanted] > 0]
  for (g in wanted[idx[["nnz"]][wanted] == 0]) {
    use(g, integer(), double())
  }
  chunk_of <- idx[["chunk"]][has_values]
  for (k in sort(unique(chunk_of))) {
    genes_in <- has_values[chunk_of == k]
    ends <- idx[["offset"]][genes_in] + 8 * idx[["nnz"]][genes_in]
    path <- file.path(fs$dir, cnx_chunk_path(fs$entry[["id"]], k))
    if (!file.exists(path)) {
      cnx_abort(sprintf("%s does not exist", path), class = "cnx_missing_file")
    }
    con <- gzfile(path, "rb")
    bytes <- readBin(con, "raw", n = max(ends))
    close(con)
    if (length(bytes) < max(ends)) {
      cnx_abort(
        sprintf("%s is shorter than the index says", basename(path)),
        class = "cnx_corrupt"
      )
    }
    for (g in genes_in) {
      rec <- cnx_expr_decode_record(bytes, idx[["offset"]][g], idx[["nnz"]][g])
      part <- use(g, rec$rows, rec$vals)
      if (!is.null(sum_length)) {
        total[part$i] <- total[part$i] + part$x
      }
    }
  }
  if (!is.null(sum_length)) return(total)
  invisible(NULL)
}

#' The expression of some genes.
#' @param genes Gene names (repeats allowed; the answer follows their order).
#' @param rows 0-based cell rows to return, in that order, or `NULL` for all
#'   cells in file order.
#' @param form `"sparse"` (a genes x cells `dgCMatrix`) or `"dense"`.
#' @noRd
cnx_expr_expression <- function(
  fs,
  genes,
  rows = NULL,
  form = c("sparse", "dense")
) {
  form <- match.arg(form)
  at <- cnx_expr_gene_positions(fs, genes)
  pos <- cnx_expr_row_lookup(fs, rows)
  n_out <- if (is.null(rows)) fs$n_cells else length(rows)
  found <- new.env(parent = emptyenv())
  cnx_expr_each_gene(fs, at, function(g, r, v) {
    if (!is.null(pos)) {
      p <- pos[r + 1L]
      keep <- p > 0L
      r <- p[keep]
      v <- v[keep]
    } else {
      r <- r + 1L
    }
    found[[as.character(g)]] <- list(cols = r, vals = v)
  })
  i <- rep.int(
    seq_along(at),
    vapply(at, function(g) length(found[[as.character(g)]]$cols), 0L)
  )
  j <- unlist(
    lapply(at, function(g) found[[as.character(g)]]$cols),
    use.names = FALSE
  )
  x <- unlist(
    lapply(at, function(g) found[[as.character(g)]]$vals),
    use.names = FALSE
  )
  m <- Matrix::sparseMatrix(
    i = i,
    j = if (is.null(j)) integer() else j,
    x = if (is.null(x)) double() else x,
    dims = c(length(at), n_out),
    dimnames = list(genes, NULL)
  )
  if (form == "dense") as.matrix(m) else m
}

#' The mean over genes of each cell's expression: a vector with one value per
#' cell (or per row asked for). One gene at a time is added into it, so no
#' genes x cells matrix is made.
#' @noRd
cnx_expr_expression_mean <- function(fs, genes, rows = NULL) {
  at <- cnx_expr_gene_positions(fs, genes)
  if (!length(at)) {
    cnx_abort("give at least one gene", class = "cnx_bad_genes")
  }
  pos <- cnx_expr_row_lookup(fs, rows)
  n_out <- if (is.null(rows)) fs$n_cells else length(rows)
  # a gene named twice counts twice, as in a mean of the list as given
  times <- table(at)
  total <- cnx_expr_each_gene(fs, at, function(g, r, v) {
    w <- times[[as.character(g)]]
    if (!is.null(pos)) {
      p <- pos[r + 1L]
      keep <- p > 0L
      r <- p[keep] - 1L
      v <- v[keep]
    }
    list(i = r + 1L, x = w * v)
  }, sum_length = n_out)
  total / length(at)
}

# The level names of a categorical metadata column.
cnx_meta_level_names <- function(dir, meta_entry) {
  lv <- meta_entry[["levels"]]
  if (!is.null(lv)) {
    return(unlist(lv, use.names = FALSE))
  }
  res <- meta_entry[["levels_res"]]
  if (is.null(res)) {
    cnx_abort(
      sprintf("column %s has no levels", deparse(meta_entry[["name"]])),
      class = "cnx_bad_meta"
    )
  }
  unlist(
    cnx_read_json(file.path(dir, res[["path"]]), res[["codec"]]),
    use.names = FALSE
  )
}

#' Per gene and level of a grouping column: the mean value or the share of
#' cells with a value, as a genes x levels matrix with names. Only the columns
#' that were known when the expression was written have these; for any other
#' the call is an error.
#' @noRd
cnx_expr_group_stats <- function(fs, group, what = c("mean", "pct")) {
  what <- match.arg(what)
  metas <- fs$manifest[["meta"]]
  at <- match(group, vapply(metas, function(m) m[["name"]], ""))
  if (is.na(at)) {
    cnx_abort(
      sprintf("there is no metadata column %s", deparse(group)),
      class = "cnx_bad_meta"
    )
  }
  meta <- metas[[at]]
  stats <- fs$entry[["groupstats"]]
  hit <- which(vapply(
    stats,
    function(s) identical(s[["id"]], meta[["id"]]),
    NA
  ))
  if (!length(hit)) {
    cnx_abort(
      sprintf(
        "no group statistics were written for column %s in feature space %s",
        deparse(group),
        deparse(fs$entry[["name"]])
      ),
      class = "cnx_missing_stats"
    )
  }
  res <- stats[[hit]][[what]]
  m <- cnx_read_array(
    file.path(fs$dir, res[["path"]]),
    res[["dtype"]],
    unlist(res[["shape"]]),
    res[["codec"]]
  )
  dimnames(m) <- list(
    cnx_expr_genes(fs),
    cnx_meta_level_names(fs$dir, meta)
  )
  m
}
