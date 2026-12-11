# Writer method for the immune repertoire (spec 4.9): add_immune().
#
# What the browser needs for the clonal projection is a clone id for each cell
# that has a receptor, under each of the four clone definitions (gene,
# nucleotide, amino acid, strict). The clone size is a count of those ids, so it
# is not stored. What only the R statistics pages read (every row of every
# sample, with the V/J genes and CDR3s) goes to `tables/` as one table per
# sample, as scRepertoire made it.

CNX_IMMUNE_COLUMNS <- c(
  gene = "CTgene",
  nt = "CTnt",
  aa = "CTaa",
  strict = "CTstrict"
)
CNX_IMMUNE_CHAINS <- list(
  TCR = c("TRA", "TRB", "TRG", "TRD"),
  BCR = c("IGH", "IGK", "IGL")
)

# The expansion levels of the clonal projection (spec 4.9): the clone size is
# in the first level whose upper bound it does not pass. Shared with the
# Viewer's Clonal UMAP and the Linked views clone panel.
CNX_CLONE_BINS <- data.frame(
  level = c("Single", "Small", "Medium", "Large", "Hyperexpanded"),
  upper = c(1, 5, 20, 100, Inf),
  color = c("#c7dcf0", "#8bb8de", "#5e9bc7", "#2f6fd6", "#1d4ea0"),
  stringsAsFactors = FALSE
)
CNX_CLONE_OTHER_COLOR <- "#D9D9D9"

cnx_immune_frames <- function(repertoire) {
  bad <- function(why) {
    cnx_abort(paste("immune repertoire:", why), class = "cnx_bad_immune")
  }
  if (is.data.frame(repertoire)) {
    if (!"sample" %in% names(repertoire)) {
      bad("a single table needs a `sample` column")
    }
    repertoire <- split(repertoire, as.character(repertoire[["sample"]]))
  }
  if (!is.list(repertoire) || !length(repertoire)) {
    bad("`repertoire` must be a list of tables, one per sample")
  }
  nm <- names(repertoire)
  if (is.null(nm) || anyNA(nm) || any(!nzchar(nm)) || anyDuplicated(nm)) {
    bad("the tables need unique, non-empty sample names")
  }
  for (i in seq_along(repertoire)) {
    f <- repertoire[[i]]
    if (!is.data.frame(f) || !"barcode" %in% names(f)) {
      bad(sprintf(
        "sample %s: must be a data frame with a `barcode` column",
        deparse(nm[i])
      ))
    }
    if (!any(names(f) %in% CNX_IMMUNE_COLUMNS)) {
      bad(sprintf(
        "sample %s: has none of %s",
        deparse(nm[i]),
        paste(CNX_IMMUNE_COLUMNS, collapse = ", ")
      ))
    }
  }
  repertoire
}

# All rows of all samples as one table of the columns that matter.
cnx_immune_rows <- function(frames, cell_names) {
  pick <- function(f, col) {
    if (col %in% names(f)) {
      as.character(f[[col]])
    } else {
      rep(NA_character_, nrow(f))
    }
  }
  rows <- do.call(
    rbind,
    lapply(names(frames), function(s) {
      f <- frames[[s]]
      data.frame(
        sample = rep(s, nrow(f)),
        barcode = pick(f, "barcode"),
        CTgene = pick(f, "CTgene"),
        CTnt = pick(f, "CTnt"),
        CTaa = pick(f, "CTaa"),
        CTstrict = pick(f, "CTstrict"),
        stringsAsFactors = FALSE
      )
    })
  )
  rows$cell <- match(rows$barcode, cell_names)
  rows
}

# "TCR" or "BCR" for each row, from CTstrict, else CTgene. A row that names
# chains of both is a TCR; one that names none is NA.
cnx_immune_receptor <- function(rows) {
  ref <- ifelse(
    is.na(rows$CTstrict) | !nzchar(rows$CTstrict),
    rows$CTgene,
    rows$CTstrict
  )
  u <- unique(ref)
  has <- function(chains) {
    Reduce(`|`, lapply(chains, function(ch) grepl(ch, u, fixed = TRUE)), FALSE)
  }
  kind <- ifelse(
    has(CNX_IMMUNE_CHAINS$TCR),
    "TCR",
    ifelse(has(CNX_IMMUNE_CHAINS$BCR), "BCR", NA_character_)
  )
  kind[match(ref, u)]
}

