# What the engine fills in when the recipe does not say (spec 6.5, 6.11): the
# name, the assay and layer, the organism, the quality columns, the grouping
# columns, the projections and the palette. The functions here read the
# staging manifest (what `ingest` wrote) and the names of the features; they
# open no array and no source file. The rules are those of the capability
# list `features/builder-input.md` (BI-D01 to BI-J02).

# -- name ----------------------------------------------------------------------

# The default name of a data set: the file name without its extension, or the
# example's id. A name already taken (ignoring case and the spaces at either
# end) gets " (2)", " (3)"...
eng_default_name <- function(source, taken = character()) {
  base <- if (identical(source$kind, "example")) {
    source$id
  } else if (identical(source$kind, "object")) {
    "Dataset"
  } else {
    tools::file_path_sans_ext(basename(trimws(source$path)))
  }
  if (!(is.character(base) && length(base) == 1L && nzchar(base))) {
    base <- "Dataset"
  }
  key <- function(x) tolower(trimws(x))
  name <- base
  n <- 2L
  while (key(name) %in% key(taken)) {
    name <- sprintf("%s (%d)", base, n)
    n <- n + 1L
  }
  name
}

# -- organism ------------------------------------------------------------------

# `hg` or `mm` from the feature names, else `other` (BI-E03). Ensembl
# identifiers are read by their prefix; symbols by their case: all capitals is
# human, a capital then lower case is mouse.
eng_guess_organism <- function(features) {
  features <- features[!is.na(features) & nzchar(features)]
  if (!length(features)) {
    return("other")
  }
  ensembl <- grepl("^ENS[A-Z]*G[0-9]{6,}", features)
  if (mean(ensembl) > 0.5) {
    ids <- features[ensembl]
    if (mean(grepl("^ENSG[0-9]", ids)) > 0.8) {
      return("hg")
    }
    if (mean(grepl("^ENSMUSG[0-9]", ids)) > 0.8) {
      return("mm")
    }
    return("other")
  }
  symbols <- features[grepl("^[A-Za-z]", features) & !ensembl]
  if (!length(symbols)) {
    return("other")
  }
  if (length(symbols) > 200L) {
    symbols <- symbols[round(seq(1, length(symbols), length.out = 200L))]
  }
  if (mean(symbols == toupper(symbols)) > 0.8) {
    return("hg")
  }
  if (mean(grepl("^[A-Z][a-z]", symbols)) > 0.6) {
    return("mm")
  }
  "other"
}

# `id` when most of the feature names are Ensembl gene identifiers (the same
# test as the species', more than half), else `name`: how the genes of the
# matrix are written, which decides which table of mitochondrial and
# ribosomal genes fits (`expression.nomenclature`). The page shows it as a
# hint; the recipe holds what the user chose.
eng_guess_nomenclature <- function(features) {
  features <- features[!is.na(features) & nzchar(features)]
  if (length(features) && mean(grepl("^ENS[A-Z]*G[0-9]{6,}", features)) > 0.5) {
    "id"
  } else {
    "name"
  }
}

# -- expression ----------------------------------------------------------------

# The assay and layer the `expression` step reads when the recipe names none:
# the same choice as the step's (`eng_expression_choice()`), made from the
# probe's layers.
eng_default_expression <- function(layers) {
  assay <- layers$default_assay
  if (is.null(assay) || is.null(layers$assays[[assay]])) {
    assay <- names(layers$assays)[[1L]]
  }
  entry <- layers$assays[[assay]]
  have <- unlist(entry$logical %||% entry$layers)
  list(
    assay = assay,
    layer = if (length(have)) eng_default_layer(entry) else NULL
  )
}

# -- metadata columns ----------------------------------------------------------

ENG_QC_NAME <- paste0(
  "^(nCount|nFeature|nUMI|nGene)_?|",
  "^total[._]?(count|UMI|gene)s?$|^n[._]?(count|gene|feature)s?$|",
  "^n[._]?genes[._]by[._]counts$|^(n[._])?UMIs?([._]counts?)?$|",
  "^percent[._]|[._]score$|^S\\.Score$|^G2M\\.Score$"
)

