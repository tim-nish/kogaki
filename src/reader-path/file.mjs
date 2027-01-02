// reader-path/file — the one reader of a ReaderPath, held in the plan's one file `document-plan.yaml` (kogaki#2064,
// kogaki#2134): Stretches in order, each an id, a title it may leave out (kogaki#2130) and the Legs and Stretches it
// holds (kogaki#2104), each Leg an id, a Statement and, once one is chosen, the slug of a Passage of the plan's
// MoveSource, the folder `move_source` names under `move-sources/` (kogaki#2103, kogaki#2126), or `fixed: true` in a
// Passage's place (kogaki#2128). A Leg's number is its place in reading order through the whole file. The file may hold
// `closing_note`, one line the Draft ends with (kogaki#2119), and `character_limit`, the characters the whole Draft may
// hold (kogaki#2135), and `passage_uses`, how many Legs may use one Passage (kogaki#2140). The MoveSource and a Statement
// may have no value yet (kogaki#2134). The keys of the RS part are read by src/document-plan/file.mjs.
// No model call is made here.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { DOCUMENT_PLAN_FILE, PLANS_DIR, plansDir } from "../document-plan/place.mjs";
import { parseYaml } from "../yaml.mjs";

// The keys of a plan's RS part, in the order a command that adds one writes them.
export const RS_KEYS = Object.freeze(["order", "connections", "shared_roles", "role_tree"]);
const TOP_KEYS = ["move_source", "stretches", "closing_note", "character_limit", "passage_uses", ...RS_KEYS];
const MOVE_SOURCES = "move-sources";
const STRETCH_KEYS = ["id", "title", "holds"];
const LEG_KEYS = ["id", "statement", "passage", "fixed"];
const SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
// A key left out or given no value: the part of the plan it names is not written yet (kogaki#2134).
const isEmpty = (v) => v === undefined || v === null || v === "";
const isCount = (v) => Number.isSafeInteger(v) && v > 0;
const isLine = (v) => isText(v) && !v.trim().includes("\n");

// The folder that holds the plans folder, read from a plan's folder in the plans folder or in a series of it.
export function rootOf(folder) {
  const above = dirname(folder);
  const isPlans = (dir) => resolve(dir) === resolve(plansDir());
  const inSeries =
    !isPlans(above) &&
    (isPlans(dirname(above)) || (basename(above) !== PLANS_DIR && basename(dirname(above)) === PLANS_DIR));
  return dirname(inSeries ? dirname(above) : above);
}
// Where the Passage named by `slug` stands in the MoveSource named by `source`.
export const passagePath = (root, source, slug) => join(root, MOVE_SOURCES, source, `${slug}.md`);
// Where the table listing the Passages of the MoveSource named by `source` stands.
export const indexPath = (root, source) => join(root, MOVE_SOURCES, source, "INDEX.md");
// The rows of that table, `| <number> | <slug> | ... |`, in the order of their numbers.
export function indexRows(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const m = /^\|\s*(\d+)\s*\|\s*([^|\s]+)\s*\|/.exec(line);
    if (m) rows.push({ number: Number(m[1]), slug: m[2] });
  }
  return rows.sort((a, b) => a.number - b.number);
}
// The names standing directly in a folder, none where it does not stand; a name with a path in it is never one.
const namesIn = (dir) => (existsSync(dir) ? readdirSync(dir) : []);
// The MoveSource `name` with the names of its files, or null where no folder directly under `move-sources/` has it.
function moveSource(root, name) {
  const at = join(root, MOVE_SOURCES);
  if (!namesIn(at).includes(name) || !statSync(join(at, name)).isDirectory()) return null;
  return { name, files: namesIn(join(at, name)) };
}

// A Passage's text: the file's lines after its header, the header ending at the first blank line.
export function passageText(path) {
  const lines = readFileSync(path, "utf8").split("\n");
  const blank = lines.findIndex((l) => l.trim() === "");
  return lines
    .slice(blank < 0 ? lines.length : blank + 1)
    .join("\n")
    .trim();
}

// A Stretch's label: its number at the top level, then by turns a letter and a number for each Stretch it stands in.
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const letter = (i) => (i < 26 ? LETTERS[i] : letter(Math.floor(i / 26) - 1) + LETTERS[i % 26]);
const labelAt = (above, i, depth) => `${above}${depth % 2 ? letter(i) : i + 1}`;
// A member is a Stretch where it carries `holds`, and a Leg otherwise.
const isStretch = (m) => isMap(m) && Object.hasOwn(m, "holds");

