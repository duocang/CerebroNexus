# The sign-in's limit on failures (spec 7.4): no Shiny, a clock that is moved by hand.

login_clock <- function() {
  now <- new.env()
  now$t <- 1000
  list(
    clock = function() now$t,
    advance = function(s) now$t <- now$t + s
  )
}

login_checker <- function(good = "right") {
  calls <- new.env()
  calls$n <- 0L
  f <- function(user, password) {
    calls$n <- calls$n + 1L
    list(
      result = identical(password, good),
      expired = FALSE,
      authorized = identical(password, good),
      user_info = if (identical(password, good)) list(user = user) else NULL
    )
  }
  list(check = f, calls = calls)
}

test_that("four failures in a row are free, the fifth makes the account wait 30 s", {
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  for (i in 1:4) {
    expect_equal(limiter$waiting("account:ann"), 0)
    limiter$failure("account:ann")
  }
  expect_equal(limiter$waiting("account:ann"), 0)
  limiter$failure("account:ann")
  expect_equal(limiter$waiting("account:ann"), 30)
  t$advance(10)
  expect_equal(limiter$waiting("account:ann"), 20)
  t$advance(21)
  expect_equal(limiter$waiting("account:ann"), 0)
})

test_that("the wait doubles with each failure and stops at 15 minutes", {
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  waits <- numeric()
  for (i in 1:14) {
    limiter$failure("account:ann")
    waits <- c(waits, limiter$waiting("account:ann"))
    t$advance(limiter$waiting("account:ann"))
  }
  expect_equal(waits[1:4], c(0, 0, 0, 0))
  expect_equal(waits[5:9], c(30, 60, 120, 240, 480))
  expect_equal(waits[10:14], rep(900, 5))
})

test_that("a refused sign-in does not look at the password, even a right one", {
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  c1 <- login_checker()
  waited <- numeric()
  check <- vapp_login_limited_checker(
    c1$check,
    limiter,
    "10.0.0.7",
    function(s) waited <<- c(waited, s)
  )
  for (i in 1:5) {
    expect_false(check("ann", "wrong")$result)
  }
  expect_equal(c1$calls$n, 5L)
  refused <- check("ann", "right")
  expect_false(refused$result)
  expect_equal(c1$calls$n, 5L)
  expect_equal(waited, 30)
  t$advance(31)
  expect_true(check("ann", "right")$result)
  expect_equal(c1$calls$n, 6L)
})

test_that("a success clears the account; a client's guesses at other accounts keep their count", {
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  check <- vapp_login_limited_checker(
    login_checker()$check,
    limiter,
    "10.0.0.7"
  )
  for (i in 1:3) {
    check("ann", "wrong")
  }
  expect_true(check("ann", "right")$result)
  expect_equal(limiter$waiting("account:ann"), 0)
  # ann's failures are gone, the client's three stay: two more make five
  check("bob", "wrong")
  check("cy", "wrong")
  expect_gt(limiter$waiting("client:10.0.0.7"), 0)
  expect_false(check("dee", "right")$result)
})

test_that("account names are exact: Alice and alice share no count", {
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  check <- vapp_login_limited_checker(
    login_checker()$check,
    limiter,
    "unknown"
  )
  for (i in 1:5) {
    check("Alice", "wrong")
  }
  expect_gt(limiter$waiting("account:Alice"), 0)
  expect_true(check("alice", "right")$result)
})

test_that("a loopback or unknown client is a proxy: only the account counts", {
  expect_true(vapp_login_shared_client("127.0.0.1"))
  expect_true(vapp_login_shared_client("::1"))
  expect_true(vapp_login_shared_client("unknown"))
  expect_false(vapp_login_shared_client("10.1.2.3"))
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  check <- vapp_login_limited_checker(
    login_checker()$check,
    limiter,
    "127.0.0.1"
  )
  for (i in 1:5) {
    check(paste0("user", i), "wrong")
  }
  expect_equal(limiter$size(), 5L)
  expect_true(check("someone", "right")$result)
})

test_that("keys nobody has failed at for 15 minutes are dropped", {
  t <- login_clock()
  limiter <- vapp_login_limiter(t$clock)
  limiter$failure(paste0("account:u", 1:20))
  expect_equal(limiter$size(), 20L)
  t$advance(1000)
  limiter$failure("account:late")
  expect_equal(limiter$size(), 1L)
})

test_that("the client is read from the request, or from the proxy's header", {
  withr::local_envvar(CEREBRO_AUTH_CLIENT_HEADER = "")
  expect_equal(vapp_login_client(list(REMOTE_ADDR = "10.1.2.3")), "10.1.2.3")
  expect_equal(vapp_login_client(list()), "unknown")
  withr::local_envvar(CEREBRO_AUTH_CLIENT_HEADER = "X-Forwarded-For")
  req <- list(
    REMOTE_ADDR = "127.0.0.1",
    HTTP_X_FORWARDED_FOR = "6.6.6.6, 10.9.8.7"
  )
  # the last entry is the address the proxy itself saw
  expect_equal(vapp_login_client(req), "10.9.8.7")
  expect_equal(vapp_login_client(list(REMOTE_ADDR = "10.1.2.3")), "10.1.2.3")
})

test_that("the sentence for a refusal names the seconds, rounded up", {
  expect_equal(
    vapp_login_wait_text(29.2),
    "Too many sign-in attempts. Try again in 30 s."
  )
})
