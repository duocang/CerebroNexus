# The manifest's JSON Schema (spec 4.5, `inst/cnx/manifest.schema.json`) and the
# small checker that applies it. There is no JSON Schema package in Imports,
# and the schema only uses a few keywords, so the checker is here: `$ref`,
# `allOf`, `oneOf`, `type`, `const`, `enum`, `properties`, `required`,
# `additionalProperties` (false, or a schema), `minProperties`, `items`,
# `minItems`, `maxItems`, `minimum`, `maximum`, `exclusiveMinimum`,
# `minLength`, `pattern`. A
# property whose schema is `false` must be absent.
#
# The writer checks every manifest it builds against the schema before it
# publishes the data set (`validateCerebro()` checks one it is given), so the
# schema and the writer cannot drift apart without a test failing.

cnx_schema_cache <- new.env(parent = emptyenv())

# The parsed schema, read once.
cnx_manifest_schema <- function() {
  if (is.null(cnx_schema_cache$manifest)) {
    file <- system.file("cnx", "manifest.schema.json", package = "CerebroNexus")
    if (!nzchar(file)) {
      cnx_abort(
        "the manifest schema (inst/cnx/manifest.schema.json) is not installed",
        class = "cnx_missing_file"
      )
    }
    cnx_schema_cache$manifest <- jsonlite::fromJSON(
      file,
      simplifyVector = FALSE
    )
  }
  cnx_schema_cache$manifest
}

# The JSON types a value read by `jsonlite::fromJSON(simplifyVector = FALSE)`
# can stand for. An empty list is both `[]` and `{}`.
cnx_json_types <- function(x) {
  if (is.null(x)) {
    return("null")
  }
  if (is.list(x)) {
    if (!length(x)) {
      return(c("array", "object"))
    }
    return(if (is.null(names(x))) "array" else "object")
  }
  if (length(x) != 1L || is.na(x)) {
    return("other")
  }
  if (is.logical(x)) {
    return("boolean")
  }
  if (is.numeric(x)) {
    return(
      if (is.finite(x) && x == floor(x)) c("integer", "number") else "number"
    )
  }
  if (is.character(x)) {
    return("string")
  }
  "other"
}

cnx_json_equal <- function(a, b) {
  if (is.null(a) || is.null(b)) {
    return(is.null(a) && is.null(b))
  }
  if (is.list(a) || is.list(b) || length(a) != 1L || length(b) != 1L) {
    return(FALSE)
  }
  if (is.numeric(a) && is.numeric(b)) {
    return(isTRUE(a == b))
  }
  identical(a, b)
}

cnx_schema_path <- function(path, key) {
  if (is.numeric(key)) {
    sprintf("%s[%d]", path, key)
  } else if (nzchar(path)) {
    paste0(path, ".", key)
  } else {
    key
  }
}