// Every refusal of one Leg, at `where`; `source` is the plan's MoveSource, or null where the file names none.
function legRefusals(l, where, source) {
  const out = [];
  if (!isText(l.id)) out.push(`${where} has no \`id\``);
  if (!isEmpty(l.statement) && !isText(l.statement)) out.push(`${where}: its \`statement\` is not non-empty text`);
  if (Object.hasOwn(l, "passage") && !isText(l.passage)) out.push(`${where}: its \`passage\` names no slug`);
  if (Object.hasOwn(l, "fixed") && l.fixed !== true) out.push(`${where}: its \`fixed\` is not \`true\``);
  if (l.fixed === true && Object.hasOwn(l, "passage"))
    out.push(`${where} holds both \`fixed\` and \`passage\`; a fixed Leg names no Passage`);
  const more = Object.keys(l).filter((k) => !LEG_KEYS.includes(k));
  if (more.length) out.push(`${where} carries keys other than id, statement, passage and fixed: ${more.join(", ")}`);
  if (source && isText(l.passage) && !source.files.includes(`${l.passage}.md`))
    out.push(`${where}: the passage ${l.passage} names no file under ${MOVE_SOURCES}/${source.name}/`);
  return out;
}

// Every refusal of one Stretch and of what it holds, at `at`; `seen` gathers the ids met so far.
function stretchRefusals(s, at, source, seen) {
  if (!isMap(s)) return [`${at} is not a map`];
  const out = [];
  const extra = Object.keys(s).filter((k) => !STRETCH_KEYS.includes(k));
  if (extra.length) out.push(`${at} carries keys other than id, title and holds: ${extra.join(", ")}`);
  if (Object.hasOwn(s, "title") && !isText(s.title)) out.push(`${at}: its \`title\` is not non-empty text`);
  if (!Array.isArray(s.holds) || !s.holds.length) return [...out, `${at} holds no Leg and no Stretch`];
  s.holds.forEach((m, j) => {
    const named = isMap(m) && isText(m.id) ? ` (${m.id})` : "";
    const where = `${at}, member ${j + 1}${named}`;
    if (!isMap(m)) return out.push(`${where} is not a map`);
    out.push(...idRefusals(m, where, seen));
    out.push(...(isStretch(m) ? stretchRefusals(m, where, source, seen) : legRefusals(m, where, source)));
  });
  return out;
}

// The refusals of a member's id: one snake_case word, found once among all Legs and Stretches.
function idRefusals(m, where, seen) {
  if (!isText(m.id)) return isStretch(m) ? [`${where} has no \`id\``] : [];
  const out = [];
  if (!SNAKE.test(m.id)) out.push(`${where}: the id ${m.id} is not one snake_case word`);
  if (seen.has(m.id)) out.push(`${where}: the id ${m.id} is found twice`);
  seen.add(m.id);
  return out;
}

// The refusal of a ReaderPath's `move_source`, or null where it names a MoveSource or has no value.
function moveSourceRefusal(doc, root) {
  if (isEmpty(doc.move_source)) return null;
  if (!isLine(doc.move_source)) return "its `move_source` is not one non-empty line of text";
  const name = doc.move_source.trim();
  return moveSource(root, name) ? null : `its \`move_source\` names no folder ${MOVE_SOURCES}/${name}/`;
}

