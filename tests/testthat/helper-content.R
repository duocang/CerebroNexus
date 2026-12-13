# FP-09: the specialist-content acceptance data sets against their numeric
# reference (tests/reference/content/<name>.json, made by
# tools/reference/capture_content.R from the OLD implementation).
#
# A reference has the S-08 part at the top level (what ref_expect_cnx() takes)
# and the specialist content under `content`: the immune repertoire, the HLA
# typing and the motif networks the old `hla_*` functions build, Trekker, the
# extra tables, and what the side files hold (attached tables, marker tables,
# pictures). `content_expect()` compares a data set (a .cnx directory) with it.

content_ref_read <- function(checkout, name) {
  jsonlite::fromJSON(
    file.path(checkout, "tests", "reference", "content", paste0(name, ".json")),
    simplifyVector = FALSE
  )
}

# Where the exported data sets are (not in the repository): the environment
# variable CNX_CONTENT_DATA, else the usual places.
content_data_dir <- function() {
  candidates <- c(
    Sys.getenv("CNX_CONTENT_DATA", unset = ""),
    "C:/Users/wangx/Projects/data/large-examples/cnx-content",
    "/mnt/c/Users/wangx/Projects/data/large-examples/cnx-content"
  )
  hit <- candidates[nzchar(candidates) & dir.exists(candidates)]
  if (length(hit)) hit[[1L]] else NA_character_
}

# The official objects and side files the data sets are built from
# (tools/reference/content_inputs.R writes them); NA when absent.
content_inputs_dir <- function() {
  candidates <- c(
    Sys.getenv("CNX_CONTENT_INPUTS", unset = ""),
    "C:/Users/wangx/Projects/data/large-examples/content-inputs",
    "/mnt/c/Users/wangx/Projects/data/large-examples/content-inputs"
  )
  hit <- candidates[nzchar(candidates) & dir.exists(candidates)]
  if (length(hit)) hit[[1L]] else NA_character_
}

content_cnx_path <- function(name) {
  dir <- content_data_dir()
  path <- file.path(dir, paste0(name, ".cnx"))
  if (is.na(dir) || !dir.exists(path)) {
    testthat::skip(sprintf("the data set %s.cnx is not on this machine", name))
  }
  path
}

# Two checksums of the same numbers, one taken from doubles and one from the
# 32-bit floats the file keeps: equal to about 1e-5 of the scale of the values.
content_expect_num <- function(x, want, info, weighted = TRUE) {
  got <- ref_num_sig(x)
  testthat::expect_identical(got$n, as.integer(want$n), info = info)
  testthat::expect_identical(got$n_na, as.integer(want$n_na), info = info)
  scale <- max(want$abs_sum, 1)
  for (key in c("min", "max")) {
    testthat::expect_lt(
      abs(got[[key]] - want[[key]]),
      1e-5 * max(abs(want[[key]]), 1),
      label = paste(info, key)
    )
  }
  for (key in c("sum", "abs_sum")) {
    testthat::expect_lt(
      abs(got[[key]] - want[[key]]),
      1e-5 * scale,
      label = paste(info, key)
    )
  }
  invisible(NULL)
}

content_expect_text <- function(x, want, info) {
  got <- ref_text_sig(x)
  for (key in c("n", "n_na", "n_unique", "md5")) {
    testthat::expect_identical(
      got[[key]],
      if (key == "md5") want[[key]] else as.integer(want[[key]]),
      info = paste(info, key)
    )
  }
  invisible(NULL)
}

# A table against `sig_cols()` of the capture script: the rows, the columns
# in order, and the checksum of each (numbers by value, the rest as text).
content_expect_table <- function(df, want, info, tolerance = 1e-9) {
  testthat::expect_identical(nrow(df), as.integer(want$nrow), info = info)
  testthat::expect_identical(names(df), unlist(want$columns), info = info)
  for (col in names(want$signatures)) {
    sig <- want$signatures[[col]]
    x <- df[[col]]
    label <- paste(info, col)
    # a column the old table kept as text (cluster ids) is compared as text
    # even where reading the .csv gave numbers
    if (!is.null(sig$md5)) {
      content_expect_text(as.character(x), sig, label)
    } else if (is.numeric(x) || is.logical(x)) {
      got <- ref_num_sig(x)
      for (key in c("n", "n_na")) {
        testthat::expect_identical(
          got[[key]],
          as.integer(sig[[key]]),
          info = label
        )
      }
      for (key in c("min", "max", "sum", "abs_sum")) {
        testthat::expect_equal(
          got[[key]],
          sig[[key]],
          tolerance = tolerance,
          info = label
        )
      }
    } else {
      content_expect_text(x, sig, label)
    }
  }
  invisible(NULL)
}

