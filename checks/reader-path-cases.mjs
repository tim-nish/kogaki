// The cases of checks/check-reader-path.sh (kogaki#2064): `node src/reader-path.mjs` over a fixture plan folder of
// two Stretches (kogaki#2104), three Legs and two, with fixture Passage files, one shared Role and a stand-in program in the Writer's
// place, and the plan's page drawn by `dossier.mjs show --plan`; then a plan with no RS part (kogaki#2123), a plan not
// finished and a folder in the old form (kogaki#2134), a Leg naming no Passage (kogaki#2103), a fixed Leg (kogaki#2128), a Stretch with no title (kogaki#2130), a plan of a series (kogaki#2131)
// and a plan that names a character limit (kogaki#2135). Run from the repository root; no model is called.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
const load = (p) => import(pathToFileURL(join(resolve("."), p)).href);
const { parseYaml, stringifyYaml } = await load("src/yaml.mjs");
const sheet = await load("src/dossier.mjs");
const { rootOf, RS_KEYS } = await load("src/reader-path/file.mjs");

const base = mkdtempSync(join(tmpdir(), "reader-path-"));
// No file stands here, so the page reads no Unit and no gateway is called.
const NO_UNITS = join(base, "no-units.json");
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
if (process.env.STANDIN_DIE === n) { console.error("the stand-in dies"); process.exit(3); }
const said = new RegExp("^" + n + "\\\\. (.*)$", "m").exec(p)[1];
if (process.env.STANDIN_PLAIN) { console.log(JSON.stringify({ result: "Prose " + n + ": " + said })); process.exit(0); }
// Counted over every run, never reset, so two writings of one Leg never give the same prose.
fs.appendFileSync(process.env.STANDIN_LOG + ".all", n + "\\n");
const calls = fs.readFileSync(process.env.STANDIN_LOG + ".all", "utf8").trim().split("\\n").length;
console.log(JSON.stringify({ result: "Prose " + n + " of call " + calls + ": " + said }));
`,
);
chmodSync(STANDIN, 0o755);

// THE RS FILES, in the engine's form.
const role = (id, name, words) => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text: "S1", words: [words], attributes: [] }],
});
const rs = (text, [w1, n1], [w2, n2], verb) => ({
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
  rests_on: [],
});
const STATEMENTS = {
  alpha: "A walker skips a file a team owns.",
  bravo: "A check looks only where it is told.",
  charlie: "A suite has a budget a walker set.",
  delta: "A reader keeps a note a writer left.",
  echo: "A page shows what the files hold.",
};
const RS = {
  alpha: rs(STATEMENTS.alpha, ["walker", "traverser"], ["a file", "document"], "skips"),
  bravo: rs("A check runs where it is told to look.", ["A check", "inspector"], ["where", "place"], "runs"),
  charlie: rs(STATEMENTS.charlie, ["suite", "collection"], ["budget", "allowance"], "has"),
  delta: rs(STATEMENTS.delta, ["reader", "keeper"], ["a note", "record"], "keeps"),
  echo: rs(STATEMENTS.echo, ["A page", "display"], ["the files", "store"], "shows"),
};
const GEOGRAPHY = "Mountains decide more than kings do.\n\nA river is a border before it is a road.";
const OCEANS = "Two oceans keep a country safe.\n\nNo neighbour can march across water.";
// Two texts under a slug for each Leg and one more, as a plan uses a Passage once (kogaki#2140).
const PASSAGES = {
  geography_first: GEOGRAPHY,
  oceans_protect: OCEANS,
  geography_second: GEOGRAPHY,
  oceans_second: OCEANS,
  geography_third: GEOGRAPHY,
  geography_spare: GEOGRAPHY,
};
// A page with each slug written as the one its text stood under when the recorded page was drawn.
const inRecordedSlugs = (page) =>
  page.replace(/geography_(second|third)/g, "geography_first").replace(/oceans_second/g, "oceans_protect");
const TITLES = ["First things", "Second things"];
const PASSAGE_OF = {
  alpha: "geography_first",
  bravo: "oceans_protect",
  charlie: "geography_second",
  delta: "oceans_second",
  echo: "geography_third",
};
const SOURCE = "fixture_source";
// A MoveSource no fixture plan names, holding a file of a slug the plan uses, with other text, and one of its own.
const OTHER_SOURCE = "other_source";
const OTHER_TEXT = "A text of the other MoveSource.";
const OTHER_SLUG = "stands_elsewhere";
const readerPath = (over = {}) => ({
  move_source: SOURCE,
  stretches: [
    { id: "first", title: TITLES[0], legs: ["alpha", "bravo", "charlie"] },
    { id: "second", title: TITLES[1], legs: ["delta", "echo"] },
  ].map((s) => ({
    id: s.id,
    title: s.title,
    holds: s.legs.map((id) => ({
      id,
      statement: over[id]?.statement ?? STATEMENTS[id],
      passage: over[id]?.passage ?? PASSAGE_OF[id],
    })),
  })),
});

// The Passages of `doc` recorded as its selection (kogaki#2140), so that no act here has them selected.
function recordSelection(folder, doc) {
  const legsIn = (m) => (Array.isArray(m?.holds) ? m.holds.flatMap(legsIn) : [m]);
  const legs = (doc.stretches ?? [])
    .flatMap(legsIn)
    .filter((l) => typeof l?.passage === "string" && typeof l.statement === "string")
    .map((l) => ({
      id: l.id,
      statement: createHash("sha256").update(l.statement.trim()).digest("hex"),
      passage: l.passage,
      chosen_by: "selector",
    }));
  writeFileSync(join(folder, "passage-selection.yaml"), stringifyYaml({ legs }));
}

// The ReaderPath `doc` written into the plan's one file in `folder` (kogaki#2134), the RS part the file holds kept.
function putPath(folder, doc) {
  const file = join(folder, "document-plan.yaml");
  const held = existsSync(file) ? parseYaml(readFileSync(file, "utf8"), file) : {};
  const rsPart = Object.fromEntries(RS_KEYS.filter((k) => Object.hasOwn(held, k)).map((k) => [k, held[k]]));
  writeFileSync(file, stringifyYaml({ ...doc, ...rsPart }));
  recordSelection(folder, doc);
}

// A FIXTURE ROOT: plans/001_fixture with its DocumentPlan and its rs/, and two folders under move-sources/.
function root(name) {
  const r = join(base, name);
  const folder = join(r, "plans", "001_fixture");
  mkdirSync(folder, { recursive: true });
  mkdirSync(join(folder, "rs"), { recursive: true });
  const passages = (source, texts) => {
    mkdirSync(join(r, "move-sources", source), { recursive: true });
    for (const [slug, text] of Object.entries(texts))
      writeFileSync(
        join(r, "move-sources", source, `${slug}.md`),
        `slug: ${slug}\nsection: a header\nsource: not given\n\n${text}\n`,
      );
  };
  passages(SOURCE, PASSAGES);
  passages(OTHER_SOURCE, { geography_first: OTHER_TEXT, [OTHER_SLUG]: OTHER_TEXT });
  for (const [id, record] of Object.entries(RS)) writeFileSync(join(folder, "rs", `${id}.yaml`), stringifyYaml(record));
  const plan = {
    order: ["alpha", "bravo", "charlie", "delta"],
    connections: [
      { satellite: "bravo", relation: "evidence", nucleus: "alpha" },
      { satellite: "charlie", relation: "background", nucleus: "bravo" },
      { satellite: "echo", relation: "elaboration", nucleus: "delta" },
      { satellite: "second", relation: "elaboration", nucleus: "first" },
    ],
    shared_roles: [
      {
        name: "walker",
        members: [
          { rs: "alpha", role: "r_1" },
          { rs: "delta", role: "r_1" },
        ],
      },
    ],
  };
  writeFileSync(join(folder, "document-plan.yaml"), stringifyYaml(plan));
  putPath(folder, readerPath());
  return { r, folder };
}

const calls = () => (existsSync(LOG) ? readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean) : []);
function run(r, args, extra = {}, plan = "1") {
  rmSync(LOG, { force: true });
  const out = spawnSync(process.execPath, ["src/reader-path.mjs", ...args, "--plan", plan], {
    encoding: "utf8",
    env: {
      ...process.env,
      KOGAKI_PLANS_DIR: join(r, "plans"),
      KOGAKI_JUDGE_CLI: STANDIN,
      STANDIN_LOG: LOG,
      KOGAKI_RS_UNITS: NO_UNITS,
      ...extra,
    },
  });
  return { ...out, calls: calls() };
}
// Every file under `dir` with its bytes and its modification time.
function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p)] = `${readFileSync(p, "utf8")}@${statSync(p).mtimeMs}`;
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}
const only = (snap, prefixes) =>
  Object.fromEntries(Object.entries(snap).filter(([k]) => prefixes.some((p) => k.startsWith(p))));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const linesOf = (text, mark) =>
  text
    .split("\n")
    .filter((l) => l.startsWith(mark))
    .map((l) => l.slice(mark.length));
const missingIn = (out) => linesOf(out.stdout, "missing: ");
const refusedIn = (out) => linesOf(out.stderr, "refused: ");
const statusOf = (out) =>
  Object.fromEntries(
    out.stdout
      .trim()
      .split("\n")
      .map((l) => /^\d+ (\w+): (.*)$/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );

// ---- check: each refusal with its reason ----
{
  const { r, folder } = root("refusals");
  const bad = (name, doc, reason) => {
    putPath(folder, doc);
    const out = run(r, ["check"]);
    ok(out.status === 1 && out.stderr.includes(reason), `check refuses ${name} saying "${reason}": ${out.stderr}`);
  };
  const doc = readerPath();
  bad(
    "a Stretch with no member",
    { ...doc, stretches: [doc.stretches[0], { id: "empty", title: "Empty", holds: [] }] },
    "Stretch 2 (empty) holds no Leg and no Stretch",
  );
  const listed = readerPath();
  listed.stretches[0].holds[1].statement = ["A list."];
  bad(
    "a statement that is a list",
    listed,
    "Stretch 1 (first), member 2 (bravo): its `statement` is not non-empty text",
  );
  bad("a ninth key", { ...readerPath(), corpus: SOURCE }, "`role_tree`: `corpus`");
  const twice = readerPath();
  twice.stretches[1].holds[1].id = "alpha";
  bad("an id found twice", twice, "the id alpha is found twice");
  const stretchTwice = readerPath();
  stretchTwice.stretches[1].id = "alpha";
  bad("a Stretch whose id a Leg holds", stretchTwice, "the id alpha is found twice");
  // A FILE IN THE FORM BEFORE kogaki#2104 is refused, its line naming the form that replaces it.
  bad(
    "a file holding sections",
    { sections: [{ title: TITLES[0], legs: doc.stretches[0].holds }] },
    "a ReaderPath holds `stretches`",
  );
  bad(
    "a passage naming no file",
    readerPath({ echo: { passage: "no_such_passage" } }),
    "the passage no_such_passage names no file under move-sources/fixture_source/",
  );
  // THE MOVESOURCE (kogaki#2126): not one line, naming no folder, and a Passage standing only in another one.
  for (const [name, value] of [
    ["a move_source of two lines", "one\ntwo"],
    ["a move_source that is a list", [SOURCE]],
  ])
    bad(name, { ...readerPath(), move_source: value }, "its `move_source` is not one non-empty line of text");
  for (const name of ["no_such_source", "..", `${SOURCE}/../${OTHER_SOURCE}`])
    bad(
      `the move_source ${name}`,
      { ...readerPath(), move_source: name },
      `its \`move_source\` names no folder move-sources/${name}/`,
    );
  for (const slug of [OTHER_SLUG, `../${OTHER_SOURCE}/${OTHER_SLUG}`])
    bad(
      `the passage ${slug}, standing in another MoveSource`,
      readerPath({ echo: { passage: slug } }),
      `the passage ${slug} names no file under move-sources/fixture_source/`,
    );
  putPath(folder, readerPath());
  const good = run(r, ["check"]);
  ok(
    good.status === 0 &&
      /First things\n {2}1 alpha\n {2}2 bravo\n {2}3 charlie\nSecond things\n {2}4 delta\n {2}5 echo/.test(good.stdout),
    `check prints each Stretch with its numbered Legs: ${good.stdout}`,
  );
}

