# Builds fixture-trekker.cnx from the bundled demo Trekker object (inst/extdata/examples/demo_trekker.crb: 1,000
# real nuclei of a mouse brain, their positions, the vendor's fields, QC, Moran's I, 50 evidence pictures and 3
# example pictures), with the writer, and trekker-reference.json: what the page is held to, counted here from the
# object itself and not from the file that was written.
#   Rscript tests/specialist-fixtures/make-trekker.R <checkout> <output dir>
# The demo has no histology picture, so the file carries a made-up one (a grid and a gradient) with an affine that
# covers the nuclei; the pictures behind a Trekker data set are checked against that and nothing else.
args <- commandArgs(trailingOnly = TRUE)
stopifnot(length(args) == 2L)
root <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
out <- args[[2L]]
suppressMessages(pkgload::load_all(root, quiet = TRUE))
dir.create(out, recursive = TRUE, showWarnings = FALSE)

obj <- qs2::qs_read(file.path(
  root,
  "inst",
  "extdata",
  "examples",
  "demo_trekker.crb"
))
tk <- obj$getTrekker()
md <- obj$getMetaData()
stopifnot(identical(as.character(md$cell_barcode), as.character(tk$barcodes)))
cells <- as.character(tk$barcodes)
n <- length(cells)

mat <- obj$expression
# genes in rows, cells in columns, as the writer takes them
stopifnot(ncol(mat) == n || nrow(mat) == n)
if (nrow(mat) == n) {
  mat <- Matrix::t(mat)
}
colnames(mat) <- cells
stopifnot(!is.null(rownames(mat)))

type_of <- tk$celltype[as.integer(tk$clusters) + 1L]

path <- file.path(out, "fixture-trekker.cnx")
w <- cnxWriter(path, cells, overwrite = TRUE)
w$dataset(
  "fixture-trekker",
  organism = "mouse",
  description = "1,000 nuclei of the bundled Trekker demo"
)
w$add_meta("cell_type", type_of, group = TRUE)
w$add_meta("cluster", as.character(tk$clusters), group = TRUE)
for (k in c("nUMI", "nGene", "percent.mt", "Myelination")) {
  w$add_meta(k, as.numeric(md[[k]]))
}
w$add_projection("umap", cbind(UMAP_1 = tk$ux, UMAP_2 = tk$uy))
w$set_groups(main_group = "cell_type")
w$write_expression(mat, name = "RNA")

# a made-up histology picture: the nuclei span x 0 to 9,500 and y -9,500 to 0 (micrometres), the picture is 190 x 190
# pixels of 50 micrometres, upper left at (0, 0), so a pixel (px, py) lands at (50 px, -50 py)
img <- file.path(out, "histology.png")
g <- expand.grid(px = 0:189, py = 0:189)
rgb <- array(0, c(190, 190, 3))
rgb[,, 1] <- matrix(g$px / 189, 190, 190, byrow = FALSE)
rgb[,, 2] <- matrix(g$py / 189, 190, 190, byrow = FALSE)
rgb[,, 3] <- 0.6
grid <- (g$px %% 19 == 0) | (g$py %% 19 == 0)
rgb[,, 1][matrix(grid, 190, 190)] <- 0.1
rgb[,, 2][matrix(grid, 190, 190)] <- 0.1
rgb[,, 3][matrix(grid, 190, 190)] <- 0.1
png::writePNG(aperm(rgb, c(2, 1, 3)), img)

