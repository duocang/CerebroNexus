# Builds fixture-motif.cnx (a synthetic TCR repertoire of 4,000 cells with the motif network written by the
# writer's add_hla()) and motif-reference.json: what the network has, counted again here without the writer's
# functions (no igraph, no stringdist: pairs of equal length are compared letter by letter, the components are
# found with a union-find). The Viewer's Motif network page is held to that file.
#   Rscript tests/specialist-fixtures/make-motif.R <checkout> <output dir>
# There is no real HLA or TCR network data among the data sets, so this is made-up sequence data (see
# docs/rebuild/issues-specialist.md).
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2L)
root <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
out <- args[[2L]]
suppressMessages(pkgload::load_all(root, quiet = TRUE))
dir.create(out, recursive = TRUE, showWarnings = FALSE)

set.seed(20261213)
AA <- strsplit("ACDEFGHIKLMNPQRSTVWY", "")[[1]]
mutate <- function(s, at = NULL) {
  ch <- strsplit(s, "")[[1]]
  at <- at %||% sample(3:(length(ch) - 2L), 1L)
  ch[at] <- sample(setdiff(AA, ch[at]), 1L)
  paste(ch, collapse = "")
}
random_cdr3 <- function(len) {
  paste0("CAS", paste(sample(AA, len - 6L, TRUE), collapse = ""), "EQYF")
}

# 120 families: a star (every variant one letter away from the seed, so variants are two apart) or a chain
# (each variant one letter from the one before); sizes 2 to 40. Then 700 unconnected sequences.
make_family <- function(size, chain) {
  seed <- random_cdr3(sample(11:16, 1L))
  fam <- seed
  while (length(fam) < size) {
    from <- if (chain) fam[length(fam)] else seed
    fam <- unique(c(fam, mutate(from)))
  }
  fam
}
sizes <- c(
  rep(2L, 40),
  rep(3L, 25),
  rep(4L, 15),
  rep(5L, 10),
  rep(6L, 8),
  rep(8L, 8),
  rep(12L, 6),
  rep(20L, 5),
  rep(40L, 3)
)
families <- unlist(lapply(seq_along(sizes), function(i) {
  make_family(sizes[[i]], i %% 2L == 0L)
}))
loners <- vapply(seq_len(700), function(i) random_cdr3(sample(11:16, 1L)), "")
trb_pool <- unique(c(families, loners))
tra_pool <- unique(vapply(
  seq_len(240),
  function(i) {
    paste0("CAV", paste(sample(AA, sample(5:9, 1L), TRUE), collapse = ""), "F")
  },
  ""
))

n_cells <- 4000L
cells <- sprintf("CELL%06d-1", seq_len(n_cells))
# every sequence is in at least one cell; the rest of the cells draw them with a heavy tail
trb <- c(
  trb_pool,
  sample(
    trb_pool,
    n_cells - length(trb_pool),
    TRUE,
    prob = 1 / seq_along(trb_pool)^0.6
  )
)
trb <- sample(trb)
tra <- c(tra_pool, sample(tra_pool, n_cells - length(tra_pool), TRUE))
tra <- sample(tra)
sample_of <- c("s1", "s2", "s3")[
  1 + (seq_len(n_cells) - 1L) %/% ceiling(n_cells / 3)
]
cell_type <- c("CD8 T", "CD4 T", "NK")[1 + (seq_len(n_cells) - 1L) %% 3]
v_of <- sample(c("TRBV3", "TRBV5", "TRBV7"), n_cells, TRUE)
frame <- function(rows, label) {
  data.frame(
    barcode = cells[rows],
    CTgene = paste0("TRAV1.TRAJ2.TRAC_", v_of[rows], ".TRBJ1.TRBC1"),
    CTnt = NA_character_,
    CTaa = paste(tra[rows], trb[rows], sep = "_"),
    CTstrict = NA_character_,
    sample = label,
    stringsAsFactors = FALSE
  )
}
by_sample <- split(seq_len(n_cells), sample_of)
repertoire <- lapply(names(by_sample), function(s) frame(by_sample[[s]], s))
names(repertoire) <- names(by_sample)

