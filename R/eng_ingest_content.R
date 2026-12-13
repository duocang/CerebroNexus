# The special content of a source: trajectories, immune repertoire, HLA,
# Trekker and gene lists. Each is taken from the source's free-form results
# (`misc()`) into the writer's call for it.

eng_ingest_content <- function(w, src, cells, skip, note, hla = NULL) {
  eng_ingest_trajectories(w, src, cells, skip)
  eng_ingest_immune(w, src, cells, skip, note, hla)
  eng_ingest_trekker(w, src, skip)
  eng_ingest_extra(w, src, skip)
  invisible(NULL)
}

# One trajectory per (method, name): `meta` has one row per cell that is on it
# (row names are cell names), the two coordinate columns, `pseudotime` and
# `state`; `edges` has `source_dim_1`, `source_dim_2`, `target_dim_1` and
# `target_dim_2`.
eng_ingest_trajectories <- function(w, src, cells, skip) {
  trajectories <- src$trajectories()
  for (method in names(trajectories)) {
    for (name in names(trajectories[[method]])) {
      eng_ingest_part(
        paste0("trajectory ", method, "/", name),
        skip,
        eng_ingest_trajectory(
          w,
          method,
          name,
          trajectories[[method]][[name]],
          cells
        )
      )
    }
  }
  invisible(NULL)
}

eng_ingest_trajectory <- function(w, method, name, x, cells) {
  meta <- x[["meta"]]
  if (!is.data.frame(meta) || !all(c("pseudotime") %in% names(meta))) {
    eng_abort(
      "a trajectory needs `meta` with a `pseudotime` column",
      class = "eng_bad_source"
    )
  }
  axes <- setdiff(names(meta), c("pseudotime", "state"))
  if (length(axes) < 2L) {
    eng_abort(
      "a trajectory needs two coordinate columns",
      class = "eng_bad_source"
    )
  }
  rows <- match(rownames(meta), cells)
  if (anyNA(rows) || is.null(rownames(meta))) {
    rows <- if (nrow(meta) == length(cells)) {
      seq_along(cells)
    } else {
      eng_abort(
        "the rows of a trajectory are not cells of the data set",
        class = "eng_bad_source"
      )
    }
  }
  ord <- order(rows)
  xy <- as.matrix(meta[ord, axes[1:2], drop = FALSE])
  dimnames(xy) <- NULL
  edges <- x[["edges"]]
  if (is.data.frame(edges) && nrow(edges)) {
    edges <- as.matrix(edges[, c(
      "source_dim_1",
      "source_dim_2",
      "target_dim_1",
      "target_dim_2"
    )])
    dimnames(edges) <- NULL
  } else {
    edges <- NULL
  }
  w$add_trajectory(
    method,
    name,
    rows = rows[ord],
    xy = xy,
    pseudotime = meta[["pseudotime"]][ord],
    state = if ("state" %in% names(meta)) meta[["state"]][ord] else NULL,
    edges = edges
  )
}

# The unified repertoire: a list of tables by sample (the old helpers drop
# empty samples and fix the table's columns). The older separate TCR and BCR
# tables are not read here: they are an attachment (E-13). HLA typing and the
# motif network use the same repertoire; a typing without a repertoire that has
# T-cell chains is kept as a table.
eng_ingest_immune <- function(w, src, cells, skip, note, declared = NULL) {
  immune <- src$immune()
  hla <- src$hla()
  unified <- NULL
  if (!is.null(immune$unified)) {
    unified <- .dropEmptyRepertoireSamples(immune$unified)
    if (length(unified)) {
      unified <- .normalizeImmuneRepertoire(
        unified,
        cell_barcodes = cells,
        source_label = "the source's immune_repertoire"
      )
    }
  }
  if (length(unified)) {
    eng_ingest_part("immune repertoire", skip, w$add_immune(unified))
  }
  if (!is.null(immune$tcr) || !is.null(immune$bcr)) {
    note("the separate TCR and BCR tables are not read by ingest; attach them")
  }
  if (!is.null(hla$typing)) {
    eng_ingest_hla(w, unified, hla, skip, declared, src)
  }
  invisible(NULL)
}

