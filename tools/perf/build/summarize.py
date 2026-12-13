#!/usr/bin/env python3
"""Median of the runs in one or more results.tsv files (written by measure.R), as a markdown table.

    python summarize.py [--include-failed] results.tsv [results.tsv ...] [--only side:dataset ...]

Rows whose exit code is not 0 are left out unless --include-failed. Runs of the same side and data set are
summarised together; the number of runs and the range of the wall time are shown.
"""
import argparse
import csv
import statistics

ap = argparse.ArgumentParser()
ap.add_argument("files", nargs="+")
ap.add_argument("--include-failed", action="store_true")
ap.add_argument("--csv", action="store_true", help="one line per run instead")
args = ap.parse_args()

rows = []
for f in args.files:
    with open(f, newline="") as fh:
        for r in csv.DictReader(fh, delimiter="\t"):
            if r["exit_code"] != "0" and not args.include_failed:
                continue
            rows.append(r)


def num(r, k):
    try:
        return float(r[k])
    except (KeyError, ValueError):
        return float("nan")


groups = {}
for r in rows:
    groups.setdefault((r["side"], r["dataset"]), []).append(r)

order = ["visium-prostate", "xenium-prime", "eae", "1m"]
print(
    "| side | data set | runs | wall s (median, min-max) | export s | pack s | read GB (x source) | write GB (x product) | peak GB | commit GB | product MB | files |"
)
print("|---|---|---:|---|---:|---:|---|---|---:|---:|---:|---:|")
for side in ("old", "new"):
    for ds in order:
        g = groups.get((side, ds))
        if not g:
            continue
        med = lambda k: statistics.median(num(r, k) for r in g)
        walls = [num(r, "wall_s") for r in g]
        print(
            f"| {side} | {ds} | {len(g)} | {med('wall_s'):.1f} ({min(walls):.1f}-{max(walls):.1f}) "
            f"| {med('export_s'):.1f} | {med('pack_s'):.1f} "
            f"| {med('read_bytes') / 1e9:.2f} ({med('read_x_source'):.2f}x) "
            f"| {med('write_bytes') / 1e9:.2f} ({med('write_x_product'):.2f}x) "
            f"| {med('peak_rss_sum') / 1e9:.2f} | {med('job_peak_commit') / 1e9:.2f} "
            f"| {med('product_bytes') / 1e6:.0f} | {med('product_files'):.0f} |"
        )