ENG_UMI_NAME <- paste0(
  "^(nCount|nUMI)|^total[._]?(count|UMI)s?$|^n[._]?counts?$|",
  "^(n[._])?UMIs?([._]counts?)?$"
)
ENG_GENE_NAME <- paste0(
  "^(nFeature|nGene)|^total[._]?genes?$|",
  "^n[._]?genes?([._]by[._]counts)?$|^n[._]?features?$"
)

# Columns the author most likely means as the groups, in the order they are
# tried, and the names of a grid index (coordinates that look like groups).
ENG_GROUP_NAMES <- c(
  "seurat_clusters",
  "cell_type",
  "celltype",
  "cell_class",
  "annotation",
  "clusters",
  "cluster",
  "leiden",
  "louvain",
  "sample",
  "orig.ident"
)
ENG_GRID_NAME <- "^(array_?(row|col)|(image)?(row|col)|in_tissue|x|y|z)$"
ENG_CELL_CYCLE_NAME <- "(^|[._ -])(cell[._ -]?cycle|phase)([._ -]|$)"

# The levels of a categorical column that have cells, without the level of
# missing values. A column of more than 256 levels keeps its names in a file;
# the manifest then gives only the counts, so the names are not known here
# (`NULL`); `eng_meta_n_used()` still tells how many there are.
eng_meta_used <- function(column) {
  counts <- as.numeric(unlist(column$counts))
  keep <- counts > 0
  if (!is.null(column$na_level)) {
    keep[[column$na_level + 1L]] <- FALSE
  }
  keep
}

eng_meta_levels_used <- function(column) {
  if (is.null(column$levels)) {
    return(NULL)
  }
  as.character(unlist(column$levels))[eng_meta_used(column)]
}

eng_meta_n_used <- function(column) sum(eng_meta_used(column))

# The levels of a categorical column that an author can put in order: all of
# them but the level of missing values, which stays last (`recipe
# meta.level_order`). `NULL` when the names are not in the manifest (more than
# 256 levels).
eng_meta_orderable <- function(column) {
  if (is.null(column$levels)) {
    return(NULL)
  }
  lv <- as.character(unlist(column$levels))
  if (!is.null(column$na_level)) {
    lv <- lv[-(column$na_level + 1L)]
  }
  lv
}

# The grouping columns a data set can have: `candidates` (in the manifest's
# order) and, for each other column, why not (`blocked`). A column cannot be a
# group when it is a number, a quality value, has fewer than two values, has a
# value for nearly every cell, or has more than 100 values.
eng_group_candidates <- function(manifest) {
  columns <- manifest$meta
  names <- vapply(columns, function(m) m$name, "")
  categorical <- vapply(
    columns,
    function(m) identical(m$kind, "categorical"),
    NA
  )
  quality <- grepl(ENG_QC_NAME, names, ignore.case = TRUE)
  used <- vapply(
    columns,
    function(m) {
      if (identical(m$kind, "categorical")) eng_meta_n_used(m) else 0L
    },
    1L
  )
  why <- rep(NA_character_, length(columns))
  why[used > 100L] <- sprintf("%d values, too many", used[used > 100L])
  why[used >= manifest$n_cells] <- "almost one value for each cell"
  why[used < 2L] <- "only one value"
  why[quality] <- "a quality value, kept as metadata"
  why[!categorical] <- "a number, kept as metadata"
  ok <- is.na(why)
  list(
    candidates = names[ok],
    blocked = stats::setNames(why[!ok], names[!ok])
  )
}

# The candidates the author most likely wants: those with a usual name, in
# the order of the names; else the first that is not a grid index.
eng_default_groups <- function(candidates) {
  if (!length(candidates)) {
    return(character())
  }
  hit <- unlist(lapply(ENG_GROUP_NAMES, function(n) {
    candidates[tolower(candidates) == tolower(n)]
  }))
  hit <- unique(hit)
  if (length(hit)) {
    return(hit)
  }
  plain <- candidates[!grepl(ENG_GRID_NAME, candidates, ignore.case = TRUE)]
  if (length(plain)) plain[[1L]] else candidates[[1L]]
}

