#!/usr/bin/env Rscript
# S-09: output reference of the statistics pages, read from the OLD implementation.
#
# Usage:
#   Rscript tools/reference/capture_stats.R <repo root> <data set name> <path to .crb> <out dir>
#
# Writes one JSON file per page into <out dir> (tests/reference/stats/<data set>/):
#   groups, marker-genes, enriched-pathways, most-expressed-genes, trajectory,
#   immune-repertoire, data-info, extra-material
# Each file has the outputs of that page for two cell selections where the page
# depends on a selection: "all" (every cell) and "subset" (1,000 cells evenly
# spaced over the row numbers). Pages that do not use a selection in the old
# implementation (Groups, Marker genes, ...) say so in "selection".
#
# The numbers come from the old functions where they are plain functions
# (calculateTableAB(), formatTableAB(), compactViolinData() in inst/viewer/,
# extracted by name, never sourced as a whole) and from scRepertoire for the
# repertoire statistics the old page reproduces. Shiny code is not run.

suppressMessages({
  library(jsonlite)
  library(digest)
})

# ---- pulling plain functions out of the old Viewer ------------------------

# Evaluate the top-level `name <- function(...)` definitions of the old Viewer
# that the wanted functions need (transitively), into one environment.
load_old_functions <- function(root, wanted) {
  files <- list.files(
    file.path(root, "inst", "viewer"),
    pattern = "\\.R$",
    recursive = TRUE,
    full.names = TRUE
  )
  defs <- list()
  for (f in files) {
    exprs <- tryCatch(parse(f, keep.source = FALSE), error = function(e) NULL)
    for (e in exprs) {
      if (
        is.call(e) &&
          (identical(e[[1]], as.name("<-")) ||
            identical(e[[1]], as.name("="))) &&
          is.name(e[[2]]) &&
          is.call(e[[3]]) &&
          identical(e[[3]][[1]], as.name("function"))
      ) {
        defs[[as.character(e[[2]])]] <- e
      }
    }
  }
  need <- character()
  queue <- wanted
  while (length(queue)) {
    n <- queue[[1]]
    queue <- queue[-1]
    if (n %in% need || is.null(defs[[n]])) {
      next
    }
    need <- c(need, n)
    queue <- c(queue, intersect(all.names(defs[[n]][[3]]), names(defs)))
  }
  env <- new.env(parent = globalenv())
  for (n in need) {
    eval(defs[[n]], env)
  }
  env
}

# ---- table output --------------------------------------------------------

num <- function(x) as.numeric(format(x, digits = 12, scientific = FALSE))

col_out <- function(x) {
  if (is.factor(x)) {
    x <- as.character(x)
  }
  if (is.numeric(x)) {
    x <- ifelse(is.finite(x), num(x), NA)
  }
  as.vector(x)
}

# A table as columns. Up to `max_rows` rows are written in full; bigger tables
# give the row count, a per-column checksum and the first `head_rows` rows.
table_out <- function(df, max_rows = 400L, head_rows = 10L) {
  df <- as.data.frame(df, stringsAsFactors = FALSE)
  df <- df[, !vapply(df, is.list, NA), drop = FALSE]
  sig <- lapply(df, function(x) {
    if (is.numeric(x)) {
      v <- x[is.finite(x)]
      list(
        n_na = sum(!is.finite(x)),
        sum = num(sum(v)),
        min = if (length(v)) num(min(v)),
        max = if (length(v)) num(max(v))
      )
    } else {
      s <- as.character(x)
      s[is.na(s)] <- "\001NA"
      list(
        n_na = sum(is.na(x)),
        n_unique = length(unique(s)),
        md5 = digest(paste(s, collapse = "\n"), algo = "md5", serialize = FALSE)
      )
    }
  })
  out <- list(
    nrow = nrow(df),
    ncol = ncol(df),
    columns = colnames(df),
    checksums = sig
  )
  keep <- if (nrow(df) <= max_rows) {
    seq_len(nrow(df))
  } else {
    seq_len(min(head_rows, nrow(df)))
  }
  out[[if (nrow(df) <= max_rows) "data" else "head"]] <- lapply(
    df[keep, , drop = FALSE],
    col_out
  )
  out
}

safely <- function(expr, what) {
  tryCatch(expr, error = function(e) {
    list(error = paste(what, ":", conditionMessage(e)))
  })
}

