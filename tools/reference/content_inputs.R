#!/usr/bin/env Rscript
# FP-09: the inputs of the specialist-content acceptance data sets.
#
# usage: Rscript tools/reference/content_inputs.R <baseline> <inputs> [name ...]
#
#   <baseline>  the frozen checkout (cc06cf5e8), read only. It holds the
#               builder fixtures (inst/builder/fixtures/), the demo .crb files
#               (inst/extdata/examples/) and the old package that reads them.
#   <inputs>    where the inputs of each data set go: <inputs>/<name>/. Existing
#               files are replaced.
#   name ...    only these data sets (default: all)
#
# What the Builder takes is always an official object (a Seurat .rds or .qs2
# file) and, for the content a source cannot carry, a file given on the side
# (`attachments`, spec 6.6.7). This script makes both:
#
#   * copies of the baseline's own fixtures (never edited), and
#   * what the old .crb files hold and no official file has. For those the
#     object is rebuilt with the official constructors (`CreateSeuratObject`,
#     `CreateDimReducObject`) from the values the old object returns, and the
#     content goes where the engine reads it: `attachments.immune` (an .rds
#     with one table per sample), `attachments.hla` (an .rds typing table),
#     `attachments.tables` (.csv), or `@misc$trekker`.
#
# The old package is loaded from <baseline> and nothing from this checkout, so
# run it in its own process. Which file comes from where is in
# docs/rebuild/datasets.md ("Specialist content: acceptance data").

args <- commandArgs(TRUE)
if (length(args) < 2L) {
  stop(
    "usage: Rscript tools/reference/content_inputs.R <baseline> <inputs> [name ...]"
  )
}
baseline <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
inputs <- normalizePath(args[[2L]], winslash = "/", mustWork = FALSE)
only <- args[-(1:2)]
stopifnot(file.exists(file.path(baseline, "DESCRIPTION")))
dir.create(inputs, recursive = TRUE, showWarnings = FALSE)

suppressMessages({
  pkgload::load_all(baseline, quiet = TRUE)
  library(Matrix)
})

fixtures <- file.path(baseline, "inst", "builder", "fixtures")
examples <- file.path(baseline, "inst", "extdata", "examples")

out_dir <- function(name) {
  d <- file.path(inputs, name)
  dir.create(d, recursive = TRUE, showWarnings = FALSE)
  d
}

copy_into <- function(from, dir, names = basename(from)) {
  stopifnot(all(file.exists(from)))
  ok <- file.copy(from, file.path(dir, names), overwrite = TRUE)
  stopifnot(all(ok))
  invisible(file.path(dir, names))
}

# ---- an old .crb as an official Seurat object ------------------------------

# The old data set keeps the normalised values of its (few) genes only; they go
# into the `data` layer, there is no `counts` layer to invent. The cells, the
# metadata and the UMAP are the old ones.
crb_to_seurat <- function(crb, assay = "RNA") {
  x <- readCerebro(crb)
  cells <- x$getCellNames()
  expr <- x$getExpressionMatrix()
  stopifnot(identical(colnames(expr), cells) || is.null(colnames(expr)))
  colnames(expr) <- cells
  expr <- methods::as(Matrix::Matrix(expr, sparse = TRUE), "CsparseMatrix")
  meta <- as.data.frame(x$getMetaData(), stringsAsFactors = FALSE)
  rownames(meta) <- meta$cell_barcode
  meta$cell_barcode <- NULL
  meta <- meta[cells, , drop = FALSE]
  obj <- SeuratObject::CreateSeuratObject(
    counts = SeuratObject::CreateAssay5Object(data = expr),
    assay = assay,
    meta.data = meta
  )
  for (name in x$availableProjections()) {
    p <- as.matrix(x$getProjection(name)[, 1:2])
    rownames(p) <- cells
    key <- paste0(toupper(gsub("[^A-Za-z]", "", name)), "_")
    colnames(p) <- paste0(key, 1:2)
    obj[[name]] <- SeuratObject::CreateDimReducObject(
      embeddings = p,
      key = key,
      assay = assay
    )
  }
  list(object = obj, crb = x)
}

