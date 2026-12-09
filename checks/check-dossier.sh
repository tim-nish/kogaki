#!/usr/bin/env bash
# check-dossier -- the Dossier, the page `node src/dossier.mjs show --plan <number>` draws for a plan (kogaki#2072,
# kogaki#2085). Its cases are checks/dossier-cases.mjs, over a plan that has a ReaderPath,
# checks/dossier-plan-page-cases.mjs, over a plan with none, and checks/dossier-role-tree-cases.mjs, the part RoleTree,
# each over a scratch plan with no model call; this member compares their summed count with its `case_floor` in both
# directions (kogaki#661, kogaki#970).
set -u
cd "$(dirname "$0")/.."

TOTAL=0
# One pass of a case file, given its output, its exit code, its path and the label its count line opens with: the
# output printed, the count added to TOTAL.
add_cases() {
  local out=$1 rc=$2 file=$3 label=$4 n
  printf '%s\n' "$out"
  [[ $rc -eq 0 ]] || { echo "FAIL: $file did not run clean"; exit 1; }
  n=$(sed -n "s/^$label: \(ok, \)\{0,1\}\([0-9][0-9]*\) case(s).*/\2/p" <<<"$out")
  [[ -n "$n" ]] || { echo "FAIL: no case count readable from $file — an unreadable floor is not a pass"; exit 1; }
  TOTAL=$((TOTAL + n))
}
OUT=$(node checks/dossier-cases.mjs 2>&1); add_cases "$OUT" $? checks/dossier-cases.mjs "dossier"
OUT=$(node checks/dossier-plan-page-cases.mjs 2>&1); add_cases "$OUT" $? checks/dossier-plan-page-cases.mjs "dossier plan page"
OUT=$(node checks/dossier-role-tree-cases.mjs 2>&1); add_cases "$OUT" $? checks/dossier-role-tree-cases.mjs "dossier role tree"
FLOOR=$(python3 -c "
import json
d = json.load(open('checks/registry.json'))
print(next(m['admission']['case_floor'] for m in d['checks'] if m['id'] == 'dossier'))
") || { echo "FAIL: could not read case_floor for dossier from checks/registry.json"; exit 1; }
if (( TOTAL < FLOOR )); then
  echo "FAIL: the pass reported $TOTAL case(s) against a declared case_floor of $FLOOR — cases were LOST (kogaki#661)"
  exit 1
fi
if (( TOTAL > FLOOR )); then
  echo "FAIL: the pass reported $TOTAL case(s) against a declared case_floor of $FLOOR — cases were ADDED and the floor was not advanced (kogaki#970). Set case_floor to $TOTAL for 'dossier' in checks/registry.json, in this commit"
  exit 1
fi
echo "ok: check-dossier ran ${TOTAL} case(s) clean, exactly at its floor of ${FLOOR}"
