## A sharded Zarr v3 array lists its inner chunks in C order. Build a shard by
## hand with unequal chunk counts per dimension, a partial edge chunk and a
## missing chunk, and check every value lands where it belongs.

zarr_shard_c_index <- function(position, shape) {
  strides <- rev(cumprod(c(1L, rev(shape)[-length(shape)])))
  sum(position * strides)
}

zarr_shard_fixture <- function(shard_shape, inner_shape, missing, at_start) {
  counts <- as.integer(ceiling(shard_shape / inner_shape))
  n <- prod(counts)
  chunk_positions <- as.matrix(expand.grid(lapply(
    rev(inner_shape),
    function(size) seq_len(size) - 1L
  )))[, rev(seq_along(inner_shape)), drop = FALSE]
  chunks <- vector("list", n)
  expected <- rep(-1L, prod(shard_shape))
  for (k in seq_len(n)) {
    ## the k-th chunk in C order
    grid <- integer(length(counts))
    rest <- k - 1L
    for (d in rev(seq_along(counts))) {
      grid[[d]] <- rest %% counts[[d]]
      rest <- rest %/% counts[[d]]
    }
    values <- vapply(
      seq_len(nrow(chunk_positions)),
      function(i) {
        position <- grid * inner_shape + chunk_positions[i, ]
        if (any(position >= shard_shape)) {
          return(-7L)
        }
        as.integer(zarr_shard_c_index(position, shard_shape) + 100L)
      },
      integer(1)
    )
    if (k %in% missing) {
      next
    }
    chunks[[k]] <- writeBin(values, raw(), size = 4L, endian = "little")
    inside <- values != -7L
    targets <- vapply(
      which(inside),
      function(i) {
        zarr_shard_c_index(
          grid * inner_shape + chunk_positions[i, ],
          shard_shape
        ) +
          1L
      },
      numeric(1)
    )
    expected[targets] <- values[inside]
  }
  sizes <- vapply(chunks, length, integer(1))
  index_size <- 16L * n
  offsets <- cumsum(c(0, sizes[-n])) + if (at_start) index_size else 0
  missing_marker <- as.raw(rep(0xff, 8L))
  index <- do.call(
    c,
    lapply(seq_len(n), function(k) {
      if (k %in% missing) {
        return(c(missing_marker, missing_marker))
      }
      c(
        writeBin(as.integer(offsets[[k]]), raw(), size = 4L, endian = "little"),
        raw(4L),
        writeBin(sizes[[k]], raw(), size = 4L, endian = "little"),
        raw(4L)
      )
    })
  )
  body <- do.call(c, chunks)
  list(
    bytes = if (at_start) c(index, body) else c(body, index),
    config = list(
      chunk_shape = as.list(inner_shape),
      codecs = list(list(
        name = "bytes",
        configuration = list(endian = "little")
      )),
      index_codecs = list(list(
        name = "bytes",
        configuration = list(endian = "little")
      )),
      index_location = if (at_start) "start" else "end"
    ),
    expected = as.numeric(expected)
  )
}

test_that("sharded inner chunks are placed in C order", {
  for (at_start in c(FALSE, TRUE)) {
    fixture <- zarr_shard_fixture(
      shard_shape = c(4L, 6L, 5L),
      inner_shape = c(2L, 2L, 3L),
      missing = 4L,
      at_start = at_start
    )
    decoded <- .zarrDecodeShard(
      fixture$bytes,
      fixture$config,
      "int32",
      c(4L, 6L, 5L),
      fill = -1
    )
    expect_identical(decoded, fixture$expected)
  }
})

test_that("a two-dimensional shard keeps its row-major chunk order", {
  fixture <- zarr_shard_fixture(
    shard_shape = c(5L, 4L),
    inner_shape = c(2L, 3L),
    missing = integer(),
    at_start = FALSE
  )
  decoded <- .zarrDecodeShard(
    fixture$bytes,
    fixture$config,
    "int32",
    c(5L, 4L),
    fill = -1
  )
  expect_identical(decoded, fixture$expected)
})
