## What is left of the old app generator. `createShinyApp()` itself is in
## R/eng_app.R. The helpers below belong to the old Viewer and the old Builder
## (inst/viewer, inst/builder) and go with them (REL-03, REL-04).

#' @importFrom later later
#' @importFrom promises promise
#' @importFrom stats setNames
NULL

## The Viewer's page IDs and their sidebar tabs, as the Viewer has them
## (viewerPageTabs() in inst/viewer/core/shared_resources.R, a file of
## function definitions).
.viewerInitialPageTabs <- function() {
  scope <- new.env(parent = baseenv())
  sys.source(
    system.file(
      "viewer",
      "core",
      "shared_resources.R",
      package = "CerebroNexus"
    ),
    envir = scope,
    keep.source = FALSE
  )
  scope$viewerPageTabs()
}

# Portable bundle paths ----------------------------------------------------

.portableBundlePath <- function(path, subject) {
  .crbContract()$.runtimePortableBackendPath(
    path,
    subject,
    paste0(
      "must be one portable relative path using forward slashes, without ",
      "empty, '.', '..', or Windows-incompatible segments."
    )
  )
}

# Native path resolution ---------------------------------------------------

.absolutePathStyle <- function(path, os_type = .Platform$OS.type) {
  slash_path <- gsub("\\", "/", path, fixed = TRUE)
  if (grepl("^//[?.]/", slash_path)) {
    return("windows-device")
  }
  if (grepl("^[A-Za-z]:/", slash_path)) {
    return("drive")
  }
  if (startsWith(slash_path, "//")) {
    if (grepl("^//[^/]+/[^/]+($|/)", slash_path)) {
      return("unc")
    }
    if (identical(os_type, "windows")) {
      return("windows-malformed")
    }
    return(NA_character_)
  }
  if (identical(os_type, "windows") && startsWith(slash_path, "/")) {
    return("windows-root")
  }
  if (startsWith(path, "/")) {
    return("posix")
  }
  NA_character_
}

.nativeAbsolutePath <- function(
  path,
  style = .absolutePathStyle(path),
  os_type = .Platform$OS.type
) {
  if (is.na(style)) {
    return(FALSE)
  }
  if (identical(os_type, "windows")) {
    return(TRUE)
  }
  identical(style, "posix")
}

.nativeFilesystemStyle <- function(
  path,
  style = .absolutePathStyle(path),
  os_type = .Platform$OS.type
) {
  if (
    !identical(os_type, "windows") &&
      startsWith(path, "/")
  ) {
    return("posix")
  }
  style
}

## Windows device, extended-length and malformed paths fail closed.
.rejectWindowsNamespacePath <- function(style) {
  if (style %in% c("windows-device", "windows-malformed")) {
    stop(
      "Windows ",
      if (identical(style, "windows-device")) {
        "device or extended-length"
      } else {
        "malformed Windows"
      },
      " path namespaces are not supported.",
      call. = FALSE
    )
  }
}

.lexicalAbsolutePath <- function(
  path,
  style = .absolutePathStyle(path),
  os_type = .Platform$OS.type
) {
  parsed <- .absolutePathComponents(path, style, os_type = os_type)
  normalized <- character()
  for (part in parsed$parts) {
    if (!nzchar(part) || identical(part, ".")) {
      next
    }
    if (identical(part, "..")) {
      if (length(normalized) > 0L) {
        normalized <- normalized[-length(normalized)]
      }
      next
    }
    normalized <- c(normalized, part)
  }
  .composeAbsolutePath(parsed$root, normalized)
}

.absolutePathComponents <- function(
  path,
  style = .absolutePathStyle(path),
  os_type = .Platform$OS.type
) {
  slash_path <- if (
    identical(style, "posix") &&
      !identical(os_type, "windows")
  ) {
    path
  } else {
    gsub("\\", "/", path, fixed = TRUE)
  }
  if (identical(style, "drive")) {
    root <- paste0(substr(slash_path, 1L, 2L), "/")
    remainder <- sub("^[A-Za-z]:/+", "", slash_path)
  } else if (identical(style, "unc")) {
    unc_parts <- strsplit(
      sub("^/+", "", slash_path),
      "/",
      fixed = TRUE
    )[[1L]]
    root <- paste0("//", unc_parts[[1L]], "/", unc_parts[[2L]])
    remainder <- paste(unc_parts[-seq_len(2L)], collapse = "/")
  } else {
    root <- "/"
    remainder <- sub("^/+", "", slash_path)
  }
  parts <- if (nzchar(remainder)) {
    strsplit(remainder, "/", fixed = TRUE)[[1L]]
  } else {
    character()
  }
  list(root = root, parts = parts)
}

