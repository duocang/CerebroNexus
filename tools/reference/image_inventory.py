"""Inventory local large image fixtures without extracting or fetching files."""

import argparse
import json
import hashlib
import tarfile
import zipfile
from pathlib import Path


def describe(root, dataset):
    target = root / "cnx" / (dataset + ".cnx")
    manifest = json.loads((target / "manifest.json").read_text(encoding="utf-8"))
    sections = manifest["spatial"]["sections"]
    print(dataset, "cells", manifest["n_cells"], "sections", len(sections),
          "images", sum(len(s.get("images") or []) for s in sections),
          "manifest_md5", hashlib.md5((target / "manifest.json").read_bytes()).hexdigest())


def inventory(root):
    for dataset in ("xenium-prime", "cosmx"):
        describe(root, dataset)
    with zipfile.ZipFile(root / "xenium-prime/source/outs.zip") as archive:
        for member in archive.infolist():
            if member.filename.lower().endswith((".ome.tif", ".ome.tiff")):
                print(member.filename, member.file_size, f"CRC32 {member.CRC:08x}")
    path = root / "cosmx/source/Lung13_SMI_Flat_data.tar.gz"
    counts = {}
    with tarfile.open(path, "r|gz") as archive:
        for member in archive:
            if not member.isfile():
                continue
            name = Path(member.name)
            category = (name.parent.name, name.suffix.lower())
            n, size, first = counts.get(category, (0, 0, name.name))
            counts[category] = n + 1, size + member.size, first
    for category, (n, size, first) in sorted(counts.items()):
        print(*category, n, size, "example", first)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Local large-examples folder")
    inventory(parser.parse_args().root)
