# Values only R can make cheaply (spec 9.3). The browser asks with
# `cnx_derive`, R answers with `cnx_derived`, and the result is a file that the
# browser then fetches like any other (`<prefix>/derived/<fingerprint>/<hash>.<ext>`).
#
# One request is worked on per turn of the event loop, the sessions take turns,
# and the same request made twice is made once.

VAPP_DERIVE_KINDS <- c(
  "expr_mean",
  "selection_table",
  "morans_i",
  "hla_network",
  "hla_typing",
  "trekker_image"
)

# Where the results are kept while the process lives.
vapp_derived_dir <- function() {
  dir <- getOption("cerebro.derived_dir", file.path(tempdir(), "cnx-derived"))
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  normalizePath(dir, winslash = "/", mustWork = TRUE)
}

vapp_derive_error <- function(message, class = NULL) {
  vapp_abort(message, class = c(class, "vapp_derive_error"))
}

# ---- the key -----------------------------------------------------------------

# The id of the feature space a request names (by id or by name); the only one
# of a data set when none is named. The same space by id or by name is one
# request.
vapp_expression_space <- function(space, dataset) {
  spaces <- dataset$manifest$expression
  ids <- vapply(spaces, function(e) e$id, "")
  names_ <- vapply(spaces, function(e) e$name, "")
  if (is.null(space) && length(ids) == 1L) {
    space <- ids[[1]]
  }
  at <- if (is.character(space) && length(space) == 1L) {
    match(space, c(ids, names_))
  } else {
    NA_integer_
  }
  if (is.na(at)) {
    vapp_derive_error(
      sprintf(
        "the feature space must be one of %s",
        paste(names_, collapse = ", ")
      ),
      "vapp_derive_bad_params"
    )
  }
  ids[[(at - 1L) %% length(ids) + 1L]]
}

# The parameters of a request in the form that makes equal requests equal:
# known names only, genes sorted and without repeats, the space named.
vapp_derive_canonical <- function(kind, params, dataset) {
  if (!is.list(params)) {
    vapp_derive_error(
      "the parameters are not an object",
      "vapp_derive_bad_params"
    )
  }
  if (identical(kind, "expr_mean")) {
    genes <- unlist(params$genes, use.names = FALSE)
    if (!is.character(genes) || length(genes) == 0L || anyNA(genes)) {
      vapp_derive_error(
        "`genes` must be a list of gene names",
        "vapp_derive_bad_params"
      )
    }
    space <- vapp_expression_space(params$space, dataset)
    return(list(genes = sort(unique(genes)), space = space))
  }
  if (identical(kind, "selection_table")) {
    return(vapp_table_canonical(params, dataset))
  }
  if (identical(kind, "morans_i")) {
    return(vapp_moran_canonical(params, dataset))
  }
  if (identical(kind, "hla_network")) {
    return(vapp_hla_network_canonical(params, dataset))
  }
  if (identical(kind, "hla_typing")) {
    return(vapp_hla_context_canonical(params, dataset))
  }
  if (identical(kind, "trekker_image")) {
    return(vapp_trekker_image_canonical(params, dataset))
  }
  vapp_derive_error(
    sprintf("the derived value %s is not available yet", kind),
    "vapp_derive_unsupported"
  )
}

# `<fingerprint>/<kind>/<hash of the parameters>`, as the parts and as text.
vapp_derive_key <- function(fingerprint, kind, canonical) {
  parts <- if (identical(kind, "selection_table")) {
    vapp_table_key_parts(canonical)
  } else {
    canonical
  }
  json <- as.character(jsonlite::toJSON(
    parts,
    auto_unbox = TRUE,
    null = "null"
  ))
  hash <- rlang::hash(charToRaw(enc2utf8(json)))
  list(
    fingerprint = fingerprint,
    kind = kind,
    hash = hash,
    text = paste(fingerprint, kind, hash, sep = "/")
  )
}

# ---- the queue ---------------------------------------------------------------