.composeAbsolutePath <- function(root, parts) {
  if (length(parts) == 0L) {
    return(root)
  }
  paste0(
    root,
    if (endsWith(root, "/")) "" else "/",
    paste(parts, collapse = "/")
  )
}

.relativeLinkComponents <- function(path, os_type = .Platform$OS.type) {
  if (identical(os_type, "windows")) {
    path <- gsub("\\", "/", path, fixed = TRUE)
  }
  strsplit(path, "/", fixed = TRUE)[[1L]]
}

.nativePathExists <- function(path) {
  file.exists(path) || dir.exists(path)
}

.readNativeLink <- function(
  path,
  os_type = .Platform$OS.type,
  is_link = function(candidate) fs::is_link(candidate),
  link_path = function(candidate) fs::link_path(candidate)
) {
  if (identical(os_type, "windows")) {
    linked <- is_link(path)
    if (length(linked) != 1L || is.na(linked) || !isTRUE(unname(linked))) {
      return("")
    }
    return(as.character(link_path(path))[[1L]])
  }
  Sys.readlink(path)
}

.normalizeExistingPath <- function(
  path,
  os_type = .Platform$OS.type,
  path_real = function(candidate) fs::path_real(candidate)
) {
  if (identical(os_type, "windows")) {
    return(as.character(path_real(path))[[1L]])
  }
  normalizePath(path, winslash = "/", mustWork = TRUE)
}

.pathDirectoryEntryExists <- function(
  path,
  os_type = .Platform$OS.type,
  dir_exists = dir.exists,
  access_parent = function(parent) file.access(parent, mode = 5L),
  list_entries = function(parent) {
    list.files(parent, all.files = TRUE, no.. = TRUE)
  }
) {
  parent <- dirname(path)
  if (!isTRUE(dir_exists(parent))) {
    return(FALSE)
  }

  inspection_error <- NULL
  access_status <- tryCatch(
    access_parent(parent),
    error = function(error_condition) {
      inspection_error <<- conditionMessage(error_condition)
      NULL
    }
  )
  if (
    !is.null(inspection_error) ||
      length(access_status) != 1L ||
      is.na(access_status) ||
      access_status != 0L
  ) {
    stop(
      "The path cannot be resolved safely because the parent directory ",
      "could not be inspected.",
      call. = FALSE
    )
  }

  entries <- tryCatch(
    withCallingHandlers(
      list_entries(parent),
      warning = function(warning_condition) {
        inspection_error <<- conditionMessage(warning_condition)
        invokeRestart("muffleWarning")
      }
    ),
    error = function(error_condition) {
      inspection_error <<- conditionMessage(error_condition)
      NULL
    }
  )
  if (!is.null(inspection_error) || !is.character(entries)) {
    stop(
      "The path cannot be resolved safely because the parent directory ",
      "could not be inspected.",
      call. = FALSE
    )
  }

  needle <- basename(path)
  if (identical(os_type, "windows")) {
    needle <- tolower(needle)
    entries <- tolower(entries)
  }
  any(entries == needle)
}

