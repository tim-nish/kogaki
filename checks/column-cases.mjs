// The cases of checks/check-column.sh (kogaki#2141): the two Workflows of `node src/column.mjs`, each over a runs folder
// of its own and a fixture in the gateway's place. Run from the repository root; no model and no network is called.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

const base = mkdtempSync(join(tmpdir(), "column-"));
const PKG = "fixture-book";
const QUERY = `node ~/.claude/gukan-client/bin/consult-query.mjs --package ${PKG}`;
const UNITS = join(base, "units.json");
const lesson = (n) => `${PKG}::lesson/lesson-${n}`;
const TEN = Array.from({ length: 10 }, (_, i) => i + 1);
const MAXIMS = TEN.slice(0, 6).map((n) => `${PKG}::maxim/maxim-${n}`);
const DECISION = `${PKG}::decision/decision-1`;
writeFileSync(
  UNITS,
  JSON.stringify(
    Object.fromEntries(
      [...TEN.map(lesson), ...MAXIMS, DECISION, "other-book::lesson/lesson-1", "other-book::maxim/maxim-1"].map((a) => [
        a,
        { cite: `${a}@abc123`, text: "A fixture text." },
      ]),
    ),
  ),
);

const angle = (n, address = lesson(n)) =>
  `## Angle ${n}\nLesson: ${address}\nLesson says: regularity ${n}.\nSpeaker: speaker ${n}\nFeeling: envy, at thing ${n}`;
const anglesOf = (blocks) => `${blocks.join("\n")}\n\n## Closing list\nTwelve Lessons read whole.\n`;
const ANGLES = anglesOf(TEN.map((n) => angle(n)));
const comment = (n, address = "https://forum.example/t/1") =>
  `## Angle ${n}\nSearches made: 3. Pages read: 2.\n\n### Comment ${n}.1\n> You wore that on purpose.\n` +
  `- Address: ${address}\n- Site: Forum\n- Obtained: page\n`;
const NOTHING = (n) => `## Angle ${n}\nSearches made: 12. Pages read: 1.\n\nNothing found.\nOnly articles came back.\n`;
const commentsOf = (blocks) => `${blocks.join("\n")}\n## Sites that refused\nnone\n\n## Notes\nnone\n`;
const FIRST = commentsOf([comment(1), comment(2), NOTHING(3), comment(4), comment(5)]);
const SECOND = commentsOf([6, 7, 8, 9, 10].map((n) => comment(n)));
const replyOf = ({ sources, statements = "1. You chose the dress.\n2. The dress is yours." }) =>
  `## Sources\n${sources}\n\n## Statements\n${statements}\n\n## How the book builds an argument\nIt states, then shows.\n`;
const theme = (address = lesson(1)) => `- Central theme: ${address}`;
const beside = (...addresses) => `- Maxims and Decisions used:\n${addresses.map((a) => `  - ${a}`).join("\n")}`;

// A RUNS FOLDER of its own for each group of cases, so the groups run at the same time.
function root(name) {
  const r = join(base, name);
  const run = (...args) =>
    new Promise((done) => {
      const child = spawn(process.execPath, ["src/column.mjs", ...args], {
        env: { ...process.env, KOGAKI_COLUMN_RUNS: r, KOGAKI_RS_UNITS: UNITS },
      });
      let [stdout, stderr] = ["", ""];
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("close", (status) => done({ status, stdout, stderr }));
    });
  // A run's folder made by hand, holding the files given.
  const made = (n, files) => {
    const folder = join(r, PKG, String(n));
    mkdirSync(folder, { recursive: true });
    for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
    return folder;
  };
  return { dir: r, run, made };
}
const refusedFor = (out, ...words) => {
  const lines = `${out.stdout}${out.stderr}`.trim().split("\n");
  return (
    out.status === 1 &&
    lines.length === 1 &&
    lines[0].startsWith("refused: ") &&
    words.every((w) => lines[0].includes(w))
  );
};
const said = (out) => JSON.stringify(`${out.status} ${out.stdout}${out.stderr}`.slice(0, 300));

