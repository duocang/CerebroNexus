# HLA and TCR motifs: the module (spec 7.3). `dataset`, `selection` and `palette`
# are reactives; the page works on the samples of the data set and ignores the
# selection of cells. What the page keeps is what its controls hold; the typing
# an upload gives is kept for the session only, and goes when the data set
# changes (samples are matched by name, so typing of another cohort could
# otherwise attach to samples that happen to be called the same).

# The most features the "Locked feature" control lists at a time; the search
# box narrows the rest.
VAPP_HLA_FEATURE_LIMIT <- 300L

# A table of the page. `dom` has the line that says how many rows there are:
# the probe reads the table from it.
vapp_hla_datatable <- function(
  table,
  page_length = 10L,
  headers = NULL
) {
  table <- as.data.frame(table, stringsAsFactors = FALSE, check.names = FALSE)
  DT::datatable(
    table,
    rownames = FALSE,
    selection = "none",
    class = "stripe compact nowrap",
    colnames = if (is.null(headers)) names(table) else headers,
    options = list(
      dom = "tip",
      pageLength = page_length,
      scrollX = TRUE,
      deferRender = TRUE,
      autoWidth = FALSE,
      language = list(emptyTable = "No rows to show."),
      columnDefs = list(list(
        targets = "_all",
        render = DT::JS("function(d){return d === null ? '' : d;}")
      ))
    )
  )
}

# A table that is drawn once from the rows it has and then only has its rows
# swapped (HLA-029): the page the reader is on stays when a feature changes.
# (DT swaps rows in place only for a table that pages on the server.)
# `data` is a reactive of a table with the columns of `skeleton`; `headers` a
# reactive (or NULL) of its column names.
vapp_hla_live_table <- function(
  output,
  session,
  id,
  data,
  skeleton,
  headers = NULL,
  page_length = 10L
) {
  output[[id]] <- DT::renderDT(
    {
      now <- tryCatch(shiny::isolate(data()), error = function(e) skeleton)
      vapp_hla_datatable(
        now,
        page_length,
        if (is.null(headers)) NULL else headers()
      )
    }
  )
  shiny::observeEvent(
    data(),
    DT::replaceData(
      DT::dataTableProxy(id, session = session),
      data(),
      resetPaging = FALSE,
      rownames = FALSE
    ),
    ignoreInit = TRUE
  )
  invisible(id)
}

VAPP_HLA_SUMMARY_SKELETON <- data.frame(
  "HLA status" = character(),
  "Analysis units" = integer(),
  "Units with feature" = integer(),
  "Observed feature prevalence" = character(),
  check.names = FALSE,
  stringsAsFactors = FALSE
)
VAPP_HLA_BREADTH_SKELETON <- data.frame(
  analysis_unit = character(),
  unit_type = character(),
  hla_status = character(),
  feature_present = logical(),
  n_cells = integer(),
  n_feature_cells = integer(),
  n_unique_clonotypes = integer(),
  n_feature_clonotypes = integer(),
  unique_clonotype_fraction = numeric(),
  cell_fraction = numeric(),
  stringsAsFactors = FALSE
)

# The column names of the breadth table for what one row of the data set is.
vapp_hla_breadth_headers <- function(unit) {
  noun <- gsub(" ", "_", unit, fixed = TRUE)
  headers <- names(VAPP_HLA_BREADTH_SKELETON)
  headers[headers == "n_cells"] <- sprintf("n_%ss", noun)
  headers[headers == "n_feature_cells"] <- sprintf("n_feature_%ss", noun)
  headers[headers == "cell_fraction"] <- sprintf("%s_fraction", noun)
  headers
}

