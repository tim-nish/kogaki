#!/usr/bin/env python3
# `README.md` names, each as `node src/<file>.mjs`, exactly the `commands` of
# `src/commands.json`. The contract, the licensing Issue and the mutation
# evidence are this member's admission record in checks/registry.json.

import json
import os
import re
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMED = re.compile(r"`node (src/[^`\s]+\.mjs)`")


def refusals(root):
    with open(os.path.join(root, "README.md"), encoding="utf-8") as f:
        named = set(NAMED.findall(f.read()))
    with open(os.path.join(root, "src", "commands.json"), encoding="utf-8") as f:
        commands = set(json.load(f)["commands"])
    lines = [f"FAIL {c} is a command in src/commands.json and README.md does not name it"
             for c in sorted(commands - named)]
    lines += [f"FAIL README.md names node {n}, which is not a command in src/commands.json"
              for n in sorted(named - commands)]
    return lines


def scratch_copy(readme_edit):
    folder = tempfile.mkdtemp(prefix="readme-commands-")
    os.makedirs(os.path.join(folder, "src"))
    shutil.copy(os.path.join(ROOT, "src", "commands.json"), os.path.join(folder, "src", "commands.json"))
    with open(os.path.join(ROOT, "README.md"), encoding="utf-8") as f:
        text = readme_edit(f.read())
    with open(os.path.join(folder, "README.md"), "w", encoding="utf-8") as f:
        f.write(text)
    return folder


with open(os.path.join(ROOT, "src", "commands.json"), encoding="utf-8") as f:
    FIRST = json.load(f)["commands"][0]

fails = []
cases = 0


def case(label, readme_edit, expected):
    global cases
    cases += 1
    folder = scratch_copy(readme_edit)
    try:
        got = refusals(folder)
    finally:
        shutil.rmtree(folder)
    if got != expected:
        fails.append(f"{label}: expected {expected}, got {got}")


case("(r0) the tree's README names exactly the commands", lambda t: t, [])
case("(r1) a README without one command's row fails naming that command",
     lambda t: "".join(line for line in t.splitlines(keepends=True) if f"`node {FIRST}`" not in line),
     [f"FAIL {FIRST} is a command in src/commands.json and README.md does not name it"])
case("(r2) a README naming a program that is not a command fails naming that program",
     lambda t: t + "\n| `node src/stray.mjs` | Not a command. |\n",
     ["FAIL README.md names node src/stray.mjs, which is not a command in src/commands.json"])

for line in fails:
    print(f"FAIL case {line}")
tree = refusals(ROOT)
for line in tree:
    print(line)
if fails or tree:
    sys.exit(1)
print(f"readme-commands: {cases} case(s) pass")