async function theSearchStarts() {
  const f = root("search-starts");
  const first = await f.run("search-comments", "--package", PKG);
  const folder = join(f.dir, PKG, "1");
  ok(
    first.status === 0 && first.stdout.startsWith(`run: ${folder}\n`),
    `the first run is not folder 1: ${said(first)}`,
  );
  ok(existsSync(folder), "the first run made no folder 1");
  ok(first.stdout.includes(`from one Package, ${PKG}.`), "the angles Prompt does not name the Package");
  ok(first.stdout.includes(`\`${QUERY} --kind lesson\``), "the angles Prompt does not hold the query command");
  ok(first.stdout.includes(join(folder, "angles.md")), "the angles Prompt does not name angles.md of the run");
  ok(!first.stdout.includes("{{"), "the angles Prompt holds a mark nothing filled");
  f.made(9, {});
  f.made(10, {});
  const next = await f.run("search-comments", "--package", PKG);
  ok(next.stdout.startsWith(`run: ${join(f.dir, PKG, "11")}\n`), `the run after 10 is not 11: ${said(next)}`);

  const g = root("search-second");
  await g.run("search-comments", "--package", PKG);
  const second = await g.run("search-comments", "--package", PKG);
  ok(second.stdout.startsWith(`run: ${join(g.dir, PKG, "2")}\n`), `the second run is not folder 2: ${said(second)}`);

  const h = root("search-unserved");
  const unserved = await h.run("search-comments", "--package", "no-such-book");
  ok(refusedFor(unserved, "no-such-book"), `a Package not served is not refused: ${said(unserved)}`);
  ok(!existsSync(h.dir), "a refused Package left a folder");
}

async function theSearchGoesOn() {
  const f = root("search-goes-on");
  const at = (n) => join(f.dir, PKG, String(n));
  f.made(1, {});
  f.made(2, { "angles.md": ANGLES });
  f.made(3, { "angles.md": ANGLES, "comments-1-5.md": FIRST });
  f.made(4, { "angles.md": ANGLES, "comments-1-5.md": FIRST, "comments-6-10.md": SECOND });
  f.made(5, { "angles.md": ANGLES, "comments-1-5.md": FIRST.replaceAll("\n", "\r\n") });
  const [empty, one, two, all, crlf] = await Promise.all(
    [1, 2, 3, 4, 5].map((n) => f.run("search-comments", "--run", at(n))),
  );
  ok(
    empty.status === 0 && empty.stdout.startsWith("You identify search angles"),
    `an empty run does not print the angles Prompt: ${said(empty)}`,
  );
  const holds = (out, numbers) =>
    TEN.every((n) => out.stdout.includes(`${angle(n)}\n`) === numbers.includes(n)) &&
    !out.stdout.includes("Twelve Lessons");
  ok(holds(one, [1, 2, 3, 4, 5]), `the first comments Prompt does not hold angles 1 to 5 alone: ${said(one)}`);
  ok(one.stdout.includes(join(at(2), "comments-1-5.md")), "the first comments Prompt does not name comments-1-5.md");
  ok(holds(two, [6, 7, 8, 9, 10]), `the second comments Prompt does not hold angles 6 to 10 alone: ${said(two)}`);
  ok(two.stdout.includes(join(at(3), "comments-6-10.md")), "the second comments Prompt does not name comments-6-10.md");
  ok(
    all.status === 0 &&
      all.stdout ===
        `complete:\n${["angles.md", "comments-1-5.md", "comments-6-10.md"].map((x) => join(at(4), x)).join("\n")}\n`,
    `a run with its three replies is not complete: ${said(all)}`,
  );
  ok(crlf.stdout.includes("comments-6-10.md"), `a reply with CRLF line ends is not read: ${said(crlf)}`);
}

