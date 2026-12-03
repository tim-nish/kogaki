#!/usr/bin/env bash
# check-record-schemas -- the folder schema/ holds one schema and one list of named rules for each record Kogaki keeps as a file, every schema compiles, every keyword has its wording, the listed rules are the functions, and src/record-schema.mjs is the one importer of Ajv; the cases are checks/record-schemas-cases.mjs.
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.."

OUT=$(node checks/record-schemas-cases.mjs 2>&1); RC=$?
printf '%s\n' "$OUT"
[[ $RC -eq 0 ]] || { echo "FAIL: the record-schemas cases did not run clean"; exit 1; }
FLOOR=$(node -e 'console.log(require("./checks/registry.json").checks.find((m) => m.id === "record-schemas").admission.case_floor)') || { echo "FAIL: could not read case_floor for record-schemas from checks/registry.json"; exit 1; }
N=$(sed -n 's/^record-schemas: \([0-9][0-9]*\) case(s) pass.*/\1/p' <<<"$OUT")
[[ -n "$N" ]] || { echo "FAIL: no case count readable from the pass's output -- an unreadable floor is not a pass"; exit 1; }
if (( N < FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR -- cases were LOST"
  exit 1
fi
if (( N > FLOOR )); then
  echo "FAIL: the pass reported $N case(s) against a declared case_floor of $FLOOR -- cases were ADDED and the floor was not advanced. Set case_floor to $N for 'record-schemas' in checks/registry.json, in this commit"
  exit 1
fi
echo "ok: check-record-schemas ran ${N} case(s) clean, exactly at its floor of ${FLOOR}"