# ---- the data sets -----------------------------------------------------------

# Synthetic, every kind of content in one official Seurat file: the old
# Builder's "Complete Viewer" example (data-raw/fixtures/builder_core.R). The
# immune repertoire, HLA typing, Trekker, extra tables and plot, trajectory
# and six FOVs are in `@misc` and the object's images; the side files are the
# ones the old catalog listed (marker tables, supplementary tables, section
# pictures).
make_complete_viewer <- function() {
  d <- out_dir("complete-viewer")
  src <- file.path(fixtures, "complete_viewer")
  copy_into(file.path(src, "complete_viewer_data.rds"), d)
  copy_into(
    file.path(
      src,
      c(
        "marker_t_cells.csv",
        "marker_b_cells.tsv",
        "marker_panels.xlsx",
        "supplementary_clinical.csv",
        "supplementary_tables.xlsx"
      )
    ),
    d
  )
  pics <- list.files(
    src,
    pattern = "^section_.*\\.(png|jpg)$",
    full.names = TRUE
  )
  copy_into(pics, d)
  invisible(d)
}

# Real 10x data (PBMC 10k 5' v2, TCR and BCR): the Builder's Seurat example.
# Its CTgene, CTnt, CTaa and CTstrict are metadata columns, which is what
# scRepertoire::combineExpression() leaves; the engine reads the repertoire
# from `@misc` or from a file given on the side, so the same rows go into
# `immune.rds`: one table per sample with `barcode` and the four columns, the
# shape addImmuneRepertoire() returns. The extra table is the old
# example.crb's.
make_pbmc_tcr_bcr <- function() {
  d <- out_dir("pbmc-tcr-bcr")
  rds <- copy_into(file.path(fixtures, "pbmc_tcr_bcr", "pbmc_tcr_bcr.rds"), d)
  so <- readRDS(rds)
  md <- so@meta.data
  cols <- c("CTgene", "CTnt", "CTaa", "CTstrict")
  stopifnot(all(cols %in% names(md)), "sample" %in% names(md))
  has <- !is.na(md$CTgene)
  rep <- lapply(
    split(rownames(md)[has], as.character(md$sample[has])),
    function(b) {
      df <- data.frame(
        barcode = b,
        md[b, cols, drop = FALSE],
        stringsAsFactors = FALSE
      )
      rownames(df) <- NULL
      df
    }
  )
  saveRDS(rep, file.path(d, "immune.rds"), version = 3)
  old <- readCerebro(file.path(examples, "example.crb"))
  tab <- old$getExtraMaterial()$tables$cluster_cell_counts
  utils::write.csv(
    tab,
    file.path(d, "cluster_cell_counts.csv"),
    row.names = FALSE
  )
  invisible(d)
}

# Real 10x data (CD8+ T cells of four healthy donors, dextramer panel), only in
# the old demo .crb (100 genes, 2,000 cells). The cells, the normalised values,
# the metadata and the UMAP come out as a Seurat object; the paired TCR of
# each cell and the donors' published HLA typing go in as the two files the
# Builder takes on the side.
make_hla_dextramer <- function() {
  d <- out_dir("hla-dextramer")
  made <- crb_to_seurat(file.path(examples, "demo_hla_tcr_dextramer.crb"))
  saveRDS(made$object, file.path(d, "hla_dextramer_seurat.rds"), version = 3)
  saveRDS(
    made$crb$getImmuneRepertoire(),
    file.path(d, "immune.rds"),
    version = 3
  )
  saveRDS(made$crb$getHLATyping(), file.path(d, "hla_typing.rds"), version = 3)
  invisible(d)
}

