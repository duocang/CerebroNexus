# Re-export the sample data sets to CNX and check each one: it has to pass the
# `full` validation and agree with its numeric reference
# (tests/reference/<name>.json).
#
# usage: Rscript tools/reexport_all.R <checkout> <data> <out> [name ...]
#
#   <checkout>  the working copy to load (pkgload::load_all)
#   <data>      the folder with the sample data (Projects/data/large-examples)
#   <out>       where <name>.cnx are written; the data sets are kept there,
#               they do not go into the repository
#   name ...    only these data sets (default: all that this script knows)
#
# Nothing is guessed: the three paths are always given. Existing <name>.cnx
# are replaced. One line per data set: seconds, validation, expectations.

args <- commandArgs(TRUE)
if (length(args) < 3L) {
  stop("usage: Rscript tools/reexport_all.R <checkout> <data> <out> [name ...]")
}
checkout <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
data_dir <- normalizePath(args[[2L]], winslash = "/", mustWork = TRUE)
out_dir <- normalizePath(args[[3L]], winslash = "/", mustWork = FALSE)
only <- args[-(1:3)]
dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)

suppressMessages(pkgload::load_all(checkout, quiet = TRUE))
suppressMessages(library(testthat))
Sys.setenv(CNX_SAMPLE_DATA = data_dir)
source(file.path(checkout, "tests/testthat/helper-reference.R"))
ref_read_file <- function(name) {
  jsonlite::fromJSON(
    file.path(checkout, "tests/reference", paste0(name, ".json")),
    simplifyVector = FALSE
  )
}

# name -> how it is exported. `rename` maps a reference column to the name the
# data set gives it (the exporters name the quality columns nUMI and nGene).
samples <- list(
  "visium-prostate" = list(
    fun = "convertSeuratToCerebro",
    file = "visium-prostate/builder/prostate_seurat.rds",
    rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene")
  ),
  "visium-breast" = list(
    fun = "convertSCEToCerebro",
    file = "visium-breast/builder/breast_spe.rds",
    args = list(groups = "cluster")
  ),
  "visium-mouse_brain" = list(
    fun = "convertSpatialDataToCerebro",
    file = "visium-mouse_brain/builder/mouse_brain_spatialdata.zip"
  ),
  "visium-dlpfc" = list(
    fun = "convertH5adToCerebro",
    file = "visium-dlpfc/builder/dlpfc_anndata.h5ad"
  ),
  "xenium-prime" = list(
    fun = "convertSeuratToCerebro",
    file = "xenium-prime/builder/xenium_prime_seurat.rds",
    pictures = list(fov = "xenium-prime/builder/morphology.png")
  ),
  "cosmx" = list(
    fun = "convertSeuratToCerebro",
    file = "cosmx/builder/cosmx_nsclc_seurat.rds"
  ),
  "ms" = list(
    fun = "convertH5adToCerebro",
    file = "ms/builder/MS_xenium_data_v5_with_images_tmap.h5ad",
    more_images = TRUE
  ),
  "eae" = list(
    fun = "convertH5adToCerebro",
    file = "eae/builder/EAE_rev_ingest_only_new_v4_with_images_tmap.h5ad",
    more_images = TRUE,
    ref_y_down = TRUE
  ),
  "allen" = list(
    fun = "convertH5adToCerebro",
    file = "allen/builder/allen_merfish.h5ad",
    args = list(spatial_split_by = "section")
  ),
  "tcell" = list(
    fun = "convertH5adToCerebro",
    file = "tcell/builder/tcell_zheng.h5ad"
  ),
  "1m" = list(
    fun = "convertH5adToCerebro",
    file = "1m/builder/mouse_brain_1m.h5ad"
  )
)
# `more_images`: the reference was taken from an old export that left out the
# pictures a h5ad file carries; the new one keeps them.
# `ref_y_down`: the reference of `eae` kept the picture pixels (y down), the
# others kept y up (the negated stored y).
# `ren` is not here: its immune tables come from tsv files this script does
# not read (docs/rebuild/open-questions.md, Q-010).

names_run <- if (length(only)) only else names(samples)
unknown <- setdiff(names_run, names(samples))
if (length(unknown)) {
  stop("no such data set: ", paste(unknown, collapse = ", "))
}

check <- function(path, name, rename, more_images, ref_y_down) {
  ref <- ref_read_file(name)
  test <- function() {
    ref_expect_cnx(path, ref, rename = rename)
    if (length(ref$tables$spatial)) {
      ref_expect_sections(
        cnx_open_dataset(path),
        ref$tables$spatial,
        more_images = more_images,
        ref_y_down = ref_y_down
      )
    }
  }
  reporter <- testthat::ListReporter$new()
  reporter$start_file(paste0("reexport-", name))
  testthat::with_reporter(
    reporter,
    testthat::test_that(paste("reference", name), test())
  )
  reporter$end_file()
  rows <- as.data.frame(reporter$get_results())
  fails <- character()
  for (r in reporter$get_results()) {
    for (x in r$results) {
      if (!inherits(x, "expectation_success")) {
        fails <- c(fails, conditionMessage(x))
      }
    }
  }
  list(n = sum(rows$nb), fails = fails)
}

status <- character()
for (name in names_run) {
  s <- samples[[name]]
  out <- file.path(out_dir, paste0(name, ".cnx"))
  unlink(out, recursive = TRUE)
  call_args <- c(
    list(file.path(data_dir, s$file), out, verbose = FALSE),
    s$args
  )
  if (!is.null(s$pictures)) {
    call_args$spatial_images <- lapply(s$pictures, function(p) {
      file.path(data_dir, p)
    })
  }
  t0 <- proc.time()[["elapsed"]]
  res <- tryCatch(
    {
      do.call(s$fun, call_args)
      NULL
    },
    error = function(e) conditionMessage(e)
  )
  secs <- proc.time()[["elapsed"]] - t0
  if (!is.null(res)) {
    cat(sprintf("%-20s %7.1f s  EXPORT FAILED: %s\n", name, secs, res))
    status[[name]] <- "failed"
    next
  }
  v <- validateCerebro(out, "full")
  res <- check(
    out,
    name,
    s$rename %||% character(),
    isTRUE(s$more_images),
    isTRUE(s$ref_y_down)
  )
  ok <- isTRUE(v$ok) && !length(res$fails)
  cat(sprintf(
    "%-20s %7.1f s  full=%s  expectations=%d  %s\n",
    name,
    secs,
    if (isTRUE(v$ok)) "ok" else "FAILED",
    res$n,
    if (ok) "OK" else "FAILED"
  ))
  for (m in utils::head(res$fails, 5L)) {
    cat("    ", m, "\n")
  }
  status[[name]] <- if (ok) "ok" else "failed"
}
cat(sprintf(
  "%d of %d data sets pass\n",
  sum(status == "ok"),
  length(status)
))
quit(status = if (all(status == "ok")) 0L else 1L)
