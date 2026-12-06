#!/usr/bin/env bash
# check-passage-source-text -- the command that writes the Passage files into one source-text file, a marker line
# before each Passage (kogaki#2066). The cases are checks/passage-source-text-cases.mjs, over a fixture folder of three
# Passages, with no model call; this member compares their count with its `case_floor` in both directions (kogaki#661,
# kogaki#970).
set -u
cd "$(dirname "$0")/.."

OUT=$(node checks/passage-source-text-cases.mjs 2>&1); RC=$?
printf '%s\n' "$OUT"
[[ $RC -eq 0 ]] || { echo "FAIL: the passage-source-text cases did not run clean"; exit 1; }
FLOOR=$(python3 -c "
import json
d = json.load(open('checks/registry.json'))
print(next(m['admission']['case_floor'] for m in d['checks'] if m['id'] == 'passage-source-text'))
") || { echo "FAIL: could not read case_floor for passage-source-text from checks/registry.json"; exit 1; }
N=$(sed -n 's/^passage-source-text: \([0-9][0-9]*\) case(s) pass.*/\1/p' <<<"$OUT")
[[ -n "$N" ]] || { echo "FAIL: no case count readable from the pass's output — an unreadable floor is not a pass"; exit 1; }
if (( N < FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were LOST (kogaki#661)"
  exit 1
fi
if (( N > FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were ADDED and the floor was not advanced (kogaki#970). Set case_floor to $N for 'passage-source-text' in checks/registry.json, in this commit"
  exit 1
fi
echo "ok: check-passage-source-text ran ${N} case(s) clean, exactly at its floor of ${FLOOR}"
