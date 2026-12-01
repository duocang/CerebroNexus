## inst/builder/core/bundle_path_contract.R is the only copy of the native path
## functions: the Builder's standalone runtime sources it without the package,
## and R/createShinyApp.R loads the same file (.bundlePathContract()) and
## forwards to it.

bundle_path_contract_file <- function() {
  path <- builder_test_inst_path("builder", "core", "bundle_path_contract.R")
  if (!file.exists(path)) {
    path <- system.file(
      "builder",
      "core",
      "bundle_path_contract.R",
      package = "CerebroNexus"
    )
  }
  path
}

bundle_path_contract_definitions <- function(path) {
  expressions <- parse(file = path, keep.source = FALSE)
  definitions <- list()
  for (expression in expressions) {
    if (
      is.call(expression) &&
        identical(expression[[1L]], as.name("<-")) &&
        is.symbol(expression[[2L]]) &&
        is.call(expression[[3L]]) &&
        identical(expression[[3L]][[1L]], as.name("function"))
    ) {
      definitions[[as.character(expression[[2L]])]] <- paste(
        deparse(expression[[3L]], width.cutoff = 500L),
        collapse = "\n"
      )
    }
  }
  definitions
}

test_that("the package's native path functions are the Builder's copy", {
  path <- bundle_path_contract_file()
  expect_true(file.exists(path))
  runtime <- new.env(parent = baseenv())
  sys.source(path, runtime)
  names <- ls(runtime, all.names = TRUE)
  expect_gt(length(names), 0L)

  ## The package loads that file, and nothing else, into its contract.
  loaded <- .bundlePathContract()
  expect_identical(parent.env(loaded), baseenv())
  expect_setequal(ls(loaded, all.names = TRUE), names)
  for (name in names) {
    expect_identical(
      deparse(loaded[[name]]),
      deparse(runtime[[name]]),
      info = name
    )
  }

  ## A package function of the same name only forwards to the loaded copy.
  ## .portableBundlePath is the exception: the package checks portable paths
  ## with the CRB contract, which the test below holds to the Builder's check.
  package <- asNamespace("CerebroNexus")
  forwarded <- setdiff(
    intersect(names, ls(package, all.names = TRUE)),
    c(".portableBundlePath", "%||%")
  )
  expect_true(all(
    c(".canonicalTargetPath", ".builderRandomBytes") %in% forwarded
  ))
  for (name in forwarded) {
    forwarder <- eval(substitute(
      function(...) {
        .bundlePathContract()$name(...)
      },
      list(name = as.name(name))
    ))
    expect_identical(
      deparse(body(package[[name]])),
      deparse(body(forwarder)),
      info = name
    )
  }
  expect_identical(
    .canonicalTargetPath(tempdir()),
    runtime$.canonicalTargetPath(tempdir())
  )
  expect_length(.builderRandomBytes(16L), 16L)
  expect_error(.builderRandomBytes(0L), "byte count")

  ## R/ keeps no second definition of a shared function.
  source_path <- testthat::test_path("..", "..", "R", "createShinyApp.R")
  testthat::skip_if_not(
    file.exists(source_path),
    "R/ source tree not present (installed-package layout)"
  )
  source <- bundle_path_contract_definitions(source_path)
  expect_setequal(
    intersect(names(source), names),
    c(forwarded, ".portableBundlePath")
  )
})

test_that("the Builder's path contract runs standalone and matches the CRB contract", {
  path <- bundle_path_contract_file()
  expect_true(file.exists(path))
  runtime_env <- new.env(parent = baseenv())
  sys.source(path, runtime_env)
  ## Every function it calls is its own or base R's.
  for (name in ls(runtime_env, all.names = TRUE)) {
    called <- codetools::findGlobals(
      runtime_env[[name]],
      merge = FALSE
    )$functions
    resolved <- vapply(
      called,
      exists,
      logical(1),
      envir = runtime_env,
      inherits = TRUE
    )
    expect_identical(called[!resolved], character(), info = name)
  }

  runtime <- bundle_path_contract_definitions(path)
  crb_path <- builder_test_inst_path("viewer", "core", "crb_contract.R")
  crb <- bundle_path_contract_definitions(crb_path)
  expect_identical(
    runtime[[".windowsPathSegmentInvalid"]],
    crb[[".runtimeWindowsPathSegmentInvalid"]]
  )
  crb_env <- new.env(parent = baseenv())
  sys.source(crb_path, crb_env)
  outcome <- function(expression) {
    tryCatch(expression, error = conditionMessage)
  }
  requirement <- paste0(
    "must be one portable relative path using forward slashes, without ",
    "empty, '.', '..', or Windows-incompatible segments."
  )
  candidates <- c(
    "a/b.h5",
    "a//b",
    "../a",
    "a/./b",
    "/a",
    "C:/a",
    "a\\b",
    "a/",
    "CON/b",
    "a/b.",
    "",
    NA_character_
  )
  for (candidate in candidates) {
    expect_identical(
      outcome(runtime_env$.portableBundlePath(candidate, "Backend path")),
      outcome(crb_env$.runtimePortableBackendPath(
        candidate,
        "Backend path",
        requirement
      ))
    )
    expect_identical(
      outcome(.portableBundlePath(candidate, "Backend path")),
      outcome(runtime_env$.portableBundlePath(candidate, "Backend path"))
    )
  }
})
