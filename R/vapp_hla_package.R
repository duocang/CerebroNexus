# HLA and TCR motifs, the analysis package (ST-12, HLA-019): a picture of a
# network cannot be recomputed or audited; the tables behind it and a manifest
# of how they were made can. The package is one zip with `manifest.csv`,
# `nodes.csv`, `edges.csv` and `motifs.csv` of the network of one chain at one
# smallest motif size, and with a typing also `hla_typing.csv` and, once a
# feature is locked, `allele_overlap.csv`. No Shiny here. The network is the one
# the data set stores (possibly a limited opening cohort): live scopes
# are not stored, so the package never claims one.

VAPP_HLA_MIN_NODES <- c(2L, 10L)

# One text column of a stored node table, as the page reads it: every column
# character, an empty text for an empty cell.
vapp_hla_node_table <- function(ds, entry) {
  lines <- ds$read(entry[["nodes"]])
  if (length(lines) < 2L) {
    return(data.frame())
  }
  utils::read.delim(
    text = lines,
    quote = "",
    comment.char = "",
    colClasses = "character",
    na.strings = character(),
    check.names = FALSE
  )
}

# The smallest motif size a control gave, kept inside what the Motif Network
# slider allows; `default` when it gave nothing usable.
vapp_hla_min_nodes <- function(x, default = 2L) {
  x <- if (length(x)) {
    suppressWarnings(as.integer(round(as.numeric(x[[1L]]))))
  } else {
    NA_integer_
  }
  if (is.na(x)) {
    return(as.integer(default))
  }
  as.integer(min(VAPP_HLA_MIN_NODES[[2L]], max(VAPP_HLA_MIN_NODES[[1L]], x)))
}

# The nodes of a stored network that a view shows: the components of at least
# `min_nodes` nodes, and the nodes that are alone when `show_isolated`.
# Returns the logical `shown` per node and the number of the motif of each
# shown node (from 1, in the order of the first node of each component, which
# is how the package numbers the components of the graph it draws; 0 for a node
# that is not shown).
vapp_hla_view <- function(comp, min_nodes, show_isolated) {
  size <- tabulate(comp + 1L)[comp + 1L]
  shown <- if (isTRUE(show_isolated)) {
    ifelse(size >= 2L, size >= min_nodes, TRUE)
  } else {
    size >= 2L & size >= min_nodes
  }
  cluster <- integer(length(comp))
  cluster[shown] <- match(comp[shown], unique(comp[shown]))
  list(shown = shown, cluster = cluster)
}

# The tables of the package for one chain: the nodes of the view (the columns
# the node table of the data set has, with the number of observations, the
# place on the picture and the motif number of the view), the edges between
# them as pairs of node ids, and one row per motif.
vapp_hla_network_tables <- function(
  ds,
  entry,
  min_nodes = entry[["default_min_nodes"]] %||% 2L,
  show_isolated = FALSE
) {
  empty <- list(
    nodes = data.frame(),
    edges = data.frame(from = character(0), to = character(0)),
    motifs = data.frame(
      motif_group = character(0),
      n_cdr3 = integer(0),
      consensus = character(0),
      max_mismatch = integer(0),
      stringsAsFactors = FALSE
    )
  )
  if (!identical(entry[["status"]], "ok")) {
    return(empty)
  }
  nodes <- vapp_hla_node_table(ds, entry)
  stored <- ds$read(entry[["graph"]])
  n <- nrow(nodes)
  if (!n || length(stored$comp) != n) {
    return(empty)
  }
  view <- vapp_hla_view(
    as.integer(stored$comp),
    as.integer(min_nodes),
    show_isolated
  )
  # the order of the columns of the nodes of the old package's graph: the
  # count of observations comes before the list of samples, the place and the
  # motif number of the view at the end
  text <- colnames(nodes)
  before <- match("samples_all", text, nomatch = length(text) + 1L) - 1L
  nodes$clone_count <- as.integer(stored$count)
  nodes$layout_x <- as.numeric(stored$xy[c(TRUE, FALSE)])
  nodes$layout_y <- as.numeric(stored$xy[c(FALSE, TRUE)])
  nodes$cluster <- view$cluster
  columns <- c(
    append(text, "clone_count", after = before),
    "layout_x",
    "layout_y",
    "cluster"
  )
  kept <- nodes[view$shown, columns, drop = FALSE]
  kept <- cbind(name = kept$node_id, kept, stringsAsFactors = FALSE)
  rownames(kept) <- NULL
  ends <- matrix(as.integer(stored$edges), ncol = 2L, byrow = TRUE)
  inside <- view$shown[ends[, 1L] + 1L] & view$shown[ends[, 2L] + 1L]
  edges <- data.frame(
    from = nodes$node_id[ends[inside, 1L] + 1L],
    to = nodes$node_id[ends[inside, 2L] + 1L],
    stringsAsFactors = FALSE
  )
  list(
    nodes = kept,
    edges = edges,
    motifs = vapp_hla_motif_summary(kept)
  )
}