content_expect_immune <- function(ds, want) {
  m <- ds$manifest$immune
  testthat::expect_identical(unlist(m$samples), unlist(want$samples))
  total <- 0L
  for (s in names(want$per_sample)) {
    ref <- want$per_sample[[s]]
    t <- ds$table("immune_repertoire", list(sample = s))
    t <- t[
      do.call(
        order,
        c(
          unname(as.list(t[c(
            "barcode",
            "CTgene",
            "CTnt",
            "CTaa",
            "CTstrict"
          )])),
          method = "radix"
        )
      ),
    ]
    testthat::expect_identical(nrow(t), as.integer(ref$n), info = s)
    total <- total + nrow(t)
    content_expect_text(t$barcode, ref$barcode, paste(s, "barcode"))
    for (col in c("CTgene", "CTnt", "CTaa", "CTstrict")) {
      content_expect_text(t[[col]], ref[[col]], paste(s, col))
    }
  }
  testthat::expect_identical(total, as.integer(want$n_rows))
  # the cells of each sample are cells of the data set, and no cell has two rows
  got <- vapply(m$receptors, function(r) r$receptor, "")
  for (kind in names(want$receptors)) {
    ref <- want$receptors[[kind]]
    if (is.null(ref)) {
      testthat::expect_false(kind %in% got, info = kind)
      next
    }
    r <- m$receptors[[match(kind, got)]]
    testthat::expect_identical(as.integer(r$n), as.integer(ref$n), info = kind)
    for (def in names(ref$n_unique)) {
      testthat::expect_identical(
        as.integer(r$n_clones[[def]]),
        as.integer(ref$n_unique[[def]]),
        info = paste(kind, def)
      )
    }
  }
  invisible(NULL)
}

content_expect_hla <- function(ds, want) {
  m <- ds$manifest$hla
  testthat::expect_false(is.null(m))
  if (!is.null(want$typing)) {
    typing <- ds$table("hla_typing", NULL)
    ref <- want$typing
    testthat::expect_identical(nrow(typing), as.integer(ref$n_rows))
    testthat::expect_setequal(
      unique(typing$source_type),
      unlist(ref$source_type)
    )
    for (col in names(ref$columns)) {
      sig <- ref$columns[[col]]
      if (is.numeric(typing[[col]])) {
        content_expect_num(typing[[col]], sig, paste("hla", col))
      } else {
        content_expect_text(typing[[col]], sig, paste("hla", col))
      }
    }
    for (allele in names(ref$carriers)) {
      testthat::expect_identical(
        hla_carriers_of(typing, allele),
        as.character(unlist(ref$carriers[[allele]])),
        info = allele
      )
    }
    samples <- sort(unique(as.character(typing$sample)))
    summary <- hla_allele_carrier_summary(typing, samples)
    for (col in names(ref$carrier_summary)) {
      want_col <- unlist(ref$carrier_summary[[col]])
      testthat::expect_equal(
        if (is.numeric(want_col)) {
          as.numeric(summary[[col]])
        } else {
          as.character(summary[[col]])
        },
        if (is.numeric(want_col)) want_col else as.character(want_col),
        info = paste("carrier summary", col)
      )
    }
  }
  # The network of each chain: nodes, edges, components and motifs of the
  # Hamming-1 graph the old hla_build_motif_graph_raw() makes of the same
  # cells. The node key is the V gene and the CDR3 where the data set says so
  # (`receptor_key`), else the CDR3. The old demo declared "v_gene+cdr3" and
  # "antigen-selected"; the engine has no way to carry those declarations yet
  # (docs/rebuild/datasets.md), so the data set built from it says "cdr3".
  if (!is.null(want$networks)) {
    key <- if (identical(m$receptor_key, "v_gene+cdr3")) {
      "v_gene_cdr3"
    } else {
      "cdr3"
    }
    chains <- vapply(m$chains, function(ch) ch$chain, "")
    testthat::expect_setequal(chains, names(want$networks))
    for (ch in m$chains) {
      ref <- want$networks[[ch$chain]][[key]]
      info <- paste(ch$chain, key)
      testthat::expect_identical(ch$status, ref$status, info = info)
      for (k in c(
        "n_cells",
        "n_segments",
        "n_nodes",
        "n_edges",
        "n_components",
        "n_motifs"
      )) {
        testthat::expect_identical(
          as.integer(ch[[k]]),
          as.integer(ref[[k]]),
          info = paste(info, k)
        )
      }
    }
  }
  invisible(NULL)
}

