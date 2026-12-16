from pathlib import Path
import array,csv,gzip,hashlib,io,json,shutil,sys,zipfile
source,archive,target=map(Path,sys.argv[1:])
assert sys.byteorder=="little" and not target.exists()
m=json.loads((source/"manifest.json").read_text())
s,=m["spatial"]["sections"]
assert s["boundaries"] is None
ids=gzip.open(source/m["cells"]["names"]["path"],"rt").read().splitlines()
rows={name:i for i,name in enumerate(ids)}
cell,start,xy=array.array("I"),array.array("I"),array.array("f")
with zipfile.ZipFile(archive) as z:
 with gzip.GzipFile(fileobj=z.open("cell_boundaries.csv.gz")) as f:
  for row in csv.DictReader(io.TextIOWrapper(f)):
   i=rows.get(row["cell_id"])
   if i is None:continue
   if not cell or cell[-1]!=i:
    cell.append(i)
    start.append(len(xy)//2)
   xy.extend((float(row["vertex_x"]),-float(row["vertex_y"])))
start.append(len(xy)//2)
print("matched",len(set(cell)),"of",len(ids),"vertices",start[-1])
assert len(set(cell))==len(cell)==len(ids)==63162
assert all(b-a>=3 for a,b in zip(start,start[1:]))
raw=cell.tobytes()+start.tobytes()+xy.tobytes()
parts=[dict(name=k,dtype=t,n=len(a)) for k,t,a in (("cell","u32",cell),("start","u32",start),("xy","f32",xy))]
rel="spatial/"+s["id"]+"/bounds.bin"
s["boundaries"]=dict(n_polygons=len(cell),n_vertices=start[-1],res=dict(path=rel,dtype="packed",parts=parts,bytes=len(raw),hash="md5:"+hashlib.md5(raw).hexdigest(),codec="none"))
shutil.copytree(source,target)
(target/rel).write_bytes(raw)
(target/"manifest.json").write_text(json.dumps(m,separators=(",",":")),encoding="utf-8")

