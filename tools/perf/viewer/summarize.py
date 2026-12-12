"""Medians of the result files of measure.mjs, as Markdown.

  python summarize.py baseline <dir of a round> [<dir of another round> ...]
  python summarize.py compare --old <dir> [<dir> ...] --new <dir> [<dir> ...]

A "round" is a folder with old-<tier>.tsv / new-<tier>.tsv, five sessions each. The picture time is `visual_ms`
(the last change of the projection); `first` is `first_ms`.
"""
import csv
import glob
import statistics as st
import sys

OPS = ["first_frame", "colour_by", "hide_level", "show_level", "share_50", "share_100", "switch_dataset", "switch_back", "page_return", "reopen"]
TIERS = ["small", "mid", "large"]


def load(dirs, kind):
    rows = []
    for d in dirs:
        for f in sorted(glob.glob(f"{d}/{kind}-*.tsv")):
            for r in csv.DictReader(open(f), delimiter="\t"):
                r["round"] = d
                rows.append(r)
    return rows


def values(rows, tier, op, col="visual_ms"):
    return [float(r[col]) for r in rows if r["tier"] == tier and r["op"] == op and r[col] not in ("NA", "") and float(r["changed"]) >= 0]


def med(xs):
    return None if not xs else round(st.median(xs))


def cell(xs):
    return "—" if not xs else f"{med(xs)}"


def spread(xs):
    return "" if not xs else f" ({round(min(xs))}–{round(max(xs))})"


def baseline(dirs):
    print("| tier | step | " + " | ".join(f"round {i + 1}" for i in range(len(dirs))) + " | both rounds | rounds differ |")
    print("|---|---|" + "---|" * (len(dirs) + 2))
    for tier in TIERS:
        for op in OPS:
            per = [values([r for r in load([d], "old")], tier, op) for d in dirs]
            allv = [v for p in per for v in p]
            if not allv:
                continue
            ms = [med(p) for p in per]
            diff = f"{round(100 * (max(ms) - min(ms)) / min(ms))} % ({max(ms) - min(ms)} ms)" if len(ms) > 1 and min(ms) > 0 else ""
            print(f"| {tier} | {op} | " + " | ".join(str(m) for m in ms) + f" | {med(allv)}{spread(allv)} | {diff} |")


def compare(old_dirs, new_dirs):
    old = load(old_dirs, "old")
    new = load(new_dirs, "new")
    print("| tier | step | old (ms) | new (ms) | budget (ms) | new − old | verdict |")
    print("|---|---|---:|---:|---:|---:|---|")
    for tier in TIERS:
        for op in OPS:
            o = values(old, tier, op)
            n = values(new, tier, op)
            if not n:
                continue
            if not o:
                print(f"| {tier} | {op} | — | {cell(n)}{spread(n)} | one frame | | {'pass' if med(n) <= 50 else 'check'} (no old counterpart) |")
                continue
            budget = max(med(o) * 1.05, med(o) + 50)
            diff = med(n) - med(o)
            print(f"| {tier} | {op} | {cell(o)}{spread(o)} | {cell(n)}{spread(n)} | {round(budget)} | {diff:+d} | {'pass' if med(n) <= budget else 'FAIL'} |")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    mode = sys.argv[1]
    if mode == "baseline":
        baseline(sys.argv[2:])
    else:
        i = sys.argv.index("--new")
        compare(sys.argv[3:i], sys.argv[i + 1 :])