write_page <- function(dir, page, value) {
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  path <- file.path(dir, paste0(page, ".json"))
  writeLines(
    toJSON(
      value,
      auto_unbox = TRUE,
      digits = NA,
      pretty = TRUE,
      null = "null",
      na = "null"
    ),
    path,
    useBytes = TRUE
  )
  invisible(path)
}

# ---- selections ----------------------------------------------------------

# 1,000 cells evenly spaced over the row numbers (all cells when fewer).
fixed_subset <- function(n, size = 1000L) {
  if (n <= size) seq_len(n) else unique(round(seq(1, n, length.out = size)))
}

# ---- pages ---------------------------------------------------------------

page_groups <- function(cb, f) {
  meta <- as.data.frame(cb$getMetaData(), stringsAsFactors = FALSE)
  groups <- cb$getGroups()
  groups <- groups[groups %in% colnames(meta)]
  sel <- list(all = seq_len(nrow(meta)), subset = fixed_subset(nrow(meta)))
  res <- list(
    selection = "none in the old page (all cells); `subset` is the reference for a selection-driven composition",
    groups = groups
  )
  if (length(groups) >= 2L) {
    a <- groups[1]
    b <- groups[2]
    res$pair <- c(a, b)
    res$composition <- lapply(sel, function(rows) {
      m <- meta[rows, c(a, b), drop = FALSE]
      long <- f$calculateTableAB(m, a, b, "long", FALSE)
      list(
        long_counts = table_out(long),
        wide_counts = table_out(f$formatTableAB(long, a, b, "wide", FALSE)),
        wide_percent = table_out(f$formatTableAB(long, a, b, "wide", TRUE))
      )
    })
  }
  if (length(groups) >= 1L) {
    g <- groups[1]
    res$metric_group <- g
    metrics <- intersect(
      c("nUMI", "nGene", "percent_mt", "percent_ribo"),
      colnames(meta)
    )
    res$metrics <- lapply(setNames(metrics, metrics), function(metric) {
      lapply(sel, function(rows) {
        t <- f$compactViolinData(
          meta[rows, c(g, metric), drop = FALSE],
          metric,
          g
        )
        table_out(attr(t, "cerebro_violin_summary", exact = TRUE)$stats)
      })
    })
  }
  res
}

page_stored_tables <- function(cb, kind) {
  res <- list(selection = "none (stored table shown as is)")
  if (kind == "marker") {
    for (m in cb$getMethodsForMarkerGenes()) {
      for (g in cb$getGroupsWithMarkerGenes(m)) {
        t <- cb$getMarkerGenes(m, g)
        res$tables[[paste(m, g, sep = "::")]] <- if (is.data.frame(t)) {
          table_out(t)
        } else {
          list(status = as.character(t))
        }
      }
    }
  } else if (kind == "pathways") {
    for (m in cb$getMethodsForEnrichedPathways()) {
      for (g in cb$getGroupsWithEnrichedPathways(m)) {
        t <- cb$getEnrichedPathways(m, g)
        res$tables[[paste(m, g, sep = "::")]] <- if (is.data.frame(t)) {
          table_out(t)
        } else {
          list(status = as.character(t))
        }
      }
    }
  } else if (kind == "most_expressed") {
    for (g in cb$getGroupsWithMostExpressedGenes()) {
      res$tables[[g]] <- table_out(cb$getMostExpressedGenes(g))
    }
  }
  if (is.null(res$tables)) {
    res$tables <- list()
  }
  res
}

page_extra <- function(cb) {
  res <- list(
    selection = "none",
    categories = safely(cb$getExtraMaterialCategories(), "categories")
  )
  tabs <- safely(cb$getNamesOfExtraTables(), "extra tables")
  res$tables <- list()
  if (is.character(tabs)) {
    for (nm in tabs) {
      res$tables[[nm]] <- table_out(cb$getExtraTable(nm))
    }
  }
  plots <- safely(cb$getNamesOfExtraPlots(), "extra plots")
  res$n_plots <- if (is.character(plots)) length(plots) else 0L
  res
}