# One row per component of the nodes of a view: its size, the consensus and the
# most mismatches between two of its members. The largest first.
vapp_hla_motif_summary <- function(nodes) {
  if (!nrow(nodes) || !"motif_group" %in% colnames(nodes)) {
    return(data.frame(
      motif_group = character(0),
      n_cdr3 = integer(0),
      consensus = character(0),
      max_mismatch = integer(0),
      stringsAsFactors = FALSE
    ))
  }
  parts <- split(nodes, nodes$motif_group)
  out <- do.call(
    rbind,
    lapply(names(parts), function(g) {
      d <- parts[[g]]
      data.frame(
        motif_group = g,
        n_cdr3 = nrow(d),
        consensus = as.character(d$motif_consensus[[1L]]),
        max_mismatch = as.integer(d$motif_max_mismatch[[1L]]),
        stringsAsFactors = FALSE
      )
    })
  )
  out <- out[order(-out$n_cdr3, out$motif_group), , drop = FALSE]
  rownames(out) <- NULL
  out
}

# The manifest of a package (`hla_build_manifest()` of the package): what the
# tables are of and every caveat that applies, so that they cannot leave the
# page without them. `typing` is the active typing or NULL; `overlap` says
# what `allele_overlap.csv` is of, or why there is none.
vapp_hla_package_manifest <- function(
  ds,
  info,
  chain,
  tables,
  min_nodes,
  show_isolated,
  typing = NULL,
  channel = "none",
  allele = NA_character_,
  overlap = NULL,
  version = NA_character_
) {
  hla <- ds$manifest[["hla"]]
  has_typing <- is.data.frame(typing) && nrow(typing) > 0L
  # the samples of the immune repertoire; a data set that has the network and
  # no repertoire table has the samples the network was built from
  samples <- info$samples
  if (!length(samples)) {
    samples <- unlist(hla[["filters"]][["sample"]], use.names = FALSE)
  }
  # The writer can limit the opening cohort for large graphs. Scope
  # "all" means no allele restriction, not necessarily every sample.
  initial <- unlist(hla[["initial_samples"]], use.names = FALSE)
  available <- unlist(hla[["filters"]][["sample"]], use.names = FALSE)
  limited <- length(initial) > 0L && length(setdiff(available, initial)) > 0L
  unit_map <- tryCatch(
    vapp_hla_unit_map(if (has_typing) typing else NULL, samples),
    error = function(e) NULL
  )
  qc <- if (has_typing) attr(typing, "qc") else NULL
  manifest <- hla_build_manifest(
    dataset = ds$manifest[["dataset"]][["name"]] %||% NA_character_,
    chain = chain,
    input_channel = channel,
    hla_source_type = if (has_typing) {
      paste(unique(typing$source_type), collapse = ", ")
    } else {
      NA_character_
    },
    unit_type = if (is.null(unit_map)) {
      NA_character_
    } else {
      paste(unique(unit_map$unit_type), collapse = ", ")
    },
    observation_unit = info$unit,
    n_units = length(samples),
    n_nodes = nrow(tables$nodes),
    n_edges = nrow(tables$edges),
    n_motifs = nrow(tables$motifs),
    min_nodes = min_nodes,
    split_by_v = info$by_v,
    show_isolated = show_isolated,
    allele = if (has_typing) allele else NA_character_,
    scope = "all",
    lineage_column = hla[["lineage_column"]] %||% NA_character_,
    tcr_selection = hla[["tcr_selection"]] %||% NA_character_,
    qc_warnings = if (is.data.frame(qc) && nrow(qc) > 0L) {
      as.character(qc$issue)
    } else {
      character(0)
    },
    app_version = version
  )
  extra <- data.frame(
    field = c("network_source", "allele_overlap"),
    value = c(
      if (limited) {
        paste(
          "Stored network with a limited opening cohort.",
          "The dataset's initial samples are listed in initial_samples_json.",
          "Live cohort filters and grouping changes are not applied."
        )
      } else {
        paste(
          "The network of all cells stored in the data set.",
          "Live cohort filters and grouping changes are not applied."
        )
      },
      overlap %||% "(not written: no HLA typing)"
    ),
    stringsAsFactors = FALSE
  )
  if (limited) {
    extra <- rbind(extra, data.frame(
      field = "initial_samples_json",
      value = as.character(jsonlite::toJSON(as.character(initial), auto_unbox = FALSE))
    ))
  }
  rbind(manifest, extra)
}

# The zip of the files, with their plain names and nothing else in it.
vapp_hla_zip <- function(files, zipfile) {
  rlang::check_installed("zip", "to write the analysis package")
  zip::zip(zipfile = zipfile, files = files, mode = "cherry-pick")
  invisible(zipfile)
}

# The name the package is downloaded under: the chain and the day.
vapp_hla_package_name <- function(chain, day = Sys.Date()) {
  sprintf(
    "hla_tcr_motifs_%s_%s.zip",
    gsub("[^A-Za-z0-9]+", "_", chain),
    format(day)
  )
}

# Writes the files of a package into `dir` and returns their paths. The files
# of the typing are there only with a typing, and the overlap only for a locked
# feature (`overlap` is its table; NULL when there is none).
vapp_hla_package_files <- function(
  dir,
  manifest,
  tables,
  typing = NULL,
  overlap = NULL
) {
  write <- function(x, name) {
    path <- file.path(dir, name)
    utils::write.csv(x, path, row.names = FALSE, na = "")
    path
  }
  files <- c(
    write(manifest, "manifest.csv"),
    write(tables$nodes, "nodes.csv"),
    write(tables$edges, "edges.csv"),
    write(tables$motifs, "motifs.csv")
  )
  if (is.data.frame(typing) && nrow(typing) > 0L) {
    files <- c(files, write(typing, "hla_typing.csv"))
  }
  if (is.data.frame(overlap) && nrow(overlap) > 0L) {
    files <- c(files, write(overlap, "allele_overlap.csv"))
  }
  files
}
