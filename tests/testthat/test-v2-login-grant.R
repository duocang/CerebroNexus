# The one-time grant of the sign-in (SHL-106, FP-07): the data are shown only to
# the session that holds the grant of the page the provider rendered for the
# token's first use, however many sessions present the same token.

test_that("a grant is bound to its token, is redeemed once and runs out", {
  grants <- vapp_login_grants()
  key <- grants$issue("t1")
  expect_match(key, "^[0-9a-f]{64}$")
  expect_false(grants$redeem(key, "t2"))
  # taken back by the failed try as well: a guess cannot be tried again
  expect_false(grants$redeem(key, "t1"))
  key <- grants$issue("t1")
  expect_true(grants$redeem(key, "t1"))
  expect_false(grants$redeem(key, "t1"))

  now <- 1000
  timed <- vapp_login_grants(clock = function() now)
  key <- timed$issue("t1")
  now <- now + VAPP_LOGIN_GRANT_SECONDS - 1
  expect_true(timed$redeem(key, "t1"))
  key <- timed$issue("t1")
  now <- now + VAPP_LOGIN_GRANT_SECONDS + 1
  expect_false(timed$redeem(key, "t1"))
})

test_that("a grant is 120 seconds, and what is not a grant is refused", {
  expect_identical(VAPP_LOGIN_GRANT_SECONDS, 120)
  grants <- vapp_login_grants()
  for (bad in list(NULL, NA_character_, 1, "", strrep("a", 64), c("a", "b"))) {
    expect_false(grants$redeem(bad, ""))
  }
})

test_that("grants that nobody redeemed are dropped by the next one", {
  now <- 0
  grants <- vapp_login_grants(clock = function() now)
  for (i in 1:5) {
    grants$issue("t")
  }
  expect_identical(grants$size(), 5L)
  now <- VAPP_LOGIN_GRANT_SECONDS + 1
  grants$issue("t")
  expect_identical(grants$size(), 1L)
})

test_that("the token is read from the query and nothing else is taken for it", {
  expect_identical(
    vapp_login_query_token("?token=%22abc%22&language=%22en%22"),
    "abc"
  )
  expect_identical(vapp_login_query_token("?token=abc"), "abc")
  expect_identical(vapp_login_query_token(""), "")
  expect_identical(vapp_login_query_token(NULL), "")
  expect_identical(vapp_login_query_token("?x=1"), "")
})

test_that("a grant is written into the application's page only, never into the form", {
  grants <- vapp_login_grants()
  app_page <- htmltools::div(id = "the-app")
  form <- htmltools::div(id = "auth-auth-mod", "Sign in")
  html <- function(x) as.character(htmltools::renderTags(x)$html)

  with_token <- vapp_login_grant_page(
    list(QUERY_STRING = "?token=%22abc%22"),
    app_page,
    grants
  )
  expect_match(html(with_token), "cnx_login_grant", fixed = TRUE)
  key <- regmatches(
    html(with_token),
    regexpr("[0-9a-f]{64}", html(with_token))
  )
  expect_true(grants$redeem(key, "abc"))

  # the provider shows the form for a token it does not know: no grant for it
  expect_false(grepl(
    "cnx_login_grant",
    html(vapp_login_grant_page(
      list(QUERY_STRING = "?token=%22abc%22"),
      form,
      grants
    )),
    fixed = TRUE
  ))
  # and none without a token
  expect_false(grepl(
    "cnx_login_grant",
    html(vapp_login_grant_page(list(QUERY_STRING = ""), app_page, grants)),
    fixed = TRUE
  ))
  expect_identical(grants$size(), 0L)
})

test_that("the sign-in words are the old Viewer's", {
  skip_if_not_installed("shinymanager")
  vapp_login_labels()
  labels <- lapply(shinymanager:::get_labels("en"), as.character)
  expect_identical(labels[["Login"]], "Sign in")
  expect_identical(labels[["Username:"]], "Username")
  expect_identical(labels[["Password:"]], "Password")
  expect_identical(
    labels[["Username or password are incorrect"]],
    "Username or password is incorrect. Check your details and try again."
  )
})

# An app folder with a login and the passphrase of its database in the
# environment of the test.
grant_account <- function(env = parent.frame()) {
  dir <- vapp_test_app_dir(envir = env)
  account <- vapp_test_login(dir)
  withr::local_envvar(
    CEREBRO_AUTH_PASSPHRASE = account$passphrase,
    .local_envir = env
  )
  config <- vapp_read_config(file.path(dir, "config.json"))$config
  list(dir = dir, account = account, config = config)
}

