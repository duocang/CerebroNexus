# A Seurat object with many metadata columns, for the tests of the metadata
# page with a thousand of them:
#   Rscript wide.R <output .rds> [<number of columns>]
# Two out of three columns are categories of three levels, the third is a
# number; `seurat_clusters` and `sample` are among them, so the defaults pick
# groups, and there is a UMAP so the data set has a projection.
args <- commandArgs(TRUE)
out <- args[[1L]]
n_cols <- if (length(args) >= 2L) as.integer(args[[2L]]) else 1000L
suppressMessages(library(Seurat))
set.seed(11)
n_cells <- 200L
n_genes <- 60L
counts <- matrix(
  rpois(n_genes * n_cells, 2),
  nrow = n_genes,
  dimnames = list(sprintf("GENE%02d", seq_len(n_genes)), sprintf("c%03d", seq_len(n_cells)))
)
meta <- data.frame(
  seurat_clusters = factor(sample(c("0", "1", "2"), n_cells, TRUE)),
  sample = factor(sample(c("s1", "s2"), n_cells, TRUE)),
  row.names = colnames(counts)
)
# Seurat adds orig.ident, nCount_RNA and nFeature_RNA
extra <- n_cols - ncol(meta) - 3L
for (i in seq_len(extra)) {
  name <- sprintf("col_%04d", i)
  meta[[name]] <- if (i %% 3L == 0L) {
    round(runif(n_cells), 3)
  } else {
    factor(sample(c("a", "b", "c"), n_cells, TRUE))
  }
}
obj <- CreateSeuratObject(counts, meta.data = meta)
obj[["umap"]] <- CreateDimReducObject(
  embeddings = matrix(rnorm(2L * n_cells), ncol = 2L, dimnames = list(colnames(counts), c("UMAP_1", "UMAP_2"))),
  key = "UMAP_",
  assay = "RNA"
)
saveRDS(obj, out)
cat(sprintf("%d metadata columns, %d cells\n", ncol(obj[[]]), ncol(obj)))
