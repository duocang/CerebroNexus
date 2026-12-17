#!/usr/bin/env bash
# Explicit network benchmark. Run from a WSL source mirror.
set -eu
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 CNX_TASK_WORKERS=0 CNX_HEARTBEAT=1
root=$PWD
port=${1:-39919}
work=$(mktemp -d)
echo "$work"
Rscript tools/reference/viv_kidney.R "$work"
cd "$work"
python3 - "$root" <<'PY'
from pathlib import Path
import json,hashlib,sys
paths=[Path('kidney.cnx').resolve(),Path(sys.argv[1])/'tests/protocol-samples/tiny.cnx']
ds=[dict(id=k,name=k,path=str(p),fingerprint='cnx1-'+hashlib.md5((p/'manifest.json').read_bytes()).hexdigest()) for k,p in zip('ac',paths)]
Path('config.json').write_text(json.dumps(dict(config=1,remote_image_hosts=["viv-demo.storage.googleapis.com"],package_version='9.0.0',cnx_version=1,name='test',datasets=ds,initial_dataset='a',initial_page='projection',welcome=None,host='127.0.0.1',port=None,upload_ui=False,max_upload_mb=None,login=False)))
PY
exec timeout 600 Rscript "$root/tests/e2e/projection/serve.R" "$root" config.json "$port"