// ---- a Stretch holding two Legs and two Stretches (kogaki#2104): Legs numbered in reading order, labels by place ----
{
  const { folder: f4 } = root("nested");
  const leg = (id) => ({ id, statement: STATEMENTS[id] });
  putPath(f4, {
    move_source: SOURCE,
    stretches: [
      { id: "one", title: "One", holds: [leg("alpha")] },
      {
        id: "two",
        title: "Two",
        holds: [
          leg("bravo"),
          { id: "two_a", title: "Two a", holds: [leg("charlie")] },
          leg("delta"),
          { id: "two_b", title: "Two b", holds: [{ id: "deep", title: "Deep", holds: [leg("echo")] }] },
        ],
      },
    ],
  });
  const { readReaderPath, allStretches } = await load("src/reader-path/file.mjs");
  const read = readReaderPath(f4);
  const numbers = (read.legs || []).map((l) => `${l.number}${l.id}${l.stretch}`).join(" ");
  ok(
    numbers === "1alpha1 2bravo2 3charlie2a 4delta2 5echo2b1",
    `the Legs of a nested file are not numbered in reading order with their Stretches' labels: ${numbers}`,
  );
  const labels = allStretches(read.stretches || []).map((s) => `${s.id}=${s.label}`);
  ok(
    labels.join(" ") === "one=1 two=2 two_a=2a two_b=2b deep=2b1",
    `the labels are not a number, then the number with a and b: ${labels.join(" ")}`,
  );
  ok(
    read.tops?.map((t) => `${t.title}:${t.legs.map((l) => l.id).join(",")}`).join(" ") ===
      "One:alpha Two:bravo,charlie,delta,echo",
    `each top-level Stretch does not hold every Leg under it: ${JSON.stringify(read.tops)}`,
  );
}

