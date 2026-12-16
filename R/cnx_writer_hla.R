# Writer method for HLA and the TCR motif network (spec 4.9): add_hla().
#
# Two things go in. The HLA typing of the samples is one table in `tables/`.
# The motif network is built here, once, for each TCR chain: every unique CDR3
# of the first cohort is a node, two nodes of the same length that differ in
# one position are joined, and the layout is computed and stored. That is the
# network of "All cells" with the default filters, which is what the page shows
# when it opens. The scopes that rebuild the graph (one allele, a Class I x
# Class II pair) and the cohort filters need the code that builds it, so they
# run in R and are not stored (spec 4.9).

CNX_HLA_SELECTION <- c(
  "association-conditioned",
  "synthetic",
  "antigen-selected"
)
CNX_HLA_RECEPTOR_KEYS <- c("cdr3", "v_gene+cdr3")
CNX_HLA_UNITS <- c("cell", "analysis_unit")

cnx_hla_bad <- function(why) {
  cnx_abort(paste("hla:", why), class = "cnx_bad_hla")
}

cnx_hla_one_string <- function(x, what, allowed = NULL) {
  if (is.null(x)) {
    return(NULL)
  }
  if (!is.character(x) || length(x) != 1L || is.na(x) || !nzchar(x)) {
    cnx_hla_bad(sprintf("`%s` must be one non-empty string", what))
  }
  if (!is.null(allowed) && !(x %in% allowed)) {
    cnx_hla_bad(sprintf(
      "`%s` must be one of %s",
      what,
      paste(allowed, collapse = ", ")
    ))
  }
  x
}

# The lineage column the page reads MHC context from: the declared one, or the
# declared group whose values look most like T cell lineages.
cnx_hla_lineage <- function(declared, segments, groups) {
  available <- colnames(segments)
  if (!is.null(declared)) {
    if (!declared %in% available) {
      cnx_hla_bad(sprintf(
        "`lineage_column` %s is not a column of the metadata",
        deparse(declared)
      ))
    }
    return(list(column = declared, declared = TRUE))
  }
  candidates <- intersect(groups, available)
  if (!length(candidates)) {
    return(list(column = NULL, declared = FALSE))
  }
  scores <- vapply(
    candidates,
    function(column) hla_lineage_column_score(segments[[column]]),
    numeric(1)
  )
  if (max(scores) < HLA_LINEAGE_MIN_SHARE) {
    return(list(column = NULL, declared = FALSE))
  }
  best <- candidates[scores == max(scores)]
  n_levels <- vapply(
    best,
    function(column) {
      v <- as.character(segments[[column]])
      length(unique(v[!is.na(v) & nzchar(v)]))
    },
    integer(1)
  )
  list(column = best[[which.max(n_levels)]], declared = FALSE)
}

cnx_hla_levels <- function(x) {
  v <- as.character(x)
  sort(unique(v[!is.na(v) & nzchar(v)]))
}

# The network a chain opens with: the cohort of samples that fits the size
# guards, the node attributes, the unfiltered graph with its layout.
cnx_hla_first_frame <- function(segments, groups, lineage_column, by_v, limit = TRUE) {
  available <- colnames(segments)
  filter_groups <- unique(intersect(c("sample", groups), available))
  filter_levels <- stats::setNames(
    lapply(filter_groups, function(g) cnx_hla_levels(segments[[g]])),
    filter_groups
  )
  all_segments <- segments
  initial <- filter_levels[["sample"]] %||% character()
  if (limit && length(initial)) {
    initial <- hla_choose_initial_samples(segments, initial)
    segments <- segments[as.character(segments$sample) %in% initial, ]
  }
  lineage <- cnx_hla_lineage(lineage_column, all_segments, groups)
  if (!is.null(lineage$column)) {
    segments$mhc_context <- hla_lineage_context(segments[[lineage$column]])
  }
  color_cols <- intersect(groups, available)
  node_meta <- unique(intersect(
    c("sample", lineage$column, color_cols),
    available
  ))
  graph <- hla_build_motif_graph_raw(
    segments,
    by_v = by_v,
    meta_cols = node_meta,
    context_col = if ("mhc_context" %in% colnames(segments)) {
      "mhc_context"
    } else {
      NULL
    },
    context_summary = hla_context_summary
  )
  list(
    segments = segments,
    graph = graph,
    initial_samples = initial,
    filters = filter_levels,
    color_levels = stats::setNames(
      lapply(color_cols, function(g) length(cnx_hla_levels(all_segments[[g]]))),
      color_cols
    ),
    node_meta = node_meta,
    lineage = lineage,
    n_segments = nrow(all_segments)
  )
}

# The smallest motif (in nodes) the page opens with, by the size of the graph.
cnx_hla_default_min_nodes <- function(n_nodes) {
  if (n_nodes > 2000L) {
    6L
  } else if (n_nodes > 500L) {
    4L
  } else {
    2L
  }
}