## Resolve each component so intermediate symbolic links are reflected in the
## canonical path and callers can detect escape from an allowed root.
## Uninspectable filesystem entries fail closed.
.resolveNativeSymbolicLinks <- function(
  path,
  style = .absolutePathStyle(path),
  max_links = 64L,
  os_type = .Platform$OS.type,
  read_link = function(candidate) {
    .readNativeLink(candidate, os_type = os_type)
  },
  path_exists = .nativePathExists,
  normalize_existing = function(candidate) {
    .normalizeExistingPath(candidate, os_type = os_type)
  },
  entry_exists = function(candidate) {
    .pathDirectoryEntryExists(candidate, os_type = os_type)
  }
) {
  .rejectWindowsNamespacePath(style)
  parsed <- .absolutePathComponents(path, style, os_type = os_type)
  if (identical(os_type, "windows") && identical(style, "unc")) {
    unc_root_parts <- strsplit(
      sub("^/+", "", parsed$root),
      "/",
      fixed = TRUE
    )[[1L]]
    if (any(.crbContract()$.runtimeWindowsPathSegmentInvalid(unc_root_parts))) {
      stop(
        "Native Windows paths cannot contain Windows-incompatible segments.",
        call. = FALSE
      )
    }
  }
  root <- parsed$root
  resolved <- character()
  pending <- parsed$parts
  links_followed <- 0L

  if (isTRUE(path_exists(root))) {
    physical_root <- normalize_existing(root)
    physical_style <- .absolutePathStyle(physical_root, os_type = os_type)
    physical_style <- .nativeFilesystemStyle(
      physical_root,
      physical_style,
      os_type = os_type
    )
    physical_root <- .absolutePathComponents(
      physical_root,
      physical_style,
      os_type = os_type
    )
    root <- physical_root$root
    resolved <- physical_root$parts
  }

  while (length(pending) > 0L) {
    part <- pending[[1L]]
    pending <- pending[-1L]
    if (!nzchar(part) || identical(part, ".")) {
      next
    }
    if (identical(part, "..")) {
      if (length(resolved) > 0L) {
        resolved <- resolved[-length(resolved)]
      }
      next
    }
    if (
      identical(os_type, "windows") &&
        .crbContract()$.runtimeWindowsPathSegmentInvalid(part)
    ) {
      stop(
        "Native Windows paths cannot contain Windows-incompatible segments.",
        call. = FALSE
      )
    }

    candidate <- .composeAbsolutePath(root, c(resolved, part))
    link <- read_link(candidate)
    if (!is.na(link) && nzchar(link)) {
      links_followed <- links_followed + 1L
      if (links_followed > max_links) {
        stop(
          "Could not resolve the path because it contains too many ",
          "symbolic links.",
          call. = FALSE
        )
      }
      link_style <- .absolutePathStyle(link, os_type = os_type)
      native_absolute <- if (identical(os_type, "windows")) {
        !is.na(link_style)
      } else {
        startsWith(link, "/")
      }
      if (native_absolute) {
        if (!identical(os_type, "windows")) {
          link_style <- "posix"
        }
        link_parts <- .absolutePathComponents(
          link,
          link_style,
          os_type = os_type
        )
        root <- link_parts$root
        resolved <- character()
        pending <- c(link_parts$parts, pending)
      } else {
        pending <- c(
          .relativeLinkComponents(link, os_type = os_type),
          pending
        )
      }
      next
    }

    if (isTRUE(path_exists(candidate))) {
      physical <- normalize_existing(candidate)
      physical_style <- .absolutePathStyle(physical, os_type = os_type)
      physical_style <- .nativeFilesystemStyle(
        physical,
        physical_style,
        os_type = os_type
      )
      if (is.na(physical_style)) {
        stop(
          "The path cannot be resolved safely to an absolute native path.",
          call. = FALSE
        )
      }
      physical <- .absolutePathComponents(
        physical,
        physical_style,
        os_type = os_type
      )
      root <- physical$root
      resolved <- physical$parts
      next
    }
    if (isTRUE(entry_exists(candidate))) {
      stop(
        "The path cannot be resolved safely because it contains an ",
        "unresolved filesystem entry.",
        call. = FALSE
      )
    }
    resolved <- c(resolved, part)
  }

  .composeAbsolutePath(root, resolved)
}

.canonicalTargetPath <- function(path, os_type = .Platform$OS.type) {
  style <- .absolutePathStyle(path, os_type = os_type)
  .rejectWindowsNamespacePath(style)
  style <- .nativeFilesystemStyle(path, style, os_type = os_type)
  if (is.na(style)) {
    path <- file.path(getwd(), path)
    style <- .absolutePathStyle(path, os_type = os_type)
    style <- .nativeFilesystemStyle(path, style, os_type = os_type)
  }
  if (!.nativeAbsolutePath(path, style, os_type = os_type)) {
    return(.lexicalAbsolutePath(path, style, os_type = os_type))
  }
  path <- .resolveNativeSymbolicLinks(
    path,
    style,
    os_type = os_type
  )
  if (.nativePathExists(path)) {
    return(.normalizeExistingPath(path, os_type = os_type))
  }
  .lexicalAbsolutePath(
    path,
    .absolutePathStyle(path, os_type = os_type),
    os_type = os_type
  )
}

# Backend descriptors and frozen plans ------------------------------------

