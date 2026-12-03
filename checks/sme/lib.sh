# Shared by the tests of the engine in SME/: the engine's folder, a scratch directory, a stub for the model, and
# assertions. HERE is this folder and ROOT the engine's.
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../../SME" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
fail() { echo "FAIL: $*"; exit 1; }

# stub <answer-file>... : a model command that answers the Nth file on its Nth call.
stub() {
  printf '%s\n' "$@" >"$WORK/answers"
  : >"$WORK/calls"
  cat >"$WORK/stub.sh" <<STUB
cat >/dev/null
echo x >>"$WORK/calls"
n=\$(wc -l <"$WORK/calls")
cat "\$(sed -n "\${n}p" "$WORK/answers")"
STUB
  echo "sh $WORK/stub.sh"
}
calls() { wc -l <"$WORK/calls" | tr -d ' '; }

TEXT='{"texts": ["The clerk files the report. It is due on Friday."]}'
cat >"$WORK/accepted.json" <<'JSON'
{"roles": [
  {"abstraction": {"name": "author", "context": "A person who produces written work."},
   "target": [{"text": "t_1", "words": ["The clerk"], "attributes": []}]},
  {"abstraction": {"name": "document", "context": "A written thing handed on for others to read."},
   "target": [{"text": "t_1", "words": ["the report"], "attributes": ["due on Friday"]}]}],
 "relations": [
  {"between": ["author", "document"], "abstraction": {"name": "submits", "holds": "{author} hands in {document}."},
   "target": [{"text": "t_1", "words": ["files"]}]}],
 "considered": []}
JSON
echo '{"roles": "none"}' >"$WORK/refused.json"