page_data_info <- function(cb) {
  keep <- function(x) {
    x <- x[!grepl("date", names(x), ignore.case = TRUE)]
    lapply(x, function(v) {
      if (is.atomic(v) && length(v) <= 20L) {
        as.vector(v)
      } else {
        paste(class(v), length(v))
      }
    })
  }
  meta <- as.data.frame(cb$getMetaData(), stringsAsFactors = FALSE)
  list(
    selection = "none",
    n_cells = nrow(meta),
    n_genes = length(cb$getGeneNames()),
    experiment = keep(cb$getExperiment()),
    parameters = keep(cb$getParameters()),
    n_meta_columns = ncol(meta),
    groups = lapply(setNames(cb$getGroups(), cb$getGroups()), function(g) {
      length(cb$getGroupLevels(g))
    }),
    projections = cb$availableProjections(),
    spatial = cb$availableSpatial(),
    has_immune = length(cb$getImmuneRepertoire()) > 0L,
    trajectories = safely(
      unlist(lapply(cb$getMethodsForTrajectories(), function(m) {
        paste(m, cb$getNamesOfTrajectories(m), sep = "::")
      })),
      "trajectories"
    )
  )
}


# Immune repertoire: per-sample clonotype statistics (plain counting) and the
# scRepertoire tables the old page's plots reproduce (clonalAbundance,
# clonalHomeostasis, clonalDiversity at a fixed seed). The old page does not use
# the cell selection (it works on samples), so only "all" is recorded, plus a
# "subset" of the same statistics on the fixed 1,000-cell selection.
immune_stats <- function(ir) {
  ir <- ir[vapply(ir, nrow, 1L) > 0L]
  if (!length(ir)) {
    return(data.frame(sample = character(), n_cells = integer()))
  }
  per <- lapply(names(ir), function(nm) {
    d <- ir[[nm]]
    aa <- d$CTaa[!is.na(d$CTaa) & d$CTaa != "NA"]
    tab <- sort(table(aa), decreasing = TRUE)
    tab <- tab[order(-as.integer(tab), names(tab), method = "radix")]
    data.frame(
      sample = nm,
      n_cells = nrow(d),
      n_with_clonotype = length(aa),
      n_clonotypes = length(tab),
      top_clonotype = if (length(tab)) names(tab)[1] else NA_character_,
      top_count = if (length(tab)) as.integer(tab[1]) else 0L,
      singletons = sum(tab == 1L),
      stringsAsFactors = FALSE
    )
  })
  per <- do.call(rbind, per)
  per <- per[order(per$sample, method = "radix"), ]
  rownames(per) <- NULL
  per
}

page_immune <- function(cb) {
  ir <- cb$getImmuneRepertoire()
  if (!length(ir)) {
    return(list(selection = "none", available = FALSE))
  }
  cells <- as.character(cb$getCellNames())
  keep_cells <- cells[fixed_subset(length(cells))]
  restrict <- function(x) {
    out <- lapply(x, function(d) d[d$barcode %in% keep_cells, , drop = FALSE])
    out[vapply(out, nrow, 1L) > 0L]
  }
  chains <- list(all = ir, subset = restrict(ir))
  res <- list(
    selection = "the old page works on samples, not on a cell selection; `subset` is the reference when a selection restricts the cells",
    available = TRUE,
    n_samples = length(ir),
    n_rows = sum(vapply(ir, nrow, 1L)),
    receptors = list(TCR = length(cb$getTCR()), BCR = length(cb$getBCR()))
  )
  res$per_sample <- lapply(chains, function(x) table_out(immune_stats(x)))
  if (requireNamespace("scRepertoire", quietly = TRUE)) {
    res$screpertoire_version <- as.character(utils::packageVersion(
      "scRepertoire"
    ))
    sc <- function(fun, ..., data) {
      set.seed(1L)
      suppressMessages(suppressWarnings(fun(
        data,
        cloneCall = "aa",
        exportTable = TRUE,
        ...
      )))
    }
    res$abundance <- lapply(chains, function(x) {
      safely(
        table_out(sc(scRepertoire::clonalAbundance, data = x)),
        "clonalAbundance"
      )
    })
    res$homeostasis <- lapply(chains, function(x) {
      safely(
        table_out(sc(scRepertoire::clonalHomeostasis, data = x)),
        "clonalHomeostasis"
      )
    })
    res$diversity <- lapply(chains, function(x) {
      safely(
        table_out(sc(scRepertoire::clonalDiversity, n.boots = 3, data = x)),
        "clonalDiversity"
      )
    })
  }
  res
}