.bundleRequiredCerebroMethods <- c(
  "print",
  "getVersion",
  "getExperiment",
  "getParameters",
  "getTechnicalInfo",
  "getMetaData",
  "getCellNames",
  "getCellCycle",
  "getGroups",
  "getGroupLevels",
  "getGeneLists",
  "getGeneNames",
  "availableProjections",
  "getProjection",
  "getExpressionMatrix",
  "getMethodsForMarkerGenes",
  "getGroupsWithMarkerGenes",
  "getMarkerGenes",
  "getGroupsWithMostExpressedGenes",
  "getMethodsForEnrichedPathways",
  "getExtraMaterialCategories",
  "getMethodsForTrajectories",
  "getNamesOfTrajectories",
  "getTrajectory"
)

## Treat the ordinary field as data. The getter binding is checked only as a
## format marker and is never invoked during preflight. Callers check the
## location's portability with their own message. `verify = FALSE` only reads
## the descriptor: the h5 file is not hashed.
.readBundleBackend <- function(
  crb_path,
  object = .readCerebroPayload(crb_path),
  verify = TRUE
) {
  recognized <- .recognizedCerebroObject(object)
  if (recognized) {
    for (method in .bundleRequiredCerebroMethods) {
      if (
        !exists(method, envir = object, inherits = FALSE) ||
          bindingIsActive(method, object) ||
          isTRUE(rlang::env_binding_are_lazy(object, method)) ||
          !is.function(object[[method]])
      ) {
        recognized <- FALSE
        break
      }
    }
  }
  if (!recognized) {
    stop(
      "The Cerebro data file '",
      basename(crb_path),
      "' does not contain a recognized Cerebro object.",
      call. = FALSE
    )
  }
  descriptor <- .crbContract()$.readRuntimeBackendDescriptor(
    object,
    crb_path,
    portable = FALSE
  )
  ## A replaced h5 sidecar must fail the build, not the first Viewer read.
  ## Other location problems are reported later with their own messages.
  md5 <- .subset2(object$expression_backend, "md5")
  if (verify && !is.null(md5) && !identical(descriptor$type, "embedded")) {
    if (!.validMd5(md5)) {
      stop(
        "The Cerebro expression-backend descriptor is invalid.",
        call. = FALSE
      )
    }
    sidecar <- file.path(dirname(crb_path), descriptor$location)
    if (
      .cerebroSiblingName(descriptor$location) &&
        file.exists(sidecar) &&
        !dir.exists(sidecar)
    ) {
      .verifyExpressionSidecar(sidecar, md5, crb_path)
    }
  }
  descriptor
}

.readBundleSpatialCatalog <- function(object, dataset) {
  spatial_methods <- c("availableSpatial", "getSpatialData")
  method_exists <- vapply(
    spatial_methods,
    exists,
    logical(1),
    envir = object,
    inherits = FALSE
  )
  if (!any(method_exists)) {
    stop(
      "Dataset `",
      dataset,
      "` has no spatial accessor methods.",
      call. = FALSE
    )
  }
  valid_methods <- vapply(
    spatial_methods,
    function(method) {
      method_exists[[method]] &&
        !bindingIsActive(method, object) &&
        !isTRUE(rlang::env_binding_are_lazy(object, method)) &&
        is.function(object[[method]])
    },
    logical(1)
  )
  if (!all(valid_methods)) {
    stop(
      "Dataset `",
      dataset,
      "` has invalid spatial accessor methods.",
      call. = FALSE
    )
  }
  available <- tryCatch(
    object$availableSpatial(),
    error = function(error) {
      stop(
        "Could not read available spatial entries for dataset `",
        dataset,
        "`: ",
        conditionMessage(error),
        call. = FALSE
      )
    }
  )
  if (is.null(available)) {
    available <- character()
  }
  if (
    !is.character(available) ||
      anyNA(available) ||
      any(!nzchar(available)) ||
      anyDuplicated(available)
  ) {
    stop(
      "Dataset `",
      dataset,
      "` returned invalid available spatial entry names.",
      call. = FALSE
    )
  }
  catalog <- lapply(available, function(spatial_name) {
    data <- tryCatch(
      .spatialRecordWithoutExpression(object, spatial_name),
      error = function(error) {
        stop(
          "Could not read dataset `",
          dataset,
          "` spatial `",
          spatial_name,
          "`: ",
          conditionMessage(error),
          call. = FALSE
        )
      }
    )
    data <- .normalizeSpatialDataImages(data, spatial_name)
    images <- data[["histology_images"]]
    ## An App carries its CRBs and sidecars, not the images folder beside a CRB.
    beside <- names(images)[vapply(
      images,
      function(image) !is.null(image[["histology_image_file"]]),
      logical(1)
    )]
    if (length(beside)) {
      stop(
        "Dataset `",
        dataset,
        "` keeps the picture `",
        beside[[1L]],
        "` of spatial `",
        spatial_name,
        "` in the images folder next to its CRB, which an App does not carry. ",
        "Embed the pictures in the CRB, or pass them as `spatial_images`.",
        call. = FALSE
      )
    }
    if (is.null(images)) character() else names(images)
  })
  names(catalog) <- available
  trekker <- if (
    exists("getTrekker", envir = object, inherits = FALSE) &&
      !bindingIsActive("getTrekker", object) &&
      !isTRUE(rlang::env_binding_are_lazy(object, "getTrekker")) &&
      is.function(object[["getTrekker"]])
  ) {
    tryCatch(
      object$getTrekker(),
      error = function(error) {
        stop(
          "Could not read dataset `",
          dataset,
          "` Trekker data: ",
          conditionMessage(error),
          call. = FALSE
        )
      }
    )
  } else {
    NULL
  }
  if (!is.null(trekker)) {
    if ("trekker" %in% available) {
      stop(
        "Dataset `",
        dataset,
        "` uses reserved spatial entry name `trekker` while also containing ",
        "Trekker data.",
        call. = FALSE
      )
    }
    catalog[["trekker"]] <- character()
  }
  catalog
}

