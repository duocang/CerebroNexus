# Login material of an app (spec 6.7.2).
#
# The accounts are given by the caller, in memory, for one build. They are
# written into the app as an encrypted SQLite database (`auth/credentials.sqlite`)
# and a file with the database's passphrase (`viewer-auth.env`); nowhere else:
# not in the recipe, the cache, the Project or the report. The passphrase is
# random and is not a password of any account.
#
# Building again to the same place with the same accounts keeps the files that
# are there, so a running deployment keeps its database and its passphrase.

ENG_LOGIN_ENV <- "CEREBRO_AUTH_PASSPHRASE"
ENG_LOGIN_DB <- "auth/credentials.sqlite"
ENG_LOGIN_ENV_FILE <- "viewer-auth.env"
ENG_LOGIN_MAX_ACCOUNTS <- 50L
ENG_LOGIN_MIN_PASSWORD <- 8L

# The accounts as a data frame of `user` and `password`.
#
# `accounts` is a list of `list(username=, password=)`, or a data frame with
# those two columns. User names are trimmed, not empty, not repeated; passwords
# have at least 8 characters; there are at most 50 accounts.
eng_login_accounts <- function(accounts) {
  bad <- function(what) {
    eng_abort(
      paste0("the login accounts are not valid: ", what),
      class = "eng_bad_login"
    )
  }
  if (is.data.frame(accounts)) {
    names(accounts)[names(accounts) == "user"] <- "username"
    if (!all(c("username", "password") %in% names(accounts))) {
      bad("a data frame needs the columns `username` and `password`")
    }
    accounts <- lapply(seq_len(nrow(accounts)), function(i) {
      list(
        username = accounts$username[[i]],
        password = accounts$password[[i]]
      )
    })
  }
  if (!is.list(accounts) || !length(accounts)) {
    bad("give at least one account")
  }
  if (length(accounts) > ENG_LOGIN_MAX_ACCOUNTS) {
    bad(sprintf("at most %d accounts", ENG_LOGIN_MAX_ACCOUNTS))
  }
  text <- function(x) is.character(x) && length(x) == 1L && !is.na(x)
  user <- character(length(accounts))
  password <- character(length(accounts))
  for (i in seq_along(accounts)) {
    a <- accounts[[i]]
    if (!is.list(a) || !text(a$username) || !text(a$password)) {
      bad(sprintf("account %d needs a `username` and a `password`", i))
    }
    user[[i]] <- trimws(a$username)
    password[[i]] <- a$password
    if (!nzchar(user[[i]])) {
      bad(sprintf("account %d has no user name", i))
    }
    if (nchar(password[[i]]) < ENG_LOGIN_MIN_PASSWORD) {
      bad(sprintf(
        "account %d needs a password of at least %d characters",
        i,
        ENG_LOGIN_MIN_PASSWORD
      ))
    }
  }
  if (anyDuplicated(user)) {
    bad(sprintf(
      "the user name '%s' is used twice",
      user[duplicated(user)][[1L]]
    ))
  }
  data.frame(user = user, password = password, stringsAsFactors = FALSE)
}

# Stops when what the login needs is not installed.
eng_login_require <- function() {
  for (pkg in c("shinymanager", "scrypt", "openssl")) {
    if (!requireNamespace(pkg, quietly = TRUE)) {
      eng_abort(
        sprintf("login needs the package %s; install it first", pkg),
        class = "eng_login_unavailable"
      )
    }
  }
  invisible(TRUE)
}

# 32 random bytes from the system's source, as 64 hexadecimal digits.
eng_login_passphrase <- function() {
  paste(sprintf("%02x", as.integer(openssl::rand_bytes(32L))), collapse = "")
}

# The passphrase in a `viewer-auth.env` file, or `NULL` when the file is not
# the one this package writes.
eng_login_read_env <- function(path) {
  if (!file.exists(path) || dir.exists(path)) {
    return(NULL)
  }
  lines <- tryCatch(
    readLines(path, warn = FALSE, encoding = "UTF-8"),
    error = function(e) NULL,
    warning = function(w) NULL
  )
  pattern <- paste0("^", ENG_LOGIN_ENV, "=([0-9a-f]{64})$")
  if (length(lines) != 1L || !grepl(pattern, lines)) {
    return(NULL)
  }
  sub(paste0("^", ENG_LOGIN_ENV, "="), "", lines)
}

