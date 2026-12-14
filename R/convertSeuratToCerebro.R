#' @keywords internal
#' @noRd
.loadImmuneRepertoireData <- function(file_path, data_type, verbose = TRUE) {
  data_type_upper <- toupper(data_type)

  if (is.null(file_path) || !nzchar(file_path)) {
    return(NULL)
  }

  if (!file.exists(file_path)) {
    stop(
      data_type_upper,
      " file not found: ",
      file_path,
      "\n",
      "Suggestions:\n",
      "  1. Check if the file path is correct\n",
      "  2. Verify the file extension is .rds\n",
      "  3. Ensure you have read permissions for the file"
    )
  }

  data <- tryCatch(
    {
      readRDS(file_path)
    },
    error = function(e) {
      stop(
        "Failed to read ",
        data_type_upper,
        " data from: ",
        file_path,
        "\n",
        "  Error: ",
        e$message,
        "\n",
        "Suggestions:\n",
        "  1. Verify the file is a valid .rds file\n",
        "  2. Check if the file was created using saveRDS()\n",
        "  3. Try reading the file directly: readRDS('",
        file_path,
        "')"
      )
    }
  )

  if (is.null(data)) {
    stop(
      data_type_upper,
      " data is NULL after reading from: ",
      file_path,
      "\n",
      "Suggestions:\n",
      "  1. Check if the source file contains valid data\n",
      "  2. Verify the file was not corrupted\n",
      "  3. Try recreating the .rds file"
    )
  }

  if (!is.list(data) || length(data) == 0) {
    stop(
      data_type_upper,
      " data is not a valid list or is empty.\n",
      "  Expected: A list of contig annotations\n",
      "  Received: ",
      class(data)[1],
      " with length ",
      length(data),
      "\n",
      "Suggestions:\n",
      "  1. Verify the data structure matches scRepertoire format\n",
      "  2. Check if the data was properly saved using saveRDS()\n",
      "  3. Ensure the data contains contig annotations"
    )
  }

  if (verbose) {
    message("[INFO] Loaded ", data_type_upper, " data from: ", file_path)
    message(
      "[INFO] ",
      data_type_upper,
      " data contains ",
      length(data),
      " samples"
    )
  }

  return(data)
}

