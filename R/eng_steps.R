# Build steps and their input keys (spec 6.6).
#
# A build is a set of steps. Each step has a registered shape: its name, the
# steps it needs, which fields of the recipe it reads, and a version number.
# The *input key* of a step is a hash of exactly that and nothing else: the
# values of the registered fields, the keys of the steps it needs, the step's
# version and its constant parameters. The same key is the same result, so a
# step whose key is already in the cache is not run again; and a field that no
# step registered cannot change any key.
#
# A plan is the steps of one recipe with their keys (`eng_plan()`), a run is
# the plan executed in this process in dependency order (`eng_run()`). The
# step definitions of the engine are in `R/eng_steps_defs.R`.

#' Describe a build step
#'
#' @param name The step's name (`"expression"`, `"analysis:markers"`).
#' @param version A whole number. Raising it makes every key of the step new.
#' @param fields A function selecting the key material, or paths into the data set's recipe (`"expression.assay"`,
#'   `"source"`, `"."` for all of it) whose values enter the key.
#' @param except Paths taken out of what `fields` selected.
#' @param deps The names of steps of the same data set this step needs, or a
#'   function of the names already in the plan that returns them.
#' @param params Constants that enter the key (a list, or a function that
#'   returns one when the plan is made).
#' @param when For a step that exists once: a function `(dataset, inputs)`
#'   that says whether the data set needs it. Default: always.
#' @param each For a step that exists once per value (`"groupstats"` per
#'   column): a function `(dataset, inputs)` that returns the values. The
#'   steps are named `<name>:<value>`.
#' @param input Whether the step takes a value from outside the recipe (the
#'   hash of a column's content): it is looked up in `inputs` under the step's
#'   name and enters the key.
#' @param scope `"dataset"` or `"recipe"` (a step that reads the whole recipe
#'   and needs the steps of every data set).
#' @param opens_source Whether the step opens the data set's source file
#'   (`probe`, `ingest`, `expression`). The steps of one source that is read as
#'   a whole object run in one worker process one after the other and share the
#'   object they read (spec 6.9).
#' @param run The function that does the work, `function(ctx)`; `NULL` for a
#'   step that is declared but not written yet.
#' @noRd
eng_step <- function(
  name,
  version = 1L,
  fields = character(),
  except = character(),
  deps = character(),
  params = NULL,
  when = NULL,
  each = NULL,
  input = FALSE,
  scope = "dataset",
  opens_source = FALSE,
  run = NULL
) {
  stopifnot(
    is.character(name),
    length(name) == 1L,
    nzchar(name),
    scope %in% c("dataset", "recipe"),
    is.numeric(version),
    length(version) == 1L
  )
  structure(
    list(
      name = name,
      version = as.integer(version),
      fields = fields,
      except = except,
      deps = deps,
      params = params,
      when = when,
      each = each,
      input = input,
      scope = scope,
      opens_source = isTRUE(opens_source),
      run = run
    ),
    class = "eng_step"
  )
}

# -- keys ----------------------------------------------------------------------

# The value at `path` ("meta.main_group") of a recipe part; "." is all of it.
eng_field_get <- function(x, path) {
  if (identical(path, ".")) {
    return(x)
  }
  for (key in strsplit(path, ".", fixed = TRUE)[[1L]]) {
    if (!is.list(x)) {
      return(NULL)
    }
    x <- x[[key]]
  }
  x
}

# `x` without the value at `path`.
eng_field_drop <- function(x, path) {
  keys <- strsplit(path, ".", fixed = TRUE)[[1L]]
  eng_drop_in(x, keys)
}

eng_drop_in <- function(x, keys) {
  if (!is.list(x) || is.null(x[[keys[[1L]]]])) {
    return(x)
  }
  if (length(keys) == 1L) {
    x[[keys[[1L]]]] <- NULL
  } else {
    x[[keys[[1L]]]] <- eng_drop_in(x[[keys[[1L]]]], keys[-1L])
  }
  x
}

