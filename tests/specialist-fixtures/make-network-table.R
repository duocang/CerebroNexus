# network-table-reference.json: what the old package numbers the motifs of the fixture's network (fixture-motif.cnx)
# in every view the Motif Network tab can show: for each chain and each smallest motif size (2 to 10) with and without
# the unconnected nodes, `hla_finalize_motif_graph()` is run on the stored network and the number it gives each node
# (0 for a node that is not in the view) is written down, in the order of the node table. The Network data tab is held
# to that file (the "motif cluster" column of HLA-020).
#   Rscript tests/specialist-fixtures/make-network-table.R <checkout> <output dir>
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2L)
root <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
out <- args[[2L]]
suppressMessages(pkgload::load_all(root, quiet = TRUE))
ds <- cnx_open_dataset(file.path(
  root,
  "tests",
  "specialist-fixtures",
  "fixture-motif.cnx"
))

chains <- list()
for (entry in ds$manifest$hla$chains) {
  if (!identical(entry$status, "ok")) {
    next
  }
  nodes <- utils::read.delim(
    text = ds$read(entry$nodes),
    quote = "",
    comment.char = "",
    colClasses = "character",
    na.strings = character()
  )
  stored <- ds$read(entry$graph)
  n <- nrow(nodes)
  g <- igraph::make_empty_graph(n, directed = FALSE)
  g <- igraph::add_edges(
    g,
    as.vector(t(matrix(stored$edges + 1L, ncol = 2L, byrow = TRUE)))
  )
  igraph::V(g)$name <- nodes$node_id
  igraph::V(g)$layout_x <- stored$xy[c(TRUE, FALSE)]
  igraph::V(g)$layout_y <- stored$xy[c(FALSE, TRUE)]
  views <- list()
  for (min in 2:10) {
    for (iso in c(FALSE, TRUE)) {
      shown <- hla_finalize_motif_graph(g, min_nodes = min, show_isolated = iso)
      cluster <- integer(n)
      if (hla_motif_graph_ok(shown)) {
        cluster[match(igraph::V(shown)$name, nodes$node_id)] <- as.integer(
          igraph::V(shown)$cluster
        )
      }
      views[[length(views) + 1L]] <- list(
        min = min,
        unconnected = iso,
        cluster = cluster
      )
    }
  }
  chains[[entry$chain]] <- list(node_id = nodes$node_id, views = views)
}
jsonlite::write_json(
  list(
    note = "motif numbers of hla_finalize_motif_graph() on the stored network (make-network-table.R)",
    chains = chains
  ),
  file.path(out, "network-table-reference.json"),
  auto_unbox = TRUE,
  digits = NA
)
cat(file.path(out, "network-table-reference.json"), "\n")
