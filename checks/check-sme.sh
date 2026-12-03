#!/usr/bin/env bash
# check-sme -- the SME engine in SME/: its four tests, which stand in checks/sme/ and are run here by name, and the
# two facts that keep the engine's folder standing alone, so that it can be copied out as a repository again: no file
# in it reaches a file outside it, and no file under src/ or checks/ imports from it (Kogaki runs `SME/bin/read.mjs`
# and `SME/bin/check.mjs` as child processes, `src/rs/engine.mjs`).
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# THE ENGINE'S TESTS, each a file checks/sme/test-<name>.sh.
TESTS=(read check names tutorial)
for t in "${TESTS[@]}"; do
  f="checks/sme/test-$t.sh"
  [[ -f "$f" ]] || { echo "FAIL: the listed test $f does not exist"; exit 1; }
  OUT=$(bash "$f" 2>&1) || { printf '%s\n' "$OUT" | tail -8; echo "FAIL $f"; exit 1; }
  grep -qxF "test-$t: pass" <<<"$OUT" || { echo "FAIL: $f exited 0 and did not print its pass line"; exit 1; }
  echo "PASS $f"
done
# A test file the list does not name is never run.
for f in checks/sme/test-*.sh; do
  t=${f#checks/sme/test-}; t=${t%.sh}
  [[ " ${TESTS[*]} " == *" $t "* ]] || { echo "FAIL: $f is not in the list of checks/check-sme.sh, so it is never run"; exit 1; }
done

# The engine holds no test of its own: test code stands under checks/ alone.
[[ ! -e SME/test ]] || { echo "FAIL: SME/test exists; the engine's tests stand in checks/sme/"; exit 1; }
# The folder reaches nothing outside itself: a path that climbs above the folder is two levels up from any file in it.
UP=$(grep -rnE "(\.\./){2,}" SME --include='*.mjs' --include='*.sh' || true)
[[ -z "$UP" ]] || { printf '%s\n' "$UP"; echo "FAIL: a file under SME/ reaches a path outside the folder"; exit 1; }
# Nothing of Kogaki imports from the folder.
IN=$(grep -rnE "(from|import)[ (]*['\"][^'\"]*SME/" src checks --include='*.mjs' || true)
[[ -z "$IN" ]] || { printf '%s\n' "$IN"; echo "FAIL: a file under src/ or checks/ imports from SME/ instead of running its commands"; exit 1; }
echo "ok: check-sme ran the ${#TESTS[@]} test(s) of checks/sme/ clean, and the engine's folder stands alone"