# Requests waiting, taken in turns: first-come among the owners, one request of
# each owner before a second of any. A request already waiting under the same
# key takes the new waiter instead of becoming a second request.
vapp_queue <- function() {
  # `items`: key text -> list(key, work, owners, waiters); `order`: the owners,
  # in the order they first had something waiting
  st <- new.env(parent = emptyenv())
  st$items <- list()
  st$order <- character()
  push <- function(owner, key, work, waiter) {
    at <- st$items[[key$text]]
    if (is.null(at)) {
      st$items[[key$text]] <- list(
        key = key,
        work = work,
        owners = owner,
        waiters = list(waiter)
      )
    } else {
      st$items[[key$text]]$waiters[[length(at$waiters) + 1L]] <- waiter
      st$items[[key$text]]$owners <- c(at$owners, owner)
    }
    if (!owner %in% st$order) {
      st$order <- c(st$order, owner)
    }
    invisible(NULL)
  }
  # The item the next owner in turn has waiting, taken out; `NULL` if none.
  pop <- function() {
    for (owner in st$order) {
      # the oldest item that has this owner as its first owner
      for (k in names(st$items)) {
        if (identical(st$items[[k]]$owners[[1]], owner)) {
          item <- st$items[[k]]
          st$items[[k]] <- NULL
          # the owner goes to the back, or leaves when it has nothing else
          st$order <- st$order[st$order != owner]
          if (any(vapply(st$items, function(i) owner %in% i$owners[1], NA))) {
            st$order <- c(st$order, owner)
          }
          return(item)
        }
      }
    }
    NULL
  }
  # Takes `owner` out of everything waiting: its waiters go, and a request nobody
  # waits for any more goes.
  drop <- function(owner) {
    for (k in names(st$items)) {
      keep <- st$items[[k]]$owners != owner
      if (!any(keep)) {
        st$items[[k]] <- NULL
      } else {
        st$items[[k]]$owners <- st$items[[k]]$owners[keep]
        st$items[[k]]$waiters <- st$items[[k]]$waiters[keep]
      }
    }
    st$order <- st$order[st$order != owner]
    # an owner whose own items are gone may still be waiting on others
    for (k in names(st$items)) {
      first <- st$items[[k]]$owners[[1]]
      if (!first %in% st$order) {
        st$order <- c(st$order, first)
      }
    }
    invisible(NULL)
  }
  list(push = push, pop = pop, drop = drop, size = function() length(st$items))
}

# ---- the work ----------------------------------------------------------------

# The file a result is kept in, and the end of its name.
vapp_derive_ext <- function(kind, canonical) {
  if (identical(kind, "selection_table")) {
    canonical$format
  } else if (kind %in% c("morans_i", "hla_network", "hla_typing", "trekker_image")) {
    "json"
  } else {
    "f32"
  }
}

vapp_derive_file <- function(dir, key, canonical) {
  file.path(
    dir,
    key$fingerprint,
    paste0(key$hash, ".", vapp_derive_ext(key$kind, canonical))
  )
}

# Makes the file of one result and returns what the page needs to know of it.
vapp_derive_compute <- function(registry, key, canonical, dir) {
  dataset <- registry$open_fingerprint(key$fingerprint)
  file <- vapp_derive_file(dir, key, canonical)
  table <- identical(key$kind, "selection_table")
  if (identical(key$kind, "morans_i")) {
    return(vapp_moran_result(dataset, file, canonical))
  }
  if (identical(key$kind, "trekker_image")) {
    return(vapp_trekker_image_result(registry, key, file, dir))
  }
  if (identical(key$kind, "hla_network")) {
    return(vapp_hla_context_result(dataset, file, canonical))
  }
  if (identical(key$kind, "hla_typing")) {
    return(vapp_hla_context_result(dataset, file, canonical))
  }
  if (!file.exists(file)) {
    dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
    tmp <- paste0(file, ".tmp")
    on.exit(unlink(tmp), add = TRUE)
    if (table) {
      vapp_table_write(
        vapp_table_frame(dataset, canonical),
        tmp,
        canonical$format
      )
    } else {
      values <- dataset$expression_mean(
        canonical$genes,
        expr = canonical$space
      )
      writeBin(as.numeric(values), tmp, size = 4L, endian = "little")
    }
    if (!file.rename(tmp, file)) {
      vapp_derive_error("cannot write the result")
    }
  }
  rel <- paste0("derived/", key$fingerprint, "/", basename(file))
  if (table) {
    return(list(
      rel = rel,
      name = sprintf(
        "selection_%s_cells.%s",
        length(canonical$rows),
        canonical$format
      )
    ))
  }
  list(rel = rel, dtype = "f32", length = dataset$n_cells)
}