vapp_hla_server <- function(
  id,
  dataset,
  selection,
  palette,
  config = list()
) {
  shiny::moduleServer(id, function(input, output, session) {
    uploads <- isTRUE(config$upload_ui)
    open_ds <- function() {
      ds <- dataset()
      shiny::req(ds)
      ds
    }
    fingerprint <- shiny::reactive(open_ds()$fingerprint)
    info <- shiny::reactive(vapp_hla_info(open_ds()))
    samples <- shiny::reactive(info()$samples)
    tab <- shiny::reactive(vapp_pick(
      input$tab,
      vapply(VAPP_HLA_TABS, function(t) t$id, "")
    ))

    # --- the typing: the one the data set keeps, or the one a visitor gave
    override <- shiny::reactiveVal(NULL)
    upload_message <- shiny::reactiveVal("")
    shiny::observeEvent(fingerprint(), {
      if (!is.null(override())) {
        upload_message(
          "Data set changed - the uploaded HLA typing was cleared."
        )
      }
      override(NULL)
    })
    shiny::observeEvent(input$upload, {
      if (!uploads) {
        return()
      }
      f <- input$upload
      read <- vapp_hla_read_upload(f$datapath, f$name, input$source_type)
      override(read$typing)
      upload_message(
        read$error %||%
          sprintf(
            "Loaded %d alleles for %d samples (session only).",
            length(unique(read$typing$allele)),
            length(unique(read$typing$sample))
          )
      )
    })
    shiny::observeEvent(input$clear, {
      if (uploads) {
        override(NULL)
        upload_message("Session HLA override cleared.")
      }
    })
    stored <- shiny::reactive(vapp_hla_stored_typing(open_ds()))
    typing <- shiny::reactive({
      now <- override()
      if (is.data.frame(now) && nrow(now)) now else stored()
    })
    has_typing <- shiny::reactive({
      t <- typing()
      is.data.frame(t) && nrow(t) > 0L
    })

    # --- the controls follow the data set
    chain_names <- shiny::reactive(names(info()$chains))
    shiny::observeEvent(chain_names(), {
      choices <- chain_names()
      shiny::updateSelectInput(
        session,
        "chain",
        choices = choices,
        selected = vapp_first_choice(choices) %||% character()
      )
    })
    chain <- shiny::reactive(vapp_pick(input$chain, chain_names()))
    allele_choices <- shiny::reactive({
      if (!has_typing()) {
        return(vapp_hla_allele_choices(vapp_hla_allele_summary(NULL, NULL)))
      }
      vapp_hla_allele_choices(vapp_hla_allele_summary(typing(), samples()))
    })
    shiny::observeEvent(allele_choices(), {
      choices <- allele_choices()
      keep <- isTRUE(input$allele %in% choices$allele)
      shiny::updateSelectInput(
        session,
        "allele",
        choices = stats::setNames(choices$allele, choices$label),
        selected = if (keep) input$allele else vapp_first_choice(choices$allele)
      )
    })
    allele <- shiny::reactive(vapp_pick(input$allele, allele_choices()$allele))

    # --- the analysis package (ST-12): the smallest motif size opens at the
    # one the data set chose for the chain, and follows the chain
    entry <- shiny::reactive(info()$chains[[shiny::req(chain())]])
    # A click in Motif Network hands off one snapshot. If it changes the
    # chain, wait for that select to acknowledge it before setting the size.
    export_state <- new.env(parent = emptyenv())
    network_min <- shiny::reactiveVal(NULL)
    shiny::observeEvent(fingerprint(), network_min(NULL))
    apply_export <- function(request) {
      shiny::updateCheckboxInput(session, "pkg_isolated", value = request$isolated)
      shiny::updateNumericInput(session, "pkg_min", value = vapp_hla_min_nodes(request$min))
    }
    # The first visit can deliver the click before the statistics module
    # receives its data set. Wait for both, then consume the click once.
    shiny::observeEvent(list(input$network_settings, fingerprint()), {
      text <- input$network_settings
      if (!is.character(text) || length(text) != 1L || is.na(text) || nchar(text) > 512L) {
        return()
      }
      if (!nzchar(text) || identical(export_state$seen, text)) return()
      request <- tryCatch(jsonlite::parse_json(text), error = function(e) NULL)
      if (!is.list(request) ||
          !identical(request$fingerprint, fingerprint()) ||
          !is.character(request$chain_id) || length(request$chain_id) != 1L ||
          !is.numeric(request$min) || length(request$min) != 1L ||
          !is.finite(request$min) || !is.logical(request$isolated) ||
          length(request$isolated) != 1L || is.na(request$isolated)) {
        return()
      }
      # The browser identifies a chain by its manifest id, the R select
      # uses its display name. Resolve it only inside this data set.
      ids <- vapply(info()$chains, function(ch) ch[["id"]], "")
      at <- match(request$chain_id, ids)
      if (is.na(at)) return()
      export_state$seen <- text
      request$chain <- names(ids)[[at]]
      network_min(list(chain = request$chain, size = vapp_hla_min_nodes(request$min)))
      export_state$request <- NULL
      if (!identical(chain(), request$chain)) {
        if (isTRUE(request$download)) export_state$request <- request
        shiny::updateSelectInput(session, "chain", selected = request$chain)
      } else if (isTRUE(request$download)) {
        apply_export(request)
      }
    }, priority = -1)
    shiny::observeEvent(entry(), {
      request <- export_state$request
      export_state$request <- NULL
      if (!is.null(request) && identical(request$fingerprint, fingerprint()) &&
          identical(request$chain, chain())) {
        apply_export(request)
      } else {
        shiny::updateNumericInput(
          session,
          "pkg_min",
          value = vapp_hla_min_nodes(entry()[["default_min_nodes"]])
        )
      }
    })

    # --- the features of the network of the chain, from the network of all cells
    associations <- shiny::reactive(identical(tab(), "associations"))
    catalog <- shiny::reactive({
      shiny::req(associations(), has_typing())
      entry <- info()$chains[[shiny::req(chain())]]
      settings <- network_min()
      minimum <- if (identical(settings$chain, chain())) settings$size
      vapp_hla_catalog(open_ds(), entry, minimum)
    })
    feature_type <- shiny::reactive(
      vapp_pick(input$feature_type, c("motif", "node"))
    )
    feature_choices <- shiny::reactive({
      vapp_hla_feature_choices(catalog(), feature_type(), info()$by_v)
    })
    shown_features <- shiny::reactive({
      choices <- feature_choices()
      query <- tolower(trimws(input$search %||% ""))
      if (nzchar(query)) {
        choices <- choices[grepl(query, tolower(names(choices)), fixed = TRUE)]
      }
      utils::head(choices, VAPP_HLA_FEATURE_LIMIT)
    })
    shiny::observeEvent(shown_features(), {
      choices <- shown_features()
      keep <- isTRUE(input$feature %in% choices)
      shiny::updateSelectInput(
        session,
        "feature",
        choices = choices,
        selected = if (keep) {
          input$feature
        } else {
          vapp_first_choice(unname(choices))
        }
      )
    })
    # the feature the control holds, as rows of the catalogue; while the type
    # has changed and the control still holds the old type's id there is none,
    # so the tables are drawn once, for the new feature
    members <- shiny::reactive({
      rows <- vapp_hla_feature_members(
        catalog(),
        feature_type(),
        input$feature
      )
      shiny::req(nrow(rows) > 0L)
      rows
    })
    # the repertoire is read in a worker process when this one has not got it
    # (ST-16), and only when the tab that counts from it is open
    loader <- vapp_immune_loader(
      open_ds,
      shiny::reactive(
        isTRUE(info()$available) && associations() && has_typing()
      )
    )
    segments <- shiny::bindCache(
      shiny::reactive({
        shiny::req(associations(), has_typing())
        vapp_hla_segments(loader$rows(), shiny::req(chain()))
      }),
      # a cached value has dependencies only in its key: the rows that arrive
      # later must be in it, or the tables stay as they were drawn, empty
      fingerprint(),
      chain(),
      loader$ready()
    )
    overlap <- shiny::reactive({
      shiny::req(has_typing())
      m <- members()
      vapp_hla_overlap(
        typing(),
        segments(),
        samples(),
        shiny::req(allele()),
        m$cdr3,
        if (info()$by_v) m$v_gene
      )
    })

    # --- what is said
    output$message <- shiny::renderText(
      if (info()$available) {
        ""
      } else {
        "This data set has no TRA or TRB chain, so there is no motif network."
      }
    )
    flag <- function(name, value) {
      output[[name]] <- shiny::renderText(if (isTRUE(value())) "yes" else "no")
      shiny::outputOptions(output, name, suspendWhenHidden = FALSE)
    }
    flag("has_hla", shiny::reactive(info()$available))
    flag("has_typing", has_typing)
    flag("has_selection", shiny::reactive(!is.null(info()$selection)))
    flag("uploads", shiny::reactive(uploads))
    # Only the session's derived summary goes to the graph. The shared
    # fingerprint cache must continue to describe the stored table.
    output$network_override <- shiny::renderText({
      current <- override()
      if (!uploads || !is.data.frame(current) || !nrow(current)) {
        return("")
      }
      as.character(jsonlite::toJSON(
        list(
          fingerprint = fingerprint(),
          context = vapp_hla_context_work(open_ds(), current)
        ),
        auto_unbox = TRUE,
        null = "null"
      ))
    })
    shiny::outputOptions(output, "network_override", suspendWhenHidden = FALSE)
    check <- shiny::reactive(vapp_hla_sample_check(typing(), samples()))
    flag(
      "has_untyped",
      shiny::reactive(has_typing() && length(check()$untyped) > 0L)
    )
    flag(
      "has_unmatched",
      shiny::reactive(has_typing() && length(check()$unmatched) > 0L)
    )
    shiny::outputOptions(output, "message", suspendWhenHidden = FALSE)
    output$selection_headline <- shiny::renderText(info()$selection$headline)
    output$selection_body <- shiny::renderText(info()$selection$body)
    output$no_typing <- shiny::renderText(
      if (uploads) {
        paste(
          "No HLA typing loaded. Upload HLA typing in Data & QC to inspect",
          "feature-specific descriptive overlap."
        )
      } else {
        paste(
          "No HLA typing is stored in this data set.",
          "HLA association analysis is unavailable."
        )
      }
    )
    output$feature_note <- shiny::renderText({
      n <- nrow(catalog())
      if (nzchar(loader$failed())) {
        loader$failed()
      } else if (loader$reading()) {
        "Reading the immune repertoire..."
      } else if (!n) {
        "No drawable motif feature available."
      } else if (length(feature_choices()) > VAPP_HLA_FEATURE_LIMIT) {
        sprintf(
          "The list shows the first %d of %d features; search to narrow it.",
          min(VAPP_HLA_FEATURE_LIMIT, length(shown_features())),
          length(feature_choices())
        )
      } else {
        ""
      }
    })
    output$breadth_title <- shiny::renderText(
      sprintf("Per-unit breadth and %s fraction", info()$unit)
    )
    output$breadth_note <- shiny::renderText(
      sprintf(
        paste(
          "Fractions are of the %ss and clonotypes present in this data set",
          "for each unit%s, not of the unit's full repertoire."
        ),
        info()$unit,
        info()$selection$subset %||% ""
      )
    )

    # --- the Associations tables
    summary_data <- shiny::reactive({
      vapp_hla_summary(overlap())
    })
    breadth_data <- shiny::reactive({
      x <- overlap()
      x$unique_clonotype_fraction <- round(x$unique_clonotype_fraction, 4L)
      x$cell_fraction <- round(x$cell_fraction, 4L)
      x
    })
    vapp_hla_live_table(
      output,
      session,
      "summary-table",
      summary_data,
      VAPP_HLA_SUMMARY_SKELETON
    )
    vapp_hla_live_table(
      output,
      session,
      "breadth-table",
      breadth_data,
      VAPP_HLA_BREADTH_SKELETON,
      headers = shiny::reactive(vapp_hla_breadth_headers(info()$unit)),
      page_length = 15L
    )
    output[["matrix-table"]] <- DT::renderDT(
      {
        shiny::req(associations(), has_typing())
        vapp_hla_datatable(vapp_hla_matrix(typing(), samples()))
      },
      server = FALSE
    )

    # --- the Data & QC tab
    data_qc <- shiny::reactive(identical(tab(), "data_qc"))
    output$source <- shiny::renderText({
      if (!has_typing()) {
        return("Active HLA source: none")
      }
      sprintf(
        "Active HLA source: %s (%s)",
        if (is.data.frame(override()) && nrow(override())) {
          "session override"
        } else {
          "stored"
        },
        paste(unique(typing()$source_type), collapse = ", ")
      )
    })
    output$sample_count <- shiny::renderText(
      sprintf("Immune-repertoire samples: %d", length(samples()))
    )
    output$untyped_note <- shiny::renderText({
      miss <- if (has_typing()) check()$untyped else character()
      if (length(miss)) {
        paste("IR samples without HLA typing:", paste(miss, collapse = ", "))
      } else {
        ""
      }
    })
    output$unmatched_note <- shiny::renderText({
      miss <- if (has_typing()) check()$unmatched else character()
      if (length(miss)) {
        paste0(
          "HLA samples not matching any IR sample (exact match only, ",
          "no fuzzy matching): ",
          paste(miss, collapse = ", ")
        )
      } else {
        ""
      }
    })
    output$upload_message <- shiny::renderText(upload_message())
    qc <- shiny::reactive({
      q <- attr(typing(), "qc")
      if (is.null(q) || !nrow(q)) NULL else q
    })
    output$qc_message <- shiny::renderText(
      if (is.null(qc()) || !has_typing()) "No QC warnings." else ""
    )
    output[["coverage-table"]] <- DT::renderDT(
      {
        shiny::req(data_qc())
        vapp_hla_datatable(
          vapp_hla_coverage(typing()),
          headers = c("Sample", "# alleles", "Loci")
        )
      },
      server = FALSE
    )
    output[["preview-table"]] <- DT::renderDT(
      {
        shiny::req(data_qc(), has_typing())
        vapp_hla_datatable(typing(), page_length = 8L)
      },
      server = FALSE
    )
    output[["mapping-table"]] <- DT::renderDT(
      {
        shiny::req(data_qc(), has_typing())
        vapp_hla_datatable(
          vapp_hla_unit_map(typing(), samples()),
          headers = c("IR sample", "Analysis unit", "Unit type")
        )
      },
      server = FALSE
    )
    output[["qc-table"]] <- DT::renderDT(
      {
        shiny::req(data_qc(), has_typing(), qc())
        vapp_hla_datatable(qc())
      },
      server = FALSE
    )
    output$normalized <- shiny::downloadHandler(
      filename = function() "hla_typing_normalized.csv",
      content = function(file) {
        utils::write.csv(typing(), file, row.names = FALSE, na = "")
      }
    )
    output$package <- shiny::downloadHandler(
      filename = function() vapp_hla_package_name(chain()),
      content = function(file) {
        ds <- open_ds()
        min_nodes <- vapp_hla_min_nodes(
          input$pkg_min,
          entry()[["default_min_nodes"]]
        )
        isolated <- isTRUE(input$pkg_isolated)
        tables <- vapp_hla_network_tables(ds, entry(), min_nodes, isolated)
        active <- if (has_typing()) typing()
        # the overlap of the locked feature, when one is locked and the
        # repertoire has been read; the manifest says which
        table <- if (has_typing()) {
          tryCatch(overlap(), error = function(e) NULL)
        }
        what <- if (!has_typing()) {
          NULL
        } else if (is.data.frame(table) && nrow(table) > 0L) {
          sprintf(
            "written for %s, %s %s of chain %s",
            allele(),
            if (identical(feature_type(), "motif")) "motif" else "CDR3 node",
            input$feature,
            chain()
          )
        } else {
          paste(
            "(not written: no feature is locked, or the immune",
            "repertoire has not been read yet)"
          )
        }
        manifest <- vapp_hla_package_manifest(
          ds,
          info(),
          chain(),
          tables,
          min_nodes,
          isolated,
          typing = active,
          channel = if (is.data.frame(override()) && nrow(override())) {
            "session upload"
          } else if (has_typing()) {
            "stored"
          } else {
            "none"
          },
          allele = if (has_typing()) allele() else NA_character_,
          overlap = what,
          version = vapp_about_version(config)
        )
        # a staging folder of its own for each download: sessions share this
        # process
        dir <- tempfile("hla-package-")
        dir.create(dir, recursive = TRUE)
        on.exit(unlink(dir, recursive = TRUE), add = TRUE)
        files <- vapp_hla_package_files(dir, manifest, tables, active, table)
        vapp_hla_zip(files, file)
      }
    )
    output$template <- shiny::downloadHandler(
      filename = function() "hla_typing_template.csv",
      content = function(file) {
        utils::write.csv(vapp_hla_template(samples()), file, row.names = FALSE)
      }
    )
    invisible(NULL)
  })
}