// ---- the Packets of a file whose Stretches hold only Legs equal, character for character, those built at commit
// 03564af4 from the same Legs under `sections` with the same titles (kogaki#2104) ----
{
  const { r: r5, folder: f5 } = root("same-packets");
  const out = run(r5, ["write"], { STANDIN_PLAIN: "1" });
  const recorded = JSON.parse(readFileSync("checks/fixtures/reader-path/packets-03564af4.json", "utf8")).packets;
  for (const id of Object.keys(STATEMENTS)) {
    const path = join(f5, "draft", "legs", id, "1", "packet.md");
    const got = existsSync(path) ? readFileSync(path, "utf8") : null;
    ok(
      out.status === 0 && got === recorded[id],
      `the Packet of ${id} differs from the one built at 03564af4: ${out.status} ${out.stderr}`,
    );
  }
}

// ---- write, packets, draft, and what a change makes to be written ----
const { r, folder } = root("main");
const draft = join(folder, "draft");
const packet = (id, k = 1) => readFileSync(join(draft, "legs", id, String(k), "packet.md"), "utf8");
const prose = (id, k = 1) => readFileSync(join(draft, "legs", id, String(k), "prose.md"), "utf8");
{
  const out = run(r, ["write"]);
  ok(
    out.status === 0 && out.calls.length === 5,
    `write on the unwritten fixture calls the stand-in five times: ${out.calls} ${out.stderr}`,
  );
  const ids = Object.keys(STATEMENTS);
  ok(
    ids.every(
      (id) =>
        existsSync(join(draft, "legs", id, "1", "packet.md")) &&
        existsSync(join(draft, "legs", id, "1", "prose.md")) &&
        existsSync(join(draft, "legs", id, "1", "call.yaml")),
    ),
    "write leaves a Packet, a prose file and a call file for each Leg",
  );
  ok(existsSync(join(draft, "draft.md")), "write leaves draft.md");
  ok(
    ids.every(
      (id) =>
        TITLES.every((t) => packet(id).includes(`## ${t}`)) &&
        ids.every((x, i) => packet(id).includes(`${i + 1}. ${STATEMENTS[x]}`)),
    ),
    "every Packet holds all five Statements with their numbers and both titles",
  );
  ok(
    ids.every((id) => packet(id).includes(PASSAGES[PASSAGE_OF[id]])),
    "every Packet holds the text of its Leg's Passage",
  );
  ok(
    ids.every(
      (id) =>
        Object.keys(PASSAGES).every((slug) => !packet(id).includes(slug)) &&
        !/slug:|section: a header|source: not given/.test(packet(id)),
    ),
    "no Packet holds a Passage's slug or a header line of a Passage file",
  );
  ok(packet("bravo").includes(prose("alpha").trim()), "the Packet of the second Leg holds the first Leg's prose");
  ok(
    packet("delta").includes("The text this section already holds:\nNone.") &&
      !packet("delta").includes(prose("alpha").trim()),
    "the Packet of the fourth Leg holds None. and no prose of the first Stretch",
  );
  const PERSON = (n) => `In that part, use the first person singular only if statement ${n} uses it.`;
  ok(
    ids.every((id) => packet(id).split("use the first person singular only if").length === 2),
    "every Packet holds the sentence on the first person singular exactly once (kogaki#2074)",
  );
  ok(
    ids.every((id, i) => packet(id).includes(`Write the part for statement ${i + 1} and stop there. ${PERSON(i + 1)}`)),
    "in every Packet that sentence stands directly after the one naming its Leg, with the same number",
  );
  ok(
    ids.every((id) => !packet(id).includes("{{")),
    "no Packet holds an unfilled {{ mark",
  );
  const d = readFileSync(join(draft, "draft.md"), "utf8");
  const at = [
    `## ${TITLES[0]}`,
    ...["alpha", "bravo", "charlie"].map((id) => prose(id).trim()),
    `## ${TITLES[1]}`,
    ...["delta", "echo"].map((id) => prose(id).trim()),
  ].map((t) => d.indexOf(t));
  ok(
    at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])),
    "draft.md holds the two titles and the five prose texts in order",
  );
}
{
  const before = snapshot(draft);
  const out = run(r, ["write"]);
  ok(
    out.status === 0 && out.calls.length === 0 && same(before, snapshot(draft)),
    `a second write with nothing changed makes no call and changes no file: ${out.calls}`,
  );
}
{
  const before = snapshot(draft);
  putPath(folder, readerPath({ bravo: { statement: "A check looks where it is told, and nowhere else." } }));
  const s = statusOf(run(r, ["status"]));
  ok(
    s.bravo?.startsWith("to be written") && s.charlie?.startsWith("to be written"),
    `after the second Leg's Statement changes, status names the second and third Legs to be written: ${JSON.stringify(s)}`,
  );
  ok(
    s.delta === "written under an earlier ReaderPath" && s.echo === "written under an earlier ReaderPath",
    `and the fourth and fifth written under an earlier ReaderPath: ${JSON.stringify(s)}`,
  );

  // THE PAGE, drawn while Legs are to be written and others written under an earlier ReaderPath.
  rmSync(LOG, { force: true });
  const show = spawnSync(process.execPath, ["src/dossier.mjs", "show", "--plan", "1"], {
    encoding: "utf8",
    env: {
      ...process.env,
      KOGAKI_PLANS_DIR: join(r, "plans"),
      KOGAKI_JUDGE_CLI: STANDIN,
      STANDIN_LOG: LOG,
      KOGAKI_RS_UNITS: NO_UNITS,
    },
  });
  const page = show.status === 0 ? readFileSync(new URL(show.stdout.trim()), "utf8") : "";
  ok(show.status === 0 && calls().length === 0, `show draws the page and makes no call: ${show.stderr}`);
  const t0 = page.indexOf(`>${TITLES[0]}</h3>`);
  ok(t0 >= 0 && page.indexOf(`>${TITLES[1]}</h3>`) > t0, "the page holds the two titles in order");
  for (const h of ["Statement", "Passage", "Packet", "Prose"])
    ok(page.split(`<h4>${h}</h4>`).length - 1 === 5, `the page carries the heading ${h} on each of the five Legs`);
  const esc = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  ok(
    ["alpha", "charlie", "delta", "echo"].every(
      (id) => page.includes(STATEMENTS[id]) || page.includes(esc(STATEMENTS[id])),
    ) && page.includes("A check looks where it is told, and nowhere else."),
    "the page holds each Leg's Statement",
  );
  ok(
    Object.values(PASSAGES).every((t) => page.includes(esc(t))),
    "the page holds the Passages' text",
  );
  ok(page.includes(esc(packet("alpha").split("\n")[0])), "the page holds the Packet's first line");
  ok(
    Object.keys(STATEMENTS).every((id) => page.includes(esc(prose(id)))),
    "the page holds each Leg's prose",
  );
  ok(
    page.includes(esc(sheet.EARLIER_LINE)) && page.includes(esc(sheet.toBeWrittenLine("its Statement changed"))),
    "the page marks a Leg to be written and a Leg written under an earlier ReaderPath",
  );
  ok(
    page.split(esc(sheet.OTHER_WORDING_LINE)).length - 1 === 1,
    "the page carries the line about another wording for the one Leg whose RS file was read from other text",
  );

  // `check` DRAWS THE PAGE AGAIN (kogaki#2069): the page in the plan's folder is newer than before, and its path is the
  // last line printed.
  const dossier = join(folder, "dossier.html");
  const past = new Date(2000, 0, 1);
  utimesSync(dossier, past, past);
  const checked = run(r, ["check"]);
  ok(
    checked.status === 0 &&
      checked.stdout.trim().split("\n").at(-1) === dossier &&
      statSync(dossier).mtimeMs > past.getTime(),
    `check --plan did not draw the page again and print its path last: ${checked.status} ${checked.stdout}${checked.stderr}`,
  );
  // A LEG WITH NO RS FILE (kogaki#2103): `check` still does its work and ends with the page program's line naming it,
  // and the page already drawn is left as it is.
  const echoRs = join(folder, "rs", "echo.yaml");
  const echoText = readFileSync(echoRs, "utf8");
  const drawn = readFileSync(dossier, "utf8");
  rmSync(echoRs);
  const lacking = run(r, ["check"]);
  const last = lacking.stdout.trim().split("\n").at(-1);
  ok(
    lacking.status === 0 &&
      lacking.stdout.includes("5 echo") &&
      last.startsWith("dossier: not drawn:") &&
      last.includes("echo") &&
      readFileSync(dossier, "utf8") === drawn,
    `check over a Leg with no RS file did not do its work and end with the line naming it: ${lacking.status} ${lacking.stdout}${lacking.stderr}`,
  );
  writeFileSync(echoRs, echoText);

  const out = run(r, ["write"]);
  ok(
    out.status === 0 && same(out.calls, ["2", "3"]),
    `write after the Statement change calls the stand-in twice: ${out.calls}`,
  );
  const after = snapshot(draft);
  const keep = ["legs/alpha/", "legs/delta/", "legs/echo/"];
  ok(
    same(only(before, keep), only(after, keep)),
    "the first Leg's files and the second Stretch's files are unchanged, byte for byte",
  );
}
{
  putPath(
    folder,
    readerPath({
      bravo: { statement: "A check looks where it is told, and nowhere else.", passage: "geography_spare" },
    }),
  );
  const out = run(r, ["write"]);
  ok(
    out.status === 0 && same(out.calls, ["2", "3"]),
    `after the second Leg's passage alone changes, the same two Legs are written again: ${out.calls}`,
  );
}
{
  const out = run(r, ["write", "--leg", "delta"]);
  ok(
    out.status === 0 &&
      same(out.calls, ["4"]) &&
      existsSync(join(draft, "legs", "delta", "1", "prose.md")) &&
      existsSync(join(draft, "legs", "delta", "2", "prose.md")),
    `write --leg on a written Leg calls the stand-in once and keeps the earlier writing: ${out.calls}`,
  );
  ok(/delta: 2/.test(readFileSync(join(draft, "state.yaml"), "utf8")), "the new writing is the chosen one");
  ok(
    statusOf(run(r, ["status"])).echo?.startsWith("to be written"),
    "status then names the Leg after it to be written",
  );
}
{
  run(r, ["write"]);
  const out = run(r, ["choose", "--leg", "delta", "--writing", "1"]);
  ok(out.status === 0 && out.calls.length === 0, `choose makes no call: ${out.stderr}`);
  ok(
    statusOf(run(r, ["status"])).echo?.startsWith("to be written"),
    "status then names the later Legs of that Stretch to be written",
  );
}
{
  const { r: r2, folder: f2 } = root("dies");
  const out = run(r2, ["write"], { STANDIN_DIE: "2" });
  const d2 = join(f2, "draft", "legs");
  ok(
    out.status !== 0 && out.stderr.includes("Leg 2 bravo"),
    `with a stand-in that dies at the second Leg the command ends non-zero naming it: ${out.stderr}`,
  );
  ok(
    existsSync(join(d2, "alpha", "1", "prose.md")) &&
      !existsSync(join(d2, "bravo")) &&
      !existsSync(join(d2, "charlie")),
    "the first Leg's prose is kept and its Stretch stops",
  );
  ok(
    existsSync(join(d2, "delta", "1", "prose.md")) && existsSync(join(d2, "echo", "1", "prose.md")),
    "the second Stretch is written",
  );
}

