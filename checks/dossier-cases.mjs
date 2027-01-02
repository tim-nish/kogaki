// The cases of checks/check-dossier.sh (kogaki#2072, kogaki#2076, kogaki#2085, kogaki#2103): the page `dossier.mjs show
// --plan` draws, over a scratch plan this file writes of two Stretches and three Legs and one shared Role, the first
// Leg's RS file citing two Units, the second's none and the third's one whose text the fixture withholds, the first Leg
// written twice by a stand-in program in the Writer's place; then (8) a second plan built one command at a time, whose
// page is refused until its initial state is whole. Run from the repository root; no model is called.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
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
import { isDeepStrictEqual } from "node:util";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
const load = (p) => import(pathToFileURL(join(resolve("."), p)).href);
const { parseYaml, stringifyYaml } = await load("src/yaml.mjs");
const { readChosen, stateText } = await load("src/reader-path/writings.mjs");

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
// Two MoveSources hold a Passage of one slug, each with its own text; the plan names the first (kogaki#2126).
const SOURCE = "fixture_source";
// Each Leg names a slug of its own holding the one text, as a plan uses a Passage once (kogaki#2140).
const SLUG_OF = { alpha: "geography_first", bravo: "geography_second", charlie: "geography_third" };
const inRecordedSlugs = (page) => page.replace(/geography_(second|third)/g, "geography_first");
const PASSAGE_IN = {
  [SOURCE]: "Mountains decide more than kings do.",
  other_source: "A text of the other MoveSource.",
};
for (const [source, text] of Object.entries(PASSAGE_IN)) {
  mkdirSync(join(r, "move-sources", source), { recursive: true });
  for (const slug of Object.values(SLUG_OF))
    writeFileSync(
      join(r, "move-sources", source, `${slug}.md`),
      `slug: ${slug}\nsection: a header\nsource: not given\n\n${text}\n`,
    );
}
for (const [id, record] of Object.entries(RS)) writeFileSync(join(folder, "rs", `${id}.yaml`), stringifyYaml(record));
writeFileSync(
  join(folder, "document-plan.yaml"),
  stringifyYaml({
    move_source: SOURCE,
    stretches: [
      { id: "first", title: TITLES[0], legs: ["alpha", "bravo"] },
      { id: "second", title: TITLES[1], legs: ["charlie"] },
    ].map((s) => ({
      id: s.id,
      title: s.title,
      holds: s.legs.map((id) => ({ id, statement: STATEMENTS[id], passage: SLUG_OF[id] })),
    })),
    order: ["alpha", "bravo", "charlie"],
    connections: [
      { satellite: "bravo", relation: "evidence", nucleus: "alpha" },
      { satellite: "second", relation: "background", nucleus: "first" },
    ],
    shared_roles: [
      {
        name: "examiner",
        members: [
          { rs: "alpha", role: "r_1" },
          { rs: "bravo", role: "r_1" },
        ],
      },
    ],
  }),
);
// The Passages recorded as the plan's selection (kogaki#2140), so that `write` has none selected.
writeFileSync(
  join(folder, "passage-selection.yaml"),
  stringifyYaml({
    legs: Object.entries(SLUG_OF).map(([id, passage]) => ({
      id,
      statement: createHash("sha256").update(STATEMENTS[id]).digest("hex"),
      passage,
      chosen_by: "selector",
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
// The text of every graph in the ReaderPath part, one after another (kogaki#2104, kogaki#2109).
const readerPathGraphs = (page) =>
  [
    ...between(page, '<section class="card" id="readerpath">', "</section>").matchAll(
      /<summary>Graph as text<\/summary><pre>([^<]*)<\/pre>/g,
    ),
  ].map((m) => unesc(m[1]));
const between = (s, from, to) => {
  const a = s.indexOf(from);
  if (a < 0) return "";
  const b = s.indexOf(to, a + from.length);
  return b < 0 ? s.slice(a) : s.slice(a, b);
};

try {
  // The first Leg written twice: every Leg once, then the first again. One Leg to a command, because `write` over the
  // whole file writes the two Stretches at the same time and the stand-in numbers its calls in the order they arrive.
  const firsts = ["alpha", "charlie", "bravo"].map((id) =>
    node(["src/reader-path.mjs", "write", "--leg", id, "--plan", "1"]),
  );
  ok(
    firsts.every((w) => w.status === 0),
    `write --leg writes each of the three Legs: ${firsts.map((w) => w.stderr).join("")}`,
  );
  const again = node(["src/reader-path.mjs", "write", "--leg", "alpha", "--plan", "1"]);
  ok(again.status === 0, `write --leg alpha writes the first Leg again: ${again.stderr}`);
  const alphaDir = join(folder, "draft", "legs", "alpha");
  const writings = existsSync(alphaDir) ? readdirSync(alphaDir).filter((d) => /^\d+$/.test(d)) : [];
  ok(writings.length === 2, `the first Leg has two writings: ${writings.join(", ")}`);

  const show = node(["src/dossier.mjs", "show", "--plan", "1"]);
  const page = show.status === 0 ? readFileSync(new URL(show.stdout.trim()), "utf8") : "";
  ok(show.status === 0 && page.length > 0, `show --plan 1 draws the page: ${show.stderr}`);

  // 0. THE PAGE IS THE PAGE KEPT BESIDE THE CASES: checks/fixtures/dossier/page.html is the page `show --plan 1` wrote
  // for this scratch plan once its plan held a shared Role (kogaki#2103).
  ok(
    inRecordedSlugs(page) === readFileSync("checks/fixtures/dossier/page.html", "utf8"),
    "the page show --plan 1 writes is not, byte for byte, checks/fixtures/dossier/page.html",
  );
  // The Passage drawn is the one of the plan's MoveSource (kogaki#2126).
  ok(
    page.includes(PASSAGE_IN[SOURCE]) && !page.includes(PASSAGE_IN.other_source),
    "the page does not hold the Passage's text of the plan's MoveSource alone",
  );
  // The page is named the Dossier (kogaki#2117).
  ok(page.includes("<title>Dossier 001_fixture</title>"), "the page's title is not Dossier 001_fixture");
  ok(
    page.split("<h1").length - 1 === 1 && page.includes('<h1 id="top">Dossier — 001_fixture</h1>'),
    "the page does not hold one top heading Dossier — 001_fixture",
  );
  ok(
    !page.includes("BriefPlanPlayground") && !readFileSync("src/dossier.mjs", "utf8").includes("BriefPlanPlayground"),
    "the page or src/dossier.mjs holds the text BriefPlanPlayground",
  );
  const pagePath = new URL(show.stdout.trim());
  for (const args of [
    ["show", "--brief", join(r, "theses", "x", "brief.yaml")],
    ["brief", "--brief", join(r, "theses", "x", "brief.yaml"), "--out", join(base, "out")],
  ]) {
    const refused = node(["src/dossier.mjs", ...args]);
    ok(
      refused.status === 2 && refused.stderr.includes("show --plan") && !existsSync(join(base, "out")),
      `dossier.mjs ${args[0]} --brief is not refused with a message giving show --plan: ${refused.status} ${refused.stderr}`,
    );
  }
  rmSync(pagePath);
  const redraw = node(["src/document-plan.mjs", "roles", "--plan", "1"]);
  ok(
    redraw.status === 0 && readFileSync(pagePath, "utf8") === page,
    `a plan command over the scratch plan does not draw its dossier.html again: ${redraw.status} ${redraw.stdout}${redraw.stderr}`,
  );

  // 1. A node of the ReaderPath graph leads to its Leg's card, every Leg's node and nothing else (kogaki#2109).
  const graph = readerPathGraphs(page).join("\n");
  for (const id of Object.keys(STATEMENTS)) {
    ok(page.includes(`<article class="rs-card" id="leg-${id}">`), `the card of ${id} holds the anchor leg-${id}`);
    ok(
      graph.split("\n").filter((l) => l.includes("click ") && l.includes(`"#leg-${id}"`)).length === 1,
      `the graph's text does not hold one link naming the anchor of ${id}:\n${graph}`,
    );
  }
  ok(
    graph.split("\n").filter((l) => /^\s*click /.test(l)).length === 3,
    "the graph's text holds a link for alpha, bravo and charlie, and no other",
  );

  // 2. One navigation control.
  ok(page.split('class="page-nav"').length - 1 === 1, "the page holds exactly one navigation control");
  const nav = between(page, '<details class="page-nav" open>', "</details>");
  const hrefs = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  ok(
    JSON.stringify(hrefs) === JSON.stringify(["top", "readerpath", "roletree", "roles", "legs", "draft", "units"]),
    `the control's links are the top and the six parts in order: ${hrefs.join(", ")}`,
  );
  ok(
    hrefs.every((h) => page.includes(`id="${h}"`)),
    "each anchor the control names is on the page",
  );
  const parts = ["ReaderPath", "RoleTree", "Roles", "Legs", "Draft", "Units"].map((h) => page.indexOf(`<h2>${h}</h2>`));
  ok(
    parts.every((at, i) => at >= 0 && (i === 0 || at > parts[i - 1])),
    "the six parts stand under their headings in their order",
  );
  // 2a. THE NAVIGATION CONTROL IS OPEN WHEN THE PAGE OPENS (kogaki#2113), and no statement of the page's script folds
  // it when a link is chosen.
  const script = page.slice(page.lastIndexOf("<script>"));
  ok(
    page.includes('<details class="page-nav" open>') &&
      !/\.open\s*=\s*false/.test(script) &&
      !script.includes("page-nav"),
    "the navigation control is not open in the page as written, or the page's script folds it when a link is chosen",
  );

  // 2b. THE COLUMN OF A LEG'S NUMBER (kogaki#2110): headed `leg` in the ReaderPath part's table and in the Legs table
  // beside the RoleTree graph, and no column on the page is headed `position`.
  const heads = (html) => [...html.matchAll(/<thead><tr>(.*?)<\/tr><\/thead>/g)].map((m) => m[1]);
  const rpPart = between(page, '<section class="card" id="readerpath">', "</section>");
  const roleTreeSection = between(page, '<section class="card" id="roletree">', "</section>");
  ok(
    heads(rpPart).length === 1 &&
      heads(rpPart)[0].startsWith("<th>leg</th>") &&
      heads(roleTreeSection).length === 1 &&
      heads(roleTreeSection)[0].startsWith("<th>leg</th>") &&
      !page.includes("<th>position</th>"),
    `(10) the two tables do not head the column of a Leg's number leg, or a column is headed position: ${heads(rpPart)} ${heads(roleTreeSection)}`,
  );
  // 2c. NO ROLE ID OUTSIDE AN RS (kogaki#2110): with each card's RS graph and its tables Roles and Relations taken
  // out, the page prints no text `r_` followed by a number; the editor's data and a marked word's attribute, which
  // carry Role ids the page does not print (kogaki#2114), are taken out with the tags.
  const outside = page
    .replace(/<article class="rs-card"[\s\S]*?<\/article>/g, (card) =>
      card
        .replace(/<div class="diagram">[\s\S]*?<\/details><\/div>/g, "")
        .replace(/<h4>(Roles|Relations)<\/h4><table>[\s\S]*?<\/table>/g, ""),
    )
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]*>/g, "")
    .match(/r_\d+/g);
  ok(outside === null, `(10) the page holds a Role id outside a card's RS graph and its tables: ${outside}`);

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
  ok(
    /<div class="copy-line"><button type="button" class="copy" [^>]*>[^<]*<\/button><\/div><table>/.test(
      readerPathPart,
    ),
    "the copy control stands in a block of its own directly before the ReaderPath table",
  );
  const style = between(page, "<style>", "</style>");
  ok(
    [...style.matchAll(/\.copy\{([^}]*)\}/g)].length > 0 &&
      [...style.matchAll(/\.copy\{([^}]*)\}/g)].every((m) => !m[1].includes("float")),
    "the stylesheet's rule for the copy control holds no float",
  );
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
    [...readerPathPart.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)]
      .map((m) => m[1])
      .find((row) => row.includes(`<td>${id}</td>`)) ?? "";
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

  // 6. Links readable on the dark page (kogaki#2076).
  ok(/(^|\})a\{color:#8ab4f8\}/.test(style), "the stylesheet gives a link the colour #8ab4f8");
  ok(/(^|\})a:visited\{color:#c4a7f5\}/.test(style), "the stylesheet gives a visited link the colour #c4a7f5");
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const navBg = /\.page-nav\{[^}]*background:(#[0-9a-f]{6})/.exec(style)?.[1] ?? "none";
  for (const colour of ["#8ab4f8", "#c4a7f5"])
    for (const bg of ["#1a1a18", navBg])
      ok(
        bg !== "none" && contrast(colour, bg) > 7,
        `${colour} stands above 7 to 1 against ${bg}: ${bg === "none" ? "no background" : contrast(colour, bg).toFixed(2)}`,
      );
  ok(/\.mermaid a[^{]*\{color:inherit\}/.test(style), "a link inside the graph inherits its colour");

  // 7. The Draft part: each top-level Stretch's title once, the chosen prose of its Legs in order, each led by its Leg's number.
  ok(
    page.split('<section class="card" id="draft">').length - 1 === 1,
    "the page holds exactly one part headed Draft, anchored",
  );
  ok(page.split("<h2>Draft</h2>").length - 1 === 1, "exactly one part is headed Draft");
  const draftOf = (html) => between(html, '<section class="card" id="draft">', "</section>");
  const draftPart = draftOf(page);
  const proseAt = (id) => {
    const k = readChosen(folder)[id];
    return readFileSync(join(folder, "draft", "legs", id, String(k), "prose.md"), "utf8");
  };
  const esc = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const legMark = (n, id) => `<a class="leg-mark" href="#leg-${id}">${n}</a>`;
  const expected = (legs) =>
    [
      `<h3 class="section-title">${TITLES[0]}</h3>`,
      ...legs
        .filter(([, id]) => id !== "charlie")
        .map(([n, id]) => legMark(n, id) + `<div class="unit-text">${esc(proseAt(id))}</div>`),
      `<h3 class="section-title">${TITLES[1]}</h3>`,
      ...legs
        .filter(([, id]) => id === "charlie")
        .map(([n, id]) => legMark(n, id) + `<div class="unit-text">${esc(proseAt(id))}</div>`),
    ].join("");
  const all = [
    [1, "alpha"],
    [2, "bravo"],
    [3, "charlie"],
  ];
  ok(
    draftPart === `<section class="card" id="draft"><h2>Draft</h2>${expected(all)}`,
    `the Draft part holds each title once and under it the chosen prose of its Legs, each led by its Leg's number:\n${draftPart}`,
  );
  for (const t of TITLES) ok(draftPart.split(esc(t)).length - 1 === 1, `the Draft part holds the title ${t} once`);
  const other = writings.find((k) => k !== chosen);
  const otherProse = other ? readFileSync(join(alphaDir, other, "prose.md"), "utf8").trim() : "no other writing";
  ok(
    draftPart.includes(esc(prose)) && !draftPart.includes(esc(otherProse)),
    "for the Leg written twice the Draft part holds the chosen writing's prose and not the other's",
  );
  const marks = [...draftPart.matchAll(/<a class="leg-mark" href="#([^"]+)">(\d+)<\/a><div class="unit-text">/g)];
  ok(
    JSON.stringify(marks.map((m) => [m[2], m[1]])) === JSON.stringify(all.map(([n, id]) => [String(n), `leg-${id}`])) &&
      marks.every((m) => page.includes(`<article class="rs-card" id="${m[1]}">`)),
    "before each Leg's prose stands one link whose text is its number and whose target is its card's anchor",
  );

  // A Leg with no chosen writing adds nothing to the Draft part, which still holds the others.
  const state = join(folder, "draft", "state.yaml");
  const rest = readChosen(folder);
  delete rest.bravo;
  writeFileSync(state, stateText(rest));
  const show2 = node(["src/dossier.mjs", "show", "--plan", "1"]);
  const page2 = show2.status === 0 ? readFileSync(new URL(show2.stdout.trim()), "utf8") : "";
  const draft2 = draftOf(page2);
  ok(
    show2.status === 0 &&
      draft2 ===
        `<section class="card" id="draft"><h2>Draft</h2>${expected([
          [1, "alpha"],
          [3, "charlie"],
        ])}`,
    `with no chosen writing for the second Leg, the Draft part holds nothing for it and still holds the others:\n${draft2}`,
  );

  // 7. THE JAPANESE PART (kogaki#2089): with `draft/draft.ja.md` beside `draft/draft.md`, the part "Japanese" stands
  // after "Draft", the n-th English paragraph beside the n-th Japanese one; where their numbers differ, both numbers.
  const enText = readFileSync(join(folder, "draft", "draft.md"), "utf8");
  const enParas = enText.split(/\n\n+/).filter((p) => p.trim() !== "" && !p.startsWith("## "));
  const jaParas = enParas.map((p, i) => `日本語の段落 ${i + 1}。`);
  let at = 0;
  const jaText = enText
    .split(/\n\n+/)
    .map((p) => (p.trim() === "" || p.startsWith("## ") ? p : jaParas[at++]))
    .join("\n\n");
  writeFileSync(join(folder, "draft", "draft.ja.md"), jaText);
  const show3 = node(["src/dossier.mjs", "show", "--plan", "1"]);
  const page3 = show3.status === 0 ? readFileSync(new URL(show3.stdout.trim()), "utf8") : "";
  const ja3 = between(page3, '<section class="card" id="japanese">', "</section>");
  const navOf = (html) => [...between(html, "<nav>", "</nav>").matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  ok(
    show3.status === 0 &&
      ja3.startsWith('<section class="card" id="japanese"><h2>Japanese</h2>') &&
      page3.indexOf('id="draft"') < page3.indexOf('id="japanese"') &&
      page3.indexOf('id="japanese"') < page3.indexOf('id="units"') &&
      JSON.stringify(navOf(page3)) ===
        JSON.stringify(["top", "readerpath", "roletree", "roles", "legs", "draft", "japanese", "units"]),
    `with a Japanese Draft the page holds the part Japanese after Draft, and its list of parts names it: ${show3.stderr}`,
  );
  ok(
    enParas.length > 1 &&
      ja3.includes(
        `<div class="cols"><div class="unit-text">${esc(enParas[0])}</div><div class="unit-text">${esc(jaParas[0])}</div></div>`,
      ),
    `the part Japanese holds the first English paragraph and the first Japanese paragraph in one row:\n${ja3.slice(0, 600)}`,
  );
  writeFileSync(join(folder, "draft", "draft.ja.md"), jaText.replace(`\n\n${jaParas[0]}`, ""));
  const show4 = node(["src/dossier.mjs", "show", "--plan", "1"]);
  const ja4 = between(
    show4.status === 0 ? readFileSync(new URL(show4.stdout.trim()), "utf8") : "",
    '<section class="card" id="japanese">',
    "</section>",
  );
  ok(
    /has (\d+) paragraph\(s\) and the Japanese Draft has (\d+)\./.test(ja4) &&
      (([, x, y]) => Number(x) === Number(y) + 1)(
        ja4.match(/has (\d+) paragraph\(s\) and the Japanese Draft has (\d+)\./),
      ),
    `with one Japanese paragraph removed, the part holds both numbers:\n${ja4.slice(0, 600)}`,
  );
  rmSync(join(folder, "draft", "draft.ja.md"));
  const show5 = node(["src/dossier.mjs", "show", "--plan", "1"]);
  ok(
    show5.status === 0 && readFileSync(new URL(show5.stdout.trim()), "utf8") === page2,
    "with the Japanese Draft removed the page is byte for byte the page drawn before it was written",
  );

  // 8. ONE FORM, DRAWN ONLY FOR A WHOLE INITIAL STATE (kogaki#2103). A page already drawn is left as it is when the
  // plan's file is taken away, and `show` names the file in a `dossier: not drawn:` line.
  const NOT_DRAWN = "dossier: not drawn:";
  const gapsOf = (r) => r.stderr.split("\n").filter((l) => l.startsWith(NOT_DRAWN));
  const firstPage = readFileSync(pagePath, "utf8");
  const rpFile = join(folder, "document-plan.yaml");
  const rpText = readFileSync(rpFile, "utf8");
  rmSync(rpFile);
  const noPath = node(["src/dossier.mjs", "show", "--plan", "1"]);
  ok(
    noPath.status === 1 &&
      gapsOf(noPath).length === 1 &&
      gapsOf(noPath)[0].includes("document-plan.yaml does not exist") &&
      readFileSync(pagePath, "utf8") === firstPage,
    `(8) show over a plan with no plan file does not exit 1 naming it and leave the page as it was: ${noPath.status} ${noPath.stderr}`,
  );
  writeFileSync(rpFile, rpText);
  ok(
    !readFileSync("src/dossier.mjs", "utf8").includes("renderPlanPage"),
    "(8) src/dossier.mjs still holds renderPlanPage",
  );

  // THE FOLDER IN THE OLD FORM (kogaki#2134): `show` is refused in one line naming both files, the page left as it was.
  const oldFile = join(folder, "reader-path.yaml");
  writeFileSync(oldFile, rpText);
  const oldForm = node(["src/dossier.mjs", "show", "--plan", "1"]);
  rmSync(oldFile);
  ok(
    oldForm.status !== 0 &&
      oldForm.stderr.trim().split("\n").length === 1 &&
      oldForm.stderr.includes(`${oldFile} now stand in document-plan.yaml`) &&
      readFileSync(pagePath, "utf8") === firstPage,
    `(8) show over a folder holding reader-path.yaml is not refused naming both files: ${oldForm.status} ${oldForm.stderr}`,
  );

  // A second plan: no Leg naming a Passage, and a Leg `delta` with no RS file, in a plan with no shared Role: both lines.
  const second = join(r, "plans", "002_initial");
  const secondPage = join(second, "dossier.html");
  const secondFile = join(second, "document-plan.yaml");
  mkdirSync(join(second, "rs"), { recursive: true });
  for (const id of ["alpha", "bravo"]) writeFileSync(join(second, "rs", `${id}.yaml`), stringifyYaml(RS[id]));
  const legsOf = (ids) => ({
    move_source: SOURCE,
    stretches: [
      { id: "only", title: "Only", holds: ids.map((id) => ({ id, statement: STATEMENTS[id] ?? "A delta follows." })) },
    ],
  });
  // The ReaderPath `path` written into the second plan's file, with `over` in place of keys of its RS part.
  const putSecond = (path, over = {}) => {
    const held = existsSync(secondFile) ? parseYaml(readFileSync(secondFile, "utf8"), "plan") : {};
    writeFileSync(secondFile, stringifyYaml({ ...held, ...path, ...over }));
  };
  const join2 = (satellite, relation) => ({ satellite, relation, nucleus: "alpha" });
  putSecond(legsOf(["alpha", "bravo", "delta"]), {
    order: ["alpha", "bravo"],
    connections: [join2("bravo", "evidence"), join2("delta", "elaboration")],
  });
  const both = node(["src/dossier.mjs", "show", "--plan", "2"]);
  ok(
    both.status === 1 &&
      gapsOf(both).length === 2 &&
      gapsOf(both).some((l) => l.includes("delta") && l.includes("RS file")) &&
      gapsOf(both).some((l) => l.includes("shared Role")) &&
      !existsSync(secondPage),
    `(8) show over a plan lacking a Leg's RS file and a shared Role does not print one line for each and write no page: ${both.status} ${both.stderr}`,
  );
  const shared = node([
    "src/document-plan.mjs",
    "share",
    "--plan",
    "2",
    "--name",
    "examiner",
    "--member",
    "alpha:r_1",
    "--member",
    "bravo:r_1",
  ]);
  const lacking = node(["src/dossier.mjs", "show", "--plan", "2"]);
  ok(
    shared.status === 0 &&
      shared.stdout.split("\n").some((l) => l.startsWith(NOT_DRAWN) && l.includes("delta")) &&
      lacking.status === 1 &&
      gapsOf(lacking).length === 1 &&
      gapsOf(lacking)[0].includes("delta") &&
      !existsSync(secondPage),
    `(8) with the shared Role added, the Leg with no RS file is not still named alone with no page written: ${shared.stdout} ${lacking.status} ${lacking.stderr}`,
  );
  putSecond(legsOf(["alpha", "bravo"]), { connections: [join2("bravo", "evidence")] });
  const drawn = node(["src/dossier.mjs", "show", "--plan", "2"]);
  ok(
    drawn.status === 0 && drawn.stderr === "" && existsSync(secondPage),
    `(8) show over a whole initial state whose Legs name no Passage does not exit 0 and write the page: ${drawn.status} ${drawn.stderr}`,
  );

  // The initial state whole, no Leg naming a Passage: the page holds every part, a link on every node of the graph,
  // the copy control and the navigation control, and each Leg's card says no Passage is chosen.
  const whole = existsSync(secondPage) ? readFileSync(secondPage, "utf8") : "";
  const h2 = [...whole.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
  ok(
    JSON.stringify(h2) === JSON.stringify(["ReaderPath", "RoleTree", "Roles", "Legs", "Draft", "Units"]),
    `(8) the page of a whole initial state does not hold the six parts in order: ${h2.join(", ")}`,
  );
  const wholeGraph = readerPathGraphs(whole).join("\n");
  ok(
    ["alpha", "bravo"].every(
      (id) => wholeGraph.split("\n").filter((l) => /^\s*click /.test(l) && l.includes(`"#leg-${id}"`)).length === 1,
    ) && wholeGraph.split("\n").filter((l) => /^\s*click /.test(l) && l.includes('"#leg-')).length === 2,
    `(8) not every node of the graph links to its Leg's card:\n${wholeGraph}`,
  );
  ok(
    whole.split('class="copy"').length - 1 === 1 && whole.split('class="page-nav"').length - 1 === 1,
    "(8) the page of a whole initial state does not hold one copy control and one navigation control",
  );
  ok(
    ["alpha", "bravo"].every((id) =>
      between(whole, `<article class="rs-card" id="leg-${id}">`, "</article>").includes("No Passage is chosen yet."),
    ),
    "(8) a Leg's card naming no Passage does not say that none is chosen",
  );

  // 8a. A FIXED LEG'S CARD (kogaki#2128): its line in place of the Passage, Packet and Prose parts, its RS still drawn,
  // and its Statement in the Draft part; the card of the Leg after it keeps the three parts.
  const fixedPath = legsOf(["alpha", "bravo"]);
  fixedPath.stretches[0].holds[0].fixed = true;
  putSecond(fixedPath);
  const fixedShow = node(["src/dossier.mjs", "show", "--plan", "2"]);
  const p8 = fixedShow.status === 0 ? readFileSync(secondPage, "utf8") : "";
  const cardOf = (id) => between(p8, `<article class="rs-card" id="leg-${id}">`, "</article>");
  const partsOf = (id) => ["Passage", "Packet", "Prose"].filter((h) => cardOf(id).includes(`<h4>${h}</h4>`));
  ok(
    cardOf("alpha").split("Fixed text: the Draft holds this Statement as it stands.").length - 1 === 1 &&
      partsOf("alpha").length === 0 &&
      cardOf("alpha").includes("<h4>Roles</h4>") &&
      partsOf("bravo").length === 3 &&
      !cardOf("bravo").includes("Fixed text:"),
    `(8a) the fixed Leg's card does not hold its line in place of the three parts: ${fixedShow.stderr} ${partsOf("alpha")}`,
  );
  ok(
    between(p8, "<h2>Draft</h2>", "</section>").includes(`<div class="unit-text">${STATEMENTS.alpha}</div>`),
    "(8a) the Draft part does not hold the fixed Leg's Statement",
  );

  // 8b. A STRETCH WITH NO TITLE (kogaki#2130), at the top level and inside it: its id stands where a title would, over
  // its cards, over its prose and on its box in the graph.
  const bare = legsOf(["alpha"]);
  delete bare.stretches[0].title;
  bare.stretches[0].holds.push({ id: "held", holds: legsOf(["bravo"]).stretches[0].holds });
  putSecond(bare, { connections: [join2("held", "evidence")] });
  const bareShow = node(["src/dossier.mjs", "show", "--plan", "2"]);
  const pb = bareShow.status === 0 ? readFileSync(secondPage, "utf8") : "";
  const sectionOf = (id) => between(pb, `<section class="card" id="${id}">`, "</section>");
  ok(
    sectionOf("legs").includes('<h3 class="section-title">only</h3>') &&
      sectionOf("legs").includes('<h4 class="stretch-title">held</h4>'),
    `(8b) the Legs part does not head the cards of an untitled Stretch by its id: ${bareShow.stderr}`,
  );
  ok(
    sectionOf("draft").includes('<h3 class="section-title">only</h3>'),
    "(8b) the Draft part does not head the prose of an untitled Stretch by its id",
  );
  const boxes8 = [
    ...readerPathGraphs(pb)
      .join("\n")
      .matchAll(/subgraph \w+ \["([^"]*)"\]/g),
  ].map((m) => m[1]);
  ok(
    isDeepStrictEqual(boxes8, ["1 · only", "1a · held"]),
    `(8b) the graph does not name an untitled Stretch by its label and its id: ${JSON.stringify(boxes8)}`,
  );

  // 8c. THE RS PART IS WHOLE OR ABSENT (kogaki#2134): with `order` alone taken away `show` names it and leaves the page;
  // with the whole RS part taken away the page holds the ReaderPath, the Legs and the Draft.
  const noOrder = parseYaml(readFileSync(secondFile, "utf8"), "plan");
  delete noOrder.order;
  writeFileSync(secondFile, stringifyYaml(noOrder));
  const halfShow = node(["src/dossier.mjs", "show", "--plan", "2"]);
  ok(
    halfShow.status === 1 &&
      gapsOf(halfShow).length === 1 &&
      gapsOf(halfShow)[0].includes("no `order`") &&
      readFileSync(secondPage, "utf8") === pb,
    `(8c) show over a plan with connections and no order does not exit 1 naming order: ${halfShow.status} ${halfShow.stderr}`,
  );
  writeFileSync(secondFile, stringifyYaml(bare));
  const noRsShow = node(["src/dossier.mjs", "show", "--plan", "2"]);
  const pn = noRsShow.status === 0 ? readFileSync(secondPage, "utf8") : "";
  ok(
    isDeepStrictEqual(
      [...pn.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]),
      ["ReaderPath", "Legs", "Draft"],
    ),
    `(8c) the page of a plan with no RS part does not hold three parts: ${noRsShow.status} ${noRsShow.stderr}`,
  );

  // 9. THE ONE GRAPH OF NESTED STRETCHES (kogaki#2109): a plan of two top-level Stretches, the first holding two Legs
  // and two Stretches of two Legs each. One graph, each Stretch a box inside the box of the Stretch holding it, every
  // connection one labelled arrow, the boxes shaded by depth in one hue, and the Nucleus `echo` and the Stretches
  // holding it bordered; its row carries the class `nucleus`.
  const third = join(r, "plans", "003_stretches");
  mkdirSync(join(third, "rs"), { recursive: true });
  const ids9 = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf"];
  for (const id of ids9) writeFileSync(join(third, "rs", `${id}.yaml`), stringifyYaml(RS[id] ?? RS.bravo));
  const leg9 = (id) => ({ id, statement: STATEMENTS[id] ?? `The ${id} follows.` });
  const joins = [
    "alpha:background:bravo",
    "first_a:evidence:bravo",
    "bravo:background:first_b",
    "delta:elaboration:charlie",
    "foxtrot:elaboration:echo",
    "second:summary:first",
  ];
  writeFileSync(
    join(third, "document-plan.yaml"),
    stringifyYaml({
      move_source: SOURCE,
      stretches: [
        {
          id: "first",
          title: "First",
          holds: [
            leg9("alpha"),
            leg9("bravo"),
            { id: "first_a", title: "First a", holds: [leg9("charlie"), leg9("delta")] },
            { id: "first_b", title: "First b", holds: [leg9("echo"), leg9("foxtrot")] },
          ],
        },
        { id: "second", title: "Second", holds: [leg9("golf")] },
      ],
      order: ids9,
      connections: joins
        .map((j) => j.split(":"))
        .map(([satellite, relation, nucleus]) => ({ satellite, relation, nucleus })),
      shared_roles: [
        {
          name: "examiner",
          members: [
            { rs: "alpha", role: "r_1" },
            { rs: "bravo", role: "r_1" },
          ],
        },
      ],
    }),
  );
  const nested = node(["src/dossier.mjs", "show", "--plan", "3"]);
  const p9 = nested.status === 0 ? readFileSync(join(third, "dossier.html"), "utf8") : "";
  ok(nested.status === 0, `(9) show over the nested plan does not draw its page: ${nested.status} ${nested.stderr}`);
  const graphs9 = readerPathGraphs(p9);
  ok(graphs9.length === 1, `(9) the ReaderPath part does not hold exactly one graph: ${graphs9.length}`);
  const g9 = graphs9[0] ?? "";
  // The graph read line by line: each box by its title, with the box it stands in; each Leg's node by its label, with
  // the box it stands in; each arrow as [from, label, to]; each box's style line.
  const boxes = new Map();
  const legNodes = new Map();
  const ids = new Map();
  const open = [];
  for (const l of g9.split("\n")) {
    let m;
    if ((m = /^\s*subgraph (\w+) \["([^"]*)"\]$/.exec(l))) {
      boxes.set(m[2], { id: m[1], in: open.at(-1) ?? null });
      ids.set(m[1], m[2]);
      open.push(m[2]);
    } else if (/^\s*end$/.test(l)) open.pop();
    else if ((m = /^\s*(\w+)\["([^"]*)"\]$/.exec(l))) {
      legNodes.set(m[2], { id: m[1], in: open.at(-1) ?? null });
      ids.set(m[1], m[2]);
    }
  }
  const arrows9 = [...g9.matchAll(/^\s*(\w+) -- "([^"]*)" --> (\w+)$/gm)].map((m) =>
    [ids.get(m[1]), m[2], ids.get(m[3])].join(" "),
  );
  const styleOf = (title) => new RegExp(`^\\s*style ${boxes.get(title)?.id} (.*)$`, "m").exec(g9)?.[1] ?? "";
  const fillOf = (title) => /fill:(#[0-9a-f]{6})/.exec(styleOf(title))?.[1] ?? "";
  ok(
    isDeepStrictEqual(
      [...boxes].map(([t, b]) => `${t} in ${b.in}`),
      ["1 · First in null", "1a · First a in 1 · First", "1b · First b in 1 · First", "2 · Second in null"],
    ),
    `(9) the graph does not open a box for each of the four Stretches, the two held ones inside the first:\n${g9}`,
  );
  ok(
    isDeepStrictEqual(
      [...legNodes].map(([t, n]) => `${t} in ${n.in}`),
      [
        "1 · alpha in 1 · First",
        "2 · bravo in 1 · First",
        "3 · charlie in 1a · First a",
        "4 · delta in 1a · First a",
        "5 · echo in 1b · First b",
        "6 · foxtrot in 1b · First b",
        "7 · golf in 2 · Second",
      ],
    ),
    `(9) a Leg's node does not stand inside the box of the Stretch that holds it:\n${g9}`,
  );
  ok(
    isDeepStrictEqual(arrows9, [
      "1 · alpha background 2 · bravo",
      "1a · First a evidence 2 · bravo",
      "2 · bravo background 1b · First b",
      "4 · delta elaboration 3 · charlie",
      "6 · foxtrot elaboration 5 · echo",
      "2 · Second summary 1 · First",
    ]),
    `(9) the connections are not each one arrow, labelled with its rst-relation, between its two members:\n${g9}`,
  );
  // A colour's hue in degrees, as HSL reads it.
  const hue = (hex) => {
    const [r1, g1, b1] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r1, g1, b1);
    const d = max - Math.min(r1, g1, b1);
    if (!d) return NaN;
    const h = max === r1 ? ((g1 - b1) / d) % 6 : max === g1 ? (b1 - r1) / d + 2 : (r1 - g1) / d + 4;
    return (h * 60 + 360) % 360;
  };
  const [f1, f2, f1a, f1b] = ["1 · First", "2 · Second", "1a · First a", "1b · First b"].map(fillOf);
  ok(
    f1 !== "" && f1 === f2 && f1a === f1b && f1a !== "" && f1a !== f1 && Math.abs(hue(f1) - hue(f1a)) < 4,
    `(9) the boxes at depth one and depth two do not carry two shades of one hue: ${f1} ${f2} ${f1a} ${f1b}`,
  );
  const accented = (title) => styleOf(title).includes("stroke:#e0a458");
  const borderedLegs = (/^\s*class ([\w,]+) nucleus$/m.exec(g9)?.[1] ?? "").split(",").filter(Boolean);
  ok(
    accented("1 · First") &&
      accented("1b · First b") &&
      !accented("2 · Second") &&
      !accented("1a · First a") &&
      isDeepStrictEqual(
        borderedLegs.map((id) => ids.get(id)),
        ["5 · echo"],
      ),
    `(9) the Nucleus and the Stretches holding it do not alone carry the accented border:\n${g9}`,
  );
  ok(
    ids9.every(
      (id) =>
        g9
          .split("\n")
          .filter((l) =>
            new RegExp(
              `^\\s*click ${legNodes.get(`${ids9.indexOf(id) + 1} · ${id}`)?.id} href "#leg-${id}" _self$`,
            ).test(l),
          ).length === 1,
    ) && g9.split("\n").filter((l) => /^\s*click /.test(l)).length === ids9.length,
    `(9) not every Leg's node, and nothing else, carries the click to its card:\n${g9}`,
  );
  const part9 = between(p9, '<section class="card" id="readerpath">', "</section>");
  ok(
    !/<h[34][ >]/.test(part9) && !/id="stretch-/.test(p9),
    "(9) the ReaderPath part holds a heading or an anchor for the graph of a single Stretch",
  );
  const rows9 = [
    ...part9.matchAll(
      /<tr( class="[^"]*")?><td>(\d+)<\/td><td>(\w+)<\/td><td>([^<]*)<\/td><td>[^<]*<\/td><td>[^<]*<\/td><td>([^<]*)<\/td>/g,
    ),
  ].map((m) => ({ cls: m[1] ?? "", id: m[3], stretch: m[4], nucleus: m[5] }));
  ok(
    rows9.length === 7 &&
      rows9
        .filter((x) => x.cls === ' class="nucleus"')
        .map((x) => x.id)
        .join() === "echo" &&
      rows9.map((x) => x.stretch).join() === "1,1,1a,1a,1b,1b,2" &&
      rows9.find((x) => x.id === "bravo")?.nucleus === "1b",
    `(9) the table's stretch and nucleus columns, or the Nucleus's class, are not as the ReaderPath holds: ${JSON.stringify(rows9)}`,
  );
  const legs9 = between(p9, '<section class="card" id="legs">', "</section>");
  const heads9 = [...legs9.matchAll(/<h([34]) class="(?:section|stretch)-title">([^<]*)<\/h[34]>/g)].map(
    (m) => `${m[1]}${m[2]}`,
  );
  ok(
    heads9.join("|") === "3First|4First a|4First b|3Second",
    `(9) the Legs part does not group the cards under the top-level titles and the held Stretches' smaller titles: ${heads9.join("|")}`,
  );

  // 10. A LEG'S NAME IN THE READERPATH GRAPH (kogaki#2113): over a plan of one Stretch holding a Leg whose id has 15
  // characters and one whose id has 16, the first node holds the whole id, the second the first 15 characters and `…`,
  // and both rows of the table of Legs hold the whole id.
  const fourth = join(r, "plans", "004_names");
  mkdirSync(join(fourth, "rs"), { recursive: true });
  const [id15, id16] = ["fifteen_letters", "longer_than_this"];
  writeFileSync(join(fourth, "rs", `${id15}.yaml`), stringifyYaml(RS.alpha));
  writeFileSync(join(fourth, "rs", `${id16}.yaml`), stringifyYaml(RS.bravo));
  writeFileSync(
    join(fourth, "document-plan.yaml"),
    stringifyYaml({
      move_source: SOURCE,
      stretches: [{ id: "only", title: "Only", holds: [leg9(id15), leg9(id16)] }],
      order: [id15, id16],
      connections: [{ satellite: id15, relation: "background", nucleus: id16 }],
      shared_roles: [
        {
          name: "examiner",
          members: [
            { rs: id15, role: "r_1" },
            { rs: id16, role: "r_1" },
          ],
        },
      ],
    }),
  );
  const named = node(["src/dossier.mjs", "show", "--plan", "4"]);
  const p10 = named.status === 0 ? readFileSync(join(fourth, "dossier.html"), "utf8") : "";
  const nodes10 = [...(readerPathGraphs(p10)[0] ?? "").matchAll(/^\s*l\d+\["([^"]*)"\]$/gm)].map((m) => m[1]);
  ok(
    id15.length === 15 &&
      id16.length === 16 &&
      isDeepStrictEqual(nodes10, [`1 · ${id15}`, `2 · ${id16.slice(0, 15)}…`]) &&
      !nodes10[0].includes("…") &&
      !nodes10[1].includes(id16),
    `(10) the Leg nodes do not name a Leg by at most 15 characters of its id, \`…\` marking a cut: ${named.stderr} ${JSON.stringify(nodes10)}`,
  );
  const part10 = between(p10, '<section class="card" id="readerpath">', "</section>");
  const rows10 = [...part10.matchAll(/<tr( class="[^"]*")?><td>(\d+)<\/td><td>(\w+)<\/td>/g)].map((m) => m[3]);
  ok(
    isDeepStrictEqual(rows10, [id15, id16]),
    `(10) the rows of the table of Legs do not hold the whole ids: ${JSON.stringify(rows10)}`,
  );
} finally {
  rmSync(base, { recursive: true, force: true });
}

if (fails.length) {
  console.error(`dossier: ${fails.length} of ${cases} case(s) FAILED`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`dossier: ${cases} case(s) pass`);
