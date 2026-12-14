sc_cache <- new.env(parent = emptyenv())
sc_manifest <- function() {
  if (is.null(sc_cache$m)) {
    dir <- tempfile("cnx-sc-")
    dir.create(dir)
    x <- cnx_test_dataset(file.path(dir, "t.cnx"), n_cells = 90, n_genes = 30)
    sc_cache$m <- cnx_read_json(file.path(x$path, "manifest.json"))
    sc_cache$path <- x$path
  }
  sc_cache$m
}

# `val` at `path` (a character vector of keys and indices) replaced
sc_set <- function(m, path, val) {
  if (!length(path)) {
    return(val)
  }
  key <- path[[1L]]
  if (grepl("^[0-9]+$", key)) {
    key <- as.integer(key)
  }
  m[[key]] <- sc_set(m[[key]], path[-1L], val)
  m
}

sc_has <- function(m, pattern) {
  any(grepl(pattern, cnx_schema_check(m), fixed = TRUE))
}

test_that("the checker knows the keywords the schema uses", {
  schema <- jsonlite::fromJSON(
    '{
      "type": "object", "additionalProperties": false, "required": ["a"],
      "properties": {
        "a": {"type": "integer", "minimum": 1, "maximum": 5},
        "b": {"enum": ["x", "y", null]},
        "c": {"type": "array", "minItems": 1, "maxItems": 2,
              "items": {"type": "string", "pattern": "^[a-z]+$"}},
        "d": {"oneOf": [{"type": "null"}, {"const": 7}]},
        "e": {"allOf": [{"type": "object"}, {"required": ["k"]}]},
        "f": false,
        "g": {"type": "string", "minLength": 2}
      }
    }',
    simplifyVector = FALSE
  )
  chk <- function(json) cnx_schema_check(json, schema)
  expect_identical(chk('{"a": 3}'), character())
  expect_identical(
    chk('{"a": 2, "b": null, "c": ["ab"], "d": 7, "e": {"k": 1}, "g": "ab"}'),
    character()
  )
  expect_match(chk("{}"), "missing `a`", fixed = TRUE)
  expect_match(chk('{"a": 1.5}'), "a: should be integer", fixed = TRUE)
  expect_match(chk('{"a": 0}'), "a: 0 is below 1", fixed = TRUE)
  expect_match(chk('{"a": 9}'), "a: 9 is above 5", fixed = TRUE)
  expect_match(chk('{"a": 1, "z": 1}'), "`z` is not a known key", fixed = TRUE)
  expect_match(
    chk('{"a": 1, "b": "q"}'),
    "b: \"q\" is not one of",
    fixed = TRUE
  )
  expect_match(
    chk('{"a": 1, "c": []}'),
    "c: has 0 items, needs at least 1",
    fixed = TRUE
  )
  expect_match(chk('{"a": 1, "c": ["a","b","c"]}'), "at most 2", fixed = TRUE)
  expect_match(
    chk('{"a": 1, "c": ["A"]}'),
    "c[1]: \"A\" does not match",
    fixed = TRUE
  )
  expect_match(chk('{"a": 1, "d": 8}'), "d:", fixed = TRUE)
  expect_match(chk('{"a": 1, "e": {}}'), "e: is missing `k`", fixed = TRUE)
  expect_match(chk('{"a": 1, "f": 1}'), "f: is not allowed", fixed = TRUE)
  expect_match(chk('{"a": 1, "g": "x"}'), "g: is shorter than 2", fixed = TRUE)
  expect_match(chk('{"a": 1, "g": 2}'), "g: should be string", fixed = TRUE)
  # a list where an object is wanted, and the other way round
  expect_match(chk('[1]'), "should be object", fixed = TRUE)
  expect_match(
    chk('{"a": 1, "c": {"x": "y"}}'),
    "c: should be array",
    fixed = TRUE
  )
})

test_that("the manifest of a full test data set matches the schema", {
  expect_identical(cnx_schema_check(sc_manifest()), character())
})

test_that("a key the schema does not know is refused, wherever it is", {
  m <- sc_manifest()
  expect_true(sc_has(sc_set(m, "extra", 1), "`extra` is not a known key"))
  expect_true(sc_has(
    sc_set(m, c("dataset", "extra"), 1),
    "dataset: `extra` is not a known key"
  ))
  expect_true(sc_has(
    sc_set(m, c("meta", 1, "extra"), 1),
    "meta[1]: `extra` is not a known key"
  ))
  expect_true(sc_has(
    sc_set(m, c("meta", 1, "res", "extra"), 1),
    "meta[1].res: `extra` is not a known key"
  ))
  expect_true(sc_has(
    sc_set(m, c("expression", 1, "extra"), 1),
    "expression[1]: `extra`"
  ))
  expect_true(sc_has(
    sc_set(m, c("spatial", "sections", 1, "extra"), 1),
    "spatial.sections[1]: `extra`"
  ))
  expect_true(sc_has(
    sc_set(m, c("hla", "extra"), 1),
    "hla: `extra`"
  ))
  expect_true(sc_has(
    sc_set(m, c("trekker", "extra"), 1),
    "trekker: `extra`"
  ))
  expect_true(sc_has(
    sc_set(m, c("defaults", "display", "extra"), 1),
    "defaults.display: `extra`"
  ))
})