# Problems of `x` against `schema`, one string each, "<path>: <what>". `root`
# is the whole schema, for `$ref`.
cnx_schema_errors <- function(x, schema, root, path = "") {
  at <- if (nzchar(path)) path else "(manifest)"
  fail <- function(...) sprintf("%s: %s", at, sprintf(...))
  if (is.logical(schema)) {
    return(if (isTRUE(schema)) character() else fail("is not allowed"))
  }
  if (!is.null(schema[["$ref"]])) {
    name <- sub("^#/\\$defs/", "", schema[["$ref"]])
    target <- root[["$defs"]][[name]]
    if (is.null(target)) {
      cnx_abort(
        sprintf("the schema has no definition %s", name),
        class = "cnx_bad_schema"
      )
    }
    return(cnx_schema_errors(x, target, root, path))
  }
  out <- character()
  types <- cnx_json_types(x)

  if (!is.null(schema[["type"]])) {
    want <- unlist(schema[["type"]])
    if (!any(types %in% want)) {
      return(fail(
        "should be %s, it is %s",
        paste(want, collapse = " or "),
        types[[1L]]
      ))
    }
  }
  if ("const" %in% names(schema) && !cnx_json_equal(x, schema[["const"]])) {
    return(fail("should be %s", cnx_json_show(schema[["const"]])))
  }
  if (!is.null(schema[["enum"]])) {
    ok <- any(vapply(
      schema[["enum"]],
      function(e) cnx_json_equal(x, e),
      NA
    ))
    if (!ok) {
      return(fail(
        "%s is not one of %s",
        cnx_json_show(x),
        paste(vapply(schema[["enum"]], cnx_json_show, ""), collapse = ", ")
      ))
    }
  }
  for (sub in schema[["allOf"]]) {
    out <- c(out, cnx_schema_errors(x, sub, root, path))
  }
  if (!is.null(schema[["oneOf"]])) {
    out <- c(out, cnx_schema_one_of(x, schema[["oneOf"]], root, path))
  }

  if (is.character(x) && length(x) == 1L) {
    if (!is.null(schema[["minLength"]]) && nchar(x) < schema[["minLength"]]) {
      out <- c(out, fail("is shorter than %d", schema[["minLength"]]))
    }
    if (
      !is.null(schema[["pattern"]]) &&
        !grepl(schema[["pattern"]], x, perl = TRUE)
    ) {
      out <- c(
        out,
        fail("%s does not match %s", cnx_json_show(x), schema[["pattern"]])
      )
    }
  }
  if (is.numeric(x) && length(x) == 1L && !is.na(x)) {
    if (!is.null(schema[["minimum"]]) && x < schema[["minimum"]]) {
      out <- c(out, fail("%s is below %s", format(x), schema[["minimum"]]))
    }
    if (!is.null(schema[["maximum"]]) && x > schema[["maximum"]]) {
      out <- c(out, fail("%s is above %s", format(x), schema[["maximum"]]))
    }
    if (
      !is.null(schema[["exclusiveMinimum"]]) &&
        x <= schema[["exclusiveMinimum"]]
    ) {
      out <- c(
        out,
        fail("%s is not above %s", format(x), schema[["exclusiveMinimum"]])
      )
    }
  }
  if (is.list(x) && "object" %in% types && !is.null(names(x))) {
    out <- c(out, cnx_schema_object(x, schema, root, path))
  } else if (
    is.list(x) && !length(x) && !identical(unlist(schema[["type"]]), "array")
  ) {
    out <- c(out, cnx_schema_empty(schema, path))
  }
  if (is.list(x) && "array" %in% types && is.null(names(x))) {
    out <- c(out, cnx_schema_array(x, schema, root, path))
  }
  out
}

cnx_json_show <- function(x) {
  if (is.null(x)) {
    "null"
  } else if (is.character(x)) {
    deparse(x)
  } else if (is.list(x)) {
    "a list"
  } else {
    format(x)
  }
}

cnx_schema_one_of <- function(x, branches, root, path) {
  at <- if (nzchar(path)) path else "(manifest)"
  found <- lapply(branches, function(b) cnx_schema_errors(x, b, root, path))
  n_ok <- sum(lengths(found) == 0L)
  if (n_ok == 1L) {
    return(character())
  }
  if (n_ok > 1L) {
    return(sprintf("%s: fits %d alternatives, it must fit one", at, n_ok))
  }
  # none fits: show why the closest one does not. A branch that fails only
  # because it is another kind of value (`null` against an object) is not the
  # one the author meant, unless every branch is like that.
  wrong_kind <- vapply(
    found,
    function(e) length(e) == 1L && startsWith(e, paste0(at, ": should be")),
    NA
  )
  size <- lengths(found) + 1000L * wrong_kind
  found[[which.min(size)]]
}

# `required`, `properties`, `additionalProperties` and `minProperties`.
cnx_schema_object <- function(x, schema, root, path) {
  out <- character()
  at <- if (nzchar(path)) path else "(manifest)"
  have <- names(x)
  req <- unlist(schema[["required"]])
  for (key in setdiff(req, have)) {
    out <- c(out, sprintf("%s: is missing `%s`", at, key))
  }
  if (
    !is.null(schema[["minProperties"]]) &&
      length(x) < schema[["minProperties"]]
  ) {
    out <- c(out, sprintf("%s: has no properties", at))
  }
  props <- schema[["properties"]]
  extra <- schema[["additionalProperties"]]
  for (key in unique(have)) {
    sub <- props[[key]]
    if (!is.null(sub) || key %in% names(props)) {
      out <- c(
        out,
        cnx_schema_errors(x[[key]], sub, root, cnx_schema_path(path, key))
      )
    } else if (isFALSE(extra)) {
      out <- c(out, sprintf("%s: `%s` is not a known key", at, key))
    } else if (is.list(extra)) {
      out <- c(
        out,
        cnx_schema_errors(x[[key]], extra, root, cnx_schema_path(path, key))
      )
    }
  }
  out
}

