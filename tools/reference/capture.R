#!/usr/bin/env Rscript
# S-08: numeric reference of one sample data set, read from the OLD implementation.
#
# Usage:
#   Rscript tools/reference/capture.R <repo root> <data set name> <path to .crb> <out.json>
#
# The old `.crb` (and its H5 sidecar beside it) is read with the old package
# code (`pkgload::load_all(<repo root>)`); nothing here is used by the new
# implementation. The output is a JSON file of numbers a new export must
# reproduce (spec section 11: counts exactly, values to f32 precision).
#
# What is recorded (all selections are fixed, so two captures give the same file):
#   - cell and gene counts
#   - per projection: dimension, number of points, per-dimension checksums
#   - per metadata column: type, level counts (categorical) or checksums (numeric)
#   - 20 fixed genes (evenly spaced in the sorted gene names): non-zero count,
#     sum, max, and the value in 10 fixed cells (evenly spaced)
#   - per analysis table (marker genes, enriched pathways, most expressed genes,
#     mean expression, trajectories, immune repertoire, spatial coordinates):
#     row count, column names, per-column checksum

suppressMessages({
  library(jsonlite)
  library(digest)
})

# ---- checksums -----------------------------------------------------------

num <- function(x) as.numeric(format(x, digits = 12, scientific = FALSE))

num_sig <- function(x) {
  x <- as.numeric(x)
  ok <- !is.na(x)
  v <- x[ok]
  list(
    n = length(x),
    n_na = sum(!ok),
    min = if (length(v)) num(min(v)) else NULL,
    max = if (length(v)) num(max(v)) else NULL,
    sum = if (length(v) && abs(sum(v)) < 1e-9 * sum(abs(v))) 0 else num(sum(v)),
    abs_sum = num(sum(abs(v))),
    # position-weighted sum: catches reordered values that keep the plain sum
    wsum = num(sum(v * (seq_along(x)[ok] %% 9973L)))
  )
}

text_sig <- function(x) {
  s <- as.character(x)
  s[is.na(s)] <- "\001NA"
  list(
    n = length(x),
    n_na = sum(is.na(x)),
    n_unique = length(unique(s)),
    md5 = digest(paste(s, collapse = "\n"), algo = "md5", serialize = FALSE)
  )
}

col_sig <- function(x) {
  if (is.numeric(x) || is.logical(x)) {
    c(
      list(
        type = if (is.logical(x)) {
          "logical"
        } else if (is.integer(x)) {
          "integer"
        } else {
          "numeric"
        }
      ),
      num_sig(x)
    )
  } else if (is.factor(x)) {
    c(list(type = "factor"), text_sig(x))
  } else if (is.list(x)) {
    list(type = "list", n = length(x))
  } else {
    c(list(type = "character"), text_sig(x))
  }
}

table_sig <- function(df) {
  df <- as.data.frame(df, stringsAsFactors = FALSE)
  list(
    nrow = nrow(df),
    ncol = ncol(df),
    columns = lapply(setNames(df, NULL), col_sig) |> setNames(colnames(df))
  )
}

# Level counts of a categorical column, capped; the md5 covers the whole table.
level_counts <- function(x, cap = 60L) {
  if (is.factor(x)) {
    lv <- levels(x)
    tab <- table(x, useNA = "ifany")
    keys <- c(lv, if (anyNA(x)) "<NA>")
    cnt <- as.integer(tab[seq_along(keys)])
  } else {
    s <- as.character(x)
    s[is.na(s)] <- "<NA>"
    tab <- table(factor(s, levels = sort(unique(s), method = "radix")))
    keys <- names(tab)
    cnt <- as.integer(tab)
  }
  out <- list(
    n_levels = length(keys),
    md5 = digest(
      paste(keys, cnt, sep = "=", collapse = "\n"),
      algo = "md5",
      serialize = FALSE
    )
  )
  keep <- if (length(keys) > cap) integer() else seq_along(keys)
  out$counts <- as.list(setNames(cnt[keep], keys[keep]))
  out
}

safely <- function(expr, what) {
  tryCatch(expr, error = function(e) {
    list(error = paste(what, ":", conditionMessage(e)))
  })
}

# ---- parts ---------------------------------------------------------------

capture_meta <- function(cb) {
  meta <- as.data.frame(cb$getMetaData(), stringsAsFactors = FALSE)
  cols <- lapply(colnames(meta), function(nm) {
    x <- meta[[nm]]
    sig <- col_sig(x)
    if (is.factor(x) || is.character(x)) {
      sig$levels <- level_counts(x)
    }
    sig
  })
  setNames(cols, colnames(meta))
}

capture_projections <- function(cb) {
  nms <- cb$availableProjections()
  out <- lapply(nms, function(nm) {
    p <- as.data.frame(cb$getProjection(nm))
    list(
      dims = ncol(p),
      n = nrow(p),
      columns = setNames(lapply(p, num_sig), colnames(p))
    )
  })
  setNames(out, nms)
}

