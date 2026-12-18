test_monocle_fixture <- function(n, retained = rev(seq_len(n))) {
  cells <- sprintf("cell%07d", seq_len(n))
  counts <- Matrix::sparseMatrix(
    i = rep(1L, n),
    j = seq_len(n),
    x = rep(1, n),
    dims = c(2L, n),
    dimnames = list(c("gene1", "gene2"), cells)
  )
  seurat <- suppressWarnings(SeuratObject::CreateSeuratObject(counts))
  coords <- rbind(seq_len(n), sqrt(seq_len(n)))
  colnames(coords) <- cells
  phenotype <- data.frame(
    State = factor(rep(c("left", "right"), length.out = length(retained))),
    Pseudotime = retained / 2,
    row.names = cells[retained]
  )
  monocle <- monocle::newCellDataSet(
    counts[, retained, drop = FALSE],
    phenoData = methods::new("AnnotatedDataFrame", data = phenotype),
    featureData = methods::new(
      "AnnotatedDataFrame",
      data = data.frame(
        gene_short_name = rownames(counts),
        row.names = rownames(counts)
      )
    )
  )
  # Keep the inputs deterministic so the extractor can be tested independently
  # of the ordering algorithm. The reduction and metadata use different orders.
  monocle@reducedDimS <- coords[, sort(retained), drop = FALSE]
  monocle@reducedDimK <- matrix(
    c(1, 2, 3, 5, 6, 8),
    nrow = 2L,
    dimnames = list(NULL, c("A", "B", "C"))
  )
  monocle@minSpanningTree <- igraph::graph_from_data_frame(
    data.frame(from = c("B", "A"), to = c("C", "B"), weight = c(2, 4)),
    directed = FALSE
  )
  list(monocle = monocle, seurat = seurat)
}
