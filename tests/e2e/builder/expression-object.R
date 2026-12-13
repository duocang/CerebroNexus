# A small Seurat object for the tests of the expression source, the species and
# the projections: 60 cells, 200 genes whose names do not say the species, two
# assays (RNA and ADT, each with `counts` and `data`), and four projections (a
# two-dimensional "pca", "umap", "tsne" and a three-dimensional "umap3").
# Usage: Rscript expression-object.R <file.rds>
suppressMessages(library(Seurat))
set.seed(1)
n <- 60L
counts <- matrix(
  rpois(200L * n, 2),
  nrow = 200L,
  dimnames = list(sprintf("gene-%03d", 1:200), sprintf("cell_%02d", 1:n))
)
obj <- CreateSeuratObject(counts = counts, project = "tiny")
obj <- NormalizeData(obj, verbose = FALSE)
obj$seurat_clusters <- factor(rep(c("a", "b", "c"), length.out = n))
obj$sample <- factor(rep(c("s1", "s2"), length.out = n))
reduction <- function(k, key) {
  m <- matrix(
    rnorm(n * k),
    nrow = n,
    dimnames = list(colnames(obj), paste0(key, seq_len(k)))
  )
  CreateDimReducObject(embeddings = m, key = key, assay = "RNA")
}
obj[["pca"]] <- reduction(2L, "PC_")
obj[["umap"]] <- reduction(2L, "UMAP_")
obj[["tsne"]] <- reduction(2L, "TSNE_")
obj[["umap3"]] <- reduction(3L, "UMAPT_")
obj[["ADT"]] <- CreateAssayObject(
  counts = matrix(
    rpois(5L * n, 5),
    nrow = 5L,
    dimnames = list(sprintf("adt-%d", 1:5), colnames(obj))
  )
)
saveRDS(obj, commandArgs(TRUE)[[1]])