// Every refusal of a parsed ReaderPath, each naming what it found; an empty list where it is whole.
function refusals(doc, root) {
  if (isMap(doc) && Object.hasOwn(doc, "sections"))
    return ["the file holds `sections`; a ReaderPath holds `stretches`, each an id, a title and what it `holds`"];
  if (!isMap(doc) || !Array.isArray(doc.stretches) || !doc.stretches.length)
    return ["the file holds no `stretches` list with a Stretch in it"];
  const out = [];
  const stray = Object.keys(doc).filter((k) => !TOP_KEYS.includes(k));
  if (stray.length)
    out.push(
      `the file carries keys other than ${TOP_KEYS.map((k) => `\`${k}\``).join(", ")}: ${stray.map((k) => `\`${k}\``).join(", ")}`,
    );
  if (Object.hasOwn(doc, "closing_note") && !isLine(doc.closing_note))
    out.push("its `closing_note` is not one non-empty line of text");
  if (Object.hasOwn(doc, "character_limit") && !isCount(doc.character_limit))
    out.push("its `character_limit` is not a whole number above zero");
  if (Object.hasOwn(doc, "passage_uses") && ![1, 2].includes(doc.passage_uses))
    out.push("its `passage_uses` is not 1 or 2");
  const unnamed = moveSourceRefusal(doc, root);
  if (unnamed) out.push(unnamed);
  // With no MoveSource there is no folder to look a Passage up in.
  const source = unnamed || isEmpty(doc.move_source) ? null : moveSource(root, doc.move_source.trim());
  const seen = new Set();
  doc.stretches.forEach((s, i) => {
    const at = `Stretch ${i + 1}${isMap(s) && isText(s.id) ? ` (${s.id})` : ""}`;
    if (isMap(s) && !isStretch(s)) return out.push(`${at} holds no Leg and no Stretch`);
    if (isMap(s)) out.push(...idRefusals(s, at, seen));
    out.push(...stretchRefusals(s, at, source, seen));
  });
  return out;
}

// One Stretch as read: `{ kind, id, label, title, members, top, depth }`, `title` null where it has none,
// its Legs pushed onto `legs` in reading order.
function readStretch(s, label, top, depth, legs) {
  const stretch = { kind: "stretch", id: s.id, label, title: s.title?.trim() ?? null, top, depth, members: [] };
  let held = 0;
  for (const m of s.holds) {
    if (isStretch(m)) {
      stretch.members.push(readStretch(m, labelAt(label, held++, depth + 1), top, depth + 1, legs));
      continue;
    }
    const leg = {
      kind: "leg",
      id: m.id,
      statement: (m.statement ?? "").trim(),
      passage: m.passage ?? null,
      fixed: m.fixed === true,
      number: legs.length + 1,
      stretch: label,
      top,
    };
    legs.push(leg);
    stretch.members.push(leg);
  }
  return stretch;
}

// Every Stretch under `stretches`, at any depth, in reading order.
export const allStretches = (stretches) =>
  stretches.flatMap((s) => [s, ...allStretches(s.members.filter((m) => m.kind === "stretch"))]);

// The Legs a Stretch holds at any depth, in reading order.
export const legsUnder = (s) => s.members.flatMap((m) => (m.kind === "leg" ? [m] : legsUnder(m)));

// THE READERPATH A PARSED PLAN FILE `doc` HOLDS, the plan's folder `folder`: `{ stretches, legs, tops, move_source,
// closing_note, character_limit, passage_uses }`, where
// `stretches` is the tree of Stretches and Legs, each Leg carrying its `number`, the `stretch` label it stands in directly, the index `top` of
// its top-level Stretch, its Statement, "" where none is written, its Passage slug, null where none is chosen, and
// whether it is `fixed`, and `tops` lists each top-level Stretch's id, its title and every Leg under it, `move_source`
// is the MoveSource's name, null where none is given, and `closing_note` is that line and `character_limit` that number,
// each null where the file holds none, and `passage_uses` is 1 where the file holds none; or `{ refusals }`.
export function readerPathFrom(doc, folder) {
  const bad = refusals(doc, rootOf(folder));
  if (bad.length) return { refusals: bad };
  const legs = [];
  const stretches = doc.stretches.map((s, i) => readStretch(s, labelAt("", i, 0), i, 0, legs));
  const tops = stretches.map((s) => ({ id: s.id, title: s.title, legs: legsUnder(s) }));
  const closing_note = Object.hasOwn(doc, "closing_note") ? doc.closing_note.trim() : null;
  const move_source = isEmpty(doc.move_source) ? null : doc.move_source.trim();
  const character_limit = doc.character_limit ?? null;
  const passage_uses = doc.passage_uses ?? 1;
  return { stretches, legs, tops, move_source, closing_note, character_limit, passage_uses };
}

// READ THE READERPATH of the plan whose folder is `folder`, as `readerPathFrom` answers; `{ absent: true }` where the
// folder holds no plan file.
export function readReaderPath(folder) {
  const path = join(folder, DOCUMENT_PLAN_FILE);
  if (!existsSync(path)) return { absent: true };
  let doc;
  try {
    doc = parseYaml(readFileSync(path, "utf8"), DOCUMENT_PLAN_FILE);
  } catch (e) {
    return { refusals: [e.message] };
  }
  return readerPathFrom(doc, folder);
}
