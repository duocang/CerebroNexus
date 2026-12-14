# Writer method for Trekker (spec 4.9): add_trekker().
#
# A Trekker data set maps single nuclei to a physical position. Each nucleus
# has two places, one on the tissue and one on the UMAP, and the page can show
# either or move one onto the other (the move is an interpolation between the
# two arrays, nothing else is stored for it). What the browser draws is stored
# as arrays; what the inspector and the QC tab show is stored as text and
# numbers in `trekker/info.json`; the pictures are files.

CNX_TREKKER_CONF_TYPES <- c("f32", "i32")

cnx_trekker_bad <- function(why) {
  cnx_abort(paste("trekker:", why), class = "cnx_bad_trekker")
}

# An n x 2 table of finite numbers from a matrix, a data frame or a list(x, y).
cnx_trekker_xy <- function(xy, n, what) {
  if (is.list(xy) && !is.data.frame(xy) && all(c("x", "y") %in% names(xy))) {
    xy <- cbind(xy$x, xy$y)
  }
  if (is.data.frame(xy)) {
    xy <- as.matrix(xy)
  }
  if (!is.numeric(xy) || length(dim(xy)) != 2L || ncol(xy) != 2L) {
    cnx_trekker_bad(sprintf(
      "`%s` must be a numeric table with two columns",
      what
    ))
  }
  if (nrow(xy) != n) {
    cnx_trekker_bad(sprintf(
      "`%s` has %d rows for %d nuclei",
      what,
      nrow(xy),
      n
    ))
  }
  if (!all(is.finite(xy))) {
    cnx_trekker_bad(sprintf("`%s` has a missing or infinite value", what))
  }
  storage.mode(xy) <- "double"
  unname(xy)
}

cnx_trekker_labels <- function(x, n, what) {
  if (is.factor(x)) {
    x <- as.character(x)
  }
  if (is.numeric(x)) {
    x <- as.character(x)
  }
  if (!is.character(x) || length(x) != n || anyNA(x)) {
    cnx_trekker_bad(sprintf(
      "`%s` must be %d labels, none missing",
      what,
      n
    ))
  }
  x
}

# Bytes of a picture given as raw bytes, a data URI, or a file name.
cnx_trekker_picture <- function(x, what) {
  bytes <- if (is.raw(x)) {
    x
  } else if (is.character(x) && length(x) == 1L && !is.na(x)) {
    if (startsWith(x, "data:")) {
      jsonlite::base64_dec(sub("^data:[^,]*,", "", x))
    } else if (file.exists(x)) {
      readBin(x, "raw", n = file.size(x))
    } else {
      cnx_trekker_bad(sprintf(
        "%s: the file %s does not exist",
        what,
        deparse(x)
      ))
    }
  } else {
    cnx_trekker_bad(sprintf(
      "%s: must be raw bytes, a data URI or a file",
      what
    ))
  }
  png_sig <- as.raw(c(0x89, 0x50, 0x4e, 0x47))
  if (length(bytes) >= 4L && identical(bytes[1:4], png_sig)) {
    return(list(bytes = bytes, type = "png", ext = "png"))
  }
  if (
    length(bytes) >= 3L && bytes[1] == as.raw(0xff) && bytes[2] == as.raw(0xd8)
  ) {
    return(list(bytes = bytes, type = "jpeg", ext = "jpg"))
  }
  cnx_trekker_bad(sprintf("%s: is neither a PNG nor a JPEG picture", what))
}

# The summary of a field by cell type: a table with `type`, `n`, `median` and
# `dispersed` (numbers may be missing).
cnx_trekker_by_type <- function(x, field) {
  want <- c("type", "n", "median", "dispersed")
  if (!is.data.frame(x) || !setequal(names(x), want)) {
    cnx_trekker_bad(sprintf(
      "field %s: `by_type` is a table with the columns %s",
      deparse(field),
      paste(want, collapse = ", ")
    ))
  }
  num <- c("n", "median", "dispersed")
  ok <- is.character(x$type) || is.factor(x$type)
  ok <- ok &&
    all(vapply(x[num], is.numeric, NA)) &&
    all(vapply(x[num], function(v) !any(is.infinite(v)), NA))
  if (!ok) {
    cnx_trekker_bad(sprintf(
      "field %s: in `by_type` `type` is text and the rest are finite numbers",
      deparse(field)
    ))
  }
  data.frame(
    type = as.character(x$type),
    n = as.numeric(x$n),
    median = as.numeric(x$median),
    dispersed = as.numeric(x$dispersed),
    stringsAsFactors = FALSE
  )
}