# The metadata columns that say which sample and which ROI a cell belongs to
# (spec 6.5.2): the first column with a category, not left out, whose name is
# one of the usual ones (any case, in this order). The Viewer reads the
# declaration, so the guess is made here, once. Only a data set with sections
# has them.
ENG_SAMPLE_COLUMN_NAMES <- c("sample", "sample_id", "orig.ident")
ENG_ROI_COLUMN_NAMES <- c("sample_roi", "roi", "roi_id", "region_of_interest")

eng_default_spatial_columns <- function(manifest) {
  if (!length(manifest$spatial$sections)) {
    return(NULL)
  }
  columns <- Filter(
    function(m) identical(m$kind, "categorical"),
    manifest$meta
  )
  names <- vapply(columns, function(m) m$name, "")
  first <- function(wanted) {
    for (w in wanted) {
      hit <- names[tolower(names) == w]
      if (length(hit)) {
        return(hit[[1L]])
      }
    }
    NULL
  }
  out <- list()
  out$sample_column <- first(ENG_SAMPLE_COLUMN_NAMES)
  out$roi_column <- first(ENG_ROI_COLUMN_NAMES)
  if (length(out)) out else NULL
}

# Columns that can be read as numbers: a number column, or text whose every
# value is a number. Only the columns with a quality name are looked at.
eng_numeric_columns <- function(manifest) {
  names <- vapply(manifest$meta, function(m) m$name, "")
  named <- grepl(ENG_UMI_NAME, names, ignore.case = TRUE) |
    grepl(ENG_GENE_NAME, names, ignore.case = TRUE)
  keep <- vapply(
    manifest$meta[named],
    function(m) {
      if (identical(m$kind, "numeric")) {
        return(TRUE)
      }
      used <- eng_meta_levels_used(m)
      length(used) > 0L &&
        !anyNA(suppressWarnings(as.numeric(used))) &&
        identical(
          format(as.numeric(used), scientific = FALSE, trim = TRUE),
          used
        )
    },
    NA
  )
  names[named][keep]
}

# The column that carries the count of molecules or of genes per cell (BI-E04):
# a column whose name matches `pattern`, the usual names first (`first`, with
# `<assay>` put in), then the others in the manifest's order.
eng_default_qc_column <- function(columns, pattern, first, assay) {
  hits <- columns[grepl(pattern, columns, ignore.case = TRUE)]
  if (!length(hits)) {
    return(NULL)
  }
  first <- sub("<assay>", assay, first, fixed = TRUE)
  ranked <- unique(c(
    hits[match(tolower(first), tolower(hits), nomatch = 0L)],
    hits
  ))
  ranked[[1L]]
}

# The projections kept, and the one shown first (BI-J01, BI-J02). A projection
# with `pca` in its name is left out unless nothing else would be left.
eng_default_projections <- function(names) {
  if (!length(names)) {
    return(NULL)
  }
  pca <- grepl("pca", names, ignore.case = TRUE)
  keep <- if (all(pca)) names else names[!pca]
  order <- c(
    keep[grepl("umap", keep, ignore.case = TRUE)],
    keep[grepl("t[-_]?sne", keep, ignore.case = TRUE)],
    keep
  )
  out <- list(default = order[[1L]])
  if (any(pca) && !all(names %in% keep)) {
    out$exclude <- as.list(names[!(names %in% keep)])
  }
  out
}

# -- all of it -----------------------------------------------------------------