capture_genes <- function(cb, n_genes = 20L, n_cells = 10L) {
  genes_all <- cb$getGeneNames()
  genes_sorted <- sort(genes_all, method = "radix")
  gi <- unique(round(seq(1, length(genes_sorted), length.out = n_genes)))
  genes <- genes_sorted[gi]
  n <- length(cb$getCellNames())
  ci <- unique(round(seq(1, n, length.out = n_cells)))
  per_gene <- lapply(genes, function(g) {
    v <- as.numeric(cb$getExpressionRow(g))
    list(
      nnz = sum(v != 0, na.rm = TRUE),
      sum = num(sum(v)),
      max = num(max(v)),
      cells = num(v[ci]),
      nz_head = {
        nz <- head(which(v != 0), 5L)
        list(index_1based = nz, value = num(v[nz]))
      }
    )
  })
  list(
    n_genes_total = length(genes_all),
    genes = genes,
    cell_index_1based = ci,
    values = setNames(per_gene, genes)
  )
}

capture_tables <- function(cb) {
  out <- list()
  # marker genes: method x name
  out$marker_genes <- safely(
    {
      res <- list()
      for (m in cb$getMethodsForMarkerGenes()) {
        for (g in cb$getGroupsWithMarkerGenes(m)) {
          t <- cb$getMarkerGenes(m, g)
          res[[paste(m, g, sep = "::")]] <- if (is.data.frame(t)) {
            table_sig(t)
          } else {
            list(value = as.character(t))
          }
        }
      }
      res
    },
    "marker_genes"
  )
  out$enriched_pathways <- safely(
    {
      res <- list()
      for (m in cb$getMethodsForEnrichedPathways()) {
        for (g in cb$getGroupsWithEnrichedPathways(m)) {
          t <- cb$getEnrichedPathways(m, g)
          res[[paste(m, g, sep = "::")]] <- if (is.data.frame(t)) {
            table_sig(t)
          } else {
            list(value = as.character(t))
          }
        }
      }
      res
    },
    "enriched_pathways"
  )
  out$most_expressed_genes <- safely(
    {
      res <- list()
      for (g in cb$getGroupsWithMostExpressedGenes()) {
        res[[g]] <- table_sig(cb$getMostExpressedGenes(g))
      }
      res
    },
    "most_expressed_genes"
  )
  out$mean_expression <- safely(
    {
      res <- list()
      for (g in cb$getGroupsWithMeanExpression()) {
        res[[g]] <- table_sig(cb$getMeanExpression(g))
      }
      res
    },
    "mean_expression"
  )
  out$trajectories <- safely(
    {
      res <- list()
      for (m in cb$getMethodsForTrajectories()) {
        for (nm in cb$getNamesOfTrajectories(m)) {
          tr <- cb$getTrajectory(m, nm)
          res[[paste(m, nm, sep = "::")]] <- lapply(tr, function(el) {
            if (is.data.frame(el) || is.matrix(el)) {
              table_sig(el)
            } else {
              list(class = class(el)[1], length = length(el))
            }
          })
        }
      }
      res
    },
    "trajectories"
  )
  out$immune_repertoire <- safely(
    {
      ir <- cb$getImmuneRepertoire()
      lapply(ir, table_sig)
    },
    "immune_repertoire"
  )
  out$spatial <- safely(
    {
      res <- list()
      for (nm in cb$availableSpatial()) {
        sp <- cb$getSpatialData(
          nm,
          hydrate_molecules = FALSE,
          hydrate_expression = FALSE
        )
        res[[nm]] <- list(
          coordinates = table_sig(sp$coordinates),
          cell_names = text_sig(rownames(sp$coordinates)),
          n_images = length(sp$histology_images)
        )
      }
      res
    },
    "spatial"
  )
  out$groups <- safely(
    {
      gs <- cb$getGroups()
      setNames(lapply(gs, function(g) as.character(cb$getGroupLevels(g))), gs)
    },
    "groups"
  )
  out
}

capture_one <- function(name, crb) {
  cb <- readCerebro(crb)
  list(
    dataset = name,
    crb = basename(crb),
    n_cells = length(cb$getCellNames()),
    n_genes = length(cb$getGeneNames()),
    projections = safely(capture_projections(cb), "projections"),
    meta = safely(capture_meta(cb), "meta"),
    expression = safely(capture_genes(cb), "expression"),
    tables = capture_tables(cb)
  )
}

# ---- main ----------------------------------------------------------------

main <- function() {
  args <- commandArgs(trailingOnly = TRUE)
  stopifnot(length(args) == 4L)
  repo <- args[1]
  suppressMessages(pkgload::load_all(repo, quiet = TRUE))
  res <- capture_one(args[2], args[3])
  json <- toJSON(
    res,
    auto_unbox = TRUE,
    digits = NA,
    pretty = TRUE,
    null = "null",
    na = "null"
  )
  writeLines(json, args[4], useBytes = TRUE)
  cat(sprintf("%s: %d bytes\n", args[4], file.size(args[4])))
}

if (
  sys.nframe() == 0L &&
    !interactive() &&
    !identical(Sys.getenv("CNX_CAPTURE_NO_MAIN"), "1")
) {
  main()
}
