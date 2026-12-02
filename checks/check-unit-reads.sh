#!/usr/bin/env bash
# check-unit-reads -- the reads of a Unit by its address through the kit's consult-query (kogaki#2013): a whole read
# parsed into Units and links, the Brief's Strand set, the citation check and a Journey's text for the Packet, each over
# recorded output. The cases are checks/unit-reads-cases.mjs, with no gateway call and no model call; this member
# compares their count with its `case_floor` in both directions (kogaki#661, kogaki#970).
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.."

OUT=$(node checks/unit-reads-cases.mjs 2>&1); RC=$?
printf '%s\n' "$OUT"
[[ $RC -eq 0 ]] || { echo "FAIL: the unit-reads cases did not run clean"; exit 1; }
FLOOR=$(python3 -c "
import json
d = json.load(open('checks/registry.json'))
print(next(m['admission']['case_floor'] for m in d['checks'] if m['id'] == 'unit-reads'))
") || { echo "FAIL: could not read case_floor for unit-reads from checks/registry.json"; exit 1; }
N=$(sed -n 's/^unit-reads: \([0-9][0-9]*\) case(s) pass.*/\1/p' <<<"$OUT")
[[ -n "$N" ]] || { echo "FAIL: no case count readable from the pass's output — an unreadable floor is not a pass"; exit 1; }
if (( N < FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were LOST (kogaki#661)"
  exit 1
fi
if (( N > FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were ADDED and the floor was not advanced (kogaki#970). Set case_floor to $N for 'unit-reads' in checks/registry.json, in this commit"
  exit 1
fi
echo "ok: check-unit-reads ran ${N} case(s) clean, exactly at its floor of ${FLOOR}"