#' The default settings of one data set.
#'
#' @param manifest The manifest of the assembled `ingest` fragment (or its
#'   `fragment.json`): the metadata columns, the projections and the number of
#'   cells.
#' @param layers The `layers` of the probe: the assays and their layers.
#' @param features The names of the features (for the organism).
#' @param source The recipe's `source` (for the name).
#' @param taken Names the data set must not repeat.
#' @param exclude_meta,exclude_projections What the recipe leaves out: these
#'   are not chosen as defaults.
#' @return A list shaped like a data set of the recipe, with the fields the
#'   engine infers: `name`, `expression`, `organism` (only when it was
#'   recognised), `meta` (`groups`, `main_group`, `palette`, `roles`) and
#'   `projections`; plus `blocked`, the columns that cannot be groups and why.
#' @noRd
eng_default_dataset <- function(
  manifest,
  layers = NULL,
  features = NULL,
  source = NULL,
  taken = character(),
  exclude_meta = character(),
  exclude_projections = character()
) {
  # What the user leaves out is not there to be chosen.
  if (length(exclude_meta)) {
    columns <- vapply(manifest$meta, function(m) m$name, "")
    manifest$meta <- manifest$meta[!columns %in% exclude_meta]
  }
  manifest$projections <- Filter(
    function(p) !p$name %in% exclude_projections,
    manifest$projections
  )
  out <- list()
  if (!is.null(source)) {
    out$name <- eng_default_name(source, taken)
  }
  if (!is.null(layers) && length(layers$assays)) {
    out$expression <- eng_default_expression(layers)
  }
  if (!is.null(features)) {
    organism <- eng_guess_organism(features)
    if (!identical(organism, "other")) {
      out$organism <- organism
    }
  }

  groups <- eng_group_candidates(manifest)
  chosen <- eng_default_groups(groups$candidates)
  meta <- list()
  if (length(chosen)) {
    meta$groups <- as.list(chosen)
    meta$main_group <- chosen[[1L]]
  }
  # Match all coloured columns at once, not once per metadata field.
  colored <- vapply(manifest$meta, function(m) !is.null(m$colors), NA)
  carried <- vapply(manifest$meta[colored], function(m) m$name, "") %in%
    groups$candidates
  meta$palette <- if (any(carried)) "dataset" else "cerebro"

  assay <- out$expression$assay %||% ""
  numbers <- eng_numeric_columns(manifest)
  roles <- list()
  umi <- eng_default_qc_column(
    numbers,
    ENG_UMI_NAME,
    c(
      "nCount_<assay>",
      "nUMI",
      "nCount_RNA",
      "total_counts",
      "n_counts",
      "total_UMIs",
      "UMI"
    ),
    assay
  )
  gene <- eng_default_qc_column(
    numbers,
    ENG_GENE_NAME,
    c(
      "nFeature_<assay>",
      "nGene",
      "nFeature_RNA",
      "n_genes_by_counts",
      "n_genes",
      "total_genes"
    ),
    assay
  )
  if (!is.null(umi)) {
    roles$nUMI <- umi
  }
  if (!is.null(gene)) {
    roles$nGene <- gene
  }
  cycle <- groups$candidates[grepl(
    ENG_CELL_CYCLE_NAME,
    groups$candidates,
    ignore.case = TRUE
  )]
  if (length(cycle)) {
    roles$cell_cycle <- as.list(cycle)
  }
  if (length(roles)) {
    meta$roles <- roles
  }
  out$meta <- meta

  projections <- vapply(manifest$projections, function(p) p$name, "")
  out$projections <- eng_default_projections(projections)
  out$spatial <- eng_default_spatial_columns(manifest)
  declared <- attr(manifest, "platform_images")
  if (length(declared)) {
    out$spatial$images <- declared$images
    if (!is.null(declared$roi_column)) out$spatial$roi_column <- declared$roi_column
  }
  out$blocked <- groups$blocked
  out
}

# `defaults` under `recipe`: every field the recipe leaves out is taken from
# the defaults; a field it has stays, however empty. Lists that are arrays
# (unnamed) are never merged.
eng_fill_defaults <- function(recipe, defaults) {
  if (
    is.list(recipe) &&
      !is.null(recipe$meta$groups) &&
      is.null(recipe$meta$main_group) &&
      length(recipe$meta$groups)
  ) {
    # groups the user chose: the first of them is the main group, not the
    # first of the defaults
    defaults$meta$main_group <- unlist(recipe$meta$groups)[[1L]]
  }
  if (is.list(recipe) && !is.null(names(recipe)) && is.list(defaults)) {
    for (name in names(defaults)) {
      recipe[[name]] <- if (name %in% names(recipe)) {
        eng_fill_defaults(recipe[[name]], defaults[[name]])
      } else {
        defaults[[name]]
      }
    }
  }
  recipe
}