// Each row: what is wrong, the run's files, and the words its refusal names.
const nine = anglesOf(TEN.slice(0, 9).map((n) => angle(n)));
const withAngle = (n, block) => anglesOf(TEN.map((k) => (k === n ? block : angle(k))));
const withFirst = (n, block) => ({
  "angles.md": ANGLES,
  "comments-1-5.md": commentsOf([1, 2, 3, 4, 5].map((k) => (k === n ? block : comment(k))).filter(Boolean)),
});
const SEARCH_FAULTS = [
  ["nine angles", { "angles.md": nine }, ["angles.md", "9 angles"]],
  ["one Lesson twice", { "angles.md": withAngle(7, angle(7, lesson(2))) }, ["angles.md", "Angle 2 and Angle 7"]],
  [
    "a Lesson of another Package",
    { "angles.md": withAngle(4, angle(4, "other-book::lesson/lesson-1")) },
    ["angles.md", "Angle 4", "other-book"],
  ],
  ["a Maxim for a Lesson", { "angles.md": withAngle(3, angle(3, MAXIMS[0])) }, ["angles.md", "Angle 3"]],
  ["no Feeling", { "angles.md": withAngle(5, angle(5).replace(/\nFeeling.*/, "")) }, ["Angle 5", "Feeling:"]],
  ["an empty Speaker", { "angles.md": withAngle(6, angle(6).replace("speaker 6", "")) }, ["Angle 6", "Speaker:"]],
  ["an angle out of order", { "angles.md": withAngle(8, angle(9)) }, ["angles.md", "Angle 8"]],
  ["a missing heading", withFirst(3, null), ["comments-1-5.md", "Angle 3"]],
  ["an Address that is no link", withFirst(2, comment(2, "forum.example/t/1")), ["comments-1-5.md", "Comment 2.1"]],
  [
    "a second comment with no Address",
    withFirst(4, `${comment(4)}\n### Comment 4.2\n> Yes.\n- Site: Forum\n`),
    ["Comment 4.2"],
  ],
  [
    "an angle left empty",
    withFirst(5, "## Angle 5\nSearches made: 2. Pages read: 0.\n"),
    ["Angle 5", "Nothing found."],
  ],
  ["a comment of another angle", withFirst(1, comment(1).replace("Comment 1.1", "Comment 2.1")), ["Comment 2.1"]],
  [
    "a fault in the last file",
    { "angles.md": ANGLES, "comments-1-5.md": FIRST, "comments-6-10.md": FIRST },
    ["comments-6-10.md", "Angle 6"],
  ],
];

async function faults(name, verb, rows) {
  const f = root(name);
  const outs = await Promise.all(rows.map(([, files], i) => f.run(verb, "--run", f.made(i + 1, files))));
  for (const [i, [what, , words]] of rows.entries())
    ok(refusedFor(outs[i], ...words), `${what} is not refused naming ${words.join(", ")}: ${said(outs[i])}`);
}

const TEXT = "You wear {{package}} black to the mall.\n\nIt is a costume.\n";

async function thePlanStarts() {
  const f = root("plan-starts");
  const file = join(base, "comment.txt");
  const empty = join(base, "empty.txt");
  writeFileSync(file, TEXT);
  writeFileSync(empty, " \n");
  const plan = (pkg, path) => f.run("generate-reader-path", "--package", pkg, "--comment", path);
  const refusals = await Promise.all([plan(PKG, join(base, "none.txt")), plan(PKG, empty), plan("no-such-book", file)]);
  ok(refusedFor(refusals[0], "none.txt", "does not exist"), `a missing comment is not refused: ${said(refusals[0])}`);
  ok(refusedFor(refusals[1], "empty.txt", "is empty"), `an empty comment is not refused: ${said(refusals[1])}`);
  ok(refusedFor(refusals[2], "no-such-book"), `a Package not served is not refused for a plan: ${said(refusals[2])}`);
  ok(!existsSync(f.dir), "a refused plan left a folder");

  const made = await plan(PKG, file);
  const folder = join(f.dir, PKG, "1");
  ok(made.status === 0 && made.stdout.startsWith(`run: ${folder}\n`), `the plan's run is not folder 1: ${said(made)}`);
  ok(readFileSync(join(folder, "comment.md"), "utf8") === TEXT, "comment.md is not the comment byte for byte");
  ok(made.stdout.includes(`\n${TEXT.trim()}\n`), "the plan's Prompt does not hold the comment's text");
  ok(made.stdout.includes(join(folder, "reader-path.md")), "the plan's Prompt does not name reader-path.md");
  ok(made.stdout.includes(`\`${QUERY} --kind maxim\``), "the plan's Prompt does not hold the query command");
  const again = await f.run("generate-reader-path", "--run", folder);
  ok(
    again.status === 0 && `run: ${folder}\n\n${again.stdout}` === made.stdout,
    `a run with no reply does not print the same Prompt again: ${said(again)}`,
  );
  const crossed = await f.run("search-comments", "--run", folder);
  ok(refusedFor(crossed, "generate-reader-path"), `a run of the other Workflow is not refused: ${said(crossed)}`);
}