# The same value with the keys of every object in byte order, so the text does
# not depend on the order the recipe was built in.
eng_sort_keys <- function(x) {
  if (!is.list(x)) {
    return(x)
  }
  x <- lapply(x, eng_sort_keys)
  keys <- names(x)
  if (!is.null(keys) && length(x) > 1L) {
    x <- x[order(keys, method = "radix")]
  }
  x
}

eng_key_text <- function(x) {
  cnx_to_json(eng_sort_keys(x))
}

# 96 bits of a 128-bit hash of the key text: enough that two different inputs
# do not meet, short enough for a path on Windows (spec 4.1).
eng_key_hash <- function(text) {
  substr(rlang::hash(text), 1L, 24L)
}

#' The input key of one step
#'
#' @param step An `eng_step`.
#' @param dataset The data set's recipe (with the defaults the engine inferred
#'   filled in, when a step reads a field the user left to the default).
#' @param dep_keys A named character vector: the keys of the steps it needs,
#'   named by step.
#' @param name The step's name in the plan (`"groupstats:celltype"`).
#' @param input The outside value, or `NULL`.
#' @param recipe The whole recipe, for a step of scope `"recipe"`.
#' @noRd
eng_step_key <- function(
  step,
  dataset,
  dep_keys,
  name = step$name,
  input = NULL,
  recipe = NULL
) {
  source <- if (identical(step$scope, "recipe")) recipe else dataset
  fields <- if (is.function(step$fields)) step$fields(source) else stats::setNames(
    lapply(step$fields, function(path) {
      value <- eng_field_get(source, path)
      for (drop in step$except) {
        if (identical(path, ".") || startsWith(drop, paste0(path, "."))) {
          value <- eng_field_drop_relative(value, drop, path)
        }
      }
      value
    }),
    step$fields
  )
  params <- if (is.function(step$params)) step$params() else step$params
  eng_key_hash(eng_key_text(list(
    step = name,
    version = step$version,
    params = params,
    fields = fields,
    input = input,
    deps = as.list(dep_keys)
  )))
}

# `drop` is a path from the root; `value` is the part at `base`.
eng_field_drop_relative <- function(value, drop, base) {
  rest <- if (identical(base, ".")) {
    drop
  } else {
    substring(drop, nchar(base) + 2L)
  }
  eng_field_drop(value, rest)
}

# -- plans ---------------------------------------------------------------------

