## builder_source_utf8() runs in baseenv() whatever this parent is; the
## group loader taken below needs utils (tail()), as when the Builder loads it.
.builder_repo_source_runtime <- new.env(parent = globalenv())
.builder_repo_prerequisite <- testthat::test_path(
  "..",
  "..",
  "inst",
  "builder",
  "prerequisite.R"
)
if (!file.exists(.builder_repo_prerequisite)) {
  .builder_repo_prerequisite <- system.file(
    file.path("builder", "prerequisite.R"),
    package = "CerebroNexus"
  )
}
base::source(
  .builder_repo_prerequisite,
  local = .builder_repo_source_runtime,
  encoding = "UTF-8"
)
.builder_repo_source_utf8 <- .builder_repo_source_runtime$builder_source_utf8
.builder_repo_source_group <- .builder_repo_source_runtime$builder_source_group
rm(.builder_repo_source_runtime, .builder_repo_prerequisite)

## The group loaders (plan.R, state.R, ui/core_stage.R) need the
## builder_source_group() of prerequisite.R, which every Builder runtime
## sources first. A test that sources one of them alone gets that loader for
## the duration of the call only, so nothing else of prerequisite.R is
## defined in its environment.
builder_repo_source <- function(file, local = parent.frame()) {
  path <- testthat::test_path("..", "..", "inst", "builder", file)
  if (!file.exists(path)) {
    path <- system.file(file.path("builder", file), package = "CerebroNexus")
  }
  lend_group <- !exists(
    "builder_source_group",
    envir = local,
    mode = "function",
    inherits = TRUE
  )
  if (lend_group) {
    assign("builder_source_group", .builder_repo_source_group, envir = local)
    on.exit(
      if (
        identical(
          get0("builder_source_group", envir = local, inherits = FALSE),
          .builder_repo_source_group
        )
      ) {
        rm("builder_source_group", envir = local)
      },
      add = TRUE
    )
  }
  .builder_repo_source_utf8(path, envir = local, chdir = TRUE)
}

builder_minimal_entry <- function(id = "ds1", name = "PBMC") {
  list(
    id = id,
    profile = list(nUMI = "nCount_RNA", nGene = "nFeature_RNA"),
    levels = list(cluster = c("A", "B")),
    settings = list(
      name = name,
      organism = "hg",
      assay = "RNA",
      layer = "data",
      nUMI = "nCount_RNA",
      nGene = "nFeature_RNA",
      groups = "cluster",
      reductions = "umap",
      analyses = character(),
      tables = list(),
      images = list(),
      palette = "cerebro",
      color_overrides = list()
    )
  )
}