path <- file.path(out, "fixture-motif.cnx")
w <- cnxWriter(path, cells, overwrite = TRUE)
w$dataset(
  "fixture-motif",
  organism = "human",
  description = "synthetic TCR repertoire for the Motif network page"
)
w$add_meta("sample", sample_of, group = TRUE)
w$add_meta("cell_type", cell_type, group = TRUE)
w$add_projection(
  "umap",
  cbind(UMAP_1 = stats::rnorm(n_cells), UMAP_2 = stats::rnorm(n_cells))
)
w$set_groups(main_group = "cell_type")
w$add_hla(
  repertoire,
  metadata = data.frame(sample = sample_of, cell_type = cell_type),
  lineage_column = "cell_type",
  tcr_selection = "synthetic"
)
w$finalize()

# ---- the reference, from the sequences only ----
count_network <- function(seqs) {
  u <- unique(seqs)
  n <- length(u)
  parent <- seq_len(n)
  find <- function(i) {
    while (parent[[i]] != i) {
      parent[[i]] <<- parent[[parent[[i]]]]
      i <- parent[[i]]
    }
    i
  }
  edges <- 0L
  len <- nchar(u)
  for (l in unique(len)) {
    at <- which(len == l)
    if (length(at) < 2L) {
      next
    }
    m <- do.call(rbind, strsplit(u[at], ""))
    for (a in seq_len(length(at) - 1L)) {
      rest <- (a + 1L):length(at)
      d <- rowSums(m[rest, , drop = FALSE] != rep(m[a, ], each = length(rest)))
      for (b in rest[d == 1L]) {
        edges <- edges + 1L
        ra <- find(at[[a]])
        rb <- find(at[[b]])
        if (ra != rb) parent[[ra]] <- rb
      }
    }
  }
  root <- vapply(seq_len(n), find, 1L)
  size <- tabulate(match(root, unique(root)))[match(root, unique(root))]
  views <- list()
  for (min in 2:10) {
    for (iso in c(FALSE, TRUE)) {
      keep <- (size >= 2L & size >= min) | (iso & size == 1L)
      kept_root <- unique(root[keep & size >= 2L])
      views[[length(views) + 1L]] <- list(
        min = min,
        unconnected = iso,
        nodes = sum(keep),
        edges = NA_integer_,
        motifs = length(kept_root)
      )
    }
  }
  list(
    n_nodes = n,
    n_edges = edges,
    n_components = length(unique(root)),
    sizes = size,
    views = views
  )
}
# edges per view: the edges of the components that are kept (an edge is inside one component)
edge_views <- function(seqs) {
  net <- count_network(seqs)
  u <- unique(seqs)
  len <- nchar(u)
  comp_size_of_edge <- integer(0)
  for (l in unique(len)) {
    at <- which(len == l)
    if (length(at) < 2L) {
      next
    }
    m <- do.call(rbind, strsplit(u[at], ""))
    for (a in seq_len(length(at) - 1L)) {
      rest <- (a + 1L):length(at)
      d <- rowSums(m[rest, , drop = FALSE] != rep(m[a, ], each = length(rest)))
      for (b in rest[d == 1L]) {
        comp_size_of_edge <- c(comp_size_of_edge, net$sizes[[at[[a]]]])
      }
    }
  }
  for (k in seq_along(net$views)) {
    v <- net$views[[k]]
    net$views[[k]]$edges <- sum(comp_size_of_edge >= v$min)
  }
  net$sizes <- NULL
  net
}
chains <- list(
  TRA = edge_views(tra),
  TRB = edge_views(trb)
)
ref <- list(
  note = "made-up sequences; counts from sequences only (make-motif.R)",
  n_cells = n_cells,
  chains = chains
)
jsonlite::write_json(
  ref,
  file.path(out, "motif-reference.json"),
  auto_unbox = TRUE,
  digits = NA,
  pretty = TRUE
)
cat(path, "\n")
m <- jsonlite::read_json(file.path(path, "manifest.json"))
for (ch in m$hla$chains) {
  cat(
    ch$chain,
    ch$status,
    ch$n_nodes,
    ch$n_edges,
    ch$n_components,
    ch$n_shown,
    ch$default_min_nodes,
    "\n"
  )
}
cat(
  "reference TRB:",
  chains$TRB$n_nodes,
  chains$TRB$n_edges,
  chains$TRB$n_components,
  "\n"
)
cat(
  "reference TRA:",
  chains$TRA$n_nodes,
  chains$TRA$n_edges,
  chains$TRA$n_components,
  "\n"
)
