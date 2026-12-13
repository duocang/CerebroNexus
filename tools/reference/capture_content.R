#!/usr/bin/env Rscript
# FP-09: the numeric reference of the specialist-content acceptance data sets
# (tests/reference/content/<name>.json), read from the OLD implementation.
#
# usage: Rscript tools/reference/capture_content.R <baseline> <inputs> <old-crb> <out> [name ...]
#
#   <baseline>  the frozen checkout (cc06cf5e8): the old package, and the demo
#               .crb files in inst/extdata/examples/
#   <inputs>    what content_inputs.R made (<inputs>/<name>/...)
#   <old-crb>   a folder for the .crb files the old exporter writes from the
#               official objects (WSL local disk); reused when they are there
#   <out>       where <name>.json goes (tests/reference/content/)
#   name ...    only these data sets (default: all)
#
# Each file has two parts. The top level is the S-08 reference (cell count,
# metadata signatures, projections, 20 fixed genes, spatial sections) of the
# old export of the same object: the demo .crb itself where the data set was
# made from one, otherwise what the old `exportFromSeurat()` writes from the
# official object. `content` is the specialist content, counted from the old
# data set (immune repertoire, HLA typing and the motif networks the old
# `hla_*` functions build from it, Trekker, extra tables) and from the side
# files with the official readers (attached tables, marker tables, pictures).
# Nothing here reads a CNX file. Two runs give the same bytes.

args <- commandArgs(TRUE)
if (length(args) < 4L) {
  stop(
    "usage: Rscript tools/reference/capture_content.R <baseline> <inputs> <old-crb> <out> [name ...]"
  )
}
baseline <- normalizePath(args[[1L]], winslash = "/", mustWork = TRUE)
inputs <- normalizePath(args[[2L]], winslash = "/", mustWork = TRUE)
old_crb <- normalizePath(args[[3L]], winslash = "/", mustWork = FALSE)
out_dir <- normalizePath(args[[4L]], winslash = "/", mustWork = FALSE)
only <- args[-(1:4)]
dir.create(old_crb, recursive = TRUE, showWarnings = FALSE)
dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)

Sys.setenv(CNX_CAPTURE_NO_MAIN = "1")
suppressMessages({
  library(jsonlite)
  library(digest)
  pkgload::load_all(baseline, quiet = TRUE)
})
# the checksum functions of capture.R and of the test helpers are the ones the
# test compares with; this checkout's copies are read from next to this script
here <- normalizePath(
  dirname(sub(
    "^--file=",
    "",
    grep("^--file=", commandArgs(FALSE), value = TRUE)[[1L]]
  )),
  winslash = "/"
)
source(file.path(here, "capture.R"))
source(file.path(here, "..", "..", "tests", "testthat", "helper-reference.R"))

examples <- file.path(baseline, "inst", "extdata", "examples")

# ---- the old data set of each name -------------------------------------------

# exportFromSeurat() on the official object: the old implementation's export.
old_export <- function(
  name,
  rds,
  assay,
  groups,
  nUMI,
  nGene,
  organism,
  title,
  slot = "data"
) {
  dir <- file.path(old_crb, name)
  file <- file.path(dir, paste0(name, ".crb"))
  if (!file.exists(file)) {
    dir.create(dir, recursive = TRUE, showWarnings = FALSE)
    obj <- if (grepl("\\.qs2$", rds)) qs2::qs_read(rds) else readRDS(rds)
    exportFromSeurat(
      object = obj,
      assay = assay,
      slot = slot,
      file = file,
      experiment_name = title,
      organism = organism,
      groups = groups,
      nUMI = nUMI,
      nGene = nGene,
      codec = "rds",
      verbose = FALSE
    )
  }
  file
}

in_file <- function(name, file) file.path(inputs, name, file)

# ---- signatures of the content ----------------------------------------------

sig_cols <- function(df) {
  df <- as.data.frame(df, stringsAsFactors = FALSE)
  out <- lapply(df, function(x) {
    if (is.numeric(x) || is.logical(x)) ref_num_sig(x) else ref_text_sig(x)
  })
  list(nrow = nrow(df), columns = names(df), signatures = out)
}

