# What the HLA page reads from a data set (ST-10, ST-11): the declarations of
# the manifest, the typing table, and the motif network of a chain as the
# catalogue of features the Associations tab can lock.

# What the controls of the page offer for a data set. `chains` are the chains
# whose network was written (TRB first), `typing` says whether the data set
# keeps an HLA typing table, `by_v` whether a node is a V gene and a CDR3.
vapp_hla_info <- function(ds) {
  hla <- ds$manifest[["hla"]]
  chains <- Filter(
    function(ch) identical(ch[["status"]], "ok"),
    hla[["chains"]] %||% list()
  )
  names(chains) <- vapply(chains, function(ch) ch[["chain"]], "")
  chains <- chains[order(names(chains) != "TRB", names(chains))]
  tables <- vapply(
    ds$manifest[["tables"]],
    function(t) t[["kind"]] %||% "",
    ""
  )
  list(
    available = !is.null(hla),
    chains = chains,
    typing = "hla_typing" %in% tables,
    selection = vapp_hla_selection(
      hla[["tcr_selection"]],
      hla[["tcr_selection_detail"]]
    ),
    unit = if (identical(hla[["observation_unit"]], "analysis_unit")) {
      "analysis unit"
    } else {
      "cell"
    },
    by_v = identical(hla[["receptor_key"]], "v_gene+cdr3"),
    samples = unlist(ds$manifest[["immune"]][["samples"]])
  )
}

# The typing table the data set keeps (the canonical long table); NULL when it
# has none.
vapp_hla_stored_typing <- function(ds) {
  if (!vapp_hla_info(ds)$typing) {
    return(NULL)
  }
  ds$table("hla_typing", NULL)
}

# The nodes of the chain's network that are drawn at the selected minimum size, one
# row each: the node id, its CDR3, its V gene and its motif. These are the
# features the Associations tab can lock; they come from the network of all
# cells, never from a network that one allele's carriers made.
vapp_hla_catalog <- function(ds, entry, minimum = NULL) {
  empty <- data.frame(
    node_id = character(),
    cdr3 = character(),
    v_gene = character(),
    motif_group = character(),
    stringsAsFactors = FALSE
  )
  if (is.null(entry)) {
    return(empty)
  }
  lines <- ds$read(entry[["nodes"]])
  if (length(lines) < 2L) {
    return(empty)
  }
  nodes <- utils::read.delim(
    text = lines,
    quote = "",
    comment.char = "",
    colClasses = "character",
    na.strings = character()
  )
  graph <- ds$read(entry[["graph"]])
  # Scope and cohort never restrict the association population. A changed
  # threshold filters the full graph, preserving the original motif ids.
  shown <- if (is.null(minimum) || isTRUE(minimum == entry[["default_min_nodes"]])) {
    !is.na(graph[["cluster"]])
  } else {
    vapp_hla_view(as.integer(graph[["comp"]]), minimum, FALSE)$shown
  }
  if (length(shown) != nrow(nodes) || !any(shown)) {
    return(empty)
  }
  data.frame(
    node_id = nodes$node_id[shown],
    cdr3 = nodes$cdr3[shown],
    v_gene = nodes$v_gene[shown],
    motif_group = nodes$motif_group[shown],
    stringsAsFactors = FALSE
  )
}

# The choices of the "Locked feature" control: a motif by its size (largest
# first, "<id> (N CDR3)"), or a CDR3 node ("CDR3", with " [V gene]" when a node is
# a V gene and a CDR3). Named by label.
vapp_hla_feature_choices <- function(catalog, type, by_v = FALSE) {
  if (!nrow(catalog)) {
    return(character())
  }
  if (identical(type, "node")) {
    labels <- if (by_v) {
      paste0(catalog$cdr3, " [", catalog$v_gene, "]")
    } else {
      catalog$cdr3
    }
    return(stats::setNames(catalog$node_id, labels))
  }
  sizes <- table(catalog$motif_group)
  groups <- names(sort(sizes, decreasing = TRUE))
  stats::setNames(
    groups,
    sprintf("%s (%d CDR3)", groups, as.integer(sizes[groups]))
  )
}

# The rows of the catalogue that make one feature (a motif's nodes, or a node).
vapp_hla_feature_members <- function(catalog, type, id) {
  if (!is.character(id) || length(id) != 1L || !nzchar(id)) {
    return(catalog[0L, , drop = FALSE])
  }
  rows <- if (identical(type, "node")) {
    catalog$node_id == id
  } else {
    catalog$motif_group == id
  }
  catalog[rows, , drop = FALSE]
}
