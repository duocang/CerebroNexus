# The one-time grant of a signed-in page (spec 7.4, SHL-106). After the sign-in
# the provider puts its login token in the page's address, and its server takes
# that token from any session that presents it. Copying the address would then
# open the data in a second browser. So a session is let in only when it also
# returns the grant that was written into the one page the provider rendered
# for the token's first use: a grant is bound to that token, is good for 120 s
# and is redeemed once.

VAPP_LOGIN_GRANT_SECONDS <- 120

# The name of the input a page answers with.
VAPP_LOGIN_GRANT_INPUT <- "cnx_login_grant"

# The token in a query string (`?token="abc"`), without quotes; "" when there
# is none or the query holds more than one.
vapp_login_query_token <- function(query) {
  token <- shiny::parseQueryString(query %||% "")$token
  if (!is.character(token) || length(token) != 1L || is.na(token)) {
    return("")
  }
  gsub("\"", "", token, fixed = TRUE)
}

# The grants an app has handed out and not yet taken back. One for the whole
# app, as the pages of every session ask the same store. `clock` is a
# parameter, so the tests do not wait.
vapp_login_grants <- function(clock = function() as.numeric(Sys.time())) {
  state <- new.env(parent = emptyenv())
  list(
    issue = function(token) {
      for (old in ls(state)) {
        if (get(old, envir = state)$expires < clock()) {
          rm(list = old, envir = state)
        }
      }
      key <- paste(as.character(openssl::rand_bytes(32L)), collapse = "")
      assign(
        key,
        list(token = token, expires = clock() + VAPP_LOGIN_GRANT_SECONDS),
        envir = state
      )
      key
    },
    # TRUE once, for the grant of this token, within its time
    redeem = function(key, token) {
      if (
        !is.character(key) ||
          length(key) != 1L ||
          is.na(key) ||
          !grepl("^[0-9a-f]{64}$", key) ||
          !exists(key, envir = state, inherits = FALSE)
      ) {
        return(FALSE)
      }
      grant <- get(key, envir = state)
      rm(list = key, envir = state)
      grant$expires >= clock() && identical(grant$token, token)
    },
    # how many are out (for the tests)
    size = function() length(ls(state, all.names = TRUE))
  )
}

# The script that returns the grant to the session of the page.
vapp_login_grant_tag <- function(key) {
  shiny::tags$script(shiny::HTML(paste0(
    "(function(){var k='",
    key,
    "';function send(){Shiny.setInputValue('",
    VAPP_LOGIN_GRANT_INPUT,
    "',k,{priority:'event'});}",
    "if(window.Shiny&&Shiny.shinyapp&&Shiny.shinyapp.isConnected()){send();}",
    "else{$(document).one('shiny:connected',send);}})();"
  )))
}

# The page the provider rendered, with a grant when it is the application's
# page for a token (the form of the sign-in has none, and neither has a
# request without a token).
vapp_login_grant_page <- function(request, rendered, grants) {
  token <- vapp_login_query_token(request$QUERY_STRING)
  query <- htmltools::tagQuery(shiny::tags$div(rendered))
  if (!nzchar(token) || length(query$find("#auth-auth-mod")$selectedTags())) {
    return(rendered)
  }
  shiny::tagList(rendered, vapp_login_grant_tag(grants$issue(token)))
}
