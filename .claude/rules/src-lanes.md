---
paths: ["src/**"]
---

Two files under `src/` never import each other through any chain, and every file under `src/` is listed in `src/commands.json` or imported by a listed file.
The first rule is `.dependency-cruiser.cjs`, run by `checks/check-dependency-rules.sh` and by the edit hook; a cycle that predates it is a row in `.dependency-cruiser-known-violations.json`, and a new one is broken rather than added there. The second is `checks/check-commands-reach.sh`.
The JavaScript lint is `eslint.config.mjs`, run by `checks/check-eslint.sh` and by the edit hook; a finding that predates it is a row in `eslint-suppressions.json`, and a new one is fixed rather than added there.
The type check is `jsconfig.json`, run by `checks/check-types.py` and by the edit hook; a finding that predates it is a row in `tsc-baseline.json`, and a new one is fixed rather than added there.
The formatter is `.prettierrc.json`, run by `checks/check-format.py` and by the edit hook; a file that differs is fixed with `npx prettier --write <file>` and never hand-formatted.