#' Extract immune repertoire data from Seurat metadata
#'
#' When scRepertoire's \code{combineExpression()} has been used, the Seurat
#' metadata contains columns like CTgene, CTnt, CTaa, CTstrict, etc.
#' This function extracts those columns and splits by sample into the
#' list-of-data.frames format expected by scRepertoire visualization functions.
#' TCR and BCR data are kept together; scRepertoire's \code{chain} parameter
#' handles filtering at plot time.
#'
#' @param seurat A Seurat object with scRepertoire columns in meta.data.
#' @param groups Character vector of group column names to include in output.
#' @param sample_col Column name to split samples by; defaults to "orig.ident".
#'   An explicit name must exist; use \code{NULL} to auto-detect a standard
#'   sample column.
#' @param verbose Logical; print progress messages.
#' @return A named list of data.frames (one per sample), or NULL if no
#'   repertoire data is found.
#' @keywords internal
#' @noRd
.extractRepertoireFromMetadata <- function(
  seurat,
  groups = NULL,
  sample_col = "orig.ident",
  verbose = TRUE
) {
  core_cols <- c("CTgene", "CTnt", "CTaa", "CTstrict")
  meta_names <- names(seurat@meta.data)
  present_core <- core_cols[core_cols %in% meta_names]

  if (length(present_core) == 0) {
    if (verbose) {
      message(
        "[INFO] No scRepertoire columns found in metadata, ",
        "skipping repertoire extraction."
      )
    }
    return(NULL)
  }

  if (verbose) {
    .logStep(
      "Found scRepertoire columns in metadata: ",
      paste(present_core, collapse = ", ")
    )
  }

  # Additional scRepertoire columns to preserve
  optional_cols <- c(
    "clonalProportion",
    "clonalFrequency",
    "cloneSize",
    "Frequency",
    "frequency",
    "cloneType"
  )
  present_optional <- optional_cols[optional_cols %in% meta_names]

  # Identify cells with non-NA repertoire data
  primary_col <- if ("CTgene" %in% present_core) "CTgene" else present_core[1]
  ## "NA", "None" and "nan" are missing receptors written as text.
  primary <- as.character(seurat@meta.data[[primary_col]])
  has_data <- !is.na(primary) &
    nzchar(primary) &
    !toupper(trimws(primary)) %in% c("NA", "NONE", "NAN")

  if (sum(has_data) == 0) {
    if (verbose) {
      message("[INFO] No cells with non-NA repertoire data found.")
    }
    return(NULL)
  }

  # Columns to keep
  cols_to_keep <- unique(c(present_core, present_optional))
  if (!is.null(groups)) {
    cols_to_keep <- unique(c(cols_to_keep, groups[groups %in% meta_names]))
  }

  rep_df <- seurat@meta.data[has_data, cols_to_keep, drop = FALSE]
  rep_df$barcode <- rownames(seurat@meta.data)[has_data]

  # Determine sample column for splitting
  actual_sample_col <- NULL
  if (!is.null(sample_col)) {
    if (
      !is.character(sample_col) ||
        length(sample_col) != 1L ||
        is.na(sample_col) ||
        !nzchar(sample_col)
    ) {
      stop(
        "`sample_col` must be NULL or one non-empty column name.",
        call. = FALSE
      )
    }
    if (!(sample_col %in% meta_names)) {
      stop(
        "`sample_col` `",
        sample_col,
        "` is not present in the Seurat metadata.",
        call. = FALSE
      )
    }
    actual_sample_col <- sample_col
  } else {
    for (col in c("orig.ident", "sample", "Sample")) {
      if (col %in% meta_names) {
        actual_sample_col <- col
        break
      }
    }
  }

  if (!is.null(actual_sample_col)) {
    rep_df$.sample_id <- as.character(
      seurat@meta.data[[actual_sample_col]][has_data]
    )
    invalid_sample <- is.na(rep_df$.sample_id) | !nzchar(rep_df$.sample_id)
    if (any(invalid_sample)) {
      stop(
        "Metadata column `",
        actual_sample_col,
        "` has missing or empty sample identities for ",
        sum(invalid_sample),
        " cell(s) with repertoire data. Example barcode(s): ",
        paste(
          utils::head(rep_df$barcode[invalid_sample], 5L),
          collapse = ", "
        ),
        ". Fill the sample identities or choose a complete `sample_col`.",
        call. = FALSE
      )
    }
  } else {
    rep_df$.sample_id <- "Sample_1"
  }

  # Split by sample into list-of-data.frames
  result <- split(rep_df, rep_df$.sample_id)
  result <- lapply(result, function(x) {
    x$.sample_id <- NULL
    x
  })

  if (verbose) {
    # Detect data types present
    types <- character(0)
    if ("CTgene" %in% names(rep_df)) {
      ct <- as.character(rep_df$CTgene)
      if (any(grepl("TR[ABDG]", ct))) {
        types <- c(types, "TCR")
      }
      if (any(grepl("IG[HKL]", ct))) types <- c(types, "BCR")
    }
    message(paste0(
      "[INFO] Extracted immune repertoire: ",
      sum(has_data),
      " cells in ",
      length(result),
      " sample(s)",
      if (length(types) > 0) {
        paste0(" [", paste(types, collapse = "+"), "]")
      } else {
        ""
      }
    ))
  }

  return(result)
}

