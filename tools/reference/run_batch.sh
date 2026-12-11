#!/bin/bash
# Run a reference capture (S-08 numbers or S-09 stats pages) in WSL, twice per
# data set, in one nix-shell. Pass a and pass b must be byte identical.
#
# usage: run_batch.sh <capture|stats> <name:crb-path-relative-to-DATA> ...
#
# environment (all required, nothing is guessed):
#   CNX_REF_SRC   the checkout, as a literal /mnt/c/... path
#   CNX_REF_DATA  folder that holds the .crb files (Projects/data/large-examples)
#   CNX_REF_OUT   where <name>.{a,b}.json or stats-<name>.{a,b}/ are written
#   CNX_REF_WORK  WSL-local scratch folder, ~/tmp_cerebro/<YYYYMMDD_HHMM_topic>
#   CNX_REF_NIX   folder with default.nix (e.g. ~/ci/CerebroNexus)
set -eu
step=$1; shift
for v in CNX_REF_SRC CNX_REF_DATA CNX_REF_OUT CNX_REF_WORK CNX_REF_NIX; do
  test -n "${!v:-}" || { echo "$v is not set" >&2; exit 2; }
done
test -f "$CNX_REF_SRC/DESCRIPTION"
mkdir -p "$CNX_REF_WORK" "$CNX_REF_OUT"
rsync -a --delete --exclude=.git --exclude=node_modules --exclude=tmp "$CNX_REF_SRC/" "$CNX_REF_WORK/"
cat > "$CNX_REF_WORK/.batch_inner.sh" <<INNER
cd $CNX_REF_WORK
export R_LIBS_USER=/nonexistent
for spec in $@; do
  name=\${spec%%:*}; crb=\${spec#*:}
  for pass in a b; do
    s=\$(date +%s)
    if [ "$step" = capture ]; then
      Rscript tools/reference/capture.R $CNX_REF_WORK \$name $CNX_REF_DATA/\$crb $CNX_REF_OUT/\$name.\$pass.json 2>&1 | tail -3
    else
      Rscript tools/reference/capture_stats.R $CNX_REF_WORK \$name $CNX_REF_DATA/\$crb $CNX_REF_OUT/stats-\$name.\$pass 2>&1 | tail -5
    fi
    echo "\$name \$pass \$(( \$(date +%s) - s )) s"
  done
  if [ "$step" = capture ]; then
    cmp -s $CNX_REF_OUT/\$name.a.json $CNX_REF_OUT/\$name.b.json && echo "IDENTICAL \$name" || echo "DIFFERENT \$name"
  else
    diff -rq $CNX_REF_OUT/stats-\$name.a $CNX_REF_OUT/stats-\$name.b >/dev/null && echo "IDENTICAL \$name" || echo "DIFFERENT \$name"
  fi
done
INNER
cd "$CNX_REF_NIX"
nix-shell default.nix --run "bash $CNX_REF_WORK/.batch_inner.sh" 2>&1 | grep -v 'not a trusted\|man nix.conf\|warning\|unpacking'