// ---- a plan with no RS part (kogaki#2123, kogaki#2134): its page is drawn from the ReaderPath and the Draft ----
{
  const { r: r6, folder: f6 } = root("bare-plan");
  const NOTE6 = "A closing note no Leg holds.";
  writeFileSync(join(f6, "document-plan.yaml"), stringifyYaml({ ...readerPath(), closing_note: NOTE6 }));
  rmSync(join(f6, "rs"), { recursive: true, force: true });
  const dossier = join(f6, "dossier.html");
  const checked = run(r6, ["check"]);
  ok(
    checked.status === 0 && checked.stdout.trim().split("\n").at(-1) === dossier && existsSync(dossier),
    `check over a plan with no order and no rs/ did not draw the page and print its path last: ${checked.status} ${checked.stdout}${checked.stderr}`,
  );
  const page = existsSync(dossier) ? readFileSync(dossier, "utf8") : "";
  const esc = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  ok(
    Object.values(STATEMENTS).every((t) => page.includes(esc(t))) && page.includes(sheet.COPY_LABEL),
    "the page of a plan with no RS part holds each Leg's Statement and the copy control",
  );
  const nodes = new Set([...page.matchAll(/click (l\d+) href/g)].map((m) => m[1]));
  ok(nodes.size === 5, `the ReaderPath graph holds one node for each of the five Legs: ${[...nodes]}`);
  ok(
    !['id="roletree"', 'id="roles"', 'id="units"', "<h4>Roles</h4>", "<h4>Relations</h4>"].some((t) =>
      page.includes(t),
    ) && !page.includes(esc(sheet.NO_RS_LINE)),
    "the page of a plan with no RS part holds no RoleTree, Roles or Units part, no RS card and no line about a missing RS file",
  );
  const written = run(r6, ["write"], { STANDIN_PLAIN: "1" });
  const after = existsSync(dossier) ? readFileSync(dossier, "utf8") : "";
  ok(
    written.status === 0 &&
      Object.keys(STATEMENTS).every((id) =>
        after.includes(esc(readFileSync(join(f6, "draft", "legs", id, "1", "prose.md"), "utf8").trim())),
      ),
    `after write the page of a plan with no RS part holds the prose of the Draft: ${written.status} ${written.stderr}`,
  );
  // THE OUTPUT OF THE SAME PLAN AT 7c1edc75, where a file `reader-path.yaml` held it alone (kogaki#2134).
  const recorded = JSON.parse(readFileSync("checks/fixtures/reader-path/no-rs-part-7c1edc75.json", "utf8"));
  writeFileSync(join(f6, "projection.md"), recorded.fields);
  const projected = spawnSync(process.execPath, ["src/project.mjs", "run", "--plan", "1", "--profile", "dev.to"], {
    encoding: "utf8",
    env: { ...process.env, KOGAKI_PLANS_DIR: join(r6, "plans") },
  });
  const textOf = (...at) => (existsSync(join(f6, ...at)) ? readFileSync(join(f6, ...at), "utf8") : "");
  const partsOf = (html) => html.slice(html.indexOf("<body>"), html.indexOf("<script>", html.indexOf("<body>")));
  ok(
    checked.stdout.replace(f6, "") === recorded.check && checked.stderr === "",
    `check over a plan with no RS part does not print what it printed at 7c1edc75: ${checked.stdout}`,
  );
  ok(textOf("draft", "draft.md") === recorded.draft, "the Draft of a plan with no RS part is not the one of 7c1edc75");
  ok(
    inRecordedSlugs(partsOf(after)) === recorded.page,
    "the page of a plan with no RS part does not hold the parts drawn at 7c1edc75",
  );
  ok(
    projected.status === 0 && textOf("article.dev.to.md") === recorded.article,
    `the Article of a plan with no RS part is not the one of 7c1edc75: ${projected.stderr}`,
  );
  // A FOLDER WITH NO PLAN FILE has no page, and the line says so.
  const { redrawPage } = await load("src/document-plan/page.mjs");
  const empty = join(base, "neither", "plans", "009_empty");
  mkdirSync(empty, { recursive: true });
  const said = redrawPage(join(empty, "document-plan.yaml"));
  ok(
    said.startsWith("page: not drawn") && !existsSync(join(empty, "dossier.html")),
    `a folder with no document-plan.yaml did not end with the line that no page was drawn: ${said}`,
  );
}

