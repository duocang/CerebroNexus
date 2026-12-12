# Identity of a source file or directory (spec 6.5, decision 18).
#
# The identity is the byte count, the modification time and the file id. It is
# read from the file system's metadata only: no function here opens a file or
# reads its contents. A directory source (Zarr, 10x) is described by the files
# under it: the sum of their sizes, the newest modification time, how many
# files there are, and the id of the directory itself.

# The metadata of `path`, as `list(bytes, mtime, file_id, files?)`. This is the
# shape of `identity` in a recipe's `source`. `files` is only present for a
# directory.
eng_identity <- function(path) {
  path <- eng_identity_path(path)
  if (!file.exists(path)) {
    eng_abort(
      paste0("The source does not exist: ", path),
      class = "eng_source_missing",
      path = path
    )
  }
  info <- fs::file_info(path)
  if (!identical(as.character(info$type), "directory")) {
    return(list(
      bytes = eng_identity_count(info$size),
      mtime = eng_identity_time(info$modification_time),
      file_id = eng_identity_file_id(info)
    ))
  }
  all <- fs::dir_info(path, recurse = TRUE, type = "file", fail = FALSE)
  list(
    bytes = eng_identity_count(sum(as.numeric(all$size))),
    mtime = eng_identity_time(
      max(c(info$modification_time, all$modification_time))
    ),
    file_id = eng_identity_file_id(info),
    files = eng_identity_count(nrow(all))
  )
}

# A source as a recipe stores it: the normalized path and its identity.
eng_source_ref <- function(path) {
  list(path = eng_identity_path(path), identity = eng_identity(path))
}

# Whether two identities are the same: every field of both, including the
# optional `files`.
eng_identity_equal <- function(a, b) {
  fields <- c("bytes", "mtime", "file_id", "files")
  all(vapply(
    fields,
    function(f) identical(eng_identity_field(a, f), eng_identity_field(b, f)),
    logical(1)
  ))
}

# Whether two source references are the same source: the same path and the
# same identity. A copy of a file elsewhere has another path, so it is another
# source even when its bytes and times match.
eng_source_same <- function(a, b) {
  identical(eng_identity_key(a$path), eng_identity_key(b$path)) &&
    eng_identity_equal(a$identity, b$identity)
}

# What changed in `path` since `identity` was taken: `character(0)` when
# nothing did, otherwise the names of the fields that differ, or "missing" when
# the file is gone.
eng_identity_changed <- function(path, identity) {
  now <- tryCatch(eng_identity(path), eng_source_missing = function(e) NULL)
  if (is.null(now)) {
    return("missing")
  }
  fields <- c("bytes", "mtime", "file_id", "files")
  differs <- vapply(
    fields,
    function(f) {
      !identical(eng_identity_field(identity, f), eng_identity_field(now, f))
    },
    logical(1)
  )
  fields[differs]
}

eng_identity_field <- function(x, field) {
  value <- x[[field]]
  if (is.null(value)) {
    NULL
  } else if (is.numeric(value)) {
    as.numeric(value)
  } else {
    value
  }
}

eng_identity_path <- function(path) {
  as.character(fs::path_norm(fs::path_abs(path)))
}

# Paths compare without regard to case on Windows, where the file system does.
eng_identity_key <- function(path) {
  path <- eng_identity_path(path)
  if (.Platform$OS.type == "windows") tolower(path) else path
}

# Counts are whole numbers that can pass 2^31, so they stay doubles.
eng_identity_count <- function(x) as.numeric(x)

# UTC, to the millisecond, truncated: two reads of the same file give the same
# text, and a rewrite within the same second still changes it.
eng_identity_time <- function(x) {
  format(x, "%Y-%m-%dT%H:%M:%OS3Z", tz = "UTC")
}

# The device and the index of the file on it, as text. `NULL` where the file
# system does not report them (the recipe schema allows `null`).
eng_identity_file_id <- function(info) {
  device <- as.numeric(info$device_id)
  inode <- as.numeric(info$inode)
  if (!is.finite(device) || !is.finite(inode) || inode == 0) {
    return(NULL)
  }
  sprintf("%.0f:%.0f", device, inode)
}