# The service of the process: `submit()` puts a request in, `pump()` does one.
# `compute` is a parameter for the tests.
vapp_derive_service <- function(
  registry,
  dir = vapp_derived_dir(),
  compute = vapp_derive_compute,
  auto = TRUE
) {
  queue <- vapp_queue()
  state <- new.env(parent = emptyenv())
  state$scheduled <- FALSE

  answer <- function(waiter, res = NULL, error = NULL) {
    tryCatch(waiter(res, error), error = function(e) NULL)
  }

  pump <- function() {
    item <- queue$pop()
    if (is.null(item)) {
      return(FALSE)
    }
    outcome <- tryCatch(
      list(res = item$work()),
      error = function(e) list(error = conditionMessage(e))
    )
    for (w in item$waiters) {
      answer(w, outcome$res, outcome$error)
    }
    TRUE
  }

  # One request per turn of the event loop, so that the connections are served
  # between two of them. The order is the queue's; this only yields.
  schedule <- function() {
    if (!auto || state$scheduled || queue$size() == 0L) {
      return(invisible(NULL))
    }
    state$scheduled <- TRUE
    # cnx-rules: allow no-later-order
    later::later(
      function() {
        state$scheduled <- FALSE
        pump()
        schedule()
      },
      0
    )
    invisible(NULL)
  }

  # `waiter(res, error)` is called once with the file description or a message.
  submit <- function(owner, request, waiter) {
    key <- NULL
    prepared <- tryCatch(
      {
        if (!request$kind %in% VAPP_DERIVE_KINDS) {
          vapp_derive_error(sprintf(
            "unknown derived kind %s",
            deparse(request$kind)
          ))
        }
        dataset <- registry$open_fingerprint(request$fingerprint)
        canonical <- vapp_derive_canonical(
          request$kind,
          request$params,
          dataset
        )
        key <- vapp_derive_key(request$fingerprint, request$kind, canonical)
        list(key = key, canonical = canonical)
      },
      error = function(e) conditionMessage(e)
    )
    if (is.character(prepared)) {
      return(answer(waiter, error = prepared))
    }
    key <- prepared$key
    file <- vapp_derive_file(dir, key, prepared$canonical)
    if (file.exists(file)) {
      return(answer(
        waiter,
        res = tryCatch(
          compute(registry, key, prepared$canonical, dir),
          error = function(e) NULL
        )
      ))
    }
    queue$push(
      owner,
      key,
      function() compute(registry, key, prepared$canonical, dir),
      waiter
    )
    schedule()
    invisible(NULL)
  }

  list(
    submit = submit,
    pump = pump,
    pending = function() queue$size(),
    cancel_owner = function(owner) queue$drop(owner),
    dir = dir
  )
}

# ---- one session -------------------------------------------------------------

# What a session does with a `cnx_derive` input: checks its shape, hands it to
# the service and sends the answer. `prefix()` is the session's address prefix
# (`NULL` before it has signed in); `send(type, message)` sends a message.
vapp_derive_handle <- function(service, owner, value, prefix, send) {
  # read now, in the session's reactive context: the answer comes later, from
  # the event loop, where a reactive value cannot be read
  base <- prefix()
  reply <- function(rid, res = NULL, error = NULL) {
    if (is.null(error)) {
      if (!is.null(res$rel)) {
        res$url <- paste0(base, "/", res$rel)
        res$rel <- NULL
      }
      send("cnx_derived", list(rid = rid, res = res))
    } else {
      send("cnx_derived", list(rid = rid, error = error))
    }
  }
  rid <- value$rid
  if (!is.numeric(rid) || length(rid) != 1L || is.na(rid)) {
    return(invisible(FALSE))
  }
  if (is.null(base)) {
    reply(rid, error = "sign in first")
    return(invisible(FALSE))
  }
  request <- list(
    fingerprint = value$fingerprint,
    kind = value$kind,
    params = value$params
  )
  if (!is.character(request$fingerprint) || !is.character(request$kind)) {
    reply(rid, error = "the request needs a fingerprint and a kind")
    return(invisible(FALSE))
  }
  service$submit(owner, request, function(res, error) {
    if (is.null(error) && is.null(res)) {
      error <- "the result is not available"
    }
    reply(rid, res, error)
  })
  invisible(TRUE)
}

# Connects a session to the service.
vapp_derive_session <- function(input, session, service, prefix) {
  owner <- session$token
  shiny::observeEvent(input$cnx_derive, {
    vapp_derive_handle(
      service,
      owner,
      input$cnx_derive,
      prefix,
      function(type, message) session$sendCustomMessage(type, message)
    )
  })
  session$onSessionEnded(function() service$cancel_owner(owner))
  invisible(NULL)
}