const planned = (reply) => ({ "comment.md": TEXT, "reader-path.md": replyOf(reply) });
const PLAN_FAULTS = [
  ["two central themes", planned({ sources: `${theme()}\n${theme(lesson(2))}` }), ["reader-path.md", "2 lines"]],
  ["no central theme", planned({ sources: beside(MAXIMS[0]) }), ["reader-path.md", "0 lines"]],
  ["a Maxim as the theme", planned({ sources: theme(MAXIMS[0]) }), [MAXIMS[0], "is not a Lesson"]],
  ["a theme not served", planned({ sources: theme(`${PKG}::lesson/none`) }), ["does not serve", `${PKG}::lesson/none`]],
  [
    "a Decision not served",
    planned({ sources: `${theme()}\n${beside(...MAXIMS, `${PKG}::decision/none`)}` }),
    ["does not serve", `${PKG}::decision/none`],
  ],
  ["a second Lesson", planned({ sources: `${theme()}\n${beside(lesson(2))}` }), [lesson(2), "neither a Maxim"]],
  [
    "a Maxim of another Package",
    planned({ sources: `${theme()}\n${beside("other-book::maxim/maxim-1")}` }),
    ["other-book::maxim/maxim-1", PKG],
  ],
  ["no numbered Statement", planned({ sources: theme(), statements: "You chose it." }), ["no numbered line"]],
  ["no Sources", { "comment.md": TEXT, "reader-path.md": "## Statements\n1. You chose.\n" }, ["## Sources"]],
  ["no comment in the run", { "reader-path.md": replyOf({ sources: theme() }) }, ["comment.md"]],
];

async function thePlanEnds() {
  const f = root("plan-ends");
  const rows = [
    ["with Maxims and a Decision", `${theme()}\n${beside(...MAXIMS, DECISION)}`],
    ["with none beside", `${theme()}\n- Maxims and Decisions used: none`],
    ["with marks and hashes", `- Central theme: \`${lesson(1)}@abc123\`\n- Maxims and Decisions used: ${MAXIMS[0]}.`],
  ];
  const outs = await Promise.all(
    rows.map(([, sources], i) => f.run("generate-reader-path", "--run", f.made(i + 1, planned({ sources })))),
  );
  for (const [i, [what]] of rows.entries())
    ok(
      outs[i].status === 0 && outs[i].stdout === `complete:\n${join(f.dir, PKG, String(i + 1), "reader-path.md")}\n`,
      `a reply ${what} is not complete: ${said(outs[i])}`,
    );
}

async function theCommandLine() {
  const f = root("command-line");
  f.made(1, {});
  const [gone, outside, both, lone, none] = await Promise.all([
    f.run("search-comments", "--run", join(f.dir, PKG, "7")),
    f.run("search-comments", "--run", base),
    f.run("search-comments", "--package", PKG, "--run", join(f.dir, PKG, "1")),
    f.run("generate-reader-path", "--package", PKG),
    f.run("find-comments", "--package", PKG),
  ]);
  ok(refusedFor(gone, "is not the folder of a run"), `a run that is not there is not refused: ${said(gone)}`);
  ok(refusedFor(outside, "is not the folder of a run"), `a folder outside the runs is not refused: ${said(outside)}`);
  for (const [what, out] of Object.entries({ both, lone, none }))
    ok(out.status === 2 && out.stderr.startsWith("usage: "), `the line ${what} does not print the usage: ${said(out)}`);
  ok(readdirSync(join(f.dir, PKG)).length === 1, "a line refused for its form made a run");
  const lines = (text) => text.split("\n").flatMap((l) => /node src\/column\.mjs .*$/.exec(l)?.[0] ?? []);
  const skill = lines(readFileSync(".claude/skills/column/SKILL.md", "utf8"));
  ok(
    skill.length === 4 && skill.join("\n") === lines(none.stderr).join("\n"),
    `the Skill's command lines are not the usage's: ${skill.join("; ")}`,
  );
  ok(
    readFileSync("policy/source.yaml", "utf8").includes("\npackages: [coding, woman-as-decoration]\n"),
    "policy/source.yaml does not declare the Packages coding and woman-as-decoration, coding first",
  );
}

try {
  await Promise.all([
    theSearchStarts(),
    theSearchGoesOn(),
    faults("search-faults", "search-comments", SEARCH_FAULTS),
    thePlanStarts(),
    faults("plan-faults", "generate-reader-path", PLAN_FAULTS),
    thePlanEnds(),
    theCommandLine(),
  ]);
} finally {
  rmSync(base, { recursive: true, force: true });
}
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`column: ${cases} case(s) pass`);