.datasetInfoScalar <- function(value) {
  if (is.null(value) || length(value) != 1L || is.na(value)) {
    return(NA_character_)
  }
  as.character(value)
}

## Whether a CRB carries an immune repertoire, and T-cell receptor chains,
## from what it stores: the sidecar descriptor with its chains, or the CTgene
## column of the embedded samples. The samples are not read through
## getImmuneRepertoire(): a thin CRB stores their barcodes by cell index and
## has no cell names to restore them with until the Viewer hydrates it.
.bundleRepertoireInfo <- function(object) {
  backend <- object$immune_repertoire_backend
  if (!is.null(backend)) {
    if (!is.list(backend) || !identical(backend$type, "file")) {
      stop(
        "The immune repertoire sidecar descriptor is invalid.",
        call. = FALSE
      )
    }
    chains <- as.character(unlist(backend$chains, use.names = FALSE))
  } else {
    repertoire <- object$immune_repertoire
    if (!length(repertoire)) {
      return(list(immune_repertoire = FALSE, tcr_repertoire = FALSE))
    }
    if (!is.list(repertoire)) {
      stop("The immune repertoire is invalid.", call. = FALSE)
    }
    chains <- .immuneRepertoireChains(repertoire)
  }
  list(
    immune_repertoire = TRUE,
    tcr_repertoire = any(chains %in% c("TRA", "TRB"))
  )
}

.readBundleDatasetInfo <- function(object, label, path) {
  if (!.recognizedCerebroObject(object)) {
    stop(
      "Dataset information requires a recognized Cerebro object.",
      call. = FALSE
    )
  }
  experiment <- object$getExperiment()
  metadata <- object$getMetaData()
  overview_helpers <- new.env(parent = baseenv())
  sys.source(
    .cerebroPackageResource("viewer", "core", "dataset_overview.R"),
    overview_helpers
  )
  ## The object keeps the methods of the version that saved it, so its
  ## getGeneNames() may be the first call on a dgCMatrix, which returns NULL.
  .loadMatrixFor(object$expression)
  overview <- overview_helpers$viewerDatasetOverview(object)
  # Thin CRBs omit expression. Read only the external matrix dimensions here:
  # the file is not hashed for its gene count. This runs for every data set
  # before launchCerebro() has its first session, where hashing took 0.9 s for
  # a 234 MB file, and the Viewer checks the file before it reads expression.
  if (is.null(overview$genes)) {
    overview["genes"] <- list(tryCatch(
      {
        descriptor <- .readBundleBackend(path, object, verify = FALSE)
        if (identical(descriptor$type, "h5")) {
          .h5Dim(.cerebroSidecar(path, descriptor))[[2L]]
        } else {
          NULL
        }
      },
      error = function(error) NULL
    ))
  }
  repertoire <- .bundleRepertoireInfo(object)
  list(
    label = as.character(label),
    path = as.character(path),
    cells = as.integer(nrow(metadata)),
    organism = .datasetInfoScalar(experiment$organism),
    date = .datasetInfoScalar(experiment$date_of_export),
    immune_repertoire = repertoire$immune_repertoire,
    tcr_repertoire = repertoire$tcr_repertoire,
    projection_names = as.character(object$availableProjections()),
    overview = overview,
    capabilities = .viewerDatasetCapabilities(object)
  )
}

