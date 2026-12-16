"""Verify the Prime focus export directly against the two 10x CSV files."""
import csv
import gzip
import itertools
import json
from pathlib import Path
import struct
import sys
import zipfile


def source(archive, table):
    with archive.open(table + ".csv.gz") as raw, gzip.open(raw, "rt") as stream:
        rows = csv.reader(stream)
        next(rows)
        for cell, x, y, *_ in rows:
            yield cell, struct.pack("<ff", float(x), -float(y))


def ring(points):
    # A closed ring may start at another vertex or run in reverse.
    if points[0] == points[-1]:
        points = points[:-1]
    assert len(points) >= 3
    return min(tuple(seq[i:] + seq[:i]) for seq in (points, points[::-1])
               for i, point in enumerate(seq) if point == min(points))


def verify(folder, archive):
    m = json.loads((folder / "manifest.json").read_text())
    section, = m["spatial"]["sections"]
    image, = section["images"]
    assert image["affine"] == [0.2125, 0, 0, -0.2125, 0, 0]
    with gzip.open(folder / m["cells"]["names"]["path"], "rt") as f:
        names = f.read().splitlines()
    assert len(set(names)) == len(names) == 63162
    rows = (folder / section["rows"]["path"]).read_bytes()
    xy = (folder / section["xy"]["path"]).read_bytes()
    centers = dict(source(archive, "cells"))
    assert sorted(struct.iter_unpack("<I", rows)) == [(i,) for i in range(len(names))]
    for (row,), (point,) in zip(struct.iter_unpack("<I", rows), struct.iter_unpack("8s", xy), strict=True):
        assert centers[names[row]] == point, (row, names[row])
    print("centroids matched", len(names))
    b = section["boundaries"]
    data = (folder / b["res"]["path"]).read_bytes()
    n = b["n_polygons"]
    cells = struct.unpack_from(f"<{n}I", data)
    starts = struct.unpack_from(f"<{n+1}I", data, n * 4)
    offset = 8 * n + 4
    assert starts[0] == 0 and starts[-1] == b["n_vertices"]
    assert len(data) == offset + 8 * starts[-1]
    assert sorted(cells) == list(range(len(names)))
    lookup = {names[row]: i for i, row in enumerate(cells)}
    wanted = set(names)
    for cell, points in itertools.groupby(source(archive, "cell_boundaries"), key=lambda row: row[0]):
        if cell not in wanted:
            continue
        i = lookup.pop(cell)
        actual = [data[offset + j*8:offset + j*8 + 8] for j in range(starts[i], starts[i+1])]
        expected = [point for _, point in points]
        assert ring(actual) == ring(expected), (cell, len(actual), len(expected))
    assert not lookup, len(lookup)
    print("rings matched", n, "vertices", starts[-1])


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable verification")
    with zipfile.ZipFile(sys.argv[2]) as archive:
        verify(Path(sys.argv[1]), archive)
