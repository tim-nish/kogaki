#!/usr/bin/env bash
# check-project -- Projection of a plan's Draft, named by its number
# (kogaki#2068). The cases are checks/project-cases.mjs and, for the profile substack (kogaki#2142),
# checks/project-substack-cases.mjs, over scratch plan folders, with no model call; the two run side by side, and this
# member compares their summed count with its `case_floor` in both directions (kogaki#661, kogaki#970).
set -u
cd "$(dirname "$0")/.."

SUBSTACK_OUT=$(mktemp); trap 'rm -f "$SUBSTACK_OUT"' EXIT
node checks/project-substack-cases.mjs > "$SUBSTACK_OUT" 2>&1 & SUBSTACK=$!
OUT=$(node checks/project-cases.mjs 2>&1); RC=$?
wait "$SUBSTACK"; SUBSTACK_RC=$?
printf '%s\n' "$OUT"; cat "$SUBSTACK_OUT"
[[ $RC -eq 0 && $SUBSTACK_RC -eq 0 ]] || { echo "FAIL: the project cases did not run clean"; exit 1; }
FLOOR=$(python3 -c "
import json
d = json.load(open('checks/registry.json'))
print(next(m['admission']['case_floor'] for m in d['checks'] if m['id'] == 'project'))
") || { echo "FAIL: could not read case_floor for project from checks/registry.json"; exit 1; }
N=$(sed -n 's/^project: \([0-9][0-9]*\) case(s) pass.*/\1/p' <<<"$OUT")
S=$(sed -n 's/^project substack: \([0-9][0-9]*\) case(s) pass.*/\1/p' "$SUBSTACK_OUT")
[[ -n "$N" && -n "$S" ]] || { echo "FAIL: no case count readable from the pass's output — an unreadable floor is not a pass"; exit 1; }
N=$((N + S))
if (( N < FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were LOST (kogaki#661)"
  exit 1
fi
if (( N > FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR — cases were ADDED and the floor was not advanced (kogaki#970). Set case_floor to $N for 'project' in checks/registry.json, in this commit"
  exit 1
fi
echo "ok: check-project ran ${N} case(s) clean, exactly at its floor of ${FLOOR}"
