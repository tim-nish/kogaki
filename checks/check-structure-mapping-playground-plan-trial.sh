#!/usr/bin/env bash
# check-structure-mapping-playground-plan-trial -- a trial of the Structure-Mapping Playground over a DocumentPlan
# (kogaki#2054): `node src/structure-mapping-playground/plan-trial.mjs run|page` over a copy of the tree, a plan of three
# RS files and a stand-in program answering every call. The cases are checks/structure-mapping-playground-plan-trial-cases.mjs,
# with no model call; this member compares their count with its `case_floor` in both directions (kogaki#661, kogaki#970).
set -u
cd "$(dirname -- "${BASH_SOURCE[0]}")/.."

OUT=$(node checks/structure-mapping-playground-plan-trial-cases.mjs 2>&1); RC=$?
printf '%s\n' "$OUT"
[[ $RC -eq 0 ]] || { echo "FAIL: the plan-trial cases did not run clean"; exit 1; }
FLOOR=$(python3 -c "
import json
d = json.load(open('checks/registry.json'))
print(next(m['admission']['case_floor'] for m in d['checks'] if m['id'] == 'structure-mapping-playground-plan-trial'))
") || { echo "FAIL: could not read case_floor for structure-mapping-playground-plan-trial from checks/registry.json"; exit 1; }
N=$(sed -n 's/^structure-mapping-playground-plan-trial: \([0-9][0-9]*\) case(s) pass.*/\1/p' <<<"$OUT")
[[ -n "$N" ]] || { echo "FAIL: no case count readable from the pass's output — an unreadable floor is not a pass"; exit 1; }
if (( N < FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were LOST (kogaki#661)"
  exit 1
fi
if (( N > FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were ADDED and the floor was not advanced (kogaki#970). Set case_floor to $N for 'structure-mapping-playground-plan-trial' in checks/registry.json"
  exit 1
fi
echo "ok: check-structure-mapping-playground-plan-trial ran ${N} case(s) clean, exactly at its floor of ${FLOOR}"
