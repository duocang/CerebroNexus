# The cache directory of the build engine (spec 6.6.9).

# A finished result in a temporary directory, the way a step leaves it.
cache_made <- function(cache, key, text = "x", size = 10L) {
  tmp <- file.path(cache, "res", paste0(key, ".tmp-", Sys.getpid()))
  dir.create(tmp, recursive = TRUE)
  writeLines(strrep(text, size), file.path(tmp, "payload.txt"))
  writeLines("{}", file.path(tmp, "step.json"))
  tmp
}

cache_put <- function(cache, key, ...) {
  eng_cache_store(cache_made(cache, key, ...), file.path(cache, "res", key))
}

test_that("a result is stored whole, and a second copy of the key is dropped", {
  cache <- withr::local_tempdir()
  expect_identical(cache_put(cache, "aaa", "1"), "stored")
  expect_identical(cache_put(cache, "aaa", "2"), "existing")
  expect_setequal(
    list.files(file.path(cache, "res", "aaa")),
    c("payload.txt", "step.json")
  )
  # the first one stays
  expect_match(readLines(file.path(cache, "res", "aaa", "payload.txt")), "^1+$")
  expect_identical(list.files(file.path(cache, "res")), "aaa")
  expect_identical(eng_cache_keys(cache), "aaa")
})

test_that("leftovers under the name of a key do not count as a result", {
  cache <- withr::local_tempdir()
  dir.create(file.path(cache, "res", "bbb"), recursive = TRUE)
  writeLines("half", file.path(cache, "res", "bbb", "payload.txt"))
  expect_identical(eng_cache_keys(cache), character())
  expect_identical(cache_put(cache, "bbb", "3"), "stored")
  expect_identical(eng_cache_keys(cache), "bbb")
  expect_match(readLines(file.path(cache, "res", "bbb", "payload.txt")), "^3+$")
})

test_that("two processes storing the same keys leave one whole copy of each", {
  skip_if_not_installed("callr")
  cache <- withr::local_tempdir()
  go <- file.path(withr::local_tempdir(), "go")
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  keys <- sprintf("%024d", 1:40)
  work <- function(root, cache, go, keys, text) {
    suppressMessages(pkgload::load_all(root, quiet = TRUE))
    while (!file.exists(go)) {
      Sys.sleep(0.01)
    }
    vapply(
      keys,
      function(key) {
        tmp <- file.path(cache, "res", paste0(key, ".tmp-", Sys.getpid()))
        dir.create(tmp, recursive = TRUE)
        writeLines(strrep(text, 20000L), file.path(tmp, "payload.txt"))
        writeLines("{}", file.path(tmp, "step.json"))
        eng_cache_store(tmp, file.path(cache, "res", key))
      },
      ""
    )
  }
  jobs <- lapply(c("a", "b"), function(text) {
    callr::r_bg(work, list(root, cache, go, keys, text))
  })
  # both are loaded and waiting
  Sys.sleep(1)
  file.create(go)
  for (job in jobs) {
    job$wait(120000)
  }
  results <- lapply(jobs, function(job) job$get_result())
  expect_true(all(vapply(jobs, function(job) !job$is_alive(), NA)))
  # every key was stored by exactly one of them
  stored <- rbind(results[[1L]], results[[2L]]) == "stored"
  expect_true(all(colSums(stored) == 1L))
  expect_setequal(eng_cache_keys(cache), keys)
  expect_identical(list.files(file.path(cache, "res")), sort(keys))
  for (key in keys) {
    dir <- file.path(cache, "res", key)
    expect_setequal(list.files(dir), c("payload.txt", "step.json"))
    text <- readLines(file.path(dir, "payload.txt"))
    expect_true(
      nchar(text) == 20000L && length(unique(strsplit(text, "")[[1L]])) == 1L
    )
  }
})

test_that("using a result is recorded, and the plan run touches what it uses", {
  cache <- withr::local_tempdir()
  cache_put(cache, "k1")
  expect_true(is.na(file.mtime(file.path(cache, "used", "k1"))))
  eng_cache_touch(cache, c("k1", "k1"))
  expect_true(file.exists(file.path(cache, "used", "k1")))
  Sys.setFileTime(file.path(cache, "used", "k1"), Sys.time() - 5000)
  before <- eng_cache_last_used(cache, "k1")
  eng_cache_touch(cache, "k1")
  expect_gt(eng_cache_last_used(cache, "k1"), before)
})

