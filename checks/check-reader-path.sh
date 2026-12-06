#!/usr/bin/env bash
# check-reader-path -- the command that writes a Draft from a plan's ReaderPath, and the plan's page drawn over it
# (kogaki#2064). The cases are checks/reader-path-cases.mjs, with a stand-in program in the Writer's place and no model
# call; this member compares their count with its `case_floor` in both directions (kogaki#661, kogaki#970).
set -u
cd "$(dirname "$0")/.."

OUT=$(node checks/reader-path-cases.mjs 2>&1); RC=$?
printf '%s\n' "$OUT"
[[ $RC -eq 0 ]] || { echo "FAIL: the reader-path cases did not run clean"; exit 1; }
FLOOR=$(python3 -c "
import json
d = json.load(open('checks/registry.json'))
print(next(m['admission']['case_floor'] for m in d['checks'] if m['id'] == 'reader-path'))
") || { echo "FAIL: could not read case_floor for reader-path from checks/registry.json"; exit 1; }
N=$(sed -n 's/^reader-path: \([0-9][0-9]*\) case(s) pass.*/\1/p' <<<"$OUT")
[[ -n "$N" ]] || { echo "FAIL: no case count readable from the pass's output — an unreadable floor is not a pass"; exit 1; }
if (( N < FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were LOST (kogaki#661)"
  exit 1
fi
if (( N > FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were ADDED and the floor was not advanced (kogaki#970). Set case_floor to $N for 'reader-path' in checks/registry.json, in this commit"
  exit 1
fi
echo "ok: check-reader-path ran ${N} case(s) clean, exactly at its floor of ${FLOOR}"
