# The Builder as a public demonstration, with one seat so a second visitor is
# turned away. Nothing is stubbed: the examples are built for real, and the page
# is let download the result (see demo.e2e.mjs).
bapp_demo_app_object(
  access_key,
  scratch,
  host = "127.0.0.1",
  port = port,
  limits = bapp_demo_limits(max_sessions = 1, idle_minutes = 15)
)
