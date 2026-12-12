# The cache directory of the build engine (spec 6.6.9).
#
#   <cache>/res/<key>/       the result of one step, with `step.json`
#   <cache>/res/<key>.tmp-N  a result being written by process N
#   <cache>/used/<key>       an empty file; its time is when <key> was last used
#   <cache>/refs/<owner>.json  the keys an owner (a recipe) still needs
#
# Nothing in the cache is needed to be correct, only to be quick: the whole
# directory can be deleted at any time and the next build computes again.

# The time unit of `used/` is a file's modification time, so it works across
# processes without a lock.

eng_cache_keys <- function(cache) {
  dirs <- list.files(file.path(cache, "res"), full.names = FALSE)
  dirs <- dirs[!grepl(".", dirs, fixed = TRUE)]
  dirs[file.exists(file.path(cache, "res", dirs, "step.json"))]
}

#' Put a finished result into the cache
#'
#' `tmp` is a directory a step wrote completely (with `step.json`); it becomes
#' `dir` in one rename. When two processes store the same key one of them wins
#' and the other drops its copy: the key means the same content, so either is
#' right and what stays is whole.
#'
#' @return `"stored"` or `"existing"` (the key was already there).
#' @noRd
eng_cache_store <- function(tmp, dir) {
  if (file.exists(file.path(dir, "step.json"))) {
    unlink(tmp, recursive = TRUE)
    return("existing")
  }
  if (dir.exists(dir)) {
    # the name was taken by something without `step.json`: leftovers, not a
    # result; move it out of the way with one rename, then delete it
    gone <- paste0(dir, ".gone-", Sys.getpid())
    if (file.rename(dir, gone)) {
      unlink(gone, recursive = TRUE)
    }
  }
  if (file.rename(tmp, dir)) {
    return("stored")
  }
  if (file.exists(file.path(dir, "step.json"))) {
    unlink(tmp, recursive = TRUE)
    return("existing")
  }
  eng_abort(
    "cannot store the result in the cache",
    class = "eng_write_failed",
    dir = dir
  )
}

# Say that `key` was just used.
eng_cache_touch <- function(cache, keys) {
  dir <- file.path(cache, "used")
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  for (key in unique(keys)) {
    file.create(file.path(dir, key), showWarnings = FALSE)
    Sys.setFileTime(file.path(dir, key), Sys.time())
  }
  invisible(keys)
}

eng_cache_write_atomic <- function(file, text) {
  dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
  tmp <- paste0(file, ".tmp-", Sys.getpid())
  on.exit(unlink(tmp), add = TRUE)
  writeBin(charToRaw(enc2utf8(text)), tmp)
  if (!file.rename(tmp, file)) {
    # Windows does not rename over an existing file
    unlink(file)
    if (!file.rename(tmp, file)) {
      eng_abort(
        "cannot write into the cache",
        class = "eng_write_failed",
        file = file
      )
    }
  }
  invisible(file)
}

#' Record which keys an owner still needs
#'
#' An owner is whatever keeps results alive: one recipe, one Project. Each
#' owner has one file, rewritten whole every time, so what a recipe no longer
#' needs stops being protected as soon as it records again.
#' @noRd
eng_cache_reference <- function(cache, owner, keys) {
  eng_cache_write_atomic(
    file.path(cache, "refs", paste0(eng_cache_owner_file(owner), ".json")),
    paste0(
      cnx_to_json(list(
        owner = owner,
        time = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"),
        keys = as.list(sort(unique(as.character(keys))))
      )),
      "\n"
    )
  )
  invisible(keys)
}

# An owner is any text; its file name is made of what is safe to use.
eng_cache_owner_file <- function(owner) {
  paste0(
    gsub("[^A-Za-z0-9._-]", "_", substr(owner, 1L, 40L)),
    "-",
    substr(digest::digest(owner, algo = "md5", serialize = FALSE), 1L, 8L)
  )
}

# Stop protecting what `owner` needed.
eng_cache_unreference <- function(cache, owner) {
  unlink(file.path(
    cache,
    "refs",
    paste0(eng_cache_owner_file(owner), ".json")
  ))
  invisible(NULL)
}

# The keys any owner needs.
eng_cache_referenced <- function(cache) {
  files <- list.files(
    file.path(cache, "refs"),
    pattern = "\\.json$",
    full.names = TRUE
  )
  unique(unlist(lapply(files, function(f) {
    unlist(tryCatch(cnx_read_json(f)$keys, error = function(e) NULL))
  })))
}

