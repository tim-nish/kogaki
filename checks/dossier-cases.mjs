// The cases of checks/check-dossier.sh (kogaki#2072): the page `sheet.mjs show --plan` draws for a plan that has a
// ReaderPath, over a scratch plan this file writes of two Sections and three Legs, the first Leg's RS file citing two
// Units, the second's none and the third's one whose text the fixture withholds, the first Leg written twice by a
// stand-in program in the Writer's place. Run from the repository root; no model is called.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
const load = (p) => import(pathToFileURL(join(resolve("."), p)).href);
const { stringifyYaml } = await load("src/yaml.mjs");

const base = mkdtempSync(join(tmpdir(), "dossier-"));
const STANDIN = join(base, "standin.cjs");
const LOG = join(base, "calls.log");
writeFileSync(
  STANDIN,
  `#!/usr/bin/env node
const fs = require("fs");
if (process.argv.includes("--version")) { console.log("stand-in 1"); process.exit(0); }
const p = fs.readFileSync(0, "utf8");
const n = /Write the part for statement (\\d+)/.exec(p)[1];
fs.appendFileSync(process.env.STANDIN_LOG, n + "\\n");
const calls = fs.readFileSync(process.env.STANDIN_LOG, "utf8").trim().split("\\n").length;
console.log(JSON.stringify({ result: "Prose " + n + " of call " + calls + "." }));
`,
);
chmodSync(STANDIN, 0o755);

// THE UNITS: two the first Leg cites, whose texts the fixture supplies, and one the third cites, whose text it withholds.
const LONG = "coding::lesson/a-check-looks-only-where-it-is-told@1a2b";
const SHORT = "coding::decision/files-before-branch@3c4d";
const WITHHELD = "coding::statute/a-budget-every-suite-is-given-at-entry@5e6f";
const UNITS_FILE = join(base, "units.json");
writeFileSync(
  UNITS_FILE,
  JSON.stringify({
    [LONG.split("@")[0]]: { cite: LONG, text: "# **A check looks only where it is told to look\n\nThe rest of it." },
    [SHORT.split("@")[0]]: { cite: SHORT, text: "\n* Files first\nthen the branch." },
  }),
);

// THE RS FILES, in the engine's form.
const role = (id, name, words) => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text: "S1", words: [words], attributes: [] }],
});
const rs = (text, [w1, n1], [w2, n2], verb, restsOn) => ({
  sources: [{ id: "S1", text }],
  roles: [role("r_1", n1, w1), role("r_2", n2, w2)],
  relations: [
    {
      id: "c_1",
      between: ["r_1", "r_2"],
      abstraction: { name: "meets", holds: "The {r_1} meets the {r_2}." },
      target: [{ text: "S1", words: [verb] }],
    },
  ],
  considered: [],
  rests_on: restsOn,
});
const STATEMENTS = {
  alpha: "A walker skips a file a team owns.",
  bravo: "A check looks only where it is told.",
  charlie: "A suite has a budget a walker set.",
};
const RS = {
  alpha: rs(STATEMENTS.alpha, ["walker", "traverser"], ["a file", "document"], "skips", [LONG, SHORT]),
  bravo: rs(STATEMENTS.bravo, ["A check", "inspector"], ["where", "place"], "looks", []),
  charlie: rs(STATEMENTS.charlie, ["suite", "collection"], ["budget", "allowance"], "has", [WITHHELD]),
};
const TITLES = ["First things", "Second things"];

const r = join(base, "root");
const folder = join(r, "plans", "001_fixture");
mkdirSync(join(folder, "rs"), { recursive: true });
mkdirSync(join(r, "corpus", "passages"), { recursive: true });
writeFileSync(
  join(r, "corpus", "passages", "geography_first.md"),
  "slug: geography_first\nsection: a header\nsource: not given\n\nMountains decide more than kings do.\n",
);
for (const [id, record] of Object.entries(RS)) writeFileSync(join(folder, "rs", `${id}.yaml`), stringifyYaml(record));
writeFileSync(
  join(folder, "document-plan.yaml"),
  stringifyYaml({
    order: ["alpha", "bravo", "charlie"],
    connections: [
      { satellite: "bravo", relation: "evidence", nucleus: "alpha" },
      { satellite: "charlie", relation: "background", nucleus: "alpha" },
    ],
  }),
);
writeFileSync(
  join(folder, "reader-path.yaml"),
  stringifyYaml({
    sections: [
      { title: TITLES[0], legs: ["alpha", "bravo"] },
      { title: TITLES[1], legs: ["charlie"] },
    ].map((s) => ({
      title: s.title,
      legs: s.legs.map((id) => ({ id, statement: STATEMENTS[id], passage: "geography_first" })),
    })),
  }),
);

