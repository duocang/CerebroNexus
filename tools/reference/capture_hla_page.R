#!/usr/bin/env Rscript
# FP-05 / FP-09: the numbers of the HLA & TCR Motifs page of the OLD Viewer, for the
# specialist-content check of the new page (tests/reference/content/pages/<name>.json).
#
# usage: Rscript tools/reference/capture_hla_page.R <baseline> <out.json> [pair]
#
#   <baseline>  the frozen checkout (cc06cf5e8); its demo .crb is read with the old reader,
#               and every number below is made by the old `hla_*` functions, in the order
#               the old page calls them (inst/viewer/hla_tcr_motifs/data.R, associations.R,
#               data_qc.R). Nothing here reads a CNX file or calls code of this checkout.
#   <out.json>  where the numbers go
#   pair        also add a DRB1 typing (a Class II allele for every donor but one) to the
#               old data set, so that the Class I x Class II scope can be counted: the demo
#               itself has no Class II allele, so the old page does not offer the pair
#
# What is counted, per chain (TRA, TRB), with the split by V gene the old demo declares:
#   views    nodes, edges and motifs of the graph for each minimum motif size 2..10 and each
#            "Show unconnected" setting (hla_finalize_motif_graph on the raw graph)
#   alleles  carriers, non-carriers and untyped samples of every allele
#   scopes   cells, nodes and edges of the One HLA allele scope of every allele, and of the
#            Class I x Class II scope of every pair
#   cohorts  cells, nodes and edges when the sample filter keeps some of the donors
#   features the first motifs (largest first, the old order) and nodes of the graph of all
#            cells, with the three association tables for every allele
# and the tables of Data & QC. Two runs give the same bytes.

args <- commandArgs(TRUE)
if (length(args) < 2L) {
  stop(
    "usage: Rscript tools/reference/capture_hla_page.R <baseline> <out.json> [pair]"
  )
}
baseline <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
out_file <- normalizePath(args[[2L]], winslash = "/", mustWork = FALSE)
with_pair <- "pair" %in% args[-(1:2)]

suppressMessages({
  library(jsonlite)
  pkgload::load_all(baseline, quiet = TRUE)
})

cb <- readCerebro(file.path(
  baseline,
  "inst",
  "extdata",
  "examples",
  "demo_hla_tcr_dextramer.crb"
))
ti <- cb$getTechnicalInfo()
meta <- cb$getMetaData()
typing <- cb$getHLATyping()
samples_ir <- as.character(names(cb$getImmuneRepertoire()))
lineage <- as.character(ti$lineage_column)
by_v <- identical(ti$receptor_key, "v_gene+cdr3")

if (with_pair) {
  # the old demo has no Class II allele: DRB1 for the donors 1 to 3, as one more locus
  extra <- typing[
    typing$sample %in%
      c("donor1", "donor2", "donor3") &
      typing$copy == 1L &
      typing$locus == "HLA-A",
  ]
  extra$locus <- "HLA-DRB1"
  extra$allele <- c("HLA-DRB1*15:01", "HLA-DRB1*03:01", "HLA-DRB1*15:01")[
    match(extra$sample, c("donor1", "donor2", "donor3"))
  ]
  extra$copy <- 1L
  typing <- rbind(typing, extra)
}

ir <- hla_annotate_ir_metadata(cb$getImmuneRepertoire(), meta)
groups <- intersect(c("sample", cb$getGroups()), colnames(meta))
meta_cols <- unique(intersect(c("sample", lineage, groups), colnames(meta)))

segments <- function(chain) {
  seg <- hla_parse_ir_segments(ir, chain)
  seg$mhc_context <- hla_lineage_context(seg[[lineage]])
  seg
}

raw_graph <- function(seg, pair = FALSE) {
  if (pair) {
    ctx <- "pair_allele"
    summary <- hla_pair_class_summary
  } else {
    ctx <- "mhc_context"
    summary <- hla_context_summary
  }
  hla_build_motif_graph_raw(
    seg,
    by_v = by_v,
    meta_cols = meta_cols,
    context_col = ctx,
    context_summary = summary
  )
}