cc_immune <- function(cb) {
  ir <- cb$getImmuneRepertoire()
  if (!length(ir)) {
    return(NULL)
  }
  cols <- c("CTgene", "CTnt", "CTaa", "CTstrict")
  per_sample <- lapply(ir, function(df) {
    # the rows are a set: both sides sort them the same way before the checksums
    df <- df[
      do.call(
        order,
        c(unname(as.list(df[c("barcode", cols)])), method = "radix")
      ),
    ]
    c(
      list(n = nrow(df), barcode = ref_text_sig(df$barcode)),
      lapply(df[cols], ref_text_sig)
    )
  })
  receptor <- function(rows) {
    all <- do.call(rbind, rows)
    uniq <- function(x) length(unique(x[!is.na(x)]))
    list(
      n = nrow(all),
      n_unique = list(
        gene = uniq(all$CTgene),
        nt = uniq(all$CTnt),
        aa = uniq(all$CTaa),
        strict = uniq(all$CTstrict)
      )
    )
  }
  list(
    samples = names(ir),
    n_rows = sum(vapply(ir, nrow, 1L)),
    per_sample = per_sample,
    receptors = list(
      TCR = if (length(cb$getTCR())) receptor(cb$getTCR()),
      BCR = if (length(cb$getBCR())) receptor(cb$getBCR())
    )
  )
}

# The motif network of one chain as the writer builds it for the first view:
# every sample that fits the size guards, the Hamming-1 graph of the CDR3s
# (hla_build_motif_graph_raw), with and without the V gene in the node key.
cc_hla_network <- function(cb, chain, by_v) {
  cells <- cb$getCellNames()
  ir <- hla_annotate_ir_metadata(cb$getImmuneRepertoire(), NULL)
  seg <- hla_parse_ir_segments(ir, chain)
  seg$cell_index <- match(as.character(seg$barcode), cells)
  seg <- seg[!is.na(seg$cell_index), , drop = FALSE]
  levels <- sort(unique(as.character(seg$sample)))
  initial <- hla_choose_initial_samples(seg, levels)
  seg_first <- seg[as.character(seg$sample) %in% initial, , drop = FALSE]
  g <- hla_build_motif_graph_raw(seg_first, by_v = by_v)
  if (!hla_motif_graph_ok(g)) {
    return(list(
      status = "none",
      n_cells = nrow(seg_first),
      n_segments = nrow(seg)
    ))
  }
  comp <- igraph::components(g)
  list(
    status = "ok",
    n_cells = nrow(seg_first),
    n_segments = nrow(seg),
    initial_samples = initial,
    n_nodes = igraph::vcount(g),
    n_edges = igraph::ecount(g),
    n_components = comp$no,
    n_motifs = sum(comp$csize >= 2L)
  )
}

cc_hla <- function(cb) {
  typing <- cb$getHLATyping()
  ir <- cb$getImmuneRepertoire()
  if (!nrow(typing) && !length(ir)) {
    return(NULL)
  }
  out <- list()
  if (nrow(typing)) {
    samples <- sort(unique(as.character(typing$sample)))
    out$typing <- list(
      n_rows = nrow(typing),
      source_type = sort(unique(as.character(typing$source_type))),
      columns = lapply(
        typing[c(
          "sample",
          "donor_id",
          "locus",
          "copy",
          "allele",
          "resolution"
        )],
        function(x) if (is.numeric(x)) ref_num_sig(x) else ref_text_sig(x)
      ),
      carriers = stats::setNames(
        lapply(sort(unique(typing$allele)), function(a) {
          hla_carriers_of(typing, a)
        }),
        sort(unique(typing$allele))
      ),
      carrier_summary = {
        s <- hla_allele_carrier_summary(typing, samples)
        lapply(s, function(x) {
          if (is.numeric(x)) as.numeric(x) else as.character(x)
        })
      }
    )
  }
  chains <- if (length(ir)) {
    intersect(hla_detect_chains(ir), HLA_TCR_CHAINS)
  } else {
    character()
  }
  if (length(chains)) {
    out$networks <- stats::setNames(
      lapply(chains, function(ch) {
        list(
          cdr3 = cc_hla_network(cb, ch, FALSE),
          v_gene_cdr3 = cc_hla_network(cb, ch, TRUE)
        )
      }),
      chains
    )
  }
  ti <- cb$getTechnicalInfo()
  declared <- ti[intersect(
    c("observation_unit", "receptor_key", "tcr_selection", "lineage_column"),
    names(ti)
  )]
  if (length(declared)) {
    out$declared_by_old_data_set <- lapply(declared, as.character)
  }
  out
}