.datasetCatalogFromFiles <- function(
  files,
  retain_prototypes = FALSE,
  prototype_limit = 2L
) {
  if (is.null(files) || !is.character(files) || !length(files)) {
    return(list())
  }
  labels <- names(files)
  if (is.null(labels) || length(labels) != length(files)) {
    labels <- basename(files)
  }
  catalog <- list()
  prototypes <- list()
  for (index in seq_along(files)) {
    path <- files[[index]]
    if (!file.exists(path) || dir.exists(path)) {
      next
    }
    object <- .readCerebroPayload(path)
    if (.recognizedCerebroObject(object)) {
      .crbContract()$.assertCurrentRuntimeCrb(object, path)
    }
    catalog[[path]] <- .readBundleDatasetInfo(
      object,
      labels[[index]],
      path
    )
    if (isTRUE(retain_prototypes) && length(prototypes) < prototype_limit) {
      prototypes[[path]] <- object
    }
    object <- NULL
  }
  if (isTRUE(retain_prototypes)) {
    attr(catalog, "prototypes") <- prototypes
  }
  catalog
}

# Native path identity and symbolic-link inspection -----------------------

.nativePathKey <- function(path, os_type = .Platform$OS.type) {
  path <- gsub("\\", "/", path, fixed = TRUE)
  if (nchar(path) > 1L) {
    path <- sub("/+$", "", path)
  }
  if (identical(os_type, "windows")) {
    path <- tolower(path)
  }
  path
}

.pathParentAndLeaf <- function(path, os_type = .Platform$OS.type) {
  if (identical(os_type, "windows")) {
    path <- gsub("\\", "/", path, fixed = TRUE)
  }
  style <- .absolutePathStyle(path, os_type = os_type)
  if (!is.na(style) && !identical(style, "windows-device")) {
    parsed <- .absolutePathComponents(path, style, os_type = os_type)
    if (length(parsed$parts) > 0L) {
      return(list(
        parent = .composeAbsolutePath(
          parsed$root,
          parsed$parts[-length(parsed$parts)]
        ),
        leaf = parsed$parts[[length(parsed$parts)]]
      ))
    }
  }
  list(parent = dirname(path), leaf = basename(path))
}

.pathIsSymbolicLink <- function(
  path,
  os_type = .Platform$OS.type,
  read_link = function(candidate) {
    .readNativeLink(candidate, os_type = os_type)
  },
  path_exists = .nativePathExists,
  normalize_existing = function(candidate) {
    .normalizeExistingPath(candidate, os_type = os_type)
  },
  entry_exists = .pathDirectoryEntryExists
) {
  link <- read_link(path)
  if (!is.na(link) && nzchar(link)) {
    return(TRUE)
  }
  if (!isTRUE(path_exists(path))) {
    return(isTRUE(entry_exists(path)))
  }
  if (!identical(os_type, "windows")) {
    return(FALSE)
  }

  path_parts <- .pathParentAndLeaf(path, os_type = os_type)
  physical_parent <- normalize_existing(path_parts$parent)
  expected <- .composeAbsolutePath(physical_parent, path_parts$leaf)
  physical <- normalize_existing(path)
  !identical(
    .nativePathKey(expected, os_type = os_type),
    .nativePathKey(physical, os_type = os_type)
  )
}

# Public API ---------------------------------------------------------------

.cerebroSourceRoot <- function() {
  source_root <- Sys.getenv("CEREBRO_PACKAGE_SOURCE", unset = "")
  if (!nzchar(source_root)) {
    return(NULL)
  }
  description <- file.path(source_root, "DESCRIPTION")
  package <- if (file.exists(description)) {
    tryCatch(
      read.dcf(description, fields = "Package")[[1L]],
      error = function(error) NA_character_
    )
  } else {
    NA_character_
  }
  if (
    identical(unname(package), "CerebroNexus") &&
      dir.exists(file.path(source_root, "inst")) &&
      length(list.files(file.path(source_root, "R"), pattern = "[.][Rr]$")) > 0L
  ) {
    normalizePath(source_root, winslash = "/", mustWork = TRUE)
  } else {
    NULL
  }
}