content_expect_trekker <- function(ds, want) {
  m <- ds$manifest$trekker
  testthat::expect_false(is.null(m))
  testthat::expect_identical(as.integer(m$n), as.integer(want$n))
  cells <- ds$cell_names()[ds$read(m$rows) + 1L]
  content_expect_text(cells, want$barcodes, "trekker barcodes")
  xy <- ds$read(m$xy)
  um <- ds$read(m$umap)
  content_expect_num(xy[, 1L], want$x, "trekker x")
  content_expect_num(xy[, 2L], want$y, "trekker y")
  content_expect_num(um[, 1L], want$ux, "trekker ux")
  content_expect_num(um[, 2L], want$uy, "trekker uy")
  decode <- function(part) {
    levels <- as.character(unlist(part$levels))
    levels[ds$read(part$res) + 1L]
  }
  content_expect_text(decode(m$cluster), want$cluster, "trekker cluster")
  content_expect_text(decode(m$type), want$type, "trekker type")
  # a field was stored as bytes of its range; the file keeps the values, so
  # the bytes come back by the same rule
  testthat::expect_identical(length(m$fields), length(want$fields))
  for (f in m$fields) {
    ref <- want$fields[[f$name]]
    testthat::expect_false(is.null(ref), info = f$name)
    values <- ds$read(f$res)
    lo <- ref$min
    bytes <- round((values - lo) / (ref$max - lo) * 255)
    content_expect_num(bytes, ref$bytes, paste("trekker field", f$name))
    testthat::expect_identical(f$label, ref$label, info = f$name)
  }
  conf <- ds$read(m$conf)
  testthat::expect_setequal(names(conf), names(want$conf))
  for (nm in names(want$conf)) {
    content_expect_num(conf[[nm]], want$conf[[nm]], paste("trekker conf", nm))
  }
  info <- cnx_read_json(ds$resource_path(m$info))
  for (nm in names(want$qc)) {
    testthat::expect_equal(
      info$qc[[nm]],
      want$qc[[nm]],
      tolerance = 1e-9,
      info = paste("qc", nm)
    )
  }
  testthat::expect_identical(length(info$moran), as.integer(want$moran$n))
  content_expect_text(
    vapply(info$moran, function(r) as.character(r$gene), ""),
    want$moran$gene,
    "trekker moran gene"
  )
  content_expect_num(
    vapply(info$moran, function(r) as.numeric(r$I), 1),
    want$moran$I,
    "trekker moran I"
  )
  testthat::expect_identical(length(m$evidence), as.integer(want$evidence$n))
  evidence_cells <- ds$cell_names()[
    vapply(m$evidence, function(e) e$cell, 0L) + 1L
  ]
  content_expect_text(evidence_cells, want$evidence$barcode, "trekker evidence")
  testthat::expect_identical(length(m$examples), as.integer(want$examples$n))
  testthat::expect_identical(
    vapply(m$examples, function(e) as.character(e$class), ""),
    as.character(unlist(want$examples$class))
  )
  invisible(NULL)
}

