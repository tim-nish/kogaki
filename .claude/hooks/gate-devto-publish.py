#!/usr/bin/env python3
"""PreToolUse deny: a Session does not run `src/project.mjs publish` with any profile, and does not name the Dev.to key file.

Making a Dev.to article public is the maintainer's act, run by a line they type (kogaki#2078). This hook stops a
Session that misreads an instruction; it is not a boundary against one that calls the API by another route. It
reads TOKENS: where a command around `project.mjs` is built at run time, it refuses rather than guess.
"""

import json
import os
import shlex
import sys

KEY_FILE_NAME = "devto-api-key"
SEPARATORS = set(";&|()\n")
UNREADABLE = ("$", "`", "*", "?")
RUNNERS = ("xargs", "eval")

PUBLISH_REASON = (
    "Making an article public is the maintainer's act, on Dev.to (kogaki#2078) and on Zenn (kogaki#2089). The "
    "maintainer types the line themselves:\n\n"
    "    node src/project.mjs publish --plan <number> --profile dev.to\n"
    "    node src/project.mjs publish --plan <number> --profile zenn\n\n"
    "A Session may run `upload`, which leaves the Dev.to article a draft."
)
KEY_REASON = (
    "The Dev.to API key file is read by `src/project.mjs` alone (kogaki#2078); a Session's command does not "
    "name it."
)


def deny(reason):
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
        "permissionDecisionReason": reason,
    }}))
    sys.exit(0)


def tokens(command):
    lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|()")
    lexer.whitespace_split = True
    return list(lexer)


def segments(toks):
    seg = []
    for t in toks:
        if t and set(t) <= SEPARATORS:
            if seg:
                yield seg
            seg = []
        else:
            seg.append(t)
    if seg:
        yield seg


def runs_publish(command, depth=0):
    """True where the command runs project.mjs with the act `publish`, or where it cannot tell."""
    if "project.mjs" not in command:
        return False
    if depth > 4:
        return True
    try:
        toks = tokens(command)
    except ValueError:
        return "publish" in command
    for seg in segments(toks):
        at = next((i for i, t in enumerate(seg) if os.path.basename(t) == "project.mjs"), None)
        if at is None:
            if any(" " in t and runs_publish(t, depth + 1) for t in seg):
                return True
            continue
        after = seg[at + 1:]
        if "publish" in after:
            return True
        if any(u in t for t in after for u in UNREADABLE) or any(t in RUNNERS for t in seg):
            return True
    return False


def main():
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        deny("The PreToolUse payload was not readable, so a Dev.to publish could not be ruled out (kogaki#2078).")
    if payload.get("tool_name") != "Bash":
        return
    command = (payload.get("tool_input") or {}).get("command") or ""
    if KEY_FILE_NAME in command:
        deny(KEY_REASON)
    if runs_publish(command):
        deny(PUBLISH_REASON)


if __name__ == "__main__":
    main()
