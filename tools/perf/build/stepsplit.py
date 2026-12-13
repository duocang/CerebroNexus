#!/usr/bin/env python3
"""Cut one run's counter series by the step log of the new engine (child.R with CNX_PERF_TRACE=1).

    python stepsplit.py <run dir> [--source-bytes N] [--product-bytes N]

Reads <run dir>/series.tsv (the monitor) and <run dir>/child.steps.tsv (epoch ms, start|end, name) and prints
for the time before the first step, each step, the time between steps, and the time after the last one:
seconds, bytes read, bytes written, the largest sum of working sets. The counters are sampled every quarter
second, so each end of a part is right to about that. Windows counters include the bytes that cross pipes
between processes (the workers), so the write of a step with workers is larger than what reaches the disk;
run with one worker (`--workers 1` of measure.R) to see the disk alone.
"""
import argparse
import csv
import json
import os

ap = argparse.ArgumentParser()
ap.add_argument("run")
ap.add_argument("--source-bytes", type=float, default=None)
ap.add_argument("--product-bytes", type=float, default=None)
ap.add_argument("--json", action="store_true")
args = ap.parse_args()

rows = []
with open(os.path.join(args.run, "series.tsv"), newline="") as fh:
    for r in csv.DictReader(fh, delimiter="\t"):
        rows.append({k: float(v) for k, v in r.items()})

events = []
with open(os.path.join(args.run, "child.steps.tsv")) as fh:
    for line in fh:
        t, what, name = line.rstrip("\n").split("\t")
        events.append((float(t), what, name))

# parts: (label, from_ms, to_ms)
first = rows[0]["epoch_ms"]
last = rows[-1]["epoch_ms"]
parts = []
cursor = first
open_at = {}
for t, what, name in events:
    if what == "start":
        if t > cursor:
            parts.append(("(between)" if parts else "(before first step)", cursor, t))
        open_at[name] = t
    else:
        parts.append((name, open_at.pop(name), t))
        cursor = t
if last > cursor:
    parts.append(("(after last step)", cursor, last))


def at(t):
    best = rows[0]
    for r in rows:
        if r["epoch_ms"] > t:
            break
        best = r
    return best


out = []
for label, a, b in parts:
    ra, rb = at(a), at(b)
    peak = max([r["rss_sum"] for r in rows if a <= r["epoch_ms"] <= b] or [0])
    out.append(
        {
            "part": label,
            "seconds": (b - a) / 1000,
            "read_bytes": rb["read_bytes"] - ra["read_bytes"],
            "write_bytes": rb["write_bytes"] - ra["write_bytes"],
            "peak_rss": peak,
        }
    )

if args.json:
    print(json.dumps(out, indent=1))
else:
    hdr = "| part | seconds | read GB | write GB |"
    if args.source_bytes:
        hdr += " read x source |"
    if args.product_bytes:
        hdr += " write x product |"
    hdr += " peak GB |"
    print(hdr)
    print("|" + "---|" * (hdr.count("|") - 1))
    for o in out:
        cells = [o["part"], f"{o['seconds']:.1f}", f"{o['read_bytes'] / 1e9:.3f}", f"{o['write_bytes'] / 1e9:.3f}"]
        if args.source_bytes:
            cells.append(f"{o['read_bytes'] / args.source_bytes:.2f}")
        if args.product_bytes:
            cells.append(f"{o['write_bytes'] / args.product_bytes:.2f}")
        cells.append(f"{o['peak_rss'] / 1e9:.2f}")
        print("| " + " | ".join(cells) + " |")