#' @keywords internal
#' @noRd
.readMarkerFile <- function(marker_file, verbose = TRUE) {
  ext <- tolower(tools::file_ext(marker_file))
  markers_df <- NULL

  # Read file based on extension
  if (ext == "csv") {
    markers_df <- utils::read.csv(
      marker_file,
      stringsAsFactors = FALSE,
      check.names = FALSE
    )
  } else if (ext %in% c("tsv", "txt", "tab")) {
    markers_df <- utils::read.delim(
      marker_file,
      stringsAsFactors = FALSE,
      check.names = FALSE
    )
  } else {
    stop(
      "Unsupported marker_file format: .",
      ext,
      ". Supported: csv, tsv, txt, tab. ",
      "For Excel input, export to CSV first.",
      call. = FALSE
    )
  }

  if (is.null(markers_df) || nrow(markers_df) == 0) {
    stop("marker_file read produced an empty table.", call. = FALSE)
  }

  if (verbose) {
    .logStep("Loaded marker_file (", nrow(markers_df), " rows).")
  }

  return(markers_df)
}

#' Convert a Seurat object to a CNX data set
#'
#' @description
#' Like [exportFromSeurat()], but with the choices left to the engine unless
#' given: the name, the organism, the grouping columns and the count columns
#' are found from the object when not named. The object may be a file saved
#' with [saveRDS()]; it is then read by the engine, once, from the file.
#'
#' @param seurat_file A Seurat object, or the path of an `.rds` or `.qs2` file
#'   that holds one.
#' @param file The path of the data set: a directory whose name ends in
#'   `.cnx`.
#' @param assay,slot The assay and its layer to read the expression from
#'   (the default assay of the object and `"data"` by default).
#' @param experiment_name The name the data set has in the Viewer; the base
#'   name of the file, or `"Dataset"`, by default.
#' @param organism `"hg"` (or `"Human"`), `"mm"` (or `"Mouse"`) or `"other"`;
#'   by default the engine guesses it from the gene names.
#' @param groups The metadata columns that group cells; by default the engine
#'   picks them.
#' @param main_group One of `groups`; the first one by default.
#' @param cell_cycle The metadata column(s) with the cell-cycle phase.
#' @param nUMI,nGene The metadata columns with the number of counts and of
#'   detected genes per cell; by default the usual names are looked for.
#' @param add_all_meta_data `FALSE` keeps only `groups`, `main_group`,
#'   `cell_cycle`, `nUMI` and `nGene`.
#' @param projections The reductions to export, by name (an empty vector for
#'   none); `NULL` takes the defaults of the engine.
#' @param spatial_images,spatial_coordinate_transforms See
#'   [exportFromSeurat()].
#' @param verbose Print the engine's remarks about the data set.
#'
#' @return The path of the data set, invisibly.
#'
#' @seealso [exportFromSeurat()], [convertSCEToCerebro()]
#'
#' @md
#' @export
convertSeuratToCerebro <- function(
  seurat_file,
  file,
  assay = NULL,
  slot = "data",
  experiment_name = NULL,
  organism = NULL,
  groups = NULL,
  main_group = NULL,
  cell_cycle = NULL,
  nUMI = NULL,
  nGene = NULL,
  add_all_meta_data = TRUE,
  projections = NULL,
  spatial_images = NULL,
  spatial_coordinate_transforms = NULL,
  verbose = TRUE
) {
  eng_export_build(
    eng_export_input(seurat_file, "seurat_file", "Seurat"),
    file = file,
    experiment_name = experiment_name,
    organism = eng_export_organism(organism),
    groups = groups,
    main_group = main_group,
    cell_cycle = cell_cycle,
    nUMI = nUMI,
    nGene = nGene,
    add_all_meta_data = add_all_meta_data,
    assay = eng_export_text(assay, "assay", allow_null = TRUE),
    layer = eng_export_text(slot, "slot"),
    projections = projections,
    spatial_images = spatial_images,
    spatial_coordinate_transforms = spatial_coordinate_transforms,
    verbose = verbose,
    lenient = TRUE
  )
}
