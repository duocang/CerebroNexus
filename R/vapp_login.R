# The sign-in of an app that has a login (spec 6.7.2, 7.4): shinymanager over
# the database `eng_login_write()` made. The page and the data are not reached
# before the user has signed in.

# The passphrase of the login database: the environment variable the config
# names, and when the process does not have it, the line `<NAME>=<value>` of
# `viewer-auth.env` next to `config.json` (SHL-104). The process's variable wins.
vapp_login_passphrase <- function(config) {
  env <- config$login$passphrase_env
  value <- Sys.getenv(env, unset = "")
  if (!nzchar(value)) {
    value <- vapp_login_passphrase_file(config, env)
  }
  if (!nzchar(value)) {
    vapp_abort(
      sprintf(
        "this app asks for a login, and the passphrase of its database is neither in the environment variable %s nor in %s next to config.json",
        env,
        ENG_LOGIN_ENV_FILE
      ),
      class = "vapp_login_passphrase"
    )
  }
  value
}

# The value of `<env>=` in the passphrase file, or "" when there is no usable
# file or line.
vapp_login_passphrase_file <- function(config, env) {
  file <- file.path(config$root, ENG_LOGIN_ENV_FILE)
  if (!file.exists(file) || dir.exists(file)) {
    return("")
  }
  lines <- tryCatch(
    readLines(file, warn = FALSE, encoding = "UTF-8"),
    error = function(e) character(),
    warning = function(w) character()
  )
  prefix <- paste0(env, "=")
  lines <- lines[startsWith(lines, prefix)]
  if (length(lines) != 1L) {
    return("")
  }
  trimws(substring(lines, nchar(prefix) + 1L))
}

vapp_login_db <- function(config) {
  db <- file.path(config$root, config$login$credentials)
  if (!file.exists(db)) {
    vapp_abort(
      sprintf("the login database %s is missing", config$login$credentials),
      class = "vapp_bad_config"
    )
  }
  db
}

# The words of the sign-in form (the provider's own labels are replaced so its
# initial language update keeps ours).
vapp_login_labels <- function() {
  shinymanager::set_labels(
    "en",
    list(
      "Please authenticate" = "Sign in",
      "Login" = "Sign in",
      "Username:" = "Username",
      "Password:" = "Password",
      "Username or password are incorrect" = "Username or password is incorrect. Check your details and try again."
    )
  )
}

# The page behind the sign-in form, in the app's own look. `grants` is the
# app's store of one-time grants (vapp_login_grant.R): the page the provider
# renders for a token carries one.
vapp_login_ui <- function(ui, config, grants = vapp_login_grants()) {
  vapp_login_labels()
  brand <- vapp_login_brand(config)
  secured <- shinymanager::secure_app(
    ui,
    enable_admin = FALSE,
    head_auth = brand$head,
    tags_top = brand$top,
    tags_bottom = brand$bottom
  )
  if (is.function(secured)) {
    function(request) {
      vapp_login_present(vapp_login_grant_page(
        request,
        secured(request),
        grants
      ))
    }
  } else {
    secured
  }
}

# Wires the sign-in into a session. Returns `ready`, a reactive that is TRUE
# from the moment the user has signed in and the session holds the grant of its
# page, and stays so until the user signs out, another user is named or the
# time without activity is over; then the session is reloaded and closed, and
# its data paths go with it. `limiter` and `grants` are the app's (one for all
# sessions: a failure in one session counts against the account in every other,
# and a grant is redeemed in the session that was not the page's).
vapp_login_server <- function(
  config,
  input,
  session = shiny::getDefaultReactiveDomain(),
  limiter = vapp_login_limiter(),
  grants = vapp_login_grants()
) {
  checker <- shinymanager::check_credentials(
    vapp_login_db(config),
    passphrase = vapp_login_passphrase(config)
  )
  # the token this session was opened with, read before the provider clears it
  # from the address bar
  token <- vapp_login_query_token(shiny::isolate(session$clientData$url_search))
  minutes <- config$login$timeout_minutes %||% 15
  auth <- shinymanager::secure_server(
    check_credentials = vapp_login_limited_checker(
      checker,
      limiter,
      vapp_login_client(session$request),
      vapp_login_show_wait(session)
    ),
    timeout = minutes,
    keep_token = FALSE,
    session = session
  )
  granted <- shiny::reactiveVal(FALSE)
  shiny::observeEvent(
    input[[VAPP_LOGIN_GRANT_INPUT]],
    {
      if (!granted()) {
        granted(grants$redeem(input[[VAPP_LOGIN_GRANT_INPUT]], token))
      }
    },
    once = TRUE
  )
  started <- shiny::reactiveVal(FALSE)
  revoked <- shiny::reactiveVal(FALSE)
  subject <- shiny::reactiveVal(NULL)
  last_activity <- shiny::reactiveVal(NULL)
  timeout_ms <- minutes * 60 * 1000
  now_ms <- function() {
    if (is.function(session$.now)) {
      return(as.numeric(session$.now()))
    }
    as.numeric(Sys.time()) * 1000
  }
  revoke <- function() {
    if (started() && !revoked()) {
      revoked(TRUE)
      session$reload()
      session$onFlushed(function() session$close(), once = TRUE)
    }
    invisible(NULL)
  }
  shiny::observe({
    user <- auth$user
    signed_in <- is.character(user) &&
      length(user) == 1L &&
      !is.na(user) &&
      nzchar(user)
    if (signed_in && granted() && !started()) {
      started(TRUE)
      subject(user)
      last_activity(now_ms())
    } else if (started() && (!signed_in || !identical(user, subject()))) {
      revoke()
    }
  })
  shiny::observeEvent(
    input$.shinymanager_logout,
    revoke(),
    ignoreInit = TRUE
  )
  # the provider's heartbeat: counted as activity unless the time has run out
  shiny::observeEvent(
    input$.shinymanager_timeout,
    {
      if (started() && !revoked()) {
        current <- now_ms()
        if (current - last_activity() > timeout_ms) {
          revoke()
        } else {
          last_activity(current)
        }
      }
    },
    ignoreInit = TRUE
  )
  shiny::observe({
    last <- last_activity()
    shiny::req(!is.null(last), started(), !revoked())
    remaining <- timeout_ms - (now_ms() - last)
    if (remaining < 0) {
      revoke()
    } else {
      shiny::invalidateLater(as.integer(remaining) + 1L, session)
    }
  })
  list(
    user = shiny::reactive(auth$user),
    ready = shiny::reactive(started() && !revoked())
  )
}

# Replaces the provider's "incorrect" message with the wait; runs on flush,
# after the provider queued its own message.
vapp_login_show_wait <- function(session) {
  function(seconds) {
    session$onFlush(
      function() {
        shiny::removeUI("#auth-msg_auth", session = session)
        shiny::insertUI(
          "#auth-result_auth",
          ui = shiny::tags$div(
            id = "auth-msg_auth",
            class = "alert alert-danger",
            vapp_login_wait_text(seconds)
          ),
          session = session
        )
      },
      once = TRUE
    )
  }
}