# fields: a named list; each is list(values, label, desc, min, max, by_type).
cnx_trekker_fields <- function(st, fields, keep, n) {
  if (is.null(fields)) {
    return(list())
  }
  if (
    !is.list(fields) || is.null(names(fields)) || anyDuplicated(names(fields))
  ) {
    cnx_trekker_bad("`fields` must be a named list")
  }
  out <- list()
  for (nm in names(fields)) {
    f <- fields[[nm]]
    v <- if (is.list(f)) f$values else f
    if (!is.numeric(v) || length(v) != n) {
      cnx_trekker_bad(sprintf(
        "field %s needs one number for each of the %d nuclei",
        deparse(nm),
        n
      ))
    }
    v <- as.numeric(v)[keep]
    fin <- v[is.finite(v)]
    lo <- if (is.list(f) && !is.null(f$min)) {
      f$min
    } else if (length(fin)) {
      min(fin)
    } else {
      NA
    }
    hi <- if (is.list(f) && !is.null(f$max)) {
      f$max
    } else if (length(fin)) {
      max(fin)
    } else {
      NA
    }
    cnx_claim_name(st, "trekker_field", nm)
    id <- cnx_next_id(st, "trekker_field")
    entry <- list(
      id = id,
      name = nm,
      label = if (is.list(f) && !is.null(f$label)) f$label else nm
    )
    entry["desc"] <- list(if (is.list(f)) f$desc else NULL)
    entry["min"] <- list(if (is.na(lo)) NULL else signif(cnx_round_f32(lo), 9))
    entry["max"] <- list(if (is.na(hi)) NULL else signif(cnx_round_f32(hi), 9))
    if (is.list(f) && !is.null(f$by_type)) {
      entry$by_type <- cnx_trekker_by_type(f$by_type, nm)
    }
    entry$res <- cnx_write_array(
      st$tmp,
      sprintf("trekker/field.%s.f32", id),
      v,
      "f32"
    )
    out[[length(out) + 1L]] <- entry
  }
  out
}

# conf: a named list of per-nucleus numbers (integer ones stay integers).
cnx_trekker_conf <- function(st, conf, keep, n) {
  if (is.null(conf)) {
    return(NULL)
  }
  if (!is.list(conf) || is.null(names(conf)) || anyDuplicated(names(conf))) {
    cnx_trekker_bad("`conf` must be a named list")
  }
  parts <- list()
  for (nm in names(conf)) {
    v <- conf[[nm]]
    if (!is.numeric(v) || length(v) != n) {
      cnx_trekker_bad(sprintf(
        "`conf$%s` needs one number for each of the %d nuclei",
        nm,
        n
      ))
    }
    whole <- is.integer(v) ||
      (all(is.na(v) | v == floor(v)) && all(abs(v[!is.na(v)]) < CNX_I32_MAX))
    parts[[nm]] <- list(
      x = if (whole) as.integer(v[keep]) else as.numeric(v[keep]),
      dtype = if (whole) "i32" else "f32"
    )
  }
  # a 4-byte type each, so the parts line up in any order
  cnx_write_packed(st$tmp, "trekker/conf.bin", parts)
}

# A list of pictures under `dir` ("evidence" or "examples"); each element is
# list(<extra fields>, image = ). Returns the manifest entries.
cnx_trekker_pictures <- function(st, items, dir, extra, what) {
  if (is.null(items)) {
    return(list())
  }
  if (!is.list(items)) {
    cnx_trekker_bad(sprintf("`%s` must be a list", what))
  }
  out <- vector("list", length(items))
  for (i in seq_along(items)) {
    it <- items[[i]]
    pic <- cnx_trekker_picture(it$image, sprintf("%s[[%d]]", what, i))
    id <- cnx_id(i - 1L)
    res <- cnx_write_bytes(
      st$tmp,
      sprintf("trekker/%s/%s.%s", dir, id, pic$ext),
      pic$bytes,
      pic$type
    )
    out[[i]] <- c(lapply(extra, function(k) it[[k]]), list(res = res))
    names(out[[i]]) <- c(extra, "res")
  }
  out
}