test_that("a missing key, a wrong type and a wrong value are named", {
  m <- sc_manifest()
  m2 <- m
  m2[["n_cells"]] <- NULL
  expect_true(sc_has(m2, "missing `n_cells`"))
  expect_true(sc_has(sc_set(m, "n_cells", "90"), "n_cells: should be integer"))
  expect_true(sc_has(sc_set(m, "version", 2), "version: should be 1"))
  expect_true(sc_has(sc_set(m, "format", "crb"), "format: should be \"cnx\""))
  expect_true(sc_has(
    sc_set(m, c("meta", 1, "res", "hash"), "md5:XYZ"),
    "meta[1].res.hash"
  ))
  expect_true(sc_has(
    sc_set(m, c("meta", 1, "res", "path"), "Meta/000.u8"),
    "meta[1].res.path"
  ))
  expect_true(sc_has(
    sc_set(m, c("meta", 1, "res", "codec"), "zstd"),
    "meta[1].res.codec"
  ))
  expect_true(sc_has(
    sc_set(m, c("projections", 1, "dims"), 4),
    "projections[1].dims"
  ))
  expect_true(sc_has(
    sc_set(m, c("pages", 1), "start"),
    "pages[1]"
  ))
  expect_true(sc_has(
    sc_set(m, c("tables", 1, "kind"), "mystery"),
    "tables[1].kind"
  ))
})

test_that("an array resource needs its shape, and a text one must not have it", {
  m <- sc_manifest()
  m2 <- m
  m2$meta[[1]]$res$shape <- NULL
  expect_true(sc_has(m2, "meta[1].res"))
  expect_true(sc_has(
    sc_set(m, c("meta", 1, "res", "shape"), list(90L, 2L)),
    "meta[1].res.shape"
  ))
  expect_true(sc_has(
    sc_set(m, c("cells", "names", "shape"), list(90L)),
    "cells.names.shape: is not allowed"
  ))
  expect_true(sc_has(
    sc_set(m, c("cells", "names", "dtype"), "u8"),
    "cells.names.dtype"
  ))
  m3 <- m
  m3$expression[[1]]$index$parts <- NULL
  expect_true(sc_has(m3, "expression[1].index: is missing `parts`"))
})

test_that("levels and levels_res are exclusive", {
  m <- sc_manifest()
  lv <- m$meta[[1]]$levels
  both <- m
  both$meta[[1]]$levels_res <- m$cells$names
  expect_true(sc_has(both, "meta[1]"))
  none <- m
  none$meta[[1]]$levels <- NULL
  expect_true(sc_has(none, "meta[1]"))
  expect_true(length(lv) > 0L)
})

test_that("the HLA chain forms are told apart", {
  m <- sc_manifest()
  expect_false(is.null(m$hla))
  guard <- m
  guard$hla$chains[[1]] <- list(
    id = "000",
    chain = "TRA",
    status = "guard",
    message = "too many",
    n_cells = 3L,
    n_segments = 3L
  )
  expect_identical(cnx_schema_check(guard), character())
  bad <- guard
  bad$hla$chains[[1]]$status <- "ok"
  expect_true(sc_has(bad, "hla.chains[1]"))
})

test_that("the schema lists what the writer can produce", {
  s <- cnx_manifest_schema()
  defs <- s[["$defs"]]
  one <- function(x) unlist(x, use.names = FALSE)
  # the display settings of set_defaults()
  disp <- defs$defaults$properties$display$oneOf[[2]]$properties
  expect_setequal(names(disp), names(CNX_DISPLAY_KEYS))
  for (key in names(CNX_DISPLAY_KEYS)) {
    rule <- CNX_DISPLAY_KEYS[[key]]
    got <- disp[[key]]
    switch(
      rule$type,
      logical = expect_identical(got$type, "boolean", info = key),
      range = {
        expect_equal(got$minimum, rule$min, info = key)
        expect_equal(got$maximum, rule$max, info = key)
      },
      enum = expect_equal(one(got$enum), rule$values, info = key)
    )
  }
  expect_identical(
    one(defs$defaults$properties$immune_tabs$oneOf[[2]]$items$enum),
    CNX_IMMUNE_TABS
  )
  expect_setequal(
    one(defs$table$properties$kind$enum),
    names(CNX_TABLE_KINDS)
  )
  expect_identical(
    one(defs$table$properties$status$enum),
    CNX_TABLE_STATUS
  )
  expect_identical(
    names(defs$presets$properties),
    CNX_SECTION_PRESET_KEYS
  )
  expect_identical(
    names(defs$orientation$properties),
    CNX_ORIENTATION_KEYS
  )
  expect_identical(
    names(defs$roi_preset$properties),
    CNX_ROI_PRESET_KEYS
  )
  expect_identical(
    names(defs$defaults$properties$metrics$oneOf[[2]]$properties),
    CNX_METRIC_ROLES
  )
  # every key of the manifest, in the writer's order
  expect_identical(one(s$required), cnx_manifest_keys())
  expect_identical(names(s$properties), cnx_manifest_keys())
})

