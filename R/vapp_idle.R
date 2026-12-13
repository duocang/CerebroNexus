# The end of an idle session (the old Viewer's session timeout). The page counts
# the time nobody uses it, warns a minute before the end, and sends `cnx_timeout`
# when the time is over; the server then closes that session, so a page left
# open does not keep a session (and what it holds) for ever.

VAPP_IDLE_SECONDS <- 600L

# Seconds of no use after which the page ends its session. The option
# `cerebro.viewer_idle_seconds` changes it (a test sets a short time); a value
# that is not a number of seconds from 5 on is not taken.
vapp_idle_seconds <- function() {
  seconds <- getOption("cerebro.viewer_idle_seconds", VAPP_IDLE_SECONDS)
  if (
    !is.numeric(seconds) ||
      length(seconds) != 1L ||
      is.na(seconds) ||
      seconds < 5
  ) {
    return(VAPP_IDLE_SECONDS)
  }
  as.integer(seconds)
}

# Closes the session when the page says it was left idle. `close` is what ends
# the session (the session's own `close()`; a test gives its own).
vapp_idle_session <- function(input, session, close = session$close) {
  shiny::observeEvent(
    input$cnx_timeout,
    {
      idle <- input$cnx_timeout$idle_seconds
      message(
        "[cnx] a session was closed after ",
        if (is.numeric(idle) && length(idle) == 1L) idle else "?",
        " seconds without use"
      )
      close()
    },
    ignoreInit = TRUE,
    ignoreNULL = TRUE
  )
  invisible(NULL)
}