# A session of the sign-in with the provider's server replaced by a user the
# test sets: `state$user` is what the provider says, and `grants` is the app's.
login_session <- function(
  x,
  body,
  grants = vapp_login_grants(),
  config = x$config
) {
  state <- shiny::reactiveValues(user = NULL)
  testthat::local_mocked_bindings(
    secure_server = function(...) state,
    .package = "shinymanager"
  )
  access <- NULL
  server <- function(input, output, session) {
    access <<- vapp_login_server(config, input, session, grants = grants)
  }
  shiny::testServer(server, {
    body(session, state, grants, function() access)
  })
}

grant_input <- function(session, key) {
  do.call(
    session$setInputs,
    stats::setNames(list(key), VAPP_LOGIN_GRANT_INPUT)
  )
}

test_that("the data wait for the user and for the page's grant", {
  skip_if_not_installed("shinymanager")
  x <- grant_account()
  login_session(x, function(session, state, grants, access) {
    session$flushReact()
    expect_false(access()$ready())
    # the provider names the user, but no grant has been returned: a replayed
    # token opens nothing
    state$user <- "ann"
    session$flushReact()
    expect_false(access()$ready())
    # a made-up grant
    grant_input(session, strrep("a", 64))
    session$flushReact()
    expect_false(access()$ready())
  })
})

test_that("a grant issued for another token opens nothing", {
  skip_if_not_installed("shinymanager")
  x <- grant_account()
  login_session(x, function(session, state, grants, access) {
    grant_input(session, grants$issue("the-token-of-another-session"))
    state$user <- "ann"
    session$flushReact()
    expect_false(access()$ready())
  })
})

test_that("the page's own grant opens the session once", {
  skip_if_not_installed("shinymanager")
  x <- grant_account()
  grants <- vapp_login_grants()
  # test sessions are opened without a token in the address
  key <- grants$issue("")
  login_session(
    x,
    function(session, state, grants, access) {
      grant_input(session, key)
      state$user <- "ann"
      session$flushReact()
      expect_true(access()$ready())
      expect_identical(access()$user(), "ann")
    },
    grants = grants
  )
  # a second session that presents the same grant is not let in
  login_session(
    x,
    function(session, state, grants, access) {
      grant_input(session, key)
      state$user <- "ann"
      session$flushReact()
      expect_false(access()$ready())
    },
    grants = grants
  )
})

test_that("the grant may come after the user, and a user is not let in without it", {
  skip_if_not_installed("shinymanager")
  x <- grant_account()
  login_session(x, function(session, state, grants, access) {
    state$user <- "ann"
    session$flushReact()
    expect_false(access()$ready())
    grant_input(session, grants$issue(""))
    session$flushReact()
    expect_true(access()$ready())
  })
})

test_that("the session is reloaded and closed when the user signs out, changes or times out", {
  skip_if_not_installed("shinymanager")
  x <- grant_account()
  start <- function(session, state, grants) {
    grant_input(session, grants$issue(""))
    state$user <- "ann"
    session$flushReact()
  }
  # signing out
  login_session(x, function(session, state, grants, access) {
    start(session, state, grants)
    reloaded <- FALSE
    session$reload <- function() reloaded <<- TRUE
    expect_false(session$isClosed())
    session$setInputs(.shinymanager_logout = 1L)
    session$flushReact()
    expect_true(reloaded)
    expect_true(session$isClosed())
    expect_false(access()$ready())
  })
  # another user named by the provider
  login_session(x, function(session, state, grants, access) {
    start(session, state, grants)
    state$user <- "bob"
    session$flushReact()
    expect_true(session$isClosed())
  })
  # the user is gone
  login_session(x, function(session, state, grants, access) {
    start(session, state, grants)
    state$user <- NULL
    session$flushReact()
    expect_true(session$isClosed())
  })
  # the time without activity is over
  config <- x$config
  config$login$timeout_minutes <- 1L
  login_session(
    x,
    function(session, state, grants, access) {
      start(session, state, grants)
      expect_false(session$isClosed())
      session$elapse(60001)
      session$flushReact()
      expect_true(session$isClosed())
    },
    config = config
  )
})

test_that("a session that never signed in is not closed by a sign-out", {
  skip_if_not_installed("shinymanager")
  x <- grant_account()
  login_session(x, function(session, state, grants, access) {
    session$setInputs(.shinymanager_logout = 1L)
    session$flushReact()
    expect_false(session$isClosed())
    expect_false(access()$ready())
  })
})
