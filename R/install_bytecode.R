## Byte code for the Builder and the Viewer, written when the package is
## installed. A cached file is used only while its source file still matches
## the recorded MD5 and R is the exact version that compiled it.

## Builder: `inst/builder/app.R` otherwise parses and compiles all 8
## `server/*.R` files on every launch.

.writeBuilderBytecode <- function(package_dir) {
  builder_dir <- file.path(package_dir, "builder")
  server_dir <- file.path(builder_dir, "server")
  if (!dir.exists(server_dir)) {
    return(invisible(NULL))
  }
  out <- file.path(package_dir, "builder-bytecode")
  files <- list.files(server_dir, "[.]R$", recursive = FALSE)
  for (file in files) {
    rel <- file.path("server", file)
    path <- file.path(builder_dir, rel)
    lines <- readLines(path, encoding = "UTF-8", warn = FALSE)
    if (length(lines)) {
      lines[[1L]] <- sub("^\ufeff", "", lines[[1L]])
    }
    parsed <- parse(
      text = lines,
      encoding = "UTF-8",
      keep.source = FALSE
    )
    program <- as.call(c(list(as.name("{")), as.list(parsed)))
    code <- compiler::compile(program, options = list(suppressAll = TRUE))
    target <- file.path(out, paste0(rel, ".rds"))
    dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)
    saveRDS(
      list(
        md5 = unname(tools::md5sum(path)),
        r_version = R.version.string,
        code = code
      ),
      target
    )
  }
  invisible(out)
}

## R CMD INSTALL evaluates the package files after copying inst/ into
## R_PACKAGE_DIR: write the byte code of the installed `app_dir` (builder/ or
## viewer/) with `write_bytecode`. Without the byte code the app runs as
## before, so a failure only warns.
.writeInstallBytecode <- function(app_dir, write_bytecode, app_label) {
  package_dir <- Sys.getenv("R_PACKAGE_DIR")
  if (
    nzchar(package_dir) &&
      identical(Sys.getenv("R_PACKAGE_NAME"), "CerebroNexus") &&
      dir.exists(file.path(package_dir, app_dir))
  ) {
    tryCatch(
      write_bytecode(package_dir),
      error = function(error) {
        warning(
          app_label,
          " byte code was not written: ",
          conditionMessage(error),
          call. = FALSE
        )
      }
    )
  }
}

## Viewer: viewerSource() (inst/viewer/source_cache.R) evaluates the Viewer
## files in every browser session, and the JIT compiles each `name <- function`
## helper the first time it runs in a process: 0.1-0.2 s before the first view
## of a page. Compiling all helpers takes about 5 s, too long for start-up, so
## it is done once here.

## Positions of the top-level `name <- function(...)` expressions.
.viewerBytecodeIndex <- function(expressions) {
  which(vapply(
    expressions,
    function(expression) {
      is.call(expression) &&
        length(expression) == 3L &&
        identical(expression[[1L]], as.name("<-")) &&
        is.symbol(expression[[2L]]) &&
        is.call(expression[[3L]]) &&
        identical(expression[[3L]][[1L]], as.name("function"))
    },
    logical(1)
  ))
}

## Write viewer-bytecode/<file>.rds for every Viewer R file with helpers.
.writeViewerBytecode <- function(package_dir) {
  viewer <- file.path(package_dir, "viewer")
  out <- file.path(package_dir, "viewer-bytecode")
  for (file in list.files(viewer, "[.]R$", recursive = TRUE)) {
    path <- file.path(viewer, file)
    expressions <- parse(path, keep.source = FALSE)
    index <- .viewerBytecodeIndex(expressions)
    if (!length(index)) {
      next
    }
    code <- lapply(
      expressions[index],
      compiler::compile,
      options = list(suppressAll = TRUE)
    )
    target <- file.path(out, paste0(file, ".rds"))
    dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)
    saveRDS(
      list(
        md5 = unname(tools::md5sum(path)),
        r_version = R.version.string,
        index = index,
        ## the helpers' names, for a file that takes one function's byte code
        ## (`server` of shiny_server.R) instead of evaluating all of them
        names = vapply(
          expressions[index],
          function(expression) as.character(expression[[2L]]),
          character(1)
        ),
        code = code
      ),
      target
    )
  }
  invisible(out)
}

## Builder first, then Viewer, as when they lived in two collated files.
.writeInstallBytecode("builder", .writeBuilderBytecode, "Builder")
.writeInstallBytecode("viewer", .writeViewerBytecode, "Viewer")