.cerebroPackageResource <- function(...) {
  relative <- file.path(...)
  source_root <- .cerebroSourceRoot()
  if (!is.null(source_root)) {
    source_resource <- file.path(source_root, "inst", relative)
    return(normalizePath(
      source_resource,
      winslash = "/",
      mustWork = FALSE
    ))
  }
  system.file(..., package = "CerebroNexus")
}

.cerebroRuntimeVersion <- function() {
  source_root <- .cerebroSourceRoot()
  if (!is.null(source_root)) {
    description <- tryCatch(
      read.dcf(file.path(source_root, "DESCRIPTION"), fields = "Version"),
      error = function(e) NULL
    )
    if (!is.null(description) && nzchar(description[[1L]])) {
      return(as.character(description[[1L]]))
    }
  }
  as.character(utils::packageVersion("CerebroNexus"))
}

.bundlePreflightCache <- new.env(parent = emptyenv())

.bundlePreflightFingerprint <- function(path) {
  info <- tryCatch(
    fs::file_info(path, fail = TRUE, follow = FALSE),
    error = function(error) NULL
  )
  canonical <- tryCatch(
    normalizePath(path, winslash = "/", mustWork = TRUE),
    error = function(error) NULL
  )
  if (
    is.null(info) ||
      nrow(info) != 1L ||
      !identical(as.character(info$type), "file") ||
      is.null(canonical)
  ) {
    return(NULL)
  }
  fingerprint <- list(
    path = canonical,
    size = as.double(info$size),
    permissions = as.character(info$permissions),
    device_id = as.double(info$device_id),
    inode = as.double(info$inode),
    hard_links = as.double(info$hard_links),
    modification_time = as.double(info$modification_time),
    change_time = as.double(info$change_time)
  )
  scalar <- vapply(fingerprint, length, integer(1)) == 1L
  missing <- vapply(fingerprint, function(value) anyNA(value), logical(1))
  numeric_fields <- setdiff(names(fingerprint), c("path", "permissions"))
  finite <- vapply(
    fingerprint[numeric_fields],
    function(value) is.finite(value),
    logical(1)
  )
  if (
    !all(scalar) ||
      any(missing) ||
      !all(finite) ||
      !nzchar(fingerprint$path) ||
      !nzchar(fingerprint$permissions) ||
      fingerprint$size < 0 ||
      fingerprint$device_id < 0 ||
      fingerprint$inode < 0 ||
      fingerprint$hard_links < 1
  ) {
    return(NULL)
  }
  fingerprint
}

.bundlePreflightCacheKey <- function(path, dataset) {
  paste(dataset, path, sep = "\r")
}

.clearBundlePreflightCache <- function() {
  keys <- ls(.bundlePreflightCache, all.names = TRUE)
  if (length(keys)) {
    rm(list = keys, envir = .bundlePreflightCache)
  }
  invisible(TRUE)
}

