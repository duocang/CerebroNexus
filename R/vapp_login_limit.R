# Failed sign-ins are counted per account and per client address (spec 7.4).
# From the fifth failure in a row a key waits 30 s, the wait doubles with each
# further failure up to 15 min, and while a key waits the password is not
# looked at. A success clears only the account, so one client's own sign-ins do
# not reset its count of guesses at other accounts. No Shiny in this file: the
# clock is a parameter, so the tests do not wait.

VAPP_LOGIN_FREE <- 4L
VAPP_LOGIN_BASE_SECONDS <- 30
VAPP_LOGIN_MAX_SECONDS <- 900

vapp_login_limiter <- function(clock = function() as.numeric(Sys.time())) {
  state <- new.env(parent = emptyenv())
  # when the keys were last cleaned up
  pruned <- new.env(parent = emptyenv())
  pruned$at <- -Inf
  expired <- function(value) {
    clock() - value$last > VAPP_LOGIN_MAX_SECONDS
  }
  entry <- function(key) {
    value <- get0(key, envir = state, inherits = FALSE)
    if (is.null(value) || expired(value)) {
      list(failures = 0L, until = -Inf, last = -Inf)
    } else {
      value
    }
  }
  # drops the keys nobody has failed at for a long time, once a minute at most
  prune <- function() {
    if (clock() - pruned$at < 60) {
      return(invisible(NULL))
    }
    pruned$at <- clock()
    old <- names(Filter(isTRUE, eapply(state, expired)))
    if (length(old)) {
      rm(list = old, envir = state)
    }
    invisible(NULL)
  }
  list(
    # seconds until every key may try again; 0 when none waits
    waiting = function(keys) {
      max(0, vapply(keys, function(key) entry(key)$until - clock(), numeric(1)))
    },
    failure = function(keys) {
      prune()
      for (key in keys) {
        value <- entry(key)
        value$failures <- value$failures + 1L
        value$last <- clock()
        excess <- value$failures - VAPP_LOGIN_FREE
        if (excess > 0L) {
          value$until <- clock() +
            min(
              VAPP_LOGIN_MAX_SECONDS,
              VAPP_LOGIN_BASE_SECONDS * 2^(excess - 1L)
            )
        }
        assign(key, value, envir = state)
      }
      invisible(NULL)
    },
    success = function(keys) {
      present <- keys[vapply(
        keys,
        exists,
        logical(1),
        envir = state,
        inherits = FALSE
      )]
      if (length(present)) {
        rm(list = present, envir = state)
      }
      invisible(NULL)
    },
    # how many keys are being counted (for the tests)
    size = function() length(ls(state, all.names = TRUE))
  )
}

# A sign-in check that asks the limiter first. `checker(user, password)` is the
# provider's; `on_wait(seconds)` is called when a sign-in is refused unchecked.
vapp_login_limited_checker <- function(
  checker,
  limiter,
  client,
  on_wait = function(seconds) NULL
) {
  function(user, password) {
    # the name exactly as typed: the provider matches account names exactly, so
    # "Alice" and "alice" are two accounts and share no count
    account <- paste(as.character(user), collapse = "")
    keys <- paste0("account:", account)
    # a loopback or unknown address is a proxy on this host, shared by every
    # user (Shiny Server always is one): then only the account counts
    if (!vapp_login_shared_client(client)) {
      keys <- c(keys, paste0("client:", client))
    }
    wait <- limiter$waiting(keys)
    if (wait > 0) {
      on_wait(wait)
      return(list(
        result = FALSE,
        expired = FALSE,
        authorized = FALSE,
        user_info = NULL
      ))
    }
    result <- checker(user, password)
    if (isTRUE(result$result)) {
      limiter$success(keys[[1L]])
    } else {
      limiter$failure(keys)
    }
    result
  }
}

# The client is REMOTE_ADDR; behind a reverse proxy it is the last entry of the
# header named by CEREBRO_AUTH_CLIENT_HEADER (X-Forwarded-For, X-Real-IP), which
# is the address the proxy itself saw.
vapp_login_client <- function(request) {
  pick <- function(name) {
    value <- tryCatch(
      suppressWarnings(as.character(request[[name]])),
      error = function(condition) character()
    )
    if (length(value) != 1L || is.na(value) || !nzchar(value)) {
      return("")
    }
    trimws(utils::tail(strsplit(value, ",", fixed = TRUE)[[1L]], 1L))
  }
  header <- trimws(Sys.getenv("CEREBRO_AUTH_CLIENT_HEADER"))
  address <- if (nzchar(header)) {
    pick(paste0("HTTP_", toupper(gsub("-", "_", header, fixed = TRUE))))
  } else {
    ""
  }
  if (!nzchar(address)) {
    address <- pick("REMOTE_ADDR")
  }
  if (nzchar(address)) address else "unknown"
}

vapp_login_shared_client <- function(client) {
  identical(client, "unknown") ||
    grepl("^(127\\.|::1$|::ffff:127\\.)", client)
}

# The sentence a refused sign-in gets.
vapp_login_wait_text <- function(seconds) {
  sprintf(
    "Too many sign-in attempts. Try again in %d s.",
    as.integer(ceiling(seconds))
  )
}