# The file with the passphrase: written to a side file, made private, renamed.
eng_login_write_env <- function(path, passphrase) {
  tmp <- paste0(path, ".tmp")
  on.exit(unlink(tmp), add = TRUE)
  writeLines(paste0(ENG_LOGIN_ENV, "=", passphrase), tmp, useBytes = TRUE)
  Sys.chmod(tmp, "0600", use_umask = FALSE)
  if (!file.rename(tmp, path)) {
    eng_abort(
      "cannot write the login passphrase file",
      class = "eng_write_failed"
    )
  }
  invisible(path)
}

# Whether the login files in `dir` hold exactly these accounts: the database
# opens with the passphrase next to it, has the same user names, and every
# password is the one given. Nothing but the files is looked at, so no hash of a
# password is kept anywhere else.
eng_login_same <- function(dir, accounts) {
  db <- file.path(dir, ENG_LOGIN_DB)
  passphrase <- eng_login_read_env(file.path(dir, ENG_LOGIN_ENV_FILE))
  if (is.null(passphrase) || !file.exists(db)) {
    return(FALSE)
  }
  stored <- tryCatch(
    suppressWarnings(suppressMessages(shinymanager::read_db_decrypt(
      conn = db,
      name = "credentials",
      passphrase = passphrase
    ))),
    error = function(e) NULL
  )
  if (
    !is.data.frame(stored) ||
      !all(c("user", "password") %in% names(stored)) ||
      !setequal(stored$user, accounts$user) ||
      nrow(stored) != nrow(accounts)
  ) {
    return(FALSE)
  }
  for (i in seq_len(nrow(accounts))) {
    hash <- stored$password[match(accounts$user[[i]], stored$user)]
    ok <- tryCatch(
      isTRUE(scrypt::verifyPassword(hash, accounts$password[[i]])),
      error = function(e) FALSE
    )
    if (!ok) {
      return(FALSE)
    }
  }
  TRUE
}

# Puts the login files into the app directory `dir` (while it is still being
# assembled): the files of `previous`, an app directory built before, when they
# hold the same accounts; else a new database and a new passphrase.
#
# @return `"kept"` or `"new"`.
eng_login_write <- function(dir, accounts, previous = NULL) {
  eng_login_require()
  auth <- file.path(dir, dirname(ENG_LOGIN_DB))
  if (!dir.create(auth, mode = "0700", showWarnings = FALSE)) {
    eng_abort("cannot create the login directory", class = "eng_write_failed")
  }
  Sys.chmod(auth, "0700", use_umask = FALSE)
  db <- file.path(dir, ENG_LOGIN_DB)
  env <- file.path(dir, ENG_LOGIN_ENV_FILE)
  if (!is.null(previous) && eng_login_same(previous, accounts)) {
    ok <- file.copy(file.path(previous, ENG_LOGIN_DB), db, copy.date = TRUE) &&
      file.copy(file.path(previous, ENG_LOGIN_ENV_FILE), env, copy.date = TRUE)
    if (!ok) {
      eng_abort("cannot keep the login files", class = "eng_write_failed")
    }
    Sys.chmod(db, "0600", use_umask = FALSE)
    Sys.chmod(env, "0600", use_umask = FALSE)
    return("kept")
  }
  passphrase <- eng_login_passphrase()
  on.exit(passphrase <- NULL, add = TRUE)
  utils::capture.output(
    suppressWarnings(suppressMessages(shinymanager::create_db(
      credentials_data = accounts,
      sqlite_path = db,
      passphrase = passphrase
    ))),
    type = "output"
  )
  if (!file.exists(db)) {
    eng_abort("cannot create the login database", class = "eng_write_failed")
  }
  Sys.chmod(db, "0600", use_umask = FALSE)
  eng_login_write_env(env, passphrase)
  "new"
}

# The way `eng_publish()` makes the copy next to the target when there are
# accounts: the usual copy, and the login files in it.
eng_login_link <- function(accounts, previous) {
  force(accounts)
  force(previous)
  function(from, to) {
    eng_link_tree(from, to)
    eng_login_write(to, accounts, if (dir.exists(previous)) previous)
  }
}