# The typing goes in with the motif network when there is a repertoire to
# build it from, and as a table when there is not (or when the network could
# not be built: it is left out, and the typing is written again as a table).
# What the recipe declares of the receptors (`content.hla`), as the arguments of
# `add_hla()`. The lineage column is a column of the metadata, so the metadata
# goes with it (`meta` gives the columns when they are wanted).
eng_hla_declared <- function(declared, meta) {
  args <- list()
  for (key in c(
    "receptor_key",
    "tcr_selection",
    "tcr_selection_detail",
    "observation_unit",
    "lineage_column"
  )) {
    if (!is.null(declared[[key]])) {
      args[[key]] <- declared[[key]]
    }
  }
  if (!is.null(args$lineage_column)) {
    args$metadata <- meta()
  }
  args
}

eng_ingest_hla <- function(
  w,
  repertoire,
  hla,
  skip,
  declared = NULL,
  src = NULL
) {
  typing <- hla$typing
  if (!hla_is_typing_table(typing)) {
    typing <- hla_normalize_typing(
      typing,
      source_type = hla$source_type %||% "unknown"
    )
  }
  if (length(repertoire) && !("HLA network" %in% skip)) {
    args <- eng_hla_declared(declared, function() {
      meta <- src$meta()
      keep <- vapply(
        meta,
        function(x) (is.atomic(x) || is.factor(x)) && is.null(dim(x)),
        TRUE
      )
      as.data.frame(meta[keep], stringsAsFactors = FALSE, check.names = FALSE)
    })
    eng_ingest_part(
      "HLA network",
      skip,
      do.call(w$add_hla, c(list(repertoire, typing = typing), args))
    )
    return(invisible(NULL))
  }
  eng_ingest_part("HLA typing", skip, w$add_table("hla_typing", NULL, typing))
  invisible(NULL)
}

# The old Trekker slot: coordinates in `x`, `y`, `ux`, `uy`, one cluster number
# and cell type per nucleus, fields stored as bytes (0 to 255) with their
# range, and the QC, Moran and evidence parts. The fields go in as real values.
eng_ingest_trekker <- function(w, src, skip) {
  tk <- src$trekker()
  if (is.null(tk)) {
    return(invisible(NULL))
  }
  eng_ingest_part("Trekker", skip, {
    type <- tk$celltype[as.integer(tk$clusters) + 1L]
    fields <- lapply(tk$fields, function(f) {
      lo <- f$min %||% 0
      list(
        values = lo + f$v / 255 * ((f$max %||% 1) - lo),
        label = f$label,
        desc = f$desc,
        by_type = eng_ingest_rows(f$by_type)
      )
    })
    w$add_trekker(
      tk$barcodes,
      cbind(tk$x, tk$y),
      cbind(tk$ux, tk$uy),
      as.character(tk$clusters),
      type,
      fields = fields,
      conf = tk$conf,
      qc = tk$qc,
      meta = tk$meta,
      moran = if (length(tk$moran)) {
        do.call(rbind, lapply(tk$moran, as.data.frame))
      },
      evidence = lapply(tk$evidence, function(e) {
        list(barcode = e$bc, image = e$img)
      }),
      examples = lapply(tk$qc_examples, function(e) {
        list(class = e$class, n = e$n, image = e$img)
      })
    )
  })
  invisible(NULL)
}

# The old slot keeps a table as a list of rows; the writer takes the table.
eng_ingest_rows <- function(x) {
  if (is.null(x) || is.data.frame(x)) {
    return(x)
  }
  do.call(rbind, lapply(x, as.data.frame, stringsAsFactors = FALSE))
}

# Extra tables and plots the author attached to the object.
eng_ingest_extra <- function(w, src, skip) {
  extra <- src$extra()
  if (is.null(extra)) {
    return(invisible(NULL))
  }
  for (category in intersect(names(extra), c("tables", "plots"))) {
    kind <- if (identical(category, "tables")) "extra_table" else "extra_plot"
    for (name in names(extra[[category]])) {
      eng_ingest_part(
        paste0("extra ", category, " ", name),
        skip,
        w$add_table(kind, list(name = name), extra[[category]][[name]])
      )
    }
  }
  invisible(NULL)
}
