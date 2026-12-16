# python3 tools/reference/cosmx_source.py Lung13_SMI_Flat_data.tar.gz cosmx.cnx
"""Compare the vendor table to the existing export without unpacking the archive."""
import csv
import gzip
import io
import json
import struct
import sys
import tarfile
from pathlib import Path


def vendor(path):
    tables = {}
    with tarfile.open(path, "r|gz") as archive:
        for member in archive:
            for tag in ("metadata", "fov_positions"):
                if member.name.endswith(f"/Lung13_{tag}_file.csv"):
                    with io.StringIO(archive.extractfile(member).read().decode('utf-8-sig')) as stream:
                        tables[tag] = list(csv.DictReader(stream))
    origins = {int(r["fov"]): (float(r["x_global_px"]), float(r["y_global_px"]))
               for r in tables["fov_positions"]}
    cells = {}
    for r in tables["metadata"]:
        fov = int(r["fov"])
        x, y = origins[fov]
        gx, gy = float(r["CenterX_global_px"]), float(r["CenterY_global_px"])
        assert abs(gx - x - float(r["CenterX_local_px"])) < 1e-5
        assert abs(gy - y - float(r["CenterY_local_px"])) < 1e-5
        assert 0 <= gx - x <= 5472 and 0 <= gy - y <= 3648
        cells[f"Lung13_{r['cell_ID']}_{fov}"] = (gx, -gy)
    assert len(origins) == 20 and len(cells) == len(tables["metadata"]) == 82843
    return cells


def compare(cells, folder):
    m = json.loads((folder / "manifest.json").read_text())
    sec = next(s for s in m["spatial"]["sections"] if s["name"] == "Lung13")
    with gzip.open(folder / m["cells"]["names"]["path"], "rt") as stream:
        names = stream.read().splitlines()
    rows = struct.iter_unpack("<I", (folder / sec["rows"]["path"]).read_bytes())
    points = struct.iter_unpack("<ff", (folder / sec["xy"]["path"]).read_bytes())
    worst = 0
    for (row,), (x, y) in zip(rows, points, strict=True):
        gx, gy = cells.pop(names[row])
        worst = max(worst, abs(x - gx), abs(y - gy))
    print("vendor 82843, unmatched", len(cells), "maximum pixel error", worst)
    print("Unmatched IDs:", sorted(cells))
    assert len(cells) == 43 and worst < 0.01


if __name__ == "__main__":
    compare(vendor(sys.argv[1]), Path(sys.argv[2]))