cnx_hla_tsv <- function(attrs) {
  clean <- function(x) {
    x <- as.character(x)
    x[is.na(x)] <- ""
    gsub("[\t\r\n]", " ", x)
  }
  cols <- lapply(attrs, clean)
  c(
    paste(names(attrs), collapse = "\t"),
    do.call(paste, c(unname(cols), list(sep = "\t")))
  )
}

# One chain's network on disk: the arrays the picture is drawn from, the
# members of each node (rows of the cells that carry it), and the text columns
# of the node table.
cnx_hla_write_chain <- function(st, cid, frame, by_v, cell_index) {
  g <- frame$graph
  attrs <- igraph::vertex_attr(g)
  n <- igraph::vcount(g)
  edges <- igraph::as_edgelist(g, names = FALSE)
  m <- nrow(edges)
  comp <- igraph::components(g)
  min_nodes <- cnx_hla_default_min_nodes(n)
  shown <- hla_finalize_motif_graph(g, min_nodes = min_nodes)
  cluster <- rep(NA_integer_, n)
  if (hla_motif_graph_ok(shown)) {
    at <- match(igraph::V(shown)$node_id, attrs$node_id)
    cluster[at] <- as.integer(igraph::V(shown)$cluster)
  }
  seg <- frame$segments
  node_of <- match(
    if (by_v) paste(seg$v_gene, seg$cdr3, sep = "::") else seg$cdr3,
    attrs$node_id
  )
  keep <- !is.na(node_of) & !is.na(cell_index)
  pair <- unique(data.frame(node = node_of[keep], cell = cell_index[keep]))
  pair <- pair[order(pair$node, pair$cell), , drop = FALSE]
  start <- c(0, cumsum(tabulate(pair$node, nbins = n)))
  if (is.null(st)) {
    cluster[is.na(cluster)] <- -1L
    return(list(
      xy = I(as.vector(rbind(attrs$layout_x, attrs$layout_y))),
      count = I(attrs$clone_count),
      comp = I(comp$membership - 1L),
      cluster = I(cluster),
      edges = I(as.vector(t(edges - 1L))),
      start = I(start),
      rows = I(pair$cell - 1L),
      nodes = paste(cnx_hla_tsv(attrs[setdiff(
        names(attrs), c("name", "layout_x", "layout_y", "clone_count")
      )]), collapse = "\n")
    ))
  }
  graph_res <- cnx_write_packed(
    st$tmp,
    sprintf("hla/%s/graph.bin", cid),
    list(
      xy = list(
        x = as.vector(rbind(attrs$layout_x, attrs$layout_y)),
        dtype = "f32"
      ),
      count = list(x = attrs$clone_count, dtype = "u32"),
      comp = list(x = comp$membership - 1L, dtype = "u32"),
      cluster = list(x = cluster, dtype = "i32"),
      edges = list(x = as.vector(t(edges - 1L)), dtype = "u32")
    )
  )
  members_res <- cnx_write_packed(
    st$tmp,
    sprintf("hla/%s/members.bin", cid),
    list(
      start = list(x = start, dtype = "u32"),
      rows = list(x = pair$cell - 1L, dtype = "u32")
    )
  )
  text <- attrs[setdiff(
    names(attrs),
    c("name", "layout_x", "layout_y", "clone_count")
  )]
  nodes_res <- cnx_write_text(
    st$tmp,
    sprintf("hla/%s/nodes.tsv.gz", cid),
    cnx_hla_tsv(text)
  )
  list(
    n_nodes = n,
    n_edges = m,
    n_components = comp$no,
    n_motifs = sum(comp$csize >= 2L),
    n_shown = sum(!is.na(cluster)),
    default_min_nodes = min_nodes,
    graph = graph_res,
    members = members_res,
    nodes = nodes_res,
    node_columns = names(text)
  )
}

cnx_hla_segments <- function(ir, chain, cell_names) {
  seg <- hla_parse_ir_segments(ir, chain)
  if (is.null(seg) || !nrow(seg)) {
    return(NULL)
  }
  seg$cell_index <- match(as.character(seg$barcode), cell_names)
  seg
}

cnx_hla_typing <- function(typing) {
  if (is.null(typing)) {
    return(NULL)
  }
  if (!is.data.frame(typing) && !is.list(typing)) {
    cnx_hla_bad("`typing` must be a table or a named list of alleles")
  }
  out <- if (hla_is_typing_table(typing)) {
    hla_validate_typing(typing)
  } else {
    hla_normalize_typing(typing)
  }
  if (!nrow(out)) {
    cnx_hla_bad("`typing` has no valid HLA allele")
  }
  out
}

