"""Section 10.5, first build only. Inspect file paths and byte counts, never contents."""
from pathlib import Path
import re
import sys

base, source = map(Path, sys.argv[1:])
app, = base.glob("bld-out-*/result/CerebroNexus")
files = {p.relative_to(app).as_posix() for p in app.rglob("*") if p.is_file()}
linked = []
source_bytes = 0
writes = {}
chunks = {p: (app / p).stat().st_size for p in files if p.endswith(".bin.gz")}
for trace in base.glob("io.*"):
    for line in trace.open(errors="replace"):
        if "/result/CerebroNexus" in line and line.startswith(("sendfile(", "copy_file_range(")):
            raise AssertionError("a second payload copy")
        link = re.match(r'link\(".*", "(.*/result/CerebroNexus\.tmp-[^/]+/)(.+)"\) = 0$', line)
        if link:
            linked.append(link[2])
        call = re.match(r'(p?read(?:64)?|p?write(?:64)?)\(\d+<([^>]+)>.* = (\d+)$', line)
        if not call or int(call[3]) == 0:
            continue
        op, path, n = call[1], call[2], int(call[3])
        if path == str(source.resolve()) and "read" in op:
            source_bytes += n
        if "/result/CerebroNexus" in path:
            assert "read" in op and path.endswith(("config.json", "manifest.json", "chunks.txt.gz")), path
        if "write" in op:
            for chunk in chunks:
                if path.endswith("/" + chunk.split(".cnx/")[1]):
                    writes[chunk] = writes.get(chunk, 0) + n
size = source.stat().st_size
assert size <= source_bytes <= size + 8192, (size, source_bytes)
assert files and sorted(linked) == sorted(files), set(linked) ^ files
# Allow one extra byte for the writer’s final byte update.
assert chunks and writes.keys() == chunks.keys()
for chunk, n in chunks.items():
    assert n <= writes[chunk] <= n + 1, (chunk, n, writes[chunk])
print(f"source {source_bytes}/{size} bytes, {len(linked)} hard links, {len(chunks)} chunks, no payload reads at publication")
