# The steps of the build engine and what each one reads (spec 6.6).
#
# The order matters: a step comes after the steps it needs (`attach` is before
# the analyses because the pathways step may read what it imports). `run` is filled in
# by the task that writes the step (E-08 and on); a declared step that is not
# written yet stops the executor with `eng_step_unimplemented`.
#
# The paths are in the data set's recipe. A step that reads a field the user
# may leave to the default (the assay, the layer, the main group) is given the
# recipe with the engine's inferred defaults filled in (E-14), so the key holds
# what the step really used.

# Raised when a source adapter changes what it extracts. Every `ingest` key
# changes with it.
ENG_ADAPTER_VERSION <- 2L

eng_steps <- function() {
  list(
    # the format is what the source turns out to be, a function of the file's
    # identity: a recipe that guessed it from the name (a `.rds` is Seurat or a
    # SingleCellExperiment) gets it corrected without a new key, here and in the
    # steps that read the source
    eng_step(
      "probe",
      version = 2L,
      fields = "source",
      except = "source.format",
      opens_source = TRUE,
      run = eng_run_probe
    ),
    eng_step(
      "ingest",
      version = 3L,
      fields = c(
        "source",
        "spatial.split_by",
        "spatial.reductions",
        "spatial.coordinate_scale",
        "content.hla"
      ),
      except = "source.format",
      params = function() list(adapter = ENG_ADAPTER_VERSION),
      opens_source = TRUE,
      run = eng_run_ingest
    ),
    # the grouping columns it counts statistics for come from outside the
    # recipe (the default groups of the `ingest` result, with the hash of each
    # column), so the key holds them and does not follow the recipe's groups
    eng_step(
      "expression",
      version = 2L,
      fields = c("source", "expression.assay", "expression.layer"),
      except = "source.format",
      opens_source = TRUE,
      run = eng_run_expression,
      input = TRUE,
      params = function() {
        list(chunk_bytes = cnx_chunk_bytes(), cnx_version = CNX_VERSION)
      }
    ),
    eng_step(
      "groupstats",
      deps = c("ingest", "expression"),
      run = eng_run_groupstats,
      each = function(dataset, inputs) {
        keys <- grep("^groupstats:", names(inputs), value = TRUE)
        sort(sub("^groupstats:", "", keys), method = "radix")
      },
      input = TRUE
    ),
    eng_step(
      "attach",
      deps = "ingest",
      fields = c("attachments", "analyses.markers", "content.hla"),
      run = eng_run_attach,
      when = function(dataset, inputs) {
        length(unlist(dataset$attachments)) > 0L ||
          identical(dataset$analyses$markers$mode, "import")
      }
    ),
    eng_step(
      "analysis:percent_mt_ribo",
      deps = "expression",
      fields = c("organism", "expression.nomenclature"),
      run = eng_run_percent_mt_ribo,
      when = function(dataset, inputs) isTRUE(dataset$analyses$percent_mt_ribo)
    ),
    eng_step(
      "analysis:most_expressed",
      deps = c("ingest", "expression"),
      fields = "meta.main_group",
      run = eng_run_most_expressed,
      when = function(dataset, inputs) isTRUE(dataset$analyses$most_expressed)
    ),
    eng_step(
      "analysis:markers",
      deps = c("ingest", "expression"),
      fields = c("analyses.markers", "meta.groups", "organism"),
      params = function() {
        list(method = ENG_MARKER_METHOD, settings = ENG_MARKER_SETTINGS)
      },
      run = eng_run_markers,
      when = function(dataset, inputs) {
        identical(dataset$analyses$markers$mode, "compute")
      }
    ),
    eng_step(
      "analysis:pathways",
      deps = function(present) {
        # computed markers, else the imported ones that `attach` brings
        if ("analysis:markers" %in% present) "analysis:markers" else "attach"
      },
      fields = c("analyses.markers", "analyses.pathways", "organism"),
      params = function() {
        list(
          databases = ENG_ENRICHR_DATABASES,
          settings = ENG_ENRICHR_SETTINGS
        )
      },
      run = eng_run_pathways,
      when = function(dataset, inputs) {
        isTRUE(dataset$analyses$pathways) &&
          !is.null(dataset$analyses$markers) &&
          !identical(dataset$analyses$markers$mode, "none")
      }
    ),
    eng_step(
      "images",
      fields = eng_image_files,
      when = function(dataset, inputs) length(eng_image_files(dataset)) > 0L,
      run = eng_run_images
    ),
    eng_step(
      "assemble",
      version = 3L,
      fields = ".",
      except = "acknowledged",
      deps = function(present) {
        setdiff(present, c("probe"))
      },
      run = eng_run_assemble
    ),
    eng_step(
      "package",
      scope = "recipe",
      fields = "output",
      except = "output.dir",
      params = function() list(package = eng_package_version(), static_tiles = 1L),
      deps = "assemble",
      run = eng_run_package
    )
  )
}