cc_trekker <- function(tk) {
  if (!length(tk)) {
    return(NULL)
  }
  type <- tk$celltype[as.integer(tk$clusters) + 1L]
  list(
    n = length(tk$barcodes),
    barcodes = ref_text_sig(tk$barcodes),
    x = ref_num_sig(tk$x),
    y = ref_num_sig(tk$y),
    ux = ref_num_sig(tk$ux),
    uy = ref_num_sig(tk$uy),
    cluster = ref_text_sig(as.character(tk$clusters)),
    type = ref_text_sig(type),
    n_types = length(unique(type)),
    # the old slot keeps a field as bytes (0 to 255) with its range
    fields = lapply(tk$fields, function(f) {
      list(
        label = f$label,
        n = length(f$v),
        bytes = ref_num_sig(f$v),
        min = f$min %||% 0,
        max = f$max %||% 1,
        n_by_type = if (length(f$by_type)) length(f$by_type) else 0L
      )
    }),
    conf = lapply(tk$conf, ref_num_sig),
    moran = list(
      n = length(tk$moran),
      gene = ref_text_sig(vapply(
        tk$moran,
        function(r) as.character(r$gene),
        ""
      )),
      I = ref_num_sig(vapply(tk$moran, function(r) as.numeric(r$I), 1))
    ),
    evidence = list(
      n = length(tk$evidence),
      barcode = ref_text_sig(vapply(tk$evidence, function(e) e$bc, ""))
    ),
    examples = list(
      n = length(tk$qc_examples),
      class = vapply(tk$qc_examples, function(e) as.character(e$class), ""),
      count = vapply(tk$qc_examples, function(e) as.numeric(e$n), 1)
    ),
    qc = lapply(tk$qc, function(v) {
      if (is.numeric(v)) ref_num(v) else as.character(v)
    }),
    meta = lapply(tk$meta, function(v) {
      if (is.numeric(v)) ref_num(v) else as.character(v)
    })
  )
}

cc_extra <- function(cb) {
  em <- cb$getExtraMaterial()
  if (!length(em)) {
    return(NULL)
  }
  list(
    tables = lapply(em$tables, sig_cols),
    plots = names(em$plots)
  )
}

# a picture file: its size and checksum (the first level of the picture in the
# data set is this file, byte for byte, unless it is larger than 8192 pixels)
cc_picture <- function(path) {
  dims <- if (grepl("\\.png$", path, ignore.case = TRUE)) {
    d <- dim(png::readPNG(path, native = FALSE))
    c(d[[2L]], d[[1L]])
  } else {
    d <- dim(jpeg::readJPEG(path))
    c(d[[2L]], d[[1L]])
  }
  list(
    file = basename(path),
    width = dims[[1L]],
    height = dims[[2L]],
    md5 = unname(tools::md5sum(path))
  )
}

