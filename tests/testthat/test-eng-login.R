# Login material of an app (spec 6.7.2).

lg_skip <- function() {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  skip_if_not_installed("shinymanager")
  skip_if_not_installed("scrypt")
  skip_if_not_installed("openssl")
}

lg_source <- function(env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), f)
  normalizePath(f, winslash = "/")
}

lg_recipe <- function(file, out, ...) {
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = file,
      format = "h5ad",
      identity = eng_identity(file)
    ),
    name = "My app",
    output = list(dir = out, kind = "app", login = TRUE)
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      strsplit(path, ".", fixed = TRUE)[[1L]],
      edits[[path]]
    )
  }
  recipe
}

lg_accounts <- function(...) {
  list(
    list(username = "ada", password = "correct horse"),
    list(username = "grace", password = "battery staple"),
    ...
  )
}

# Whether the bytes of a file hold the text (bytes, no encoding is looked at).
lg_has <- function(file, text) {
  bytes <- readBin(file, "raw", file.size(file))
  grepl(
    text,
    rawToChar(bytes[bytes != as.raw(0L)]),
    fixed = TRUE,
    useBytes = TRUE
  )
}

lg_hash <- function(app) {
  unname(tools::md5sum(file.path(app, c(ENG_LOGIN_DB, ENG_LOGIN_ENV_FILE))))
}

test_that("the accounts are checked before anything is built", {
  bad <- function(x) {
    expect_error(eng_login_accounts(x), class = "eng_bad_login")
  }
  bad(list())
  bad(list(list(username = "ada", password = "short")))
  bad(list(list(username = " ", password = "long enough")))
  bad(list(list(username = "ada")))
  bad(list(
    list(username = "ada", password = "long enough"),
    list(username = " ada", password = "another one")
  ))
  bad(lapply(1:51, function(i) {
    list(username = paste0("u", i), password = "long enough")
  }))
  ok <- eng_login_accounts(data.frame(
    user = c("ada", "grace"),
    password = c("correct horse", "battery staple")
  ))
  expect_identical(ok$user, c("ada", "grace"))
  # the message names the problem, never a password
  err <- tryCatch(
    eng_login_accounts(list(list(username = "ada", password = "short"))),
    error = conditionMessage
  )
  expect_false(grepl("short", sub("at least", "", err), fixed = TRUE))
})

test_that("a login without accounts, or without an app, is refused", {
  lg_skip()
  file <- lg_source()
  out <- withr::local_tempdir()
  expect_error(
    buildCerebro(lg_recipe(file, out), progress = FALSE),
    class = "eng_login_missing"
  )
  expect_length(list.files(out), 0L)
  expect_error(
    buildCerebro(
      lg_recipe(file, out, output.kind = "datasets"),
      accounts = lg_accounts(),
      progress = FALSE
    ),
    class = "eng_bad_recipe"
  )
})

test_that("an app with a login has its database and passphrase file, and nothing else says the passwords", {
  lg_skip()
  file <- lg_source()
  out <- withr::local_tempdir()
  cache <- withr::local_tempdir()
  built <- buildCerebro(
    lg_recipe(file, out, output.login_timeout_minutes = 30L),
    cache = cache,
    accounts = lg_accounts(),
    progress = FALSE
  )
  app <- built$app
  config <- cnx_read_json(file.path(app, "config.json"))
  expect_identical(config$login$credentials, "auth/credentials.sqlite")
  expect_identical(config$login$passphrase_env, "CEREBRO_AUTH_PASSPHRASE")
  expect_identical(config$login$timeout_minutes, 30L)
  expect_true(file.exists(file.path(app, ENG_LOGIN_DB)))
  expect_true(file.exists(file.path(app, ENG_LOGIN_ENV_FILE)))
  expect_null(eng_validate_app(app))

  # the database opens with the passphrase of the file and has the users
  passphrase <- eng_login_read_env(file.path(app, ENG_LOGIN_ENV_FILE))
  expect_match(passphrase, "^[0-9a-f]{64}$")
  stored <- shinymanager::read_db_decrypt(
    file.path(app, ENG_LOGIN_DB),
    name = "credentials",
    passphrase = passphrase
  )
  expect_setequal(stored$user, c("ada", "grace"))
  expect_true(scrypt::verifyPassword(
    stored$password[stored$user == "ada"],
    "correct horse"
  ))

  if (.Platform$OS.type != "windows") {
    mode <- function(p) format(file.info(p)$mode)
    expect_identical(mode(file.path(app, "auth")), "700")
    expect_identical(mode(file.path(app, ENG_LOGIN_DB)), "600")
    expect_identical(mode(file.path(app, ENG_LOGIN_ENV_FILE)), "600")
  }

  # no password, no passphrase in the recipe, the cache, the config or the report
  secrets <- c("correct horse", "battery staple", passphrase)
  files <- c(
    list.files(cache, recursive = TRUE, full.names = TRUE, all.files = TRUE),
    file.path(app, c("config.json", "app.R"))
  )
  for (f in files) {
    for (s in secrets) {
      expect_false(lg_has(f, s), info = f)
    }
  }
  expect_false(any(grepl(
    "correct horse|battery staple",
    utils::capture.output(print(unclass(built)), str(built))
  )))
  # the database holds hashes, not the passwords
  expect_false(lg_has(file.path(app, ENG_LOGIN_DB), "correct horse"))
  # leftover files of the assembly
  expect_identical(
    sort(list.files(out, all.files = TRUE, no.. = TRUE)),
    "My app"
  )
})

