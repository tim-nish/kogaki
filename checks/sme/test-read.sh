#!/usr/bin/env bash
# read: one accepted answer, the two printouts, and the three-call bound.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

out="$(echo "$TEXT" | node "$ROOT/bin/read.mjs" --model "$(stub "$WORK/accepted.json")" 2>"$WORK/err")" || fail "read refused an accepted answer"
[ "$(calls)" = 1 ] || fail "read made $(calls) calls, not 1"
echo "$out" | node "$ROOT/bin/check.mjs" | grep -qx accepted || fail "check refused the record read printed"
echo "$out" | grep -q '"holds": "{r_1} hands in {r_2}."' || fail "symbols did not print the holds as kept"
grep -qx 'joins stated by no word: 0' "$WORK/err" || fail "read printed no count"

out="$(echo "$TEXT" | node "$ROOT/bin/read.mjs" --print sentences --model "$(stub "$WORK/accepted.json")" 2>/dev/null)"
[ "$(calls)" = 1 ] || fail "sentences made $(calls) calls, not 1"
echo "$out" | grep -q '"holds": "author hands in document."' || fail "sentences did not write each name where its id stood"
echo "$out" | grep '"holds"' | grep -q '[{}]' && fail "sentences left a brace standing"

out="$(echo "$TEXT" | node "$ROOT/bin/read.mjs" --model "$(stub "$WORK/refused.json" "$WORK/refused.json" "$WORK/accepted.json")" 2>/dev/null)" || fail "read refused after two refused answers and an accepted one"
[ "$(calls)" = 3 ] || fail "read made $(calls) calls, not 3"
echo "$out" | node "$ROOT/bin/check.mjs" | grep -qx accepted || fail "the third answer's record was not printed"

out="$(echo "$TEXT" | node "$ROOT/bin/read.mjs" --model "$(stub "$WORK/refused.json" "$WORK/refused.json" "$WORK/refused.json" "$WORK/accepted.json")" 2>"$WORK/err")" && fail "read accepted three refused answers"
[ "$(calls)" = 3 ] || fail "read made $(calls) calls, not 3"
[ -z "$out" ] || fail "read wrote a record after three refusals"
grep -q 'record roles: is not a list' "$WORK/err" || fail "read did not print the refusal"
echo "test-read: pass"
