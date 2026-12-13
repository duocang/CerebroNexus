# Most expressed genes (spec 7.3, features/most-expressed-genes.md): what the
# page can show for a grouping variable. Two quantities, kept apart:
# the stored score of the data set's own table, and the mean expression of each
# gene in each group, which is read from the group statistics.

VAPP_MOSTEXPR_STORED <- "stored"
VAPP_MOSTEXPR_MEAN <- "mean"

# The Info text, as the old page had it.
vapp_mostexpr_info <- function() {
  paste0(
    "Table showing gene expression statistics for each group. These lists can ",
    "help to identify/verify the dominant cell types.",
    "<h4>Expression metrics</h4>",
    "<b>Stored expression score (pct)</b><br>",
    "Values are shown as stored, without percentage conversion. The generating ",
    "methods use pct for different quantities: getMostExpressedGenes stores a ",
    "gene's fraction of total transcript counts (0\u20131), while ",
    "convertSeuratToCerebro can store the percentage of cells with nonzero ",
    "expression (0\u2013100). These quantities are not interchangeable. The ",
    "table does not identify which definition was used; consult the data set's ",
    "analysis documentation before interpreting the values.<br>",
    "<br>",
    "<b>Mean expression</b><br>",
    "The average normalized expression level of each gene across all cells in ",
    "each group. Higher values indicate genes with stronger overall expression ",
    "in the group.<br>",
    vapp_result_show_all_info(),
    "<br>",
    "<em>Columns can be re-ordered by dragging their respective header.</em>"
  )
}

# What each stored `metric` says about the score column. A table that does not
# declare its metric gets the old page's sentence, which says the definition
# is not known; one that does gets what it is.
vapp_mostexpr_describe <- function(metric) {
  switch(
    metric %||% "",
    share_of_expression = paste(
      "Each gene's mean expression in the group as a share of the summed mean",
      "expression of all genes (0 to 1). Shown as stored."
    ),
    mean = "The mean expression of each gene in the group. Shown as stored.",
    pct = "The percentage of cells of the group that express the gene. Shown as stored.",
    paste(
      "Gene-ranking values as stored in this data set. The definition and",
      "scale of pct depend on the generating method; check the data set's",
      "analysis documentation. Values are shown without percentage conversion."
    )
  )
}

vapp_mostexpr_mean_note <- function() {
  paste(
    "Average expression level per gene. Calculated from normalized read counts",
    "across all cells in each group."
  )
}

# The formula under the note of the mean expression.
vapp_mostexpr_mean_formula <- function() {
  "Mean Expression = \u03a3(counts) / (Total cells in group)"
}

# The stored tables of the page: the grouping variables that have one with
# rows, and the table's declared metric.
vapp_mostexpr_stored_index <- function(dataset) {
  tabs <- Filter(
    function(t) identical(t[["kind"]], "most_expressed_genes"),
    dataset$manifest[["tables"]]
  )
  data.frame(
    group = vapply(tabs, function(t) as.character(t[["key"]][["group"]]), ""),
    status = vapply(tabs, function(t) t[["status"]] %||% "ok", ""),
    n_rows = vapply(
      tabs,
      function(t) as.integer(t[["n_rows"]] %||% NA_integer_),
      0L
    ),
    metric = vapply(tabs, function(t) t[["metric"]] %||% NA_character_, ""),
    stringsAsFactors = FALSE
  )
}

# The first feature space is the one the group statistics are read from.
vapp_mostexpr_space <- function(dataset) {
  dataset$manifest[["expression"]][[1L]]
}

# The grouping variables the first feature space has group statistics for.
vapp_mostexpr_mean_groups <- function(dataset) {
  space <- vapp_mostexpr_space(dataset)
  if (is.null(space)) {
    return(character())
  }
  have <- vapply(space[["groupstats"]] %||% list(), function(s) s[["id"]], "")
  metas <- dataset$manifest[["meta"]]
  keep <- vapply(
    metas,
    function(m) identical(m[["kind"]], "categorical") && m[["id"]] %in% have,
    NA
  )
  vapply(metas[keep], function(m) m[["name"]], "")
}

vapp_mostexpr_groups <- function(dataset) {
  index <- vapp_mostexpr_stored_index(dataset)
  stored <- index$group[
    index$status == "ok" & (is.na(index$n_rows) | index$n_rows > 0L)
  ]
  unique(c(stored, vapp_mostexpr_mean_groups(dataset)))
}