// ---- a Leg naming no Passage (kogaki#2103) ----
{
  const { r: r3, folder: f3 } = root("bare");
  const doc = readerPath();
  delete doc.stretches[1].holds[0].passage;
  putPath(f3, doc);
  const checked = run(r3, ["check"]);
  ok(
    checked.status === 1 &&
      checked.stdout.includes("4 delta") &&
      checked.stderr === "" &&
      same(missingIn(checked), ["Leg 4 delta: no Passage is chosen; `write` has one selected"]),
    `check does not name the one Leg with no Passage after the Legs and exit 1: ${checked.status} ${checked.stdout}${checked.stderr}`,
  );
  // `write` has the Passages selected first (kogaki#2140), and where that is refused, here for a MoveSource with no
  // INDEX.md, it writes no Leg.
  for (const args of [["write", "--leg", "delta"], ["write"]]) {
    const refused = run(r3, args);
    ok(
      refused.status === 1 &&
        refusedIn(refused).length === 1 &&
        refused.stderr.includes("INDEX.md") &&
        refused.calls.length === 0 &&
        !existsSync(join(f3, "draft")),
      `${args.join(" ")} over a Leg naming no Passage did not exit 1 with the refusal of the selection and no call: ${refused.status} ${refused.calls} ${refused.stderr}`,
    );
  }
  ok(
    statusOf(run(r3, ["status"])).delta === "to be written (no Passage is chosen)",
    "status does not say of the Leg naming no Passage that no Passage is chosen",
  );
}

// ---- a plan not finished (kogaki#2134): `check` names what `write` refuses, one line for each thing ----
{
  const { r: r9, folder: f9 } = root("unfinished");
  rmSync(f9, { recursive: true, force: true });
  const env = { ...process.env, KOGAKI_PLANS_DIR: join(r9, "plans") };
  const act = (...args) => spawnSync(process.execPath, args, { encoding: "utf8", env });
  const made = act("src/document-plan.mjs", "create", "--label", "fixture");
  const file = join(f9, "document-plan.yaml");
  const lacks = [
    "the plan names no MoveSource; name one under `move_source`",
    "Leg 1 leg_1: no Statement is written; write one under `statement`",
    "Leg 1 leg_1: no Passage is chosen; `write` has one selected",
  ];
  const checked = run(r9, ["check"]);
  ok(
    made.status === 0 &&
      checked.status === 1 &&
      checked.stdout.includes("  1 leg_1\nmissing: ") &&
      same(missingIn(checked), lacks) &&
      checked.stdout.endsWith(`${join(f9, "dossier.html")}\n`),
    `check over the plan create made does not print its Leg and three missing: lines and exit 1: ${made.stdout}${checked.status} ${checked.stdout}${checked.stderr}`,
  );
  for (const args of [["write"], ["write", "--leg", "leg_1"]]) {
    const refused = run(r9, args);
    ok(
      refused.status === 1 &&
        same(refusedIn(refused), lacks.slice(0, 2)) &&
        refused.calls.length === 0 &&
        !existsSync(join(f9, "draft")),
      `${args.join(" ")} over the plan create made does not print two refused: lines with no call: ${refused.status} ${refused.calls} ${refused.stderr}`,
    );
  }
  ok(
    statusOf(run(r9, ["status"])).leg_1 === "to be written (no Passage is chosen)",
    "status does not read the plan create made",
  );
  // THE THREE FILLED IN by hand, in the lines `create` wrote.
  const filled = readFileSync(file, "utf8")
    .replace("move_source:", `move_source: ${SOURCE}`)
    .replace("statement:", "statement: A walker skips a file.\n        passage: geography_first");
  writeFileSync(file, filled);
  recordSelection(f9, parseYaml(filled, file));
  const whole = run(r9, ["check"]);
  const wrote = run(r9, ["write"], { STANDIN_PLAIN: "1" });
  ok(
    whole.status === 0 && missingIn(whole).length === 0,
    `check over the plan filled in does not exit 0 with no missing: line: ${whole.status} ${whole.stdout}${whole.stderr}`,
  );
  ok(
    wrote.status === 0 &&
      same(wrote.calls, ["1"]) &&
      readFileSync(join(f9, "draft", "draft.md"), "utf8") === "Prose 1: A walker skips a file.\n",
    `write over the plan filled in does not write its Draft: ${wrote.status} ${wrote.stderr}`,
  );
  // THE MOVESOURCE TAKEN AWAY from a written plan: read by every verb, and refused by `write` alone.
  writeFileSync(file, filled.replace(`move_source: ${SOURCE}`, 'move_source: ""'));
  const again = run(r9, ["check"]);
  ok(
    same(missingIn(again), lacks.slice(0, 1)) &&
      again.stdout.endsWith("dossier.html\n") &&
      statusOf(run(r9, ["status"])).leg_1 === "to be written (the plan names no MoveSource)",
    `a written plan whose MoveSource is taken away is not read and drawn: ${again.status} ${again.stdout}${again.stderr}`,
  );
  // `write --leg` ASKS FOR THAT LEG ALONE, and a fixed Leg for a Statement and no Passage.
  const two = readerPath();
  two.stretches[1].holds[1] = { id: "echo", statement: null, fixed: true };
  writeFileSync(file, stringifyYaml(two));
  recordSelection(f9, two);
  const other = run(r9, ["write", "--leg", "delta"]);
  const all = run(r9, ["write"]);
  ok(
    other.status === 0 && same(other.calls, ["4"]),
    `write --leg is refused for what another Leg lacks: ${other.status} ${other.stderr}`,
  );
  ok(
    all.status === 1 &&
      all.calls.length === 0 &&
      same(refusedIn(all), ["Leg 5 echo: no Statement is written; write one under `statement`"]),
    `write does not name the Leg that lacks something: ${all.status} ${all.stderr}`,
  );
}