const env = {
  ...process.env,
  KOGAKI_PLANS_DIR: join(r, "plans"),
  KOGAKI_JUDGE_CLI: STANDIN,
  STANDIN_LOG: LOG,
  KOGAKI_RS_UNITS: UNITS_FILE,
};
const node = (args) => spawnSync(process.execPath, args, { encoding: "utf8", env });
const unesc = (x) =>
  x
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const between = (s, from, to) => {
  const a = s.indexOf(from);
  if (a < 0) return "";
  const b = s.indexOf(to, a + from.length);
  return b < 0 ? s.slice(a) : s.slice(a, b);
};

try {
  // The first Leg written twice: every Leg once, then the first again.
  const first = node(["src/reader-path.mjs", "write", "--plan", "1"]);
  ok(first.status === 0, `write --plan 1 writes the three Legs: ${first.stderr}`);
  const again = node(["src/reader-path.mjs", "write", "--leg", "alpha", "--plan", "1"]);
  ok(again.status === 0, `write --leg alpha writes the first Leg again: ${again.stderr}`);
  const alphaDir = join(folder, "draft", "legs", "alpha");
  const writings = existsSync(alphaDir) ? readdirSync(alphaDir).filter((d) => /^\d+$/.test(d)) : [];
  ok(writings.length === 2, `the first Leg has two writings: ${writings.join(", ")}`);

  const show = node(["src/brief-plan-playground/sheet.mjs", "show", "--plan", "1"]);
  const page = show.status === 0 ? readFileSync(new URL(show.stdout.trim()), "utf8") : "";
  ok(show.status === 0 && page.length > 0, `show --plan 1 draws the page: ${show.stderr}`);

  // 1. A node of the ReaderPath graph leads to its Leg's card.
  const graph = unesc(between(page, "<summary>Graph as text</summary><pre>", "</pre>"));
  for (const id of Object.keys(STATEMENTS)) {
    ok(page.includes(`<article class="rs-card" id="leg-${id}">`), `the card of ${id} holds the anchor leg-${id}`);
    ok(
      graph.split("\n").filter((l) => l.includes("click ") && l.includes(`"#leg-${id}"`)).length === 1,
      `the graph's text holds one link naming the anchor of ${id}:\n${graph}`,
    );
  }
  ok(
    graph.split("\n").filter((l) => /^\s*click /.test(l)).length === 3,
    "the graph's text holds one link per Leg and no other",
  );

  // 2. One navigation control.
  ok(page.split('class="page-nav"').length - 1 === 1, "the page holds exactly one navigation control");
  const nav = between(page, '<details class="page-nav">', "</details>");
  const hrefs = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  ok(
    JSON.stringify(hrefs) === JSON.stringify(["top", "readerpath", "shared-roles", "roletree", "legs", "units"]),
    `the control's links are the top and the five parts in order: ${hrefs.join(", ")}`,
  );
  ok(
    hrefs.every((h) => page.includes(`id="${h}"`)),
    "each anchor the control names is on the page",
  );
  const parts = ["ReaderPath", "Shared Roles", "RoleTree", "Legs", "Units"].map((h) => page.indexOf(`<h2>${h}</h2>`));
  ok(
    parts.every((at, i) => at >= 0 && (i === 0 || at > parts[i - 1])),
    "the five parts stand under their headings in their order",
  );

  // 3. No writing count.
  ok(!/Writing\s+\d+\s+of\s+\d+/.test(page), "no line of the page reads Writing, a number, of, a number");
  const alphaCard = between(page, '<article class="rs-card" id="leg-alpha">', "</article>");
  const chosen = String(Math.max(...writings.map(Number)));
  const prose = existsSync(join(alphaDir, chosen, "prose.md"))
    ? readFileSync(join(alphaDir, chosen, "prose.md"), "utf8").trim()
    : "no prose";
  ok(alphaCard.includes(prose), `the Leg written twice shows the chosen writing's prose: ${prose}`);
  ok(
    alphaCard.includes('<p class="line">Written.</p>') || alphaCard.includes("To be written:"),
    "the Leg written twice shows its written or to-be-written line",
  );

  // 4. One copy control on the ReaderPath table, copying the Statements as the Packet lists them.
  const readerPathPart = between(page, '<section class="card" id="readerpath">', "</section>");
  ok(readerPathPart.split('class="copy"').length - 1 === 1, "the ReaderPath part holds exactly one copy control");
  ok(page.split('class="copy"').length - 1 === 1, "the page holds no other copy control");
  const copied = unesc(/class="copy" data-copy="([^"]*)"/.exec(readerPathPart)?.[1] ?? "");
  const packet = readFileSync(join(alphaDir, chosen, "packet.md"), "utf8");
  const listed = [
    `## ${TITLES[0]}`,
    `1. ${STATEMENTS.alpha}`,
    `2. ${STATEMENTS.bravo}`,
    "",
    `## ${TITLES[1]}`,
    `3. ${STATEMENTS.charlie}`,
  ].join("\n");
  ok(copied === listed, `the copy control copies the titles and numbered Statements:\n${copied}`);
  ok(packet.includes(copied), "the copied text stands in the Packet exactly as it lists it");

  // 5. A Leg shows the Units its RS file cites.
  const rowOf = (id) =>
    [...readerPathPart.matchAll(/<tr>(.*?)<\/tr>/g)].map((m) => m[1]).find((row) => row.includes(`<td>${id}</td>`)) ??
    "";
  const labelsIn = (html) => [...html.matchAll(/<a class="unit-label" href="#([^"]+)" title="([^"]+)">([^<]*)<\/a>/g)];
  const want = ["lesson:A check looks only where…", "decision:Files first"];
  for (const [where, html] of [
    ["row", rowOf("alpha")],
    ["card", between(alphaCard, "<h4>Statement</h4>", "<h4>Passage</h4>")],
  ]) {
    const got = labelsIn(html);
    ok(
      JSON.stringify(got.map((m) => m[3])) === JSON.stringify(want),
      `the ${where} of the Leg citing two Units shows their two labels: ${got.map((m) => m[3]).join(" | ")}`,
    );
    ok(
      got.every((m) => page.includes(`<div class="unit" id="${m[1]}">`)),
      `each label in the ${where} links to an anchor on its Unit's entry in the Units part`,
    );
    ok(
      JSON.stringify(got.map((m) => m[2])) === JSON.stringify([LONG, SHORT].map((c) => c.split("@")[0])),
      `each label in the ${where} carries the Unit's whole address for the pointer`,
    );
  }
  const unitsPart = between(page, '<section class="card" id="units">', "</section>");
  ok(
    labelsIn(rowOf("alpha")).every((m) => unitsPart.includes(`id="${m[1]}"`)),
    "the anchors the labels name stand in the Units part",
  );
  const bravoRow = rowOf("bravo");
  ok(bravoRow.endsWith("<td></td>"), `the Leg citing no Unit has an empty units cell: ${bravoRow}`);
  ok(
    labelsIn(between(page, '<article class="rs-card" id="leg-bravo">', "</article>")).length === 0,
    "the card of the Leg citing no Unit holds no label",
  );
  ok(
    labelsIn(rowOf("charlie"))
      .map((m) => m[3])
      .join() === "statute:a-budget-every-suite-is-",
    `a Unit whose text the fixture withholds is labelled from the local name: ${labelsIn(rowOf("charlie")).map((m) => m[3])}`,
  );
  ok(!/unit-\d+"/.test(page) && !/>\s*Unit \d+/.test(page), "the page gives a Unit no number");
} finally {
  rmSync(base, { recursive: true, force: true });
}

if (fails.length) {
  console.error(`dossier: ${fails.length} of ${cases} case(s) FAILED`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`dossier: ${cases} case(s) pass`);