# Real Trekker output (mouse brain, TrekkerU_C), only in the old demo .crb. The
# vendor's Seurat object is not obtainable (registration), so the object is
# rebuilt as above and the old Trekker slot goes into `@misc$trekker`, where
# the engine reads it (BI-P10).
make_trekker_demo <- function() {
  d <- out_dir("trekker-demo")
  made <- crb_to_seurat(file.path(examples, "demo_trekker.crb"))
  obj <- made$object
  obj@misc$trekker <- made$crb$getTrekker()
  saveRDS(obj, file.path(d, "trekker_demo_seurat.rds"), version = 3)
  invisible(d)
}

# Synthetic four-tissue Trekker-style Seurat object (a SlideSeq section) and
# its four H&E pictures: the pictures a section can have several of.
make_trekker_4_tissues <- function() {
  d <- out_dir("trekker-4-tissues")
  src <- file.path(fixtures, "trekker_spatial")
  copy_into(
    file.path(
      src,
      c("trekker_4_tissues.qs2", sprintf("tissue_%02d_he.jpg", 1:4))
    ),
    d
  )
  invisible(d)
}

# Real 10x Visium crop (405 spots) with its H&E picture.
make_visium_breast_crop <- function() {
  d <- out_dir("visium-breast-crop")
  src <- file.path(fixtures, "spatial_alignment")
  copy_into(
    file.path(
      src,
      c("visium_breast_cancer.rds", "visium_breast_cancer_he.jpg")
    ),
    d
  )
  invisible(d)
}

# Real 10x Xenium subset (2,000 cells) with its DAPI picture.
make_xenium_mouse_brain <- function() {
  d <- out_dir("xenium-mouse-brain")
  src <- file.path(fixtures, "xenium_mouse_brain")
  copy_into(
    file.path(src, c("xenium_mouse_brain.rds", "xenium_mouse_brain_dapi.png")),
    d
  )
  invisible(d)
}

# The immune repertoire of the `tcell` data set (187 samples, 168,900 rows):
# the only place it exists is the sidecar next to the old .crb, a qs2 file with
# the same named list of tables `attachments.immune` takes. The builder source
# (`tcr.rds`) cannot make it: none of its cell names is a cell of the h5ad
# (open-questions Q-010). This is only the side file; the tcell h5ad build
# (about 26 minutes) is not part of it.
make_tcell_immune <- function() {
  d <- out_dir("tcell-immune")
  large <- dirname(inputs)
  side <- file.path(
    large,
    "tcell",
    "viewer",
    "h5",
    "cerebro_tcell_zheng.immune.qs2"
  )
  stopifnot(file.exists(side))
  ir <- qs2::qs_read(side)
  stopifnot(is.list(ir), length(ir) > 0L, !is.null(names(ir)))
  saveRDS(ir, file.path(d, "immune.rds"), version = 3)
  invisible(d)
}

makers <- list(
  "complete-viewer" = make_complete_viewer,
  "pbmc-tcr-bcr" = make_pbmc_tcr_bcr,
  "hla-dextramer" = make_hla_dextramer,
  "trekker-demo" = make_trekker_demo,
  "trekker-4-tissues" = make_trekker_4_tissues,
  "visium-breast-crop" = make_visium_breast_crop,
  "xenium-mouse-brain" = make_xenium_mouse_brain
)
# made only when named: it needs the large tcell data on this machine
optional <- list("tcell-immune" = make_tcell_immune)
makers <- c(makers, optional)
names_run <- if (length(only)) only else setdiff(names(makers), names(optional))
unknown <- setdiff(names_run, names(makers))
if (length(unknown)) {
  stop("no such data set: ", paste(unknown, collapse = ", "))
}
for (name in names_run) {
  t0 <- proc.time()[["elapsed"]]
  d <- makers[[name]]()
  cat(sprintf(
    "%-20s %5.1f s  %d files, %.2f MB  %s\n",
    name,
    proc.time()[["elapsed"]] - t0,
    length(list.files(d)),
    sum(file.size(list.files(d, full.names = TRUE))) / 1e6,
    d
  ))
}