// ---- a folder in the form before kogaki#2134 is refused, the line naming both files ----
{
  const { r: r10, folder: f10 } = root("old-form");
  writeFileSync(join(f10, "reader-path.yaml"), stringifyYaml(readerPath()));
  const before = snapshot(f10);
  for (const verb of ["check", "status", "write"]) {
    const out = run(r10, [verb]);
    ok(
      out.status !== 0 &&
        out.stderr.trim().split("\n").length === 1 &&
        out.stderr.includes(`${join(f10, "reader-path.yaml")} now stand in document-plan.yaml`) &&
        out.calls.length === 0 &&
        same(before, snapshot(f10)),
      `${verb} over a folder holding reader-path.yaml is not refused in one line naming both files: ${out.status} ${out.stdout}${out.stderr}`,
    );
  }
}

// ---- a fixed Leg (kogaki#2128): its Statement is its prose, and the Writer is not called for it ----
{
  const { r: r7, folder: f7 } = root("fixed");
  const d7 = join(f7, "draft");
  const TEXT = "I am *tired* of this!\n\nEvery rule you wrote   ends up on **my** desk.";
  const withFixed = (statement, over = {}) => {
    const doc = readerPath();
    doc.stretches[0].holds[0] = { id: "alpha", statement, fixed: true, ...over };
    return doc;
  };
  const put = (doc) => putPath(f7, doc);
  const draftOf = () => (existsSync(join(d7, "draft.md")) ? readFileSync(join(d7, "draft.md"), "utf8") : "");
  for (const [name, over, reason] of [
    ["fixed: false", { fixed: false }, "its `fixed` is not `true`"],
    ["fixed: yes as text", { fixed: "yes" }, "its `fixed` is not `true`"],
    ["a fixed Leg with a passage", { passage: "geography_first" }, "holds both `fixed` and `passage`"],
  ]) {
    put(withFixed(TEXT, over));
    const bad = run(r7, ["check"]);
    ok(
      bad.status === 1 && bad.stderr.includes("(alpha)") && bad.stderr.includes(reason),
      `check refuses ${name}, naming the Leg and the key: ${bad.status} ${bad.stderr}`,
    );
  }
  put(withFixed(TEXT));
  const out = run(r7, ["write"]);
  ok(
    out.status === 0 && same([...out.calls].sort(), ["2", "3", "4", "5"]) && !existsSync(join(d7, "legs", "alpha")),
    `write makes no call for the fixed Leg and leaves no writing of it: ${out.calls} ${out.stderr}`,
  );
  const bravo = () => readFileSync(join(d7, "legs", "bravo", "1", "prose.md"), "utf8").trim();
  ok(
    draftOf().startsWith(`## ${TITLES[0]}\n\n${TEXT}\n\n${bravo()}\n\n`),
    `the Draft does not hold the fixed Leg's Statement as it stands, first under its title: ${draftOf().slice(0, 300)}`,
  );
  ok(
    readFileSync(join(d7, "legs", "bravo", "1", "packet.md"), "utf8").includes(
      `The text this section already holds:\n${TEXT}`,
    ),
    "the Packet of the Leg after the fixed one does not hold its Statement as the prose before it",
  );
  const s = statusOf(run(r7, ["status"]));
  ok(
    s.alpha === "fixed" && ["bravo", "charlie", "delta", "echo"].every((id) => s[id] === "written"),
    `status does not print fixed for the fixed Leg and written for the others: ${JSON.stringify(s)}`,
  );
  const before = snapshot(d7);
  for (const args of [
    ["write", "--leg", "alpha"],
    ["choose", "--leg", "alpha", "--writing", "1"],
  ]) {
    const refused = run(r7, args);
    ok(
      refused.status === 1 &&
        refused.stderr.includes("Leg 1 alpha is fixed: its Statement is its prose") &&
        refused.calls.length === 0 &&
        same(before, snapshot(d7)),
      `${args[0]} --leg naming the fixed Leg is not refused with nothing written: ${refused.status} ${refused.stderr}`,
    );
  }
  put(withFixed("Another comment."));
  const t = statusOf(run(r7, ["status"]));
  ok(
    t.alpha === "fixed" && t.bravo === "to be written (the prose before it in its Stretch changed)",
    `a changed Statement of the fixed Leg does not make the Leg after it to be written: ${JSON.stringify(t)}`,
  );
  // A LEG FIXED AFTER IT WAS WRITTEN: its chosen writing stays on disk and is read no more.
  const late = readerPath();
  late.stretches[1].holds[0] = { id: "delta", statement: STATEMENTS.delta, fixed: true };
  put(late);
  run(r7, ["write"]);
  ok(
    existsSync(join(d7, "legs", "delta", "1", "prose.md")) &&
      draftOf().includes(`## ${TITLES[1]}\n\n${STATEMENTS.delta}\n\n`),
    `a Leg fixed after it was written does not stand in the Draft as its Statement: ${draftOf().slice(-300)}`,
  );
}

// ---- a Stretch with no title (kogaki#2130): no heading line in the Draft and none in a Packet ----
{
  const { r: r8, folder: f8 } = root("untitled");
  const d8 = join(f8, "draft");
  const put = (doc) => putPath(f8, doc);
  const ids = Object.keys(STATEMENTS);
  const proseOf = (id) => readFileSync(join(d8, "legs", id, "1", "prose.md"), "utf8").trim();
  const packetOf = (id) => readFileSync(join(d8, "legs", id, "1", "packet.md"), "utf8");
  const draftOf = () => (existsSync(join(d8, "draft.md")) ? readFileSync(join(d8, "draft.md"), "utf8") : "");
  const headings = (text) => text.split("\n").filter((l) => l.startsWith("## "));
  const numbered = (from, to) => ids.slice(from, to).map((id, i) => `${from + i + 1}. ${STATEMENTS[id]}`);
  for (const [name, value] of [
    ["an empty title", ""],
    ["a title of spaces", "  "],
    ["a title with no value", null],
    ["a title that is a list", ["First"]],
  ]) {
    const doc = readerPath();
    doc.stretches[0].title = value;
    put(doc);
    const bad = run(r8, ["check"]);
    ok(
      bad.status === 1 && bad.stderr.includes("Stretch 1 (first): its `title` is not non-empty text"),
      `check refuses ${name}, naming the Stretch and the key: ${bad.status} ${bad.stderr}`,
    );
  }
  // One Stretch holding every Leg, itself untitled and holding an untitled one.
  const [one, two] = readerPath().stretches;
  const inner = { id: "inner", holds: two.holds };
  put({ move_source: SOURCE, stretches: [{ id: "only", holds: [...one.holds, inner] }] });
  const checked = run(r8, ["check"]);
  ok(checked.status === 0, `check refuses a plan whose only Stretch has no title: ${checked.status} ${checked.stderr}`);
  const out = run(r8, ["write"]);
  ok(
    out.status === 0 && draftOf() === `${ids.map(proseOf).join("\n\n")}\n`,
    `the Draft of an untitled Stretch is not the prose of its Legs alone: ${out.stderr}${draftOf().slice(0, 300)}`,
  );
  ok(
    ids.every(
      (id) =>
        packetOf(id).includes(`The statements:\n${numbered(0, 5).join("\n")}\n`) && headings(packetOf(id)).length === 0,
    ),
    "a Packet of an untitled Stretch does not hold the numbered Statements alone, with no heading line",
  );
  // ONE TITLED STRETCH BESIDE AN UNTITLED ONE, in each order.
  for (const untitled of [1, 0]) {
    const doc = readerPath();
    delete doc.stretches[untitled].title;
    put(doc);
    rmSync(d8, { recursive: true, force: true });
    const mixed = run(r8, ["write"]);
    const head = `## ${TITLES[1 - untitled]}`;
    const blocks = [[...ids.slice(0, 3).map(proseOf)], [...ids.slice(3).map(proseOf)]];
    blocks[1 - untitled].unshift(head);
    ok(
      mixed.status === 0 && draftOf() === `${blocks.flat().join("\n\n")}\n`,
      `with Stretch ${untitled + 1} untitled the Draft does not hold one heading line, in the titled Stretch's place: ${mixed.stderr}${draftOf()}`,
    );
    const lists = [numbered(0, 3), numbered(3, 5)];
    lists[1 - untitled].unshift(head);
    ok(
      ids.every((id) => packetOf(id).includes(`The statements:\n${lists.map((l) => l.join("\n")).join("\n\n")}\n`)),
      `with Stretch ${untitled + 1} untitled a Packet does not hold one heading line, over the titled Stretch's Statements`,
    );
  }
}

