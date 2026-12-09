// The cases of checks/check-commands-reach.sh (kogaki#2085): every tracked `.mjs` file under `src/` is listed in
// `src/commands.json` or imported, through any chain, by a listed file, and every listed file exists. Over the tree,
// and over scratch copies of `src/` holding one more file nothing imports and missing one listed file. No model call.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

// AN IMPORT a file makes, in each of the forms a file under src/ writes: a static import or re-export, a dynamic
// import, and a bare import. Only a relative path names a file of the tree.
const IMPORT =
  /(?:import|export)\s[^'"`]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;

// THE FAILURES OF THE TREE AT `root`: one line for each listed file that does not exist and each tracked `.mjs` file
// under src/ that no listed file reaches.
function reachFailures(root) {
  const listed = JSON.parse(readFileSync(join(root, "src", "commands.json"), "utf8"));
  const seeds = [...listed.commands, ...listed.started];
  const failures = seeds
    .filter((f) => !existsSync(join(root, f)))
    .map((f) => `${f} is listed in src/commands.json and does not exist`);
  const reached = new Set();
  const stack = seeds.filter((f) => existsSync(join(root, f)));
  while (stack.length) {
    const f = stack.pop();
    if (reached.has(f) || !existsSync(join(root, f))) continue;
    reached.add(f);
    for (const m of readFileSync(join(root, f), "utf8").matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (spec.startsWith("."))
        stack.push(
          normalize(join(dirname(f), spec))
            .split("\\")
            .join("/"),
        );
    }
  }
  const tracked = spawnSync("git", ["ls-files", "src"], { cwd: root, encoding: "utf8" });
  if (tracked.status !== 0) return [...failures, `git ls-files could not list src/: ${tracked.stderr.trim()}`];
  for (const f of tracked.stdout.split("\n").filter((p) => p.endsWith(".mjs")))
    if (!reached.has(f)) failures.push(`${f} is neither listed in src/commands.json nor imported by a listed file`);
  return failures;
}

// A SCRATCH COPY of the tracked files of the tree's src/ in a repository of its own, every file tracked.
function scratch(change) {
  const root = mkdtempSync(join(tmpdir(), "commands-reach-"));
  const listed = spawnSync("git", ["ls-files", "src"], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  for (const file of listed) cpSync(file, join(root, file));
  change(root);
  const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
  git("init", "-q");
  git("add", "-A");
  return root;
}

const onTree = reachFailures(".");
ok(onTree.length === 0, `the tree has a file no listed command reaches:\n${onTree.join("\n")}`);

const stray = scratch((root) => writeFileSync(join(root, "src", "stray.mjs"), "export const x = 1;\n"));
const strayFailures = reachFailures(stray);
ok(
  strayFailures.length === 1 && strayFailures[0].startsWith("src/stray.mjs "),
  `a copy holding src/stray.mjs that nothing imports does not fail naming it: ${strayFailures.join("; ")}`,
);
rmSync(stray, { recursive: true, force: true });

const gone = scratch((root) => rmSync(join(root, "src", "passage-source-text.mjs")));
const goneFailures = reachFailures(gone);
ok(
  goneFailures.some((l) => l.startsWith("src/passage-source-text.mjs is listed")),
  `a copy missing a listed file does not fail naming it: ${goneFailures.join("; ")}`,
);
rmSync(gone, { recursive: true, force: true });

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`commands-reach: ${cases} case(s) pass`);