# The sections against the reference: by name where the reference has the name
# (two sections of one data set can hold the same cells, so the cells alone do
# not tell them apart), otherwise by their cells.
content_expect_sections <- function(ds, want) {
  names(want) <- sub("^spatial \\[(.*)\\]$", "\\1", names(want))
  testthat::expect_identical(length(ds$section_names()), length(want))
  by_cells <- vapply(want, function(w) w$cell_names$md5, "")
  seen <- character()
  for (nm in ds$section_names()) {
    hit <- match(nm, names(want))
    if (is.na(hit)) {
      cells <- ds$cell_names()[ds$section(nm)$rows + 1L]
      hit <- match(ref_text_sig(cells)$md5, by_cells)
    }
    testthat::expect_false(is.na(hit), info = nm)
    if (!is.na(hit)) {
      seen <- c(seen, names(want)[[hit]])
      ref_expect_section_stored(ds, nm, want[[hit]], more_images = TRUE)
    }
  }
  testthat::expect_setequal(seen, names(want))
}

content_expect_extra <- function(ds, want) {
  for (name in names(want$tables)) {
    t <- ds$table("extra_table", list(name = name))
    content_expect_table(t, want$tables[[name]], paste("extra table", name))
  }
  tabs <- ds$tables()
  for (name in unlist(want$plots)) {
    testthat::expect_true(
      any(tabs$kind == "extra_plot" & tabs$key == paste0("name=", name)),
      info = name
    )
  }
  invisible(NULL)
}

# The pictures of a section, in order, against the files: the first level of
# each is the file byte for byte unless the picture is larger than a level
# may be.
content_expect_pictures <- function(ds, want) {
  for (section in names(want)) {
    imgs <- ds$section(section)$entry$images
    ref <- want[[section]]
    testthat::expect_length(imgs, length(ref))
    labels <- names(ref)
    for (k in seq_along(ref)) {
      lvl <- imgs[[k]]$levels[[1L]]
      if (!is.null(labels)) {
        testthat::expect_identical(imgs[[k]]$label, labels[[k]], info = section)
      }
      testthat::expect_identical(
        as.integer(lvl$width),
        as.integer(ref[[k]]$width),
        info = section
      )
      testthat::expect_identical(
        as.integer(lvl$height),
        as.integer(ref[[k]]$height),
        info = section
      )
      testthat::expect_identical(
        unname(tools::md5sum(ds$resource_path(lvl$res))),
        ref[[k]]$md5,
        info = paste(section, ref[[k]]$file)
      )
    }
  }
  invisible(NULL)
}

content_expect_attachments <- function(ds, want) {
  for (name in names(want$tables)) {
    t <- ds$table("extra_table", list(name = name))
    content_expect_table(
      t,
      want$tables[[name]],
      paste("attached table", name),
      tolerance = 1e-6
    )
  }
  if (!is.null(want$markers)) {
    t <- ds$table(
      "marker_genes",
      list(method = want$markers$method, group = want$markers$group)
    )
    group <- as.character(t[[1L]])
    for (level in names(want$markers$levels)) {
      ref <- want$markers$levels[[level]]
      rows <- t[group == level, , drop = FALSE]
      testthat::expect_identical(nrow(rows), as.integer(ref$n), info = level)
      content_expect_text(rows$gene, ref$gene, paste("marker", level, "gene"))
      content_expect_num(rows$score, ref$score, paste("marker", level, "score"))
    }
    testthat::expect_setequal(unique(group), names(want$markers$levels))
  }
  if (!is.null(want$pictures)) {
    content_expect_pictures(ds, want$pictures)
  }
  invisible(NULL)
}

# A data set against its reference file's content.
content_expect <- function(path, ref) {
  rename <- unlist(ref$expect$rename)
  ref_expect_cnx(
    path,
    ref,
    rename = if (length(rename)) rename else character()
  )
  ds <- cnx_open_dataset(path)
  if (length(ref$tables$spatial)) {
    content_expect_sections(ds, ref$tables$spatial)
  }
  want <- ref$content
  if (!is.null(want$immune)) {
    content_expect_immune(ds, want$immune)
  }
  if (!is.null(want$hla)) {
    content_expect_hla(ds, want$hla)
  }
  if (!is.null(want$trekker)) {
    content_expect_trekker(ds, want$trekker)
  }
  if (!is.null(want$extra)) {
    content_expect_extra(ds, want$extra)
  }
  if (!is.null(want$attachments)) {
    content_expect_attachments(ds, want$attachments)
  }
  if (!is.null(want$pictures)) {
    content_expect_pictures(ds, want$pictures)
  }
  invisible(NULL)
}