test_that("an owner keeps its keys, and gives them up when it records again", {
  cache <- withr::local_tempdir()
  expect_identical(eng_cache_referenced(cache), NULL)
  eng_cache_reference(cache, "recipe one", c("a", "b"))
  eng_cache_reference(cache, "C:/some/where", c("b", "c"))
  expect_setequal(eng_cache_referenced(cache), c("a", "b", "c"))
  eng_cache_reference(cache, "recipe one", "a")
  expect_setequal(eng_cache_referenced(cache), c("a", "b", "c"))
  eng_cache_reference(cache, "C:/some/where", character())
  expect_setequal(eng_cache_referenced(cache), "a")
  eng_cache_unreference(cache, "recipe one")
  expect_identical(eng_cache_referenced(cache), NULL)
})

test_that("cleaning never removes a referenced key", {
  cache <- withr::local_tempdir()
  keys <- paste0("key", 1:6)
  for (i in seq_along(keys)) {
    cache_put(cache, keys[[i]], size = 100L * i)
    eng_cache_touch(cache, keys[[i]])
    # key1 oldest ... key6 newest
    Sys.setFileTime(
      file.path(cache, "used", keys[[i]]),
      Sys.time() - 1000 * (7 - i)
    )
  }
  eng_cache_reference(cache, "r", c("key1", "key2"))
  removed <- eng_cache_clean(cache, keep_recent = 2L)
  expect_setequal(removed$key, c("key3", "key4"))
  expect_true(all(removed$reason == "unused"))
  expect_setequal(eng_cache_keys(cache), c("key1", "key2", "key5", "key6"))
  # a capacity too small for everything: only the unreferenced go
  removed <- eng_cache_clean(cache, keep_recent = 2L, max_bytes = 1)
  expect_setequal(removed$key, c("key5", "key6"))
  expect_true(all(removed$reason == "over capacity"))
  expect_setequal(eng_cache_keys(cache), c("key1", "key2"))
  expect_identical(list.files(file.path(cache, "used")), c("key1", "key2"))
})

test_that("a capacity limit removes the oldest unreferenced results first", {
  cache <- withr::local_tempdir()
  for (i in 1:4) {
    key <- paste0("k", i)
    cache_put(cache, key, size = 5000L)
    eng_cache_touch(cache, key)
    Sys.setFileTime(file.path(cache, "used", key), Sys.time() - 1000 * (5 - i))
  }
  one <- eng_cache_dir_bytes(file.path(cache, "res", "k1"))
  removed <- eng_cache_clean(cache, keep_recent = 10L, max_bytes = 2.5 * one)
  expect_identical(removed$key, c("k1", "k2"))
  expect_setequal(eng_cache_keys(cache), c("k3", "k4"))
})

test_that("cleaning removes what a dead process left, and only that", {
  cache <- withr::local_tempdir()
  cache_put(cache, "good")
  old <- cache_made(cache, "dead", size = 50L)
  fresh <- file.path(cache, "res", "live.tmp-1")
  dir.create(fresh)
  # a name with no step.json
  dir.create(file.path(cache, "res", "half"))
  Sys.setFileTime(old, Sys.time() - 3 * 86400)
  removed <- eng_cache_clean(cache, keep_recent = 5L)
  expect_setequal(removed$reason, c("temporary", "incomplete"))
  expect_true(dir.exists(fresh))
  expect_false(dir.exists(old))
  expect_false(dir.exists(file.path(cache, "res", "half")))
  expect_identical(eng_cache_keys(cache), "good")
})

test_that("a cache that is deleted is only recomputed", {
  cache <- withr::local_tempdir()
  cache_put(cache, "one")
  eng_cache_reference(cache, "r", "one")
  unlink(cache, recursive = TRUE)
  expect_identical(eng_cache_keys(cache), character())
  expect_identical(eng_cache_referenced(cache), NULL)
  expect_identical(nrow(eng_cache_clean(cache)), 0L)
  expect_identical(cache_put(cache, "one"), "stored")
})

test_that("running a plan records the use of the results", {
  cache <- withr::local_tempdir()
  step <- eng_step(
    "tiny",
    run = function(ctx) writeLines("x", file.path(ctx$dir, "x.txt"))
  )
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  plan <- eng_plan(recipe, list(step), inputs = list())
  done <- eng_run(plan, cache)
  key <- done[[1L]]$key
  expect_true(file.exists(file.path(cache, "used", key)))
  Sys.setFileTime(file.path(cache, "used", key), Sys.time() - 9000)
  eng_run(plan, cache)
  expect_lt(
    as.numeric(difftime(
      Sys.time(),
      file.mtime(file.path(cache, "used", key)),
      units = "secs"
    )),
    60
  )
})