fields <- lapply(tk$fields, function(f) {
  lo <- f$min %||% 0
  list(
    values = lo + f$v / 255 * ((f$max %||% 1) - lo),
    label = f$label,
    desc = f$desc,
    min = f$min,
    max = f$max,
    by_type = do.call(
      rbind,
      lapply(f$by_type, as.data.frame, stringsAsFactors = FALSE)
    )
  )
})
# where the data came from, as lines of the QC tab: what the old object kept in its QC and run records
provenance <- list(
  list(label = "Platform / assay", value = tk$qc$assay),
  list(label = "Sample ID", value = tk$qc$sample_id),
  list(label = "Tile ID", value = tk$qc$tile_id),
  list(label = "Coordinate source", value = tk$meta$coord_source),
  list(label = "Coordinate unit", value = tk$meta$unit),
  list(label = "DBSCAN eps", value = tk$qc$eps),
  list(label = "minPts", value = tk$qc$min_sb),
  list(
    label = "Histology image",
    value = "made up for the tests; the demo has none"
  ),
  list(label = "Moran's I source", value = "Upstream (vendor)")
)
w$add_trekker(
  tk$barcodes,
  cbind(tk$x, tk$y),
  cbind(tk$ux, tk$uy),
  as.character(tk$clusters),
  type_of,
  fields = fields,
  conf = tk$conf,
  qc = tk$qc,
  meta = tk$meta,
  provenance = provenance,
  moran = do.call(rbind, lapply(tk$moran, as.data.frame)),
  evidence = lapply(tk$evidence, function(e) {
    list(barcode = e$bc, image = e$img)
  }),
  examples = lapply(tk$qc_examples, function(e) {
    list(class = e$class, n = e$n, image = e$img)
  }),
  image = list(
    file = img,
    label = "Made-up histology",
    affine = c(50, 0, 0, -50, 0, 0)
  ),
  preset = list(rotation_degrees = 0, flip_x = FALSE, flip_y = FALSE)
)
w$finalize()

# ---- the reference, from the object ----
gene <- "Dgkb"
stopifnot(gene %in% rownames(mat))
gv <- as.numeric(mat[gene, ])
f_ref <- lapply(names(tk$fields), function(k) {
  f <- tk$fields[[k]]
  lo <- f$min %||% 0
  v <- lo + f$v / 255 * ((f$max %||% 1) - lo)
  list(
    name = k,
    label = f$label,
    min = lo,
    max = f$max %||% 1,
    first = signif(v[1:5], 7)
  )
})
mine <- c(1L, 2L, 3L, 500L, 1000L)
ref <- list(
  note = "counted from demo_trekker.crb itself by make-trekker.R, not from the written file",
  n = n,
  barcodes_first = cells[mine],
  rows = mine - 1L,
  xy = lapply(mine, function(i) c(tk$x[[i]], tk$y[[i]])),
  umap = lapply(mine, function(i) c(tk$ux[[i]], tk$uy[[i]])),
  xy_bounds = list(range(tk$x), range(tk$y)),
  umap_bounds = list(range(tk$ux), range(tk$uy)),
  cell_types = sort(unique(type_of)),
  type_counts = as.list(table(type_of)),
  clusters = sort(unique(as.character(tk$clusters))),
  type_of_first = type_of[mine],
  cluster_of_first = as.character(tk$clusters[mine]),
  gene = gene,
  gene_range = range(gv),
  gene_first = gv[mine],
  fields = f_ref,
  conf_first = lapply(tk$conf, function(v) v[mine]),
  conf_top_all = tk$conf$prop_top,
  meta_numeric = c("nUMI", "nGene", "percent.mt", "Myelination"),
  myelination_range = range(md$Myelination),
  qc = tk$qc,
  moran = lapply(tk$moran, function(m) {
    list(rank = m$rank, gene = m$gene, I = m$I)
  }),
  evidence_rows = vapply(tk$evidence, function(e) as.integer(e$cell), 1L),
  evidence_n = length(tk$evidence),
  examples = lapply(tk$qc_examples, function(e) {
    list(class = as.character(e$class), n = e$n)
  }),
  provenance = lapply(provenance, function(p) {
    list(label = p$label, value = p$value)
  })
)
jsonlite::write_json(
  ref,
  file.path(out, "trekker-reference.json"),
  auto_unbox = TRUE,
  digits = NA,
  pretty = TRUE,
  null = "null"
)
unlink(img)
cat(path, "\n")