#' The steps of a recipe with their keys
#'
#' @param recipe A recipe, with the data sets' defaults filled in.
#' @param steps The step definitions (`eng_steps()`).
#' @param inputs Values from outside the recipe, by data set id and step name:
#'   `list(d01 = list("groupstats:celltype" = "<hash of the column>"))`. A step
#'   declared with `each` takes its values from the names here as well.
#' @return A plan: `nodes` (by id, `"d01/expression"`, `"package"`) in an order
#'   in which every step comes after the steps it needs. A node has `id`,
#'   `name`, `dataset`, `deps` (ids), `key` and the definition `step`.
#' @noRd
eng_plan <- function(recipe, steps = eng_steps(), inputs = list()) {
  # a plan made of the registered steps can be remade from its recipe and
  # inputs, so a worker needs only those (spec 6.9)
  registered <- missing(steps)
  eng_steps_check(steps)
  nodes <- list()
  by_dataset <- list()
  for (d in recipe$datasets) {
    id <- d$id
    mine <- list()
    present <- character()
    for (step in steps) {
      if (!identical(step$scope, "dataset")) {
        next
      }
      names <- eng_step_names(step, d, inputs[[id]])
      for (name in names) {
        deps <- eng_step_deps(step, present, name)
        missing <- setdiff(deps, present)
        if (length(missing)) {
          eng_abort(
            sprintf(
              "step %s needs %s, which the plan does not have",
              name,
              paste(missing, collapse = ", ")
            ),
            class = "eng_bad_plan"
          )
        }
        dep_keys <- vapply(
          deps,
          function(dep) mine[[dep]]$key,
          character(1)
        )
        key <- eng_step_key(
          step,
          d,
          dep_keys,
          name = name,
          input = if (isTRUE(step$input)) inputs[[id]][[name]] else NULL
        )
        mine[[name]] <- list(
          id = paste0(id, "/", name),
          name = name,
          dataset = id,
          deps = if (length(deps)) paste0(id, "/", deps) else character(),
          key = key,
          step = step
        )
        present <- c(present, name)
      }
    }
    by_dataset[[id]] <- mine
    for (node in mine) {
      nodes[[node$id]] <- node
    }
  }
  for (step in steps) {
    if (!identical(step$scope, "recipe")) {
      next
    }
    dep_ids <- unlist(lapply(by_dataset, function(mine) {
      eng_recipe_scope_deps(step, mine)
    }))
    dep_keys <- vapply(dep_ids, function(id) nodes[[id]]$key, character(1))
    nodes[[step$name]] <- list(
      id = step$name,
      name = step$name,
      dataset = NULL,
      deps = unname(dep_ids),
      key = eng_step_key(step, NULL, dep_keys, recipe = recipe),
      step = step
    )
  }
  structure(
    list(
      nodes = nodes,
      recipe = recipe,
      inputs = inputs,
      steps = if (!registered) steps
    ),
    class = "eng_plan"
  )
}

# The names a step has in one data set: none, one, or one per value.
eng_step_names <- function(step, dataset, inputs) {
  if (!is.null(step$each)) {
    values <- step$each(dataset, inputs)
    return(if (length(values)) paste0(step$name, ":", values) else character())
  }
  if (is.null(step$when) || isTRUE(step$when(dataset, inputs))) {
    step$name
  } else {
    character()
  }
}

eng_step_deps <- function(step, present, name) {
  deps <- if (is.function(step$deps)) step$deps(present) else step$deps
  as.character(deps)
}

# A step of the whole recipe needs the steps of each data set it names (by
# default the data set's `assemble`).
eng_recipe_scope_deps <- function(step, mine) {
  deps <- if (is.function(step$deps)) step$deps(names(mine)) else step$deps
  vapply(
    intersect(deps, names(mine)),
    function(name) mine[[name]]$id,
    character(1),
    USE.NAMES = FALSE
  )
}

eng_steps_check <- function(steps) {
  names <- vapply(steps, function(step) step$name, character(1))
  if (anyDuplicated(names)) {
    eng_abort(
      sprintf("a step is declared twice: %s", names[anyDuplicated(names)]),
      class = "eng_bad_plan"
    )
  }
  invisible(TRUE)
}

#' The ids of the steps that differ between two plans: a key that changed, a
#' step that is only in one of them.
#' @noRd
eng_plan_diff <- function(a, b) {
  ids <- union(names(a$nodes), names(b$nodes))
  changed <- vapply(
    ids,
    function(id) !identical(a$nodes[[id]]$key, b$nodes[[id]]$key),
    logical(1)
  )
  sort(ids[changed], method = "radix")
}

#' The plan's ids that `targets` need, the targets included, in plan order.
#' @noRd
eng_plan_needed <- function(plan, targets) {
  unknown <- setdiff(targets, names(plan$nodes))
  if (length(unknown)) {
    eng_abort(
      sprintf("the plan has no step %s", paste(unknown, collapse = ", ")),
      class = "eng_bad_plan"
    )
  }
  need <- character()
  todo <- targets
  while (length(todo)) {
    id <- todo[[1L]]
    todo <- todo[-1L]
    if (id %in% need) {
      next
    }
    need <- c(need, id)
    todo <- c(todo, plan$nodes[[id]]$deps)
  }
  intersect(names(plan$nodes), need)
}