# what the page reads off a graph it draws
count <- function(g) {
  if (!hla_motif_graph_ok(g)) {
    return(list(nodes = 0L, edges = 0L, clusters = 0L, motifs = 0L))
  }
  comp <- igraph::components(g)
  list(
    nodes = igraph::vcount(g),
    edges = igraph::ecount(g),
    clusters = comp$no,
    motifs = sum(comp$csize >= 2L)
  )
}
views_of <- function(raw, mins) {
  out <- list()
  for (m in mins) {
    for (iso in c(FALSE, TRUE)) {
      out[[length(out) + 1L]] <- c(
        list(min = m, unconnected = iso),
        count(hla_finalize_motif_graph(raw, min_nodes = m, show_isolated = iso))
      )
    }
  }
  out
}
node_keys <- function(g) {
  if (!hla_motif_graph_ok(g)) {
    return(character())
  }
  v <- igraph::as_data_frame(g, what = "vertices")
  paste(v$v_gene, v$cdr3, v$clone_count, sep = "|")
}

allele_class <- function(a) hla_locus_class(hla_allele_locus(a))
summary_all <- hla_allele_carrier_summary(typing, samples_ir)
alleles <- as.character(summary_all$allele)
class_i <- alleles[vapply(alleles, allele_class, "") == "Class I"]
class_ii <- alleles[vapply(alleles, allele_class, "") == "Class II"]

# the overlap tables of a feature, as the old page builds them
overlap_of <- function(seg, allele, members, key_v) {
  o <- hla_descriptive_feature_overlap(
    typing = typing,
    segments = seg,
    samples = samples_ir,
    allele = allele,
    feature_cdr3 = members$cdr3,
    feature_v_gene = if (key_v) members$v_gene else NULL
  )
  summary <- do.call(
    rbind,
    lapply(c("carrier", "non-carrier", "untyped"), function(s) {
      d <- o[o$hla_status == s, , drop = FALSE]
      data.frame(
        status = s,
        units = nrow(d),
        with_feature = sum(d$feature_present),
        prevalence = if (nrow(d) > 0) {
          sprintf("%.1f%%", 100 * mean(d$feature_present))
        } else {
          "\u2014"
        },
        stringsAsFactors = FALSE
      )
    })
  )
  o$unique_clonotype_fraction <- round(o$unique_clonotype_fraction, 4)
  o$cell_fraction <- round(o$cell_fraction, 4)
  list(summary = summary, units = o)
}