// ---- a closing note (kogaki#2119): the Draft ends with it, no Packet holds it, and one not a line is refused ----
{
  const { r: r5, folder: f5 } = root("closing");
  const NOTE = "A closing note no Leg holds.";
  putPath(f5, { ...readerPath(), closing_note: NOTE });
  const out = run(r5, ["write"]);
  const d5 = join(f5, "draft");
  const text = existsSync(join(d5, "draft.md")) ? readFileSync(join(d5, "draft.md"), "utf8") : "";
  const last = (id) => readFileSync(join(d5, "legs", id, "1", "prose.md"), "utf8").trim();
  ok(
    out.status === 0 && text.endsWith(`${last("echo")}\n\n*${NOTE}*\n`),
    `with closing_note the Draft's last paragraph is the note between asterisks, after the last Leg's prose: ${out.stderr}${JSON.stringify(text.slice(-120))}`,
  );
  ok(
    Object.keys(STATEMENTS).every(
      (id) =>
        !readFileSync(join(d5, "legs", id, "1", "packet.md"), "utf8").includes(NOTE) &&
        !readFileSync(join(d5, "legs", id, "1", "prose.md"), "utf8").includes(NOTE),
    ),
    "no Packet and no prose file of a Leg holds the closing note",
  );
  putPath(f5, readerPath());
  run(r5, ["choose", "--leg", "echo", "--writing", "1"]);
  const plain = readFileSync(join(d5, "draft.md"), "utf8");
  ok(
    plain.endsWith(`${last("echo")}\n`) && !plain.includes(NOTE),
    `with no closing_note the Draft ends with the prose of its last Leg: ${JSON.stringify(plain.slice(-120))}`,
  );
  for (const [name, value] of [
    ["an empty note", ""],
    ["a note of two lines", "One line.\nAnother line."],
    ["a note that is a list", ["One line."]],
  ]) {
    putPath(f5, { ...readerPath(), closing_note: value });
    const bad = run(r5, ["check"]);
    ok(
      bad.status === 1 && bad.stderr.includes("`closing_note` is not one non-empty line of text"),
      `check refuses ${name}, naming the key: ${bad.status} ${bad.stderr}`,
    );
  }
}