# the side files of complete-viewer, read with the official readers
cc_attachments_complete_viewer <- function() {
  d <- function(f) in_file("complete-viewer", f)
  sheet <- function(f, s) as.data.frame(readxl::read_excel(d(f), sheet = s))
  tables <- list(
    "supplementary_clinical" = utils::read.csv(d("supplementary_clinical.csv")),
    "supplementary_tables · Clinical" = sheet(
      "supplementary_tables.xlsx",
      "Clinical"
    ),
    "supplementary_tables · QC" = sheet("supplementary_tables.xlsx", "QC")
  )
  markers <- list(
    "T cell" = utils::read.csv(d("marker_t_cells.csv")),
    "B cell" = utils::read.delim(d("marker_b_cells.tsv")),
    "Epithelial" = sheet("marker_panels.xlsx", "Epithelial"),
    "Fibroblast" = sheet("marker_panels.xlsx", "Fibroblast"),
    "Macrophage" = sheet("marker_panels.xlsx", "Macrophage")
  )
  pics <- list(
    section_a_1_fov_1 = c(
      "H&E" = "section_a_1_he.png",
      "DAPI" = "section_a_1_dapi.png"
    ),
    section_a_2_fov_1 = c(
      "H&E" = "section_a_2_he.png",
      "DAPI" = "section_a_2_dapi.png"
    ),
    section_b_1_fov_1 = c(
      "H&E" = "section_b_1_he.png",
      "IF" = "section_b_1_if.jpg",
      "PAS" = "section_b_1_pas.png"
    )
  )
  list(
    tables = lapply(tables, sig_cols),
    markers = list(
      method = "imported",
      group = "cell_type",
      levels = lapply(markers, function(m) {
        list(
          n = nrow(m),
          gene = ref_text_sig(m$gene),
          score = ref_num_sig(m$score)
        )
      })
    ),
    pictures = lapply(pics, function(files) {
      lapply(files, function(f) cc_picture(d(f)))
    })
  )
}

# ---- the data sets ------------------------------------------------------------