chains <- intersect(hla_detect_chains(ir), c("TRA", "TRB"))
per_chain <- lapply(stats::setNames(chains, chains), function(chain) {
  seg <- segments(chain)
  raw <- raw_graph(seg)
  n_cdr3 <- igraph::vcount(raw)
  default_min <- if (n_cdr3 > 2000) {
    6L
  } else if (n_cdr3 > 500) {
    4L
  } else {
    2L
  }
  g_default <- hla_finalize_motif_graph(
    raw,
    min_nodes = default_min,
    show_isolated = FALSE
  )

  # the scope of one allele, and of a pair, as the page builds them
  allele_scope <- lapply(stats::setNames(alleles, alleles), function(a) {
    s <- hla_scope_segments_by_allele(
      seg,
      typing,
      a,
      context_col = "mhc_context"
    )
    if (is.null(s) || !nrow(s)) {
      return(list(cells = 0L, nodes = 0L, edges = 0L, views = list()))
    }
    r <- raw_graph(s)
    c(
      list(cells = nrow(s), raw = count(r)),
      list(views = views_of(r, c(2L, default_min)))
    )
  })
  pair_scope <- list()
  for (a in class_i) {
    for (b in class_ii) {
      s <- hla_scope_segments_by_allele_pair(
        seg,
        typing,
        a,
        b,
        context_col = "mhc_context"
      )
      key <- paste(a, b, sep = " x ")
      if (is.null(s) || !nrow(s)) {
        pair_scope[[key]] <- list(cells = 0L, raw = count(NULL), views = list())
        next
      }
      r <- raw_graph(s, pair = TRUE)
      pair_scope[[key]] <- list(
        cells = nrow(s),
        raw = count(r),
        views = views_of(r, c(2L, default_min)),
        sides = as.list(table(s$pair_allele))
      )
    }
  }

  # the cohort: the sample filter keeps some of the donors, and the antigen filter some of the antigens
  donors <- sort(unique(as.character(seg$sample)))
  cohort_sets <- c(
    as.list(donors),
    list(donors[1:2], donors[2:3], donors[c(1, 4)], donors[1:3])
  )
  cohorts <- lapply(cohort_sets, function(keep) {
    s <- seg[as.character(seg$sample) %in% keep, , drop = FALSE]
    r <- raw_graph(s)
    list(
      filter = list(sample = keep),
      cells = nrow(s),
      cdr3 = length(unique(s$cdr3)),
      raw = count(r),
      views = views_of(r, default_min)
    )
  })
  antigens <- sort(unique(as.character(seg$dextramer_antigen)))
  by_antigen <- lapply(antigens, function(a) {
    s <- seg[as.character(seg$dextramer_antigen) %in% a, , drop = FALSE]
    r <- raw_graph(s)
    list(
      filter = list(dextramer_antigen = a),
      cells = nrow(s),
      cdr3 = length(unique(s$cdr3)),
      raw = count(r)
    )
  })

  # the features of the graph of all cells at the default size, and what they say for every allele
  v <- igraph::as_data_frame(g_default, what = "vertices")
  sizes <- table(v$motif_group)
  motif_order <- names(sort(sizes, decreasing = TRUE))
  take <- utils::head(motif_order, 5L)
  motifs <- lapply(take, function(id) {
    m <- v[v$motif_group == id, , drop = FALSE]
    list(
      id = id,
      label = sprintf("%s (%d CDR3)", id, as.integer(sizes[[id]])),
      n_cdr3 = nrow(m),
      cdr3 = as.character(m$cdr3),
      v_gene = as.character(m$v_gene)
    )
  })
  node_pick <- utils::head(order(-as.numeric(v$clone_count), v$cdr3), 3L)
  nodes <- lapply(node_pick, function(i) {
    list(
      id = as.character(v$name[i]),
      cdr3 = as.character(v$cdr3[i]),
      v_gene = as.character(v$v_gene[i]),
      n_cells = as.numeric(v$clone_count[i])
    )
  })
  features <- list()
  for (f in c(
    lapply(motifs, function(m) c(m, type = "motif")),
    lapply(nodes, function(m) c(m, type = "node"))
  )) {
    members <- data.frame(
      cdr3 = f$cdr3,
      v_gene = f$v_gene,
      stringsAsFactors = FALSE
    )
    per_allele <- lapply(stats::setNames(alleles, alleles), function(a) {
      overlap_of(seg, a, members, by_v)
    })
    features[[length(features) + 1L]] <- list(
      type = f$type,
      id = f$id,
      label = f$label %||% f$cdr3,
      members = members,
      overlap = per_allele
    )
  }
  list(
    n_cells = nrow(seg),
    n_cdr3 = n_cdr3,
    default_min = default_min,
    raw = count(raw),
    default_view = c(count(g_default), list(keys = node_keys(g_default))),
    catalog = list(
      motifs = sprintf(
        "%s (%d CDR3)",
        motif_order,
        as.integer(sizes[motif_order])
      ),
      nodes = if (by_v) {
        paste0(v$cdr3, " [", v$v_gene, "]")
      } else {
        as.character(v$cdr3)
      }
    ),
    views = views_of(raw, 2:10),
    all_nodes = length(node_keys(raw)),
    allele_scope = allele_scope,
    pair_scope = pair_scope,
    cohorts = cohorts,
    antigen_cohorts = by_antigen,
    motif_order = motif_order,
    features = features
  )
})

# Data & QC
coverage <- hla_coverage_by_sample(typing)
unit_map <- hla_analysis_unit_map(typing, samples_ir)
matrix <- hla_unit_allele_matrix(typing, samples = samples_ir)

result <- list(
  source = if (with_pair) {
    "the old demo demo_hla_tcr_dextramer.crb with a DRB1 typing added for donors 1 to 3 (so that the pair scope exists); old hla_* functions in the order of the old page"
  } else {
    "the old demo demo_hla_tcr_dextramer.crb, old hla_* functions in the order of the old page"
  },
  declared = lapply(
    ti[intersect(
      c("observation_unit", "receptor_key", "tcr_selection", "lineage_column"),
      names(ti)
    )],
    as.character
  ),
  by_v = by_v,
  samples = samples_ir,
  alleles = lapply(summary_all, function(x) {
    if (is.numeric(x)) as.numeric(x) else as.character(x)
  }),
  class_i = class_i,
  class_ii = class_ii,
  chains = per_chain,
  data_qc = list(
    n_ir_samples = length(samples_ir),
    coverage = coverage,
    normalized_rows = nrow(typing),
    normalized_columns = colnames(typing),
    unit_map = unit_map,
    matrix = matrix
  )
)
dir.create(dirname(out_file), recursive = TRUE, showWarnings = FALSE)
writeLines(
  enc2utf8(jsonlite::toJSON(
    result,
    auto_unbox = TRUE,
    digits = NA,
    na = "null",
    null = "null",
    dataframe = "rows",
    pretty = FALSE
  )),
  out_file,
  useBytes = TRUE
)
cat("wrote", out_file, "\n")