// ---- a plan that names a character limit (kogaki#2135): the share each written Leg is given, and the Draft's length ----
{
  const { r: r9, folder: f9 } = root("limited");
  const d9 = join(f9, "draft");
  const { readReaderPath } = await load("src/reader-path/file.mjs");
  const { characterShare, lengthOf, unwrittenLength } = await load("src/reader-path/writings.mjs");
  const file = join(f9, "document-plan.yaml");
  const SAID = "Write this part in at most 177 characters, spaces included.";
  const FREE = "Write as many paragraphs as you need, at whatever length feels right.";
  const SHORT = "A short sentence may stand alone between longer ones.";
  const FIXED = ["alpha", "last"];
  const WRITTEN = ["bravo", "charlie", "delta", "echo"];
  // A plan with no RS part whose two fixed Legs, two headings and closing note together hold 784 characters.
  const planOf = (limit) => {
    const doc = readerPath();
    doc.stretches[0].holds[0] = { id: "alpha", statement: STATEMENTS.alpha, fixed: true };
    doc.stretches[1].holds.push({ id: "last", statement: "A fixed Leg ends it.", fixed: true });
    const texts = [`## ${TITLES[0]}`, STATEMENTS.alpha, `## ${TITLES[1]}`, "A fixed Leg ends it."];
    const note = "n".repeat(784 - `${texts.join("\n\n")}\n\n**`.length);
    return { ...doc, closing_note: note, ...(limit === undefined ? {} : { character_limit: limit }) };
  };
  const put = (limit) => writeFileSync(file, stringifyYaml(planOf(limit)));
  const textOf = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
  const packetAt = (id, k = 1) => textOf(join(d9, "legs", id, String(k), "packet.md"));
  const draftOf = () => textOf(join(d9, "draft.md"));
  const shareAt = (limit) => {
    put(limit);
    return characterShare(readReaderPath(f9));
  };
  for (const value of [0, -5, 1.5, "many", "1500", null]) {
    put(value);
    const read = readReaderPath(f9).refusals ?? [];
    ok(
      read.length === 1 && read[0] === "its `character_limit` is not a whole number above zero",
      `the reader does not refuse the character_limit ${JSON.stringify(value)}, naming the key: ${read}`,
    );
  }
  ok(
    shareAt(1500) === 177 && shareAt(undefined) === null && shareAt(795) === 0 && shareAt(796) === 1,
    `the shares of 1500, no limit, 795 and 796 are not 177, null, 0 and 1: ${[1500, undefined, 795, 796].map(shareAt)}`,
  );
  ok(
    unwrittenLength(readReaderPath(f9)) === 784 && lengthOf("a\u{1F600}") === 2,
    `the fixed text is not 784 characters long, or an emoji is counted twice: ${unwrittenLength(readReaderPath(f9))}`,
  );
  const allFixed = planOf(1);
  for (const s of allFixed.stretches) s.holds = s.holds.map((l) => ({ id: l.id, statement: l.statement, fixed: true }));
  writeFileSync(file, stringifyYaml(allFixed));
  ok(characterShare(readReaderPath(f9)) === null, "a plan whose every Leg is fixed gives a share to a Leg");
  // A LIMIT THAT LEAVES NO ROOM: one line, no call and no file.
  for (const [limit, args] of [
    [700, ["write"]],
    [700, ["write", "--leg", "bravo"]],
    [795, ["write"]],
  ]) {
    put(limit);
    const none = run(r9, args);
    const said = refusedIn(none);
    ok(
      none.status === 1 &&
        said.length === 1 &&
        said[0].includes(`\`character_limit\` of ${limit} characters`) &&
        said[0].includes("holds 784") &&
        none.calls.length === 0 &&
        !existsSync(d9),
      `${args.join(" ")} under a limit of ${limit} is not refused in one line with no call: ${none.status} ${none.stderr}`,
    );
  }
  put(1500);
  const out = run(r9, ["write"]);
  ok(
    out.status === 0 &&
      out.calls.length === 4 &&
      WRITTEN.every((id) => packetAt(id).split(SAID).length === 2 && !packetAt(id).includes(FREE)),
    `each of the four Packets does not hold the share of 177 once and in place of the open length: ${out.status} ${out.stderr}`,
  );
  // The sentence on a short sentence standing alone goes to no Leg with a share (kogaki#2148).
  const instructionOf = (text) => text.split("\n").find((l) => l.includes("Write the part for statement")) ?? "";
  ok(
    WRITTEN.every((id) => instructionOf(packetAt(id)) && !packetAt(id).includes(SHORT)),
    "the Packet of a Leg with a share holds the sentence on a short sentence standing alone",
  );
  ok(
    WRITTEN.every((id) => instructionOf(packetAt(id)) && !instructionOf(packetAt(id)).includes("  ")),
    "the instruction of a Packet with a share holds two spaces in a row",
  );
  ok(
    packetAt("charlie").includes(readFileSync(join(d9, "legs", "bravo", "1", "prose.md"), "utf8").trim()),
    "the Packet of a later Leg, holding the same share, does not hold the prose written before it",
  );
  const lengthLine = (limit) => `length: ${draftOf().length - 1} of ${limit} characters`;
  const afterDraft = (o) => o.stdout.split("\n")[o.stdout.split("\n").findIndex((l) => l.startsWith("draft: ")) + 1];
  ok(afterDraft(out) === lengthLine(1500), `write does not print the Draft's length after its path: ${out.stdout}`);
  ok(
    out.stdout.endsWith(`${join(f9, "dossier.html")}\n`),
    `the page of a plan that names a limit is not drawn: ${out.stdout.slice(-200)}`,
  );
  const chosen = run(r9, ["choose", "--leg", "echo", "--writing", "1"]);
  ok(
    afterDraft(chosen) === lengthLine(1500),
    `choose does not print the Draft's length after its path: ${chosen.stdout}`,
  );
  const states = () => statusOf(run(r9, ["status"]));
  const before = states();
  ok(
    WRITTEN.every((id) => before[id] === "written") && FIXED.every((id) => before[id] === "fixed"),
    `status after write under a limit: ${JSON.stringify(before)}`,
  );
  // A CHANGED LIMIT, AND ONE TAKEN AWAY: every Leg the Writer wrote is to be written.
  for (const limit of [1600, undefined]) {
    put(limit);
    const s = states();
    ok(
      WRITTEN.every((id) => s[id].startsWith("to be written")) &&
        FIXED.every((id) => s[id] === "fixed") &&
        ["bravo", "delta"].every((id) => s[id].includes("its share of the character limit changed")),
      `with the limit now ${limit} a written Leg is not to be written for its share: ${JSON.stringify(s)}`,
    );
  }
  const free = run(r9, ["write"]);
  ok(
    free.status === 0 &&
      !/^length:/m.test(free.stdout) &&
      WRITTEN.every((id) => packetAt(id, 2).includes(FREE) && !packetAt(id, 2).includes("characters, spaces included")),
    `with no limit write prints a length, or a Packet does not leave the length open: ${free.status} ${free.stdout}`,
  );
  ok(
    WRITTEN.every((id) => instructionOf(packetAt(id, 2)).split(SHORT).length === 2),
    "the Packet of a Leg with no share does not hold the sentence on a short sentence standing alone once",
  );
}

// ---- a plan of a series (kogaki#2131): its Passages are found in the folder that holds the plans folder ----
{
  const { r, folder } = root("series");
  const columns = join(r, "plans", "columns");
  mkdirSync(columns);
  renameSync(folder, join(columns, "001_fixture"));
  const at = join(columns, "001_fixture");
  const textOf = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
  const checked = run(r, ["check"], {}, "columns/1");
  ok(
    checked.status === 0 &&
      checked.stdout.includes("alpha") &&
      checked.stdout.endsWith(`${join(at, "dossier.html")}\n`),
    `check over columns/1 finds its Passages and draws its page: ${checked.status} ${checked.stdout}${checked.stderr}`,
  );
  ok(
    textOf(join(at, "dossier.html")).includes("Mountains decide more than kings do."),
    "the page of a plan of a series holds the text of a Passage",
  );
  const wrote = run(r, ["write", "--leg", "alpha"], {}, "columns/1");
  ok(
    wrote.status === 0 &&
      textOf(join(at, "draft", "legs", "alpha", "1", "packet.md")).includes(PASSAGES.geography_first),
    `write over columns/1 puts the Passage's text into the Packet: ${wrote.status} ${wrote.stderr}`,
  );
  const bare = run(r, ["check"]);
  ok(
    bare.status === 2 && bare.stderr.includes("carries the number 1"),
    `a bare number reaches no plan of a series: ${bare.status} ${bare.stderr}`,
  );
  // With no KOGAKI_PLANS_DIR the plan is named by its file, and the folder named plans holds the series.
  const env = { ...process.env, KOGAKI_RS_UNITS: NO_UNITS };
  delete env.KOGAKI_PLANS_DIR;
  const file = join(at, "document-plan.yaml");
  const byFile = spawnSync(process.execPath, ["src/reader-path.mjs", "check", "--plan", file], {
    encoding: "utf8",
    env,
  });
  const before = process.env.KOGAKI_PLANS_DIR;
  for (const [plans, folder, holder] of [
    ["/x/plans", "/x/plans/001_a", "/x"],
    ["/x/plans", "/x/plans/columns/001_a", "/x"],
    ["/x/plans", "/x/plans/plans/001_a", "/x"],
    ["/x/stock", "/x/stock/columns/001_a", "/x"],
    ["/x/plans/stock", "/x/plans/stock/001_a", "/x/plans"],
    [null, "/x/plans/001_a", "/x"],
    [null, "/x/plans/columns/001_a", "/x"],
  ]) {
    if (plans === null) delete process.env.KOGAKI_PLANS_DIR;
    else process.env.KOGAKI_PLANS_DIR = plans;
    ok(rootOf(folder) === holder, `over the plans folder ${plans}, ${folder} is held by ${holder}: ${rootOf(folder)}`);
  }
  if (before === undefined) delete process.env.KOGAKI_PLANS_DIR;
  else process.env.KOGAKI_PLANS_DIR = before;
  ok(byFile.status === 0, `check over the file of a plan of a series finds its Passages: ${byFile.stderr}`);
}

rmSync(base, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`reader-path: ${cases} case(s) pass`);
