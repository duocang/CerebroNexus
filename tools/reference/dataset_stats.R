# S-07: facts about each sample dataset, read from the source objects only.
suppressMessages({
  library(rhdf5)
})
`%||%` <- function(a, b) if (is.null(a)) b else a
args <- commandArgs(trailingOnly = TRUE)
# usage: Rscript tools/reference/dataset_stats.R <large-examples dir> <examples dir> <out.tsv>
root <- args[1]
ex <- args[2]
out_file <- args[3]

h5ad_info <- function(f) {
  ls <- h5ls(f, recursive = 2)
  keys <- function(grp) ls$name[ls$group == grp]
  sh <- tryCatch(h5readAttributes(f, "X")$shape, error = function(e) NULL)
  enc <- tryCatch(
    h5readAttributes(f, "X")[["encoding-type"]],
    error = function(e) NA
  )
  dat <- ls[ls$group == "/X" & ls$name == "data", ]
  nnz <- if (nrow(dat)) as.numeric(sub(" .*", "", dat$dim)) else NA
  if (is.null(sh)) {
    xx <- ls[ls$group == "/" & ls$name == "X", ]
    sh <- as.numeric(strsplit(sub(" x ", ",", xx$dim), ",")[[1]])
  }
  list(
    cells = sh[1],
    genes = sh[2],
    nnz = nnz,
    enc = enc,
    obs_cols = length(keys("/obs")),
    obsm = paste(keys("/obsm"), collapse = ","),
    layers = paste(keys("/layers"), collapse = ","),
    uns = paste(head(keys("/uns"), 12), collapse = ",")
  )
}

rds_info <- function(f) {
  suppressMessages(library(SeuratObject))
  o <- readRDS(f)
  cls <- class(o)[1]
  if (inherits(o, "Seurat")) {
    a <- SeuratObject::DefaultAssay(o)
    m <- tryCatch(
      SeuratObject::LayerData(o, layer = "counts"),
      error = function(e) NULL
    )
    if (is.null(m)) {
      m <- tryCatch(
        SeuratObject::GetAssayData(o, layer = "counts"),
        error = function(e) NULL
      )
    }
    list(
      cells = ncol(o),
      genes = nrow(o),
      nnz = if (!is.null(m)) Matrix::nnzero(m) else NA,
      cls = cls,
      reductions = paste(SeuratObject::Reductions(o), collapse = ","),
      images = paste(SeuratObject::Images(o), collapse = ","),
      assays = paste(SeuratObject::Assays(o), collapse = ","),
      meta_cols = ncol(o[[]])
    )
  } else {
    suppressMessages(library(SummarizedExperiment))
    m <- assay(o, "counts")
    list(
      cells = ncol(o),
      genes = nrow(o),
      nnz = if (inherits(m, "dgCMatrix")) Matrix::nnzero(m) else NA,
      cls = cls,
      reductions = paste(
        SingleCellExperiment::reducedDimNames(o),
        collapse = ","
      ),
      images = if (inherits(o, "SpatialExperiment")) {
        paste(SpatialExperiment::imgData(o)$image_id, collapse = ",")
      } else {
        ""
      },
      assays = paste(assayNames(o), collapse = ","),
      meta_cols = ncol(colData(o))
    )
  }
}

out <- list()
run <- function(name, path, kind) {
  t0 <- Sys.time()
  r <- tryCatch(
    if (kind == "h5ad") h5ad_info(path) else rds_info(path),
    error = function(e) {
      list(
        error = paste(conditionMessage(e), "in", deparse(conditionCall(e))[1])
      )
    }
  )
  r$name <- name
  r$path <- path
  r$secs <- round(as.numeric(difftime(Sys.time(), t0, units = "secs")), 1)
  out[[name]] <<- r
  str(r, give.attr = FALSE)
}
run("pbmc_seurat", file.path(ex, "pbmc_seurat.rds"), "rds")
run("pbmc_SCE", file.path(ex, "pbmc_SCE.rds"), "rds")
run("1m", file.path(root, "1m/builder/mouse_brain_1m.h5ad"), "h5ad")
run("allen", file.path(root, "allen/builder/allen_merfish.h5ad"), "h5ad")
run(
  "eae",
  file.path(
    root,
    "eae/builder/EAE_rev_ingest_only_new_v4_with_images_tmap.h5ad"
  ),
  "h5ad"
)
run(
  "ms",
  file.path(root, "ms/builder/MS_xenium_data_v5_with_images_tmap.h5ad"),
  "h5ad"
)
run("ren", file.path(root, "ren/builder/COVID19_ALL.h5ad"), "h5ad")
run("tcell", file.path(root, "tcell/builder/tcell_zheng.h5ad"), "h5ad")
run(
  "visium-dlpfc",
  file.path(root, "visium-dlpfc/builder/dlpfc_anndata.h5ad"),
  "h5ad"
)
run("cosmx", file.path(root, "cosmx/builder/cosmx_nsclc_seurat.rds"), "rds")
run(
  "xenium-prime",
  file.path(root, "xenium-prime/builder/xenium_prime_seurat.rds"),
  "rds"
)
run(
  "visium-breast",
  file.path(root, "visium-breast/builder/breast_spe.rds"),
  "rds"
)
run(
  "visium-prostate",
  file.path(root, "visium-prostate/builder/prostate_seurat.rds"),
  "rds"
)
tab <- do.call(
  rbind,
  lapply(out, function(r) {
    data.frame(
      name = r$name,
      cells = r$cells %||% NA,
      genes = r$genes %||% NA,
      nnz = r$nnz %||% NA,
      extra = r$error %||%
        paste(
          c(
            r$enc,
            r$cls,
            if (!is.null(r$obsm)) paste0("obsm=", r$obsm),
            if (!is.null(r$reductions)) paste0("red=", r$reductions),
            if (!is.null(r$images) && nzchar(r$images)) {
              paste0("images=", r$images)
            }
          ),
          collapse = " "
        ),
      path = sub(paste0("^", root, "/"), "", r$path),
      stringsAsFactors = FALSE
    )
  })
)
write.table(tab, out_file, sep = "\t", quote = FALSE, row.names = FALSE)