# Clone ids of one definition for the cells of `cells` (ascending rows): the
# clone of a cell is the one on its first row (table order) where the column is
# not empty. NA where it has none. Ids count from 0 in the order of the cells.
cnx_immune_clone_ids <- function(values, cell, cells) {
  ok <- !is.na(values) & nzchar(values) & !is.na(cell)
  ids <- rep(NA_integer_, length(cells))
  if (!any(ok)) {
    return(list(ids = ids, n = 0L))
  }
  v <- values[ok]
  cl <- cell[ok]
  first <- !duplicated(cl)
  v <- v[first]
  cl <- cl[first]
  at <- match(cl, cells)
  ord <- order(at)
  v <- v[ord]
  at <- at[ord]
  code <- match(v, unique(v)) - 1L
  ids[at] <- code
  list(ids = ids, n = max(code) + 1L)
}

cnx_w_add_immune <- function(st) {
  function(repertoire) {
    cnx_guard(st, "add_immune()", {
      if (!is.null(st$parts$immune)) {
        cnx_abort(
          "an immune repertoire was already written",
          class = "cnx_bad_immune"
        )
      }
      frames <- cnx_immune_frames(repertoire)
      rows <- cnx_immune_rows(frames, st$cell_names)
      kind <- cnx_immune_receptor(rows)
      lost <- sum(is.na(rows$cell))
      if (lost) {
        st$notes[["immune_rows_not_in_dataset"]] <- lost
      }
      mixed <- sum(
        !is.na(kind) &
          kind == "TCR" &
          !is.na(rows$CTgene) &
          grepl("IG[HKL]", rows$CTgene)
      )
      if (mixed) {
        st$notes[["immune_rows_with_both_receptors"]] <- mixed
      }
      receptors <- list()
      for (r in c("TCR", "BCR")) {
        use <- !is.na(kind) & kind == r & !is.na(rows$cell)
        if (!any(use)) {
          next
        }
        sub <- rows[use, , drop = FALSE]
        cols <- list()
        any_clone <- rep(FALSE, nrow(sub))
        for (d in names(CNX_IMMUNE_COLUMNS)) {
          v <- sub[[CNX_IMMUNE_COLUMNS[[d]]]]
          any_clone <- any_clone | (!is.na(v) & nzchar(v))
        }
        if (!any(any_clone)) {
          next
        }
        cells <- sort(unique(sub$cell[any_clone]))
        rid <- sprintf("%03d", length(receptors))
        cnx_claim_name(st, "immune", r)
        entry <- list(
          id = rid,
          receptor = r,
          n = length(cells),
          chains = I(cnx_immune_chains(sub$CTgene, r)),
          n_clones = list(),
          rows = cnx_write_array(
            st$tmp,
            sprintf("immune/%s/rows.u32", rid),
            cells - 1L,
            "u32"
          ),
          clones = list()
        )
        for (d in names(CNX_IMMUNE_COLUMNS)) {
          made <- cnx_immune_clone_ids(
            sub[[CNX_IMMUNE_COLUMNS[[d]]]],
            sub$cell,
            cells
          )
          entry$n_clones[[d]] <- made$n
          entry$clones[[d]] <- cnx_write_array(
            st$tmp,
            sprintf("immune/%s/clone_%s.i32", rid, d),
            made$ids,
            "i32"
          )
        }
        receptors[[length(receptors) + 1L]] <- entry
      }
      if (!length(receptors)) {
        cnx_abort(
          "no row of the repertoire has a receptor and belongs to a cell of the data set",
          class = "cnx_bad_immune"
        )
      }
      for (s in names(frames)) {
        cnx_table_add(st, "immune_repertoire", list(sample = s), frames[[s]])
      }
      st$parts$immune <- list(
        samples = I(names(frames)),
        receptors = receptors
      )
      invisible(NULL)
    })
  }
}

cnx_immune_chains <- function(genes, receptor) {
  u <- unique(genes[!is.na(genes)])
  chains <- CNX_IMMUNE_CHAINS[[receptor]]
  chains[vapply(chains, function(ch) any(grepl(ch, u, fixed = TRUE)), NA)]
}
