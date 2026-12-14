"""Compare two retained S-11 products, ignoring only the root build.json."""

import argparse
from pathlib import Path


def inventory(root):
    if not (root / "manifest.json").is_file():
        raise ValueError(f"Missing manifest.json in {root}")
    files = set()
    for path in root.rglob("*"):
        if path.is_symlink():
            raise ValueError(f"Unexpected symlink: {path}")
        if path.is_file() and path != root / "build.json":
            files.add(path.relative_to(root))
    return files


def compare(left, right):
    if left.samefile(right):
        raise ValueError("Provide two distinct product directories")
    a, b = inventory(left), inventory(right)
    different = 0
    size = 0
    for name in sorted(a | b):
        if name not in a or name not in b:
            print("Missing from", left if name not in a else right, name)
            different += 1
            continue
        with (left / name).open("rb") as x, (right / name).open("rb") as y:
            while True:
                block = x.read(1024 * 1024)
                if block != y.read(1024 * 1024):
                    print("Different:", name)
                    different += 1
                    break
                if not block:
                    size += x.tell()
                    break
    print(f"{len(a | b) - different} identical files, {size} identical bytes, "
          f"{different} differences (root build.json excluded)")
    return different


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("serial", type=Path)
    parser.add_argument("parallel", type=Path)
    args = parser.parse_args()
    raise SystemExit(int(compare(args.serial, args.parallel) != 0))
