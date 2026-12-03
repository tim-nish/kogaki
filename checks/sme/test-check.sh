#!/usr/bin/env bash
# check: each refusal is one line and exit 1; a join stated by no word is accepted and counted.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

cat >"$WORK/answer.json" <<'JSON'
{"roles": [
  {"abstraction": {"name": "author", "context": "A person who produces written work."},
   "target": [{"text": "t_1", "words": ["The clerk"], "attributes": []}]},
  {"abstraction": {"name": "document", "context": "A written thing handed on for others to read."},
   "target": [{"text": "t_1", "words": ["the report"], "attributes": []}]},
  {"abstraction": {"name": "approver", "context": "A person who approves written work."},
   "target": [{"text": "t_1", "words": ["The manager"], "attributes": []}]}],
 "relations": [
  {"between": ["author", "document"], "abstraction": {"name": "submits", "holds": "{author} hands in {document}."},
   "target": [{"text": "t_1", "words": ["files"]}]},
  {"between": ["approver", "document"], "abstraction": {"name": "approves", "holds": "{approver} approves {document}."},
   "target": [{"text": "t_1", "words": ["signs"]}]},
  {"relates": ["submits", "approves"], "abstraction": {"name": "sequence",
   "holds": "{submits} comes before {approves}."},
   "target": [{"text": "t_1", "words": []}]}],
 "considered": [{"relations": ["submits", "approves"], "verdict": "connected", "why": "The second act follows the first."}]}
JSON
echo '{"texts": ["The clerk files the report. The manager signs the report."]}' |
  node "$ROOT/bin/read.mjs" --model "$(stub "$WORK/answer.json")" >"$WORK/record.json" 2>"$WORK/err" || fail "read refused the answer"
grep -qx 'joins stated by no word: 1' "$WORK/err" || fail "read did not count the join stated by no word"
node "$ROOT/bin/check.mjs" <"$WORK/record.json" | grep -qx accepted || fail "check refused a join with empty words"

# refused <expected line> <change> : the changed record is refused with exactly that one line.
refused() {
  node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); (new Function("r", process.argv[2]))(r); console.log(JSON.stringify(r));' \
    "$WORK/record.json" "${2}" >"$WORK/changed.json"
  out="$(node "$ROOT/bin/check.mjs" <"$WORK/changed.json")" && fail "check accepted: ${2}"
  [ "$out" = "${1}" ] || fail "check printed [$out], not [${1}]"
}
refused 'r_1 target.t_1.words: does not occur in the text: "The clark"' 'r.roles[0].target[0].words = ["The clark"]'
refused 'c_1 target.t_1.words: is empty, so the text does not state it' 'r.relations[0].target[0].words = []'
refused 'r_2 target.t_1.attributes: carries r_3'"'"'s words, so it states a Relation: "The manager signs the report"' \
  'r.roles[1].target[0].attributes = ["The manager signs the report"]'
refused 'r_1 abstraction.name: is the text'"'"'s own words: "clerk"' 'r.roles[0].abstraction.name = "clerk"'
refused 'c_1 abstraction.holds: writes r_2'"'"'s words outside braces: "report"' 'r.relations[0].abstraction.holds = "{r_1} hands in {r_2}, the report."'
# A Relation's sentence writes its two and nothing else, whether it is between Roles or between Relations.
refused 'c_1 abstraction.holds: writes in braces other than its two: "r_3"' 'r.relations[0].abstraction.holds = "{r_1} hands in {r_2} to {r_3}."'
refused 'c_3 abstraction.holds: writes in braces other than its two: "r_1"' 'r.relations[2].abstraction.holds = "{c_1} comes before {c_2}, as {r_1} knows."'
refused 'c_3 abstraction.holds: does not write {c_2}' 'r.relations[2].abstraction.holds = "{c_1} comes first."'
refused 'c_3 abstraction: carries a key the form does not declare: "holds_over_relations"' 'r.relations[2].abstraction.holds_over_relations = "{c_1} comes before {c_2}."'
refused 'h_1 id: is not of the form c_<n>' 'r.relations[2].id = "h_1"'

echo 'The clerk hands in a document.' >"$WORK/para.txt"
out="$(node "$ROOT/bin/check.mjs" --text "$WORK/para.txt" <"$WORK/record.json")" && fail "check --text accepted a Target word"
[ "$out" = 'text: carries r_1'"'"'s words: "clerk"' ] || fail "check --text printed [$out]"
echo 'The author hands in a document.' >"$WORK/para.txt"
node "$ROOT/bin/check.mjs" --text "$WORK/para.txt" <"$WORK/record.json" | grep -qx accepted || fail "check --text refused the name"
echo "test-check: pass"