# Each example is list(class = , n = , image = ): the class is written as
# text, the count as a number.
cnx_trekker_examples <- function(examples) {
  lapply(examples, function(e) {
    if (
      !is.list(e) ||
        length(e$class) != 1L ||
        is.na(e$class) ||
        !(is.null(e$n) || (is.numeric(e$n) && length(e$n) == 1L))
    ) {
      cnx_trekker_bad(
        "each example is list(class = one label, n = one number, image = )"
      )
    }
    list(class = as.character(e$class), n = e$n, image = e$image)
  })
}

cnx_w_add_trekker <- function(st) {
  function(
    barcodes,
    xy,
    umap,
    cluster,
    cell_type,
    fields = NULL,
    conf = NULL,
    qc = NULL,
    meta = NULL,
    moran = NULL,
    provenance = NULL,
    evidence = NULL,
    examples = NULL,
    image = NULL,
    preset = NULL
  ) {
    cnx_guard(st, "add_trekker()", {
      if (!is.null(st$parts$trekker)) {
        cnx_trekker_bad("Trekker was already written")
      }
      if (
        !is.character(barcodes) || anyNA(barcodes) || anyDuplicated(barcodes)
      ) {
        cnx_trekker_bad("`barcodes` must be unique cell names")
      }
      n_all <- length(barcodes)
      xy <- cnx_trekker_xy(xy, n_all, "xy")
      umap <- cnx_trekker_xy(umap, n_all, "umap")
      cluster <- cnx_trekker_labels(cluster, n_all, "cluster")
      cell_type <- cnx_trekker_labels(cell_type, n_all, "cell_type")
      row <- match(barcodes, st$cell_names)
      keep <- which(!is.na(row))
      if (!length(keep)) {
        cnx_trekker_bad("no barcode is the name of a cell of the data set")
      }
      if (length(keep) < n_all) {
        st$notes[["trekker_nuclei_not_in_dataset"]] <- n_all - length(keep)
      }
      cnx_claim_name(st, "trekker", "trekker")
      preset <- if (is.null(preset)) {
        NULL
      } else {
        cnx_section_presets(preset, "trekker image", CNX_ORIENTATION_KEYS)
      }
      if (!is.null(preset) && is.null(image)) {
        cnx_trekker_bad("`preset` is for the picture, and there is none")
      }

      entry <- list(
        n = length(keep),
        rows = cnx_write_array(
          st$tmp,
          "trekker/rows.u32",
          row[keep] - 1L,
          "u32"
        ),
        xy = cnx_write_array(st$tmp, "trekker/xy.f32", xy[keep, ], "f32"),
        umap = cnx_write_array(st$tmp, "trekker/umap.f32", umap[keep, ], "f32")
      )
      for (what in c("cluster", "type")) {
        v <- if (what == "cluster") cluster else cell_type
        entry[[what]] <- cnx_write_categorical(
          st,
          sprintf("trekker/%s", what),
          v[keep],
          "categorical-text",
          what,
          with_colors = FALSE
        )
      }
      entry$fields <- cnx_trekker_fields(st, fields, keep, n_all)
      entry["conf"] <- list(cnx_trekker_conf(st, conf, keep, n_all))
      pic <- NULL
      if (!is.null(image)) {
        pic <- cnx_section_image(st, "trekker", image, root = "trekker/img")
        entry$image <- pic
      } else {
        entry["image"] <- list(NULL)
      }
      entry["preset"] <- list(preset)
      shown <- barcodes[keep]
      ev <- lapply(evidence, function(e) {
        list(cell = match(e$barcode, shown) - 1L, image = e$image)
      })
      ev_ok <- vapply(ev, function(e) !is.na(e$cell), NA)
      if (!all(ev_ok)) {
        st$notes[["trekker_evidence_not_in_dataset"]] <- sum(!ev_ok)
      }
      entry$evidence <- cnx_trekker_pictures(
        st,
        ev[ev_ok],
        "evidence",
        "cell",
        "evidence"
      )
      entry$examples <- cnx_trekker_pictures(
        st,
        cnx_trekker_examples(examples),
        "examples",
        c("class", "n"),
        "examples"
      )
      info <- list(
        meta = meta,
        qc = qc,
        moran = moran,
        provenance = provenance
      )
      entry$info <- cnx_write_json(st$tmp, "trekker/info.json", info)
      st$parts$trekker <- entry
      invisible(NULL)
    })
  }
}
