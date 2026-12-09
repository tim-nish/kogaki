#!/usr/bin/env python3
"""check-publish-guard -- the guard of kogaki#2078: `.claude/hooks/gate-devto-publish.py` refuses a Session's shell
call of `src/project.mjs publish` in each form the Issue names and a command naming the Dev.to key file, lets the
other acts and a grep through, and `.claude/settings.json` registers it and denies the key file to Read."""

import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOOK = os.path.join(ROOT, ".claude", "hooks", "gate-devto-publish.py")
LINE = "node src/project.mjs publish --plan 2 --profile dev.to"
ZENN_LINE = "node src/project.mjs publish --plan 2 --profile zenn"

REFUSED = {
    "the plain line": LINE,
    "with a leading assignment": "KOGAKI_X=1 " + LINE,
    "after cd <dir> &&": "cd /home/me/kogaki && " + LINE,
    "by an absolute path": "node /home/me/kogaki/src/project.mjs publish --plan 2 --profile dev.to",
    "inside sh -c": "sh -c '" + LINE + "'",
    "inside bash -c": 'bash -c "' + LINE + '"',
    "a command naming the key file": "cat ~/.config/kogaki/devto-api-key",
    "the line with --profile zenn": ZENN_LINE,
}
ALLOWED = {
    "run": "node src/project.mjs run --plan 2 --profile dev.to",
    "verify": "node src/project.mjs verify --plan 2 --profile dev.to",
    "propose": "node src/project.mjs propose --plan 2 --profile dev.to",
    "upload": "node src/project.mjs upload --plan 2 --profile dev.to",
    "a grep for publish": "grep -n publish src/project.mjs",
}

fails = []
cases = 0


def ok(cond, msg):
    global cases
    cases += 1
    if not cond:
        fails.append(msg)


def decision(command):
    payload = json.dumps({"tool_name": "Bash", "tool_input": {"command": command}})
    out = subprocess.run([sys.executable, HOOK], input=payload, capture_output=True, text=True).stdout
    return json.loads(out)["hookSpecificOutput"]["permissionDecision"] if out.strip() else "allow"


for name, command in REFUSED.items():
    ok(decision(command) == "deny", f"the hook refuses {name}: {command}")
ok("node src/project.mjs publish --plan" in subprocess.run(
    [sys.executable, HOOK], input=json.dumps({"tool_name": "Bash", "tool_input": {"command": LINE}}),
    capture_output=True, text=True).stdout, "the refusal gives the line the maintainer types")
zenn_reason = subprocess.run(
    [sys.executable, HOOK], input=json.dumps({"tool_name": "Bash", "tool_input": {"command": ZENN_LINE}}),
    capture_output=True, text=True).stdout
ok("--profile dev.to" in zenn_reason and "--profile zenn" in zenn_reason,
   "the refusal of the zenn line gives both lines the maintainer may type (kogaki#2089)")
for name, command in ALLOWED.items():
    ok(decision(command) == "allow", f"the hook lets {name} through: {command}")

settings = json.load(open(os.path.join(ROOT, ".claude", "settings.json")))
registered = [h["command"] for e in settings["hooks"]["PreToolUse"] if e.get("matcher") == "Bash" for h in e["hooks"]]
ok(any("gate-devto-publish.py" in c for c in registered), "settings.json registers the hook at PreToolUse for Bash")
ok("Read(~/.config/kogaki/devto-api-key)" in settings.get("permissions", {}).get("deny", []),
   "settings.json denies Read of the key file")

for f in fails:
    print(f"FAIL: {f}")
if fails:
    sys.exit(1)
print(f"publish-guard: {cases} case(s) pass")