test_that("no definition of the schema is left unused", {
  txt <- paste(
    readLines(
      system.file("cnx", "manifest.schema.json", package = "CerebroNexus"),
      warn = FALSE
    ),
    collapse = "\n"
  )
  defs <- names(cnx_manifest_schema()[["$defs"]])
  for (d in defs) {
    expect_true(
      grepl(sprintf("\"#/$defs/%s\"", d), txt, fixed = TRUE),
      info = d
    )
  }
})

test_that("the writer refuses a manifest the schema does not accept", {
  # a by_type table of the wrong shape is caught when the field is added
  cells <- cnx_test_cells(10)
  dir <- tempfile("cnx-sc-w-")
  dir.create(dir)
  w <- cnxWriter(file.path(dir, "t.cnx"), cells)
  w$dataset("t")
  xy <- cbind(seq_along(cells), seq_along(cells))
  expect_error(
    w$add_trekker(
      cells,
      xy,
      xy,
      rep("a", 10),
      rep("b", 10),
      fields = list(
        f = list(values = as.numeric(1:10), by_type = list(type = "b"))
      )
    ),
    class = "cnx_bad_trekker"
  )
  w$abort()
})

test_that("validateCerebro reports a manifest that breaks the schema", {
  sc_manifest()
  to <- tempfile("cnx-sc-v-")
  dir.create(to)
  file.copy(sc_cache$path, to, recursive = TRUE)
  p <- file.path(to, basename(sc_cache$path))
  m <- jsonlite::read_json(file.path(p, "manifest.json"))
  m$extra <- 1
  jsonlite::write_json(
    m,
    file.path(p, "manifest.json"),
    auto_unbox = TRUE,
    null = "null",
    digits = NA
  )
  v <- validateCerebro(p)
  expect_false(v$ok)
  expect_identical(unique(v$problems$check), "schema")
  expect_match(v$problems$message[[1]], "`extra` is not a known key")
  expect_identical(v$problems$resource[[1]], "manifest.json")
})

test_that("a list of plain numbers or strings is checked in one go, and still named when it is wrong", {
  schema <- jsonlite::fromJSON(
    '{
      "type": "object",
      "properties": {
        "n": {"type": "array", "items": {"$ref": "#/$defs/count"}},
        "s": {"type": "array", "items": {"type": "string"}},
        "x": {"type": "array", "items": {"type": "number", "maximum": 2}}
      },
      "$defs": {"count": {"type": "integer", "minimum": 0}}
    }',
    simplifyVector = FALSE
  )
  chk <- function(json) cnx_schema_check(json, schema)
  expect_true(cnx_schema_plain_items(
    list(1L, 2L, 0L),
    schema$properties$n,
    schema
  ))
  expect_identical(
    chk('{"n": [0, 5, 7], "s": ["a", "b"], "x": [0.5, 2]}'),
    character()
  )
  expect_match(chk('{"n": [0, -1]}'), "n[2]: -1 is below 0", fixed = TRUE)
  expect_match(chk('{"n": [0, 1.5]}'), "n[2]: should be integer", fixed = TRUE)
  expect_match(chk('{"n": [0, "a"]}'), "n[2]: should be integer", fixed = TRUE)
  expect_match(chk('{"n": [0, null]}'), "n[2]: should be integer", fixed = TRUE)
  expect_match(chk('{"n": [0, [1]]}'), "n[2]: should be integer", fixed = TRUE)
  expect_match(chk('{"s": ["a", 1]}'), "s[2]: should be string", fixed = TRUE)
  expect_match(
    chk('{"s": ["a", null]}'),
    "s[2]: should be string",
    fixed = TRUE
  )
  expect_match(chk('{"x": [1, 3]}'), "x[2]: 3 is above 2", fixed = TRUE)
  expect_identical(chk('{"n": [], "s": []}'), character())
})