# The metrics a grouping variable has, as labels to values.
vapp_mostexpr_metrics <- function(dataset, group) {
  index <- vapp_mostexpr_stored_index(dataset)
  out <- character()
  if (
    any(
      index$group == group &
        index$status == "ok" &
        (is.na(index$n_rows) | index$n_rows > 0L)
    )
  ) {
    out <- c(out, "Stored expression score (pct)" = VAPP_MOSTEXPR_STORED)
  }
  if (group %in% vapp_mostexpr_mean_groups(dataset)) {
    out <- c(out, "Mean expression" = VAPP_MOSTEXPR_MEAN)
  }
  out
}

# The rows of the long table of a genes x levels matrix for the given levels:
# within a level the genes by value, the largest first, equal values in the
# order of the genes. A level with no finite value has no rows.
vapp_mostexpr_long <- function(matrix, levels = colnames(matrix)) {
  genes <- rownames(matrix)
  parts <- lapply(levels, function(level) {
    value <- as.numeric(matrix[, level])
    at <- order(-value, seq_along(value))
    at <- at[is.finite(value[at])]
    data.frame(
      group = rep.int(level, length(at)),
      gene = genes[at],
      value = value[at],
      stringsAsFactors = FALSE
    )
  })
  if (!length(parts)) {
    return(data.frame(
      group = character(),
      gene = character(),
      value = numeric(),
      stringsAsFactors = FALSE
    ))
  }
  do.call(rbind, parts)
}

# The mean expression of every gene in every level of `group`, as a table made
# one level at a time (the whole table of a big data set has millions of rows).
vapp_mostexpr_mean_table <- function(dataset, group) {
  space <- vapp_mostexpr_space(dataset)
  matrix <- dataset$group_stats(group, "mean", expr = space[["name"]])
  has_values <- apply(matrix, 2L, function(x) any(is.finite(x)))
  levels <- colnames(matrix)[has_values]
  vapp_lazy_table(levels, function(subgroup) {
    long <- vapp_mostexpr_long(matrix, subgroup %||% levels)
    names(long)[[3L]] <- "Mean expression"
    long
  })
}

# The stored table, or the status that stands for it.
vapp_mostexpr_stored_table <- function(dataset, group) {
  dataset$table("most_expressed_genes", list(group = group))
}

vapp_mostexpr_source <- function() {
  list(
    kind = "most_expressed_genes",
    title = "Most expressed genes",
    info = vapp_mostexpr_info(),
    labels = c(first = "Grouping variable", second = "Expression metric:"),
    # the grouping variable is in the toolbar, the metric in the box; the only
    # switch is the one that shows all subgroups
    toolbar = "first",
    switches = "show_all",
    messages = list(
      no_methods = "No stored expression summaries available.",
      not_included = paste(
        "Expression summaries are not included in this data set.",
        "Choose a data set with stored expression summaries."
      ),
      no_groups = paste(
        "This grouping variable has no stored expression summary.",
        "Choose another grouping variable."
      ),
      no_results = paste(
        "This grouping variable has no stored expression summary.",
        "Choose another grouping variable."
      )
    ),
    statuses = list(),
    first = vapp_mostexpr_groups,
    second = vapp_mostexpr_metrics,
    read = function(ds, a, b) {
      if (identical(b, VAPP_MOSTEXPR_MEAN)) {
        vapp_mostexpr_mean_table(ds, a)
      } else {
        vapp_mostexpr_stored_table(ds, a)
      }
    },
    group_of = function(a, b) a,
    progress = NULL,
    hide_long = FALSE,
    formula = function(ds, a, b) {
      if (identical(b, VAPP_MOSTEXPR_MEAN)) vapp_mostexpr_mean_formula() else ""
    },
    note = function(ds, a, b) {
      if (identical(b, VAPP_MOSTEXPR_MEAN)) {
        return(vapp_mostexpr_mean_note())
      }
      index <- vapp_mostexpr_stored_index(ds)
      vapp_mostexpr_describe(index$metric[match(a, index$group)])
    },
    # a stored score is not formatted: it could be a share or a percentage
    format_allowed = function(ds, a, b) identical(b, VAPP_MOSTEXPR_MEAN),
    rename = function(table, a, b) {
      if (identical(b, VAPP_MOSTEXPR_STORED) && ncol(table) >= 3L) {
        names(table)[[ncol(table)]] <- "Stored score"
      }
      table
    },
    hide = function(table) character(),
    stem = function(a, b) {
      vapp_result_file_stem(
        if (identical(b, VAPP_MOSTEXPR_MEAN)) {
          "mean_expression"
        } else {
          "stored_expression_score"
        },
        a
      )
    }
  )
}