test_that("building again to the same place keeps the files while the accounts are the same", {
  lg_skip()
  file <- lg_source()
  out <- withr::local_tempdir()
  cache <- withr::local_tempdir()
  build <- function(accounts, ...) {
    buildCerebro(
      lg_recipe(file, out, ...),
      cache = cache,
      accounts = accounts,
      progress = FALSE
    )$app
  }
  first <- lg_hash(build(lg_accounts()))
  # the order of the accounts is no change
  again <- lg_hash(build(rev(lg_accounts())))
  expect_identical(again, first)
  # nor is anything else of the recipe
  welcome <- lg_hash(build(lg_accounts(), output.welcome = "Hello"))
  expect_identical(welcome, first)
  # a password changes: a new database and a new passphrase
  changed <- lg_hash(build(list(
    list(username = "ada", password = "correct horse"),
    list(username = "grace", password = "battery stapler")
  )))
  expect_false(identical(changed[[1L]], first[[1L]]))
  expect_false(identical(changed[[2L]], first[[2L]]))
  # an account is added
  added <- lg_hash(build(c(
    list(list(username = "ada", password = "correct horse")),
    list(list(username = "grace", password = "battery stapler")),
    list(list(username = "linus", password = "kernel panic"))
  )))
  expect_false(identical(added[[2L]], changed[[2L]]))
  # an account is taken away
  removed <- lg_hash(build(list(list(
    username = "ada",
    password = "correct horse"
  ))))
  expect_false(identical(removed[[2L]], added[[2L]]))
})

test_that("an app without a login has no login files, and accounts are not used", {
  lg_skip()
  file <- lg_source()
  out <- withr::local_tempdir()
  built <- buildCerebro(
    lg_recipe(file, out, output.login = FALSE),
    accounts = lg_accounts(),
    progress = FALSE
  )
  expect_false(cnx_read_json(file.path(built$app, "config.json"))$login)
  expect_false(file.exists(file.path(built$app, "auth")))
  expect_false(file.exists(file.path(built$app, ENG_LOGIN_ENV_FILE)))
  expect_null(eng_validate_app(built$app))
  # a build with a login, then without one: the files go away with the old app
  with <- buildCerebro(
    lg_recipe(file, out),
    accounts = lg_accounts(),
    progress = FALSE
  )
  expect_true(file.exists(file.path(with$app, ENG_LOGIN_DB)))
  without <- buildCerebro(
    lg_recipe(file, out, output.login = FALSE),
    progress = FALSE
  )
  expect_false(file.exists(file.path(without$app, "auth")))
})

test_that("an app whose login files are missing is not published", {
  lg_skip()
  file <- lg_source()
  out <- withr::local_tempdir()
  built <- buildCerebro(
    lg_recipe(file, out),
    accounts = lg_accounts(),
    progress = FALSE
  )
  unlink(file.path(built$app, "auth"), recursive = TRUE)
  expect_match(eng_validate_app(built$app), "credentials.sqlite is missing")
})
