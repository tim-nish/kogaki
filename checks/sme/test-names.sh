#!/usr/bin/env bash
# No file of this folder names the repository that runs the engine or one of its things.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# The words are assembled here so that this file does not carry them itself.
words="ko""gaki|gu""kan|gu""kansho|Les""son|Str""and|Mo""ve|Seg""ment|Dom""ain|Per""sona"
cd "$ROOT"
hits="$(git ls-files -co --exclude-standard -z | xargs -0 grep -I -n -i -w -E "$words" 2>/dev/null)"
[ -z "$hits" ] || fail "a file names a thing of the repository that runs the engine: $hits"
echo "test-names: pass"
