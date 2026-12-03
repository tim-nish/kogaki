#!/usr/bin/env bash
# Every `check <file>` block of a tutorial page is what check prints over that file.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# page_holds <page> <dir> : prints a line per mismatch, and exits 1 on any.
page_holds() {
  node "$HERE/page-holds.mjs" "${1}" "${2}" "$ROOT/bin/check.mjs"
}

pages=("$ROOT"/tutorial/*.md)
[ "${#pages[@]}" -eq 3 ] || fail "the tutorial holds ${#pages[@]} pages, not 3"
for page in "${pages[@]}"; do
  page_holds "$page" "${page%.md}" || fail "$page has fallen behind the engine"
done

# The comparison fails once one refusal line on a page is edited.
cp -r "$ROOT/tutorial" "$WORK/tutorial"
sed -i 's/does not occur in the text: "the rug"/does not occur: "the rug"/' "$WORK/tutorial/cat.md"
page_holds "$WORK/tutorial/cat.md" "$WORK/tutorial/cat" >/dev/null && fail "an edited refusal line was not caught"
echo "test-tutorial: pass"