# Trajectory: per (method, name) the states-by-group composition, the
# pseudotime summary per state and the metric summaries per state, for all
# trajectory cells and for the fixed 1,000-cell subset restricted to them.
page_trajectory <- function(cb, f) {
  methods <- cb$getMethodsForTrajectories()
  if (!length(methods)) {
    return(list(selection = "none", available = FALSE))
  }
  meta <- as.data.frame(cb$getMetaData(), stringsAsFactors = FALSE)
  names_all <- as.character(meta$cell_barcode)
  subset_names <- names_all[fixed_subset(nrow(meta))]
  group <- cb$getGroups()[1]
  res <- list(
    selection = "all trajectory cells; `subset` = the fixed 1,000-cell selection restricted to them",
    available = TRUE,
    group = group,
    trajectories = list()
  )
  for (m in methods) {
    for (nm in cb$getNamesOfTrajectories(m)) {
      tr <- cb$getTrajectory(m, nm)
      cells <- rownames(tr$meta)
      joined <- cbind(
        meta[match(cells, names_all), , drop = FALSE],
        state = tr$meta$state,
        pseudotime = tr$meta$pseudotime
      )
      by_sel <- list(
        all = seq_len(nrow(joined)),
        subset = which(cells %in% subset_names)
      )
      out <- lapply(by_sel, function(rows) {
        d <- joined[rows, , drop = FALSE]
        long <- f$calculateTableAB(
          d[, c("state", group), drop = FALSE],
          "state",
          group,
          "long",
          FALSE
        )
        pt <- do.call(
          rbind,
          lapply(split(d$pseudotime, as.character(d$state)), function(x) {
            x <- x[is.finite(x)]
            data.frame(
              n = length(x),
              mean = mean(x),
              median = stats::median(x),
              min = min(x),
              max = max(x)
            )
          })
        )
        pt <- cbind(state = rownames(pt), pt)
        metrics <- intersect(
          c("nUMI", "nGene", "percent_mt", "percent_ribo"),
          colnames(d)
        )
        list(
          n_cells = nrow(d),
          states_by_group_long = table_out(long),
          states_by_group_wide = table_out(f$formatTableAB(
            long,
            "state",
            group,
            "wide",
            FALSE
          )),
          pseudotime_by_state = table_out(pt[
            order(pt$state, method = "radix"),
          ]),
          metrics_by_state = lapply(
            setNames(metrics, metrics),
            function(metric) {
              t <- f$compactViolinData(
                d[, c("state", metric), drop = FALSE],
                metric,
                "state"
              )
              table_out(attr(t, "cerebro_violin_summary", exact = TRUE)$stats)
            }
          )
        )
      })
      out$edges <- if (is.data.frame(tr$edges)) table_out(tr$edges) else NULL
      res$trajectories[[paste(m, nm, sep = "::")]] <- out
    }
  }
  res
}

# ---- main ----------------------------------------------------------------

main <- function() {
  args <- commandArgs(trailingOnly = TRUE)
  stopifnot(length(args) == 4L)
  repo <- args[1]
  suppressMessages({
    pkgload::load_all(repo, quiet = TRUE)
    library(dplyr)
  })
  f <- load_old_functions(
    repo,
    c("calculateTableAB", "formatTableAB", "compactViolinData")
  )
  cb <- readCerebro(args[3])
  out <- args[4]
  write_page(out, "groups", safely(page_groups(cb, f), "groups"))
  write_page(
    out,
    "marker-genes",
    safely(page_stored_tables(cb, "marker"), "marker")
  )
  write_page(
    out,
    "enriched-pathways",
    safely(page_stored_tables(cb, "pathways"), "pathways")
  )
  write_page(
    out,
    "most-expressed-genes",
    safely(page_stored_tables(cb, "most_expressed"), "most expressed")
  )
  write_page(out, "extra-material", safely(page_extra(cb), "extra"))
  write_page(out, "trajectory", safely(page_trajectory(cb, f), "trajectory"))
  write_page(out, "immune-repertoire", safely(page_immune(cb), "immune"))
  write_page(out, "data-info", safely(page_data_info(cb), "data info"))
  cat(sprintf("%s: %d files\n", out, length(list.files(out))))
  # A page that failed is written as {"error": ...}; that must not pass as a
  # reference, so the run fails (the files stay for inspection).
  failed <- Filter(
    function(p) {
      any(grepl(
        "\"error\"",
        readLines(file.path(out, p), warn = FALSE),
        fixed = TRUE
      ))
    },
    list.files(out)
  )
  if (length(failed)) {
    cat("FAILED pages:", failed, "\n", file = stderr())
    quit(status = 1L)
  }
}

if (
  sys.nframe() == 0L &&
    !interactive() &&
    !identical(Sys.getenv("CNX_CAPTURE_NO_MAIN"), "1")
) {
  main()
}