#' The recipe with the engine's defaults filled in for the data sets in
#' `defaults` (by id), so the keys hold what the steps really use.
#' @noRd
eng_recipe_resolve <- function(recipe, defaults) {
  for (i in seq_along(recipe$datasets)) {
    id <- recipe$datasets[[i]]$id
    mine <- defaults[[id]]
    if (!is.null(mine)) {
      mine$blocked <- NULL
      recipe$datasets[[i]] <- eng_fill_defaults(recipe$datasets[[i]], mine)
    }
  }
  recipe
}

#' What the staging holds of a data set, read from the cache of the steps: the
#' `ingest` fragment's manifest, the probe's layers, and the feature names of
#' the `expression` fragment (without them the species is not guessed).
#' @noRd
eng_staged_from_cache <- function(dataset, ingest, probe, expression = NULL) {
  manifest <- cnx_read_json(file.path(ingest, "fragment", "fragment.json"))
  info <- file.path(ingest, "ingest.json")
  if (file.exists(info) && is.null(dataset$spatial$images) &&
      !"spatial" %in% unlist(dataset$content$exclude)) {
    refs <- cnx_read_json(info)$platform_images
    attr(manifest, "platform_images") <- eng_platform_defaults(refs, manifest)
  }
  layers <- cnx_read_json(file.path(probe, "probe.json"))$layers
  features <- NULL
  if (!is.null(expression)) {
    entry <- cnx_read_json(
      file.path(expression, "fragment", "fragment.json")
    )$expression[[1L]]
    features <- cnx_read_text(
      file.path(expression, "fragment", entry$genes$path),
      entry$genes$codec
    )
  }
  list(
    manifest = manifest,
    layers = layers,
    features = features,
    invalid_sections = eng_staged_invalid_sections(ingest),
    points = eng_staged_points(ingest, manifest),
    roi = eng_staged_roi(ingest, manifest)
  )
}

# The sections the `ingest` step could not use, as it wrote them in
# `ingest.json` (`eng_ingest_section_flaw()`): a list of `list(section, reason,
# detail)`. An `ingest` result from before the step said so has none.
eng_staged_invalid_sections <- function(ingest) {
  file <- file.path(ingest, "ingest.json")
  if (!file.exists(file)) {
    return(list())
  }
  cnx_read_json(file)$invalid_sections %||% list()
}

# Read the same row indices and category codes as assembly, only for ROI pictures.
eng_staged_roi <- function(ingest, manifest) {
  frag <- list(dir = file.path(ingest, "fragment"))
  read <- function(r) {
    cnx_read_array(file.path(frag$dir, r$path), r$dtype, unlist(r$shape), r$codec)
  }
  function(section, column, value) {
    for (m in manifest$meta) {
      if (!identical(m$name, column) || !identical(m$kind, "categorical")) next
      at <- match(value, cnx_asm_levels(frag, m))
      if (is.na(at)) return(integer())
      return(which(read(m$res)[read(section$rows) + 1L] == at - 1L))
    }
    NULL
  }
}

# A function that gives the points of a section of the staging, by the
# section's name or id, as a matrix of x and y (stored coordinates). A section
# is read from its file when it is first asked for and kept after that; a
# section that is not there gives `NULL`.
eng_staged_points <- function(ingest, manifest) {
  kept <- new.env(parent = emptyenv())
  function(section) {
    for (s in manifest$spatial$sections) {
      if (!section %in% c(s$id, s$name)) {
        next
      }
      if (is.null(kept[[s$id]])) {
        kept[[s$id]] <- cnx_read_array(
          file.path(ingest, "fragment", s$xy$path),
          s$xy$dtype,
          unlist(s$xy$shape),
          s$xy$codec %||% "none"
        )
      }
      return(kept[[s$id]])
    }
    NULL
  }
}

#' What a data set's defaults are made from (`eng_staged_from_cache()`), and
#' the defaults.
#' @noRd
eng_defaults_from_cache <- function(
  dataset,
  ingest,
  probe,
  expression = NULL,
  taken = character()
) {
  staged <- eng_staged_from_cache(dataset, ingest, probe, expression)
  eng_default_dataset(
    staged$manifest,
    staged$layers,
    staged$features,
    dataset$source,
    taken,
    exclude_meta = unlist(dataset$meta$exclude),
    exclude_projections = unlist(dataset$projections$exclude)
  )
}
