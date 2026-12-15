# python3 tools/reference/cosmx_lung.py <new.cnx> <Lung13-folder>
import sys,json,csv,struct,gzip
from pathlib import Path
p=Path(sys.argv[1])
pos={int(r["fov"]):(float(r["x_global_px"]),float(r["y_global_px"])) for r in csv.DictReader(next((Path(sys.argv[2])).glob("*fov_positions_file.csv")).open())}
m=json.loads((p/"manifest.json").read_text())
sec=next(s for s in m["spatial"]["sections"] if s["name"]=="Lung13")
names=gzip.open(p/m["cells"]["names"]["path"],"rt").read().splitlines()
rows=struct.iter_unpack("<I",(p/sec["rows"]["path"]).read_bytes())
points=struct.iter_unpack("<ff",(p/sec["xy"]["path"]).read_bytes())
inside={i:0 for i in pos}
for (row,),(x,y) in zip(rows,points,strict=True):
 i=int(names[row].split("_")[-1]); x0,y0=pos[i]
 assert 0<=x-x0<=5472 and 0<=-y-y0<=3648
 inside[i]+=1
print(inside)
assert sum(inside.values())==82800 and min(inside.values())>0
for img in sec["images"]:
 i=int(img["label"].split()[-1])
 a,b,c,d,tx,ty=img["affine"]
 x0,y0=pos[i]
 assert (a,b,c,d)==(1,0,0,1) and abs(tx-x0)<1e-4 and abs(ty+y0+3648)<1e-4
 l,r,t,b=img["roi"]; x=(l+r)/2;y=(t+b)/2
 assert [q["label"] for q in sec["images"] if q["roi"][0]<=x<=q["roi"][1] and q["roi"][2]<=y<=q["roi"][3]]==[img["label"]]
print("20 unique panels, 20 matched origins and 82800 in-frame cells")