cases <- list(
  "complete-viewer" = function() {
    crb <- old_export(
      "complete-viewer",
      in_file("complete-viewer", "complete_viewer_data.rds"),
      "RNA",
      c("cell_type", "patient_id"),
      "nCount_RNA",
      "nFeature_RNA",
      "hg",
      "Complete Viewer"
    )
    cb <- readCerebro(crb)
    list(
      crb = crb,
      source = "old exportFromSeurat() of complete_viewer_data.rds (the old data set carries the immune repertoire, HLA typing, Trekker, extra material and sections of the object); the side files read with readxl and read.csv",
      content = list(
        immune = cc_immune(cb),
        hla = cc_hla(cb),
        trekker = cc_trekker(cb$getTrekker()),
        extra = cc_extra(cb),
        attachments = cc_attachments_complete_viewer()
      ),
      rename = c(nCount_RNA = "nUMI", nFeature_RNA = "nGene")
    )
  },
  "pbmc-tcr-bcr" = function() {
    crb <- old_export(
      "pbmc-tcr-bcr",
      in_file("pbmc-tcr-bcr", "pbmc_tcr_bcr.rds"),
      "RNA",
      c("sample", "cell_type"),
      "nCount_RNA",
      "nFeature_RNA",
      "hg",
      "PBMC"
    )
    demo <- readCerebro(file.path(examples, "example.crb"))
    list(
      crb = crb,
      source = "core: old exportFromSeurat() of pbmc_tcr_bcr.rds; immune repertoire and the extra table: the old demo example.crb, which holds the same 1,000 cells (its 928 receptor rows equal the CTgene, CTnt, CTaa and CTstrict columns of the Seurat object)",
      content = list(
        immune = cc_immune(demo),
        extra = cc_extra(demo)
      ),
      rename = c(nCount_RNA = "nUMI", nFeature_RNA = "nGene")
    )
  },
  "hla-dextramer" = function() {
    crb <- file.path(examples, "demo_hla_tcr_dextramer.crb")
    cb <- readCerebro(crb)
    list(
      crb = crb,
      source = "the old demo demo_hla_tcr_dextramer.crb (real 10x CD8 T cells of four donors; built from 10x downloads by data-raw/bundled/hla_tcr_dextramer.R)",
      content = list(
        immune = cc_immune(cb),
        hla = cc_hla(cb)
      ),
      rename = character()
    )
  },
  "trekker-demo" = function() {
    crb <- file.path(examples, "demo_trekker.crb")
    cb <- readCerebro(crb)
    list(
      crb = crb,
      source = "the old demo demo_trekker.crb (real Trekker output, TrekkerU_C mouse brain, from the registration-gated vendor bundle by data-raw/bundled/trekker.R)",
      content = list(trekker = cc_trekker(cb$getTrekker())),
      rename = character()
    )
  },
  "trekker-4-tissues" = function() {
    crb <- old_export(
      "trekker-4-tissues",
      in_file("trekker-4-tissues", "trekker_4_tissues.qs2"),
      "RNA",
      c("cell_type", "tissue_id"),
      "nCount_RNA",
      "nFeature_RNA",
      "mm",
      "Trekker 4 tissues",
      "counts"
    )
    list(
      crb = crb,
      source = "old exportFromSeurat() of trekker_4_tissues.qs2; the four pictures are read with png/jpeg",
      content = list(
        pictures = list(
          slice1 = lapply(
            sprintf("tissue_%02d_he.jpg", 1:4),
            function(f) cc_picture(in_file("trekker-4-tissues", f))
          )
        )
      ),
      rename = c(nCount_RNA = "nUMI", nFeature_RNA = "nGene")
    )
  },
  "visium-breast-crop" = function() {
    crb <- old_export(
      "visium-breast-crop",
      in_file("visium-breast-crop", "visium_breast_cancer.rds"),
      "Spatial",
      c("seurat_clusters", "sample"),
      "nCount_Spatial",
      "nFeature_Spatial",
      "hg",
      "Visium breast crop"
    )
    list(
      crb = crb,
      source = "old exportFromSeurat() of visium_breast_cancer.rds; the picture is read with jpeg",
      content = list(
        pictures = list(
          visium_breast = list(
            cc_picture(in_file(
              "visium-breast-crop",
              "visium_breast_cancer_he.jpg"
            ))
          )
        )
      ),
      rename = c(nCount_Spatial = "nUMI", nFeature_Spatial = "nGene")
    )
  },
  "xenium-mouse-brain" = function() {
    crb <- old_export(
      "xenium-mouse-brain",
      in_file("xenium-mouse-brain", "xenium_mouse_brain.rds"),
      "Xenium",
      c("seurat_clusters", "orig.ident"),
      "nCount_Xenium",
      "nFeature_Xenium",
      "mm",
      "Xenium mouse brain"
    )
    list(
      crb = crb,
      source = "old exportFromSeurat() of xenium_mouse_brain.rds; the picture is read with png",
      content = list(
        pictures = list(
          fov = list(
            cc_picture(in_file(
              "xenium-mouse-brain",
              "xenium_mouse_brain_dapi.png"
            ))
          )
        )
      ),
      rename = c(nCount_Xenium = "nUMI", nFeature_Xenium = "nGene")
    )
  }
)

names_run <- if (length(only)) only else names(cases)
unknown <- setdiff(names_run, names(cases))
if (length(unknown)) {
  stop("no such data set: ", paste(unknown, collapse = ", "))
}
for (name in names_run) {
  t0 <- proc.time()[["elapsed"]]
  made <- cases[[name]]()
  ref <- capture_one(name, made$crb)
  ref$crb <- NULL
  ref$tables <- ref$tables[intersect(names(ref$tables), "spatial")]
  ref$source <- made$source
  ref$expect <- list(rename = as.list(made$rename))
  ref$content <- Filter(Negate(is.null), made$content)
  json <- toJSON(
    ref,
    auto_unbox = TRUE,
    digits = NA,
    pretty = TRUE,
    null = "null",
    na = "null"
  )
  file <- file.path(out_dir, paste0(name, ".json"))
  writeLines(json, file, useBytes = TRUE)
  cat(sprintf(
    "%-20s %5.1f s  %d bytes\n",
    name,
    proc.time()[["elapsed"]] - t0,
    file.size(file)
  ))
}
