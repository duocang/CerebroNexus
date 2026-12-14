# FP-09: how each specialist-content data set is built (read by
# content_export.R and by tests/testthat/test-content-data.R). Nothing runs
# when this file is sourced; `content_specs()` and `content_build()` are the
# entry points, and the engine (pkgload::load_all of the checkout) has to be
# loaded already.
#
# For every data set: the source file under <inputs>/<name>/ (an official
# object), its format, the display name, and the recipe edits: what the
# Builder is given on the side (attachments, marker tables, pictures). The
# files are the ones tools/reference/content_inputs.R puts there.

content_specs <- function(inputs) {
  inputs <- normalizePath(inputs, winslash = "/", mustWork = TRUE)
  fr <- function(name, file) {
    path <- file.path(inputs, name, file)
    if (!file.exists(path)) {
      stop("missing input: ", path, call. = FALSE)
    }
    list(
      path = normalizePath(path, winslash = "/"),
      identity = eng_identity(path)
    )
  }
  pic <- function(n, section, label, file, ...) {
    list(section = section, label = label, file = fr(n, file), ...)
  }
  list(
    "complete-viewer" = list(
      file = "complete_viewer_data.rds",
      format = "seurat_rds",
      title = "Complete Viewer demo (synthetic)",
      edits = function(n) {
        list(
          "attachments.tables" = list(
            list(file = fr(n, "supplementary_clinical.csv")),
            list(file = fr(n, "supplementary_tables.xlsx"), sheet = "Clinical"),
            list(file = fr(n, "supplementary_tables.xlsx"), sheet = "QC")
          ),
          "analyses.markers" = list(
            mode = "import",
            method = "imported",
            group = "cell_type",
            sources = list(
              list(
                file = fr(n, "marker_t_cells.csv"),
                sheet = NULL,
                mapping = "single",
                level = "T cell"
              ),
              list(
                file = fr(n, "marker_b_cells.tsv"),
                sheet = NULL,
                mapping = "single",
                level = "B cell"
              ),
              list(
                file = fr(n, "marker_panels.xlsx"),
                sheet = "Epithelial",
                mapping = "single",
                level = "Epithelial"
              ),
              list(
                file = fr(n, "marker_panels.xlsx"),
                sheet = "Fibroblast",
                mapping = "single",
                level = "Fibroblast"
              ),
              list(
                file = fr(n, "marker_panels.xlsx"),
                sheet = "Macrophage",
                mapping = "single",
                level = "Macrophage"
              )
            )
          ),
          "spatial.images" = list(
            pic(n, "section_a_1_fov_1", "H&E", "section_a_1_he.png"),
            pic(n, "section_a_1_fov_1", "DAPI", "section_a_1_dapi.png"),
            pic(n, "section_a_2_fov_1", "H&E", "section_a_2_he.png"),
            pic(n, "section_a_2_fov_1", "DAPI", "section_a_2_dapi.png"),
            pic(n, "section_b_1_fov_1", "H&E", "section_b_1_he.png"),
            pic(n, "section_b_1_fov_1", "IF", "section_b_1_if.jpg"),
            pic(n, "section_b_1_fov_1", "PAS", "section_b_1_pas.png")
          )
        )
      }
    ),
    "pbmc-tcr-bcr" = list(
      file = "pbmc_tcr_bcr.rds",
      format = "seurat_rds",
      title = "PBMC 10k 5' with TCR and BCR (10x)",
      edits = function(n) {
        list(
          "attachments.immune" = list(list(file = fr(n, "immune.rds"))),
          "attachments.tables" = list(list(
            file = fr(n, "cluster_cell_counts.csv"),
            name = "cluster_cell_counts"
          ))
        )
      }
    ),
    "hla-dextramer" = list(
      file = "hla_dextramer_seurat.rds",
      format = "seurat_rds",
      title = "CD8 T cells, dextramer panel, four donors (10x)",
      edits = function(n) {
        list(
          "attachments.immune" = list(list(file = fr(n, "immune.rds"))),
          "attachments.hla" = list(list(file = fr(n, "hla_typing.rds"))),
          # the grouping columns the old demo declared, in its order (its
          # cell_type has one value, which the engine does not take as a group)
          "meta.groups" = list(
            "sample",
            "dextramer_antigen",
            "dextramer_allele",
            "restriction_in_genotype"
          ),
          # what the old demo declared (technical_info of demo_hla_tcr_dextramer)
          "content.hla" = list(
            receptor_key = "v_gene+cdr3",
            tcr_selection = "antigen-selected",
            tcr_selection_detail = paste0(
              "Cells were sorted for binding to a pooled dCODE dextramer panel, ",
              "so this repertoire is antigen-SELECTED -- which is exactly why ",
              "its motif network is legible where an unselected repertoire's is ",
              "not. It is therefore not an unbiased sample of the donors' ",
              "repertoires: which receptors are present was decided by the ",
              "panel. The donor HLA genotypes are the published ones (table S1 ",
              "of the source paper), measured independently of these cells, so ",
              "they are not circular with the selection -- but that is a ",
              "narrower claim than it sounds. Independent genotypes remove ",
              "circularity; they do not remove ASCERTAINMENT: the repertoire ",
              "being compared was itself captured by the panel, the panel's ",
              "reagents are restricted by particular alleles, and there are ",
              "four donors, so donor and panel remain confounded with genotype. ",
              "Read a carrier contrast here as suggestive, not as a test. ",
              "IMPORTANT: the per-cell dextramer_* columns are 10x's RAW BINDER ",
              "CALLS for a reagent, not validated peptide specificity. ",
              "Dextramer staining is strongly cross-reactive here -- for most ",
              "cells the bound reagent's HLA restriction is not even among the ",
              "alleles that donor carries (see the restriction_in_genotype ",
              "column, and colour the projection by it). Treat them as a ",
              "reagent label, not as biology, and do not read the HLA ",
              "associations as being driven by them."
            ),
            observation_unit = "cell",
            lineage_column = "cell_type"
          )
        )
      }
    ),
    "trekker-demo" = list(
      file = "trekker_demo_seurat.rds",
      format = "seurat_rds",
      title = "Mouse brain, Trekker (TrekkerU_C)",
      edits = function(n) list()
    ),
    "trekker-4-tissues" = list(
      file = "trekker_4_tissues.qs2",
      format = "seurat_qs2",
      title = "Four-tissue Trekker-style demo (synthetic)",
      edits = function(n) {
        list(
          "spatial.images" = lapply(1:4, function(i) {
            pic(
              n,
              "slice1",
              sprintf("Tissue %d H&E", i),
              sprintf("tissue_%02d_he.jpg", i)
            )
          })
        )
      }
    ),
    # The next two put the picture where the old catalog's preset did (the
    # picture spans its own pixel extent, y flipped). The engine records the
    # `align` and does not apply it yet (spec 6.6.8, `left_out`).
    "visium-breast-crop" = list(
      file = "visium_breast_cancer.rds",
      format = "seurat_rds",
      title = "Visium breast cancer crop (10x)",
      edits = function(n) {
        list(
          "spatial.images" = list(pic(
            n,
            "visium_breast",
            "H&E",
            "visium_breast_cancer_he.jpg",
            range = list(mode = "pixels"),
            align = list(flip_y = TRUE)
          ))
        )
      }
    ),
    "xenium-mouse-brain" = list(
      file = "xenium_mouse_brain.rds",
      format = "seurat_rds",
      title = "Xenium mouse brain, CTX and HP (10x)",
      edits = function(n) {
        list(
          "spatial.images" = list(pic(
            n,
            "fov",
            "DAPI",
            "xenium_mouse_brain_dapi.png",
            range = list(mode = "units", per_pixel = 5448.5 / 1400),
            align = list(flip_y = TRUE)
          ))
        )
      }
    )
  )
}

# Builds one data set of `content_specs()` into <out_dir>/<name>.cnx and returns
# what buildCerebro() returns. `cache`: NULL, or a folder (the steps' results are
# kept there; its assemble.json says what was left out).
content_build <- function(name, specs, inputs, out_dir, cache = NULL) {
  s <- specs[[name]]
  if (is.null(s)) {
    stop("no such data set: ", name, call. = FALSE)
  }
  src <- file.path(inputs, name, s$file)
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = normalizePath(src, winslash = "/"),
      format = s$format,
      identity = eng_identity(src)
    ),
    name = s$title,
    output = list(dir = out_dir, name = name, kind = "datasets")
  )
  edits <- s$edits(name)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  buildCerebro(recipe, cache = cache, progress = FALSE)
}