# An empty list stands for `{}` as well as `[]`: the object rules that do not
# need a key still apply.
cnx_schema_empty <- function(schema, path) {
  at <- if (nzchar(path)) path else "(manifest)"
  out <- character()
  for (key in unlist(schema[["required"]])) {
    out <- c(out, sprintf("%s: is missing `%s`", at, key))
  }
  if (!is.null(schema[["minProperties"]]) && schema[["minProperties"]] > 0L) {
    out <- c(out, sprintf("%s: has no properties", at))
  }
  out
}

# TRUE when `schema` asks of its items no more than a type (string, integer or
# number) and a `minimum` or `maximum`, and every item of the list `x` meets
# it: a column's counts can be a million numbers, which must not cost a schema
# walk each. Any other case, a bad item included, goes the long way, which also
# words the problem.
cnx_schema_plain_items <- function(x, schema, root) {
  items <- schema[["items"]]
  if (is.list(items) && !is.null(items[["$ref"]]) && length(items) == 1L) {
    items <- root[["$defs"]][[sub("^#/\\$defs/", "", items[["$ref"]])]]
  }
  type <- if (is.list(items)) items[["type"]]
  if (
    !length(x) ||
      !is.character(type) ||
      length(type) != 1L ||
      !all(names(items) %in% c("type", "minimum", "maximum")) ||
      !type %in% c("string", "integer", "number")
  ) {
    return(FALSE)
  }
  if (any(vapply(x, is.list, NA)) || any(lengths(x) != 1L)) {
    return(FALSE)
  }
  v <- unlist(x, use.names = FALSE)
  if (anyNA(v)) {
    return(FALSE)
  }
  # `unlist` turns a mix into one type, so the type is read item by item
  if (type == "string") {
    return(all(vapply(x, is.character, NA)) && is.null(items[["minimum"]]))
  }
  if (!all(vapply(x, is.numeric, NA)) || !all(is.finite(v))) {
    return(FALSE)
  }
  if (type == "integer" && !all(v == floor(v))) {
    return(FALSE)
  }
  (is.null(items[["minimum"]]) || all(v >= items[["minimum"]])) &&
    (is.null(items[["maximum"]]) || all(v <= items[["maximum"]]))
}

cnx_schema_array <- function(x, schema, root, path) {
  out <- character()
  at <- if (nzchar(path)) path else "(manifest)"
  n <- length(x)
  if (!is.null(schema[["minItems"]]) && n < schema[["minItems"]]) {
    out <- c(
      out,
      sprintf(
        "%s: has %d items, needs at least %d",
        at,
        n,
        schema[["minItems"]]
      )
    )
  }
  if (!is.null(schema[["maxItems"]]) && n > schema[["maxItems"]]) {
    out <- c(
      out,
      sprintf("%s: has %d items, at most %d", at, n, schema[["maxItems"]])
    )
  }
  if (!is.null(schema[["items"]]) && !cnx_schema_plain_items(x, schema, root)) {
    for (i in seq_len(n)) {
      out <- c(
        out,
        cnx_schema_errors(
          x[[i]],
          schema[["items"]],
          root,
          cnx_schema_path(path, i)
        )
      )
    }
  }
  out
}

#' Problems of a parsed manifest against the manifest schema
#'
#' @param manifest The manifest as `cnx_read_json()` gives it, or JSON text.
#' @param schema The parsed schema; the manifest schema by default.
#' @return A character vector, one problem each, `<where>: <what>`; empty when
#'   the manifest matches.
#' @noRd
cnx_schema_check <- function(manifest, schema = cnx_manifest_schema()) {
  if (is.character(manifest) && length(manifest) == 1L) {
    manifest <- jsonlite::fromJSON(manifest, simplifyVector = FALSE)
  }
  cnx_schema_errors(manifest, schema, schema)
}