cnx_w_add_hla <- function(st) {
  function(
    repertoire,
    typing = NULL,
    metadata = NULL,
    lineage_column = NULL,
    tcr_selection = NULL,
    tcr_selection_detail = NULL,
    observation_unit = "cell",
    receptor_key = "cdr3",
    groups = NULL
  ) {
    cnx_guard(st, "add_hla()", {
      if (!is.null(st$parts$hla)) {
        cnx_hla_bad("HLA was already written")
      }
      for (pkg in c("igraph", "stringdist")) {
        if (!requireNamespace(pkg, quietly = TRUE)) {
          cnx_hla_bad(sprintf(
            "the motif network needs the package %s (install it)",
            pkg
          ))
        }
      }
      lineage_column <- cnx_hla_one_string(lineage_column, "lineage_column")
      tcr_selection <- cnx_hla_one_string(
        tcr_selection,
        "tcr_selection",
        CNX_HLA_SELECTION
      )
      tcr_selection_detail <- cnx_hla_one_string(
        tcr_selection_detail,
        "tcr_selection_detail"
      )
      observation_unit <- cnx_hla_one_string(
        observation_unit,
        "observation_unit",
        CNX_HLA_UNITS
      )
      receptor_key <- cnx_hla_one_string(
        receptor_key,
        "receptor_key",
        CNX_HLA_RECEPTOR_KEYS
      )
      by_v <- identical(receptor_key, "v_gene+cdr3")
      frames <- cnx_immune_frames(repertoire)
      for (s in names(frames)) {
        if (!all(c("CTgene", "CTaa") %in% names(frames[[s]]))) {
          cnx_hla_bad(sprintf("sample %s needs CTgene and CTaa", deparse(s)))
        }
      }
      md <- NULL
      if (!is.null(metadata)) {
        if (!is.data.frame(metadata) || nrow(metadata) != st$n_cells) {
          cnx_hla_bad(sprintf(
            "`metadata` must be a table with one row per cell (%d)",
            st$n_cells
          ))
        }
        md <- metadata
        md$cell_barcode <- st$cell_names
      }
      groups <- groups %||% st$parts$groups$columns %||% character()
      if (!is.null(md)) {
        groups <- intersect(groups, colnames(md))
      } else {
        groups <- character()
      }
      ir <- hla_annotate_ir_metadata(frames, md)
      chains <- intersect(hla_detect_chains(ir), HLA_TCR_CHAINS)
      if (!any(c("TRA", "TRB") %in% chains)) {
        cnx_hla_bad("the repertoire has no TRA or TRB chain")
      }
      typing_table <- cnx_hla_typing(typing)

      entries <- list()
      lineage <- NULL
      filters <- NULL
      color_levels <- NULL
      initial <- NULL
      lost <- 0L
      for (chain in chains) {
        seg <- cnx_hla_segments(ir, chain, st$cell_names)
        if (is.null(seg)) {
          next
        }
        lost <- lost + sum(is.na(seg$cell_index))
        seg <- seg[!is.na(seg$cell_index), , drop = FALSE]
        if (!nrow(seg)) {
          next
        }
        frame <- cnx_hla_first_frame(seg, groups, lineage_column, by_v)
        entry <- list(
          id = sprintf("%03d", length(entries)),
          chain = chain,
          status = "ok",
          message = NULL,
          n_cells = nrow(frame$segments),
          n_segments = frame$n_segments
        )
        cell_index <- frame$segments$cell_index
        if (!hla_motif_graph_ok(frame$graph)) {
          guard <- attr(frame$graph, "guard")
          entry$status <- if (is.null(guard)) "empty" else "guard"
          entry["message"] <- list(guard)
        } else {
          entry <- c(
            entry,
            cnx_hla_write_chain(st, entry$id, frame, by_v, cell_index)
          )
        }
        entries[[length(entries) + 1L]] <- entry
        if (is.null(lineage)) {
          lineage <- frame$lineage
          filters <- frame$filters
          color_levels <- frame$color_levels
          initial <- frame$initial_samples
        }
      }
      if (!length(entries)) {
        cnx_hla_bad("no cell of the data set carries a TRA or TRB chain")
      }
      if (lost) {
        st$notes[["hla_rows_not_in_dataset"]] <- lost
      }
      if (!is.null(typing_table)) {
        cnx_table_add(st, "hla_typing", NULL, typing_table)
      }
      entry <- list(
        chains = entries,
        initial_samples = I(initial),
        filters = lapply(
          filters %||% stats::setNames(list(), character()),
          I
        ),
        color_levels = color_levels %||% stats::setNames(list(), character()),
        lineage_column = lineage$column,
        lineage_declared = lineage$declared,
        tcr_selection = tcr_selection,
        tcr_selection_detail = tcr_selection_detail,
        observation_unit = observation_unit,
        receptor_key = receptor_key,
        typing = !is.null(typing_table)
      )
      for (k in c(
        "lineage_column",
        "tcr_selection",
        "tcr_selection_detail"
      )) {
        entry[k] <- list(entry[[k]])
      }
      st$parts$hla <- entry
      invisible(NULL)
    })
  }
}