eng_cache_dir_bytes <- function(dir) {
  files <- list.files(
    dir,
    recursive = TRUE,
    full.names = TRUE,
    all.files = TRUE
  )
  sum(file.size(files), na.rm = TRUE)
}

# When a result was last used; for one never recorded, when it was written.
eng_cache_last_used <- function(cache, keys) {
  used <- file.mtime(file.path(cache, "used", keys))
  made <- file.mtime(file.path(cache, "res", keys, "step.json"))
  ifelse(is.na(used), made, used)
}

# Remove a directory so that no reader sees a half-deleted one: one rename
# takes it out of its name, then it is deleted.
eng_cache_remove <- function(dir) {
  gone <- paste0(dir, ".gone-", Sys.getpid())
  unlink(gone, recursive = TRUE)
  if (file.rename(dir, gone)) {
    unlink(gone, recursive = TRUE)
  } else {
    unlink(dir, recursive = TRUE)
  }
  !dir.exists(dir)
}

#' Clean the cache
#'
#' Removes, in this order: temporary directories nobody wrote to for
#' `stale_after` seconds (a process that died); result directories without
#' `step.json`; results nobody references, oldest use first, keeping the
#' `keep_recent` most recently used; and, with `max_bytes`, more unreferenced
#' results (oldest first) until the cache is not bigger. A key an owner still
#' references is never removed.
#'
#' @param cache The cache directory.
#' @param keep_recent How many unreferenced results to keep.
#' @param max_bytes `NULL`, or the size the cache should not exceed.
#' @param stale_after Seconds after which an unwritten temporary directory is
#'   taken as left by a dead process.
#' @return A data frame of what was removed: `key`, `bytes`, `reason`.
#' @noRd
eng_cache_clean <- function(
  cache,
  keep_recent = 20L,
  max_bytes = NULL,
  stale_after = 86400
) {
  removed <- data.frame(
    key = character(),
    bytes = numeric(),
    reason = character(),
    stringsAsFactors = FALSE
  )
  note <- function(removed, key, bytes, reason) {
    rbind(
      removed,
      data.frame(key = key, bytes = bytes, reason = reason)
    )
  }
  res <- file.path(cache, "res")
  now <- Sys.time()
  entries <- list.files(res, full.names = FALSE)
  # what a process left while writing, or while deleting
  temp <- entries[grepl("\\.(tmp|gone)-", entries)]
  for (name in temp) {
    path <- file.path(res, name)
    age <- as.numeric(difftime(now, file.mtime(path), units = "secs"))
    if (!is.na(age) && age > stale_after) {
      bytes <- eng_cache_dir_bytes(path)
      eng_cache_remove(path)
      removed <- note(removed, name, bytes, "temporary")
    }
  }
  entries <- setdiff(entries, temp)
  for (name in entries[!file.exists(file.path(res, entries, "step.json"))]) {
    path <- file.path(res, name)
    bytes <- eng_cache_dir_bytes(path)
    eng_cache_remove(path)
    removed <- note(removed, name, bytes, "incomplete")
  }
  keys <- eng_cache_keys(cache)
  loose <- setdiff(keys, eng_cache_referenced(cache))
  if (length(loose)) {
    loose <- loose[order(eng_cache_last_used(cache, loose), decreasing = TRUE)]
    for (key in loose[seq_along(loose) > keep_recent]) {
      path <- file.path(res, key)
      bytes <- eng_cache_dir_bytes(path)
      eng_cache_remove(path)
      unlink(file.path(cache, "used", key))
      removed <- note(removed, key, bytes, "unused")
    }
    loose <- loose[seq_along(loose) <= keep_recent]
  }
  if (!is.null(max_bytes) && length(loose)) {
    sizes <- vapply(
      eng_cache_keys(cache),
      function(k) eng_cache_dir_bytes(file.path(res, k)),
      numeric(1)
    )
    total <- sum(sizes)
    # the oldest first
    for (key in rev(loose)) {
      if (total <= max_bytes) {
        break
      }
      eng_cache_remove(file.path(res, key))
      unlink(file.path(cache, "used", key))
      total <- total - sizes[[key]]
      removed <- note(removed, key, sizes[[key]], "over capacity")
    }
  }
  # markers of results that are not there any more
  marks <- list.files(file.path(cache, "used"))
  unlink(file.path(cache, "used", setdiff(marks, eng_cache_keys(cache))))
  removed
}