.cacheBundlePreflightData <- function(
  cerebro_data,
  preflight_data,
  fingerprints
) {
  labels <- names(cerebro_data)
  legacy_preflight <- is.list(preflight_data) &&
    identical(names(preflight_data), c("backends", "spatial_catalogs"))
  if (legacy_preflight) {
    preflight_data$spatial_backends <- stats::setNames(
      vector("list", length(cerebro_data)),
      labels
    )
    preflight_data <- preflight_data[c(
      "backends",
      "spatial_backends",
      "spatial_catalogs"
    )]
  }
  if (is.list(preflight_data) && is.null(preflight_data$dataset_catalog)) {
    preflight_data$dataset_catalog <- stats::setNames(
      vector("list", length(cerebro_data)),
      labels
    )
  }
  ## Immune sidecar descriptors are optional: callers that only verified the
  ## core preflight leave them unknown, and `.preflightBundleData()` then
  ## re-reads datasets that may carry an immune repertoire.
  immune_known <- is.list(preflight_data) &&
    !is.null(preflight_data$immune_backends)
  viewer_pack_known <- is.list(preflight_data) &&
    !is.null(preflight_data$viewer_pack_valid)
  core_names <- setdiff(
    names(preflight_data),
    c("immune_backends", "viewer_pack_valid")
  )
  valid <- is.character(cerebro_data) &&
    length(cerebro_data) > 0L &&
    !is.null(labels) &&
    !anyNA(labels) &&
    all(nzchar(labels)) &&
    is.list(preflight_data) &&
    setequal(
      core_names,
      c("backends", "spatial_backends", "spatial_catalogs", "dataset_catalog")
    ) &&
    length(core_names) == 4L &&
    (!immune_known ||
      identical(names(preflight_data$immune_backends), labels)) &&
    (!viewer_pack_known ||
      (is.logical(preflight_data$viewer_pack_valid) &&
        length(preflight_data$viewer_pack_valid) == length(cerebro_data) &&
        !anyNA(preflight_data$viewer_pack_valid))) &&
    identical(names(preflight_data$backends), labels) &&
    identical(names(preflight_data$spatial_backends), labels) &&
    identical(names(preflight_data$spatial_catalogs), labels) &&
    identical(names(preflight_data$dataset_catalog), labels) &&
    is.list(fingerprints) &&
    identical(names(fingerprints), labels)
  if (!valid) {
    return(FALSE)
  }

  entries <- vector("list", length(cerebro_data))
  for (index in seq_along(cerebro_data)) {
    observed <- .bundlePreflightFingerprint(cerebro_data[[index]])
    if (is.null(observed) || !identical(observed, fingerprints[[index]])) {
      return(FALSE)
    }
    entries[[index]] <- list(
      key = .bundlePreflightCacheKey(observed$path, labels[[index]]),
      fingerprint = observed,
      backend = preflight_data$backends[[index]],
      spatial_backend = preflight_data$spatial_backends[[index]],
      spatial_catalog = preflight_data$spatial_catalogs[[index]],
      dataset_info = preflight_data$dataset_catalog[[index]],
      immune_known = immune_known,
      immune_backend = if (immune_known) {
        preflight_data$immune_backends[[index]]
      } else {
        NULL
      },
      viewer_pack_known = viewer_pack_known,
      viewer_pack_valid = if (viewer_pack_known) {
        isTRUE(preflight_data$viewer_pack_valid[[index]])
      } else {
        FALSE
      }
    )
  }
  for (entry in entries) {
    assign(entry$key, entry, envir = .bundlePreflightCache)
  }
  TRUE
}

# OS-backed entropy for generated application credentials. Never fall back to
# R's seeded statistical PRNG: these bytes can become authentication secrets.
.builderRandomBytes <- function(n) {
  if (
    length(n) != 1L ||
      !is.numeric(n) ||
      is.na(n) ||
      n < 1 ||
      n > 65536 ||
      n != as.integer(n)
  ) {
    stop("The requested random byte count is invalid.", call. = FALSE)
  }
  n <- as.integer(n)
  if (.Platform$OS.type == "windows") {
    command <- sprintf(
      paste0(
        "$ErrorActionPreference='Stop'; $bytes=New-Object byte[] %d; ",
        "$rng=[System.Security.Cryptography.RandomNumberGenerator]::Create(); ",
        "try {$rng.GetBytes($bytes); [BitConverter]::ToString($bytes).Replace('-', '')} ",
        "finally {$rng.Dispose()}"
      ),
      n
    )
    output <- system2(
      "powershell.exe",
      c(
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        shQuote(command)
      ),
      stdout = TRUE,
      stderr = FALSE
    )
    if (!is.null(attr(output, "status")) || length(output) != 1L) {
      stop("Operating-system secure randomness is unavailable.", call. = FALSE)
    }
    if (
      nchar(output, type = "bytes") != 2L * n ||
        !grepl("^[0-9A-Fa-f]+$", output)
    ) {
      stop("Operating-system secure randomness is invalid.", call. = FALSE)
    }
    starts <- seq.int(1L, 2L * n, by = 2L)
    bytes <- as.raw(strtoi(substring(output, starts, starts + 1L), base = 16L))
  } else {
    connection <- file("/dev/urandom", open = "rb", raw = TRUE)
    on.exit(close(connection), add = TRUE)
    bytes <- readBin(connection, what = "raw", n = n)
  }
  if (!is.raw(bytes) || length(bytes) != n) {
    stop("Operating-system secure randomness is incomplete.", call. = FALSE)
  }
  bytes
}
