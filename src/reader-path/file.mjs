// reader-path/file — the one reader of a ReaderPath, `reader-path.yaml` in a plan's folder (kogaki#2064): Stretches in
// order, each an id, a title and the Legs and Stretches it holds (kogaki#2104), each Leg an id, a Statement and, once
// one is chosen, the slug of a Passage under `corpus/passages/` (kogaki#2103). A Leg's number is its place in reading
// order through the whole file. Beside `stretches` the file may hold `closing_note`, one line the Draft ends with
// (kogaki#2119). No model call is made here.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseYaml } from "../yaml.mjs";

export const READER_PATH_FILE = "reader-path.yaml";
const TOP_KEYS = ["stretches", "closing_note"];
const STRETCH_KEYS = ["id", "title", "holds"];
const LEG_KEYS = ["id", "statement", "passage"];
const LEG_NEEDS = ["id", "statement"];
const SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";

// The folder `plans/` stands in, read from a plan's folder.
export const rootOf = (folder) => dirname(dirname(folder));
// Where the Passage named by `slug` stands.
export const passagePath = (root, slug) => join(root, "corpus", "passages", `${slug}.md`);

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

// Every refusal of one Leg, at `where`.
function legRefusals(l, where, root) {
  const out = [];
  for (const k of LEG_NEEDS) if (!isText(l[k])) out.push(`${where} has no \`${k}\``);
  if (Object.hasOwn(l, "passage") && !isText(l.passage)) out.push(`${where}: its \`passage\` names no slug`);
  const more = Object.keys(l).filter((k) => !LEG_KEYS.includes(k));
  if (more.length) out.push(`${where} carries keys other than id, statement and passage: ${more.join(", ")}`);
  if (isText(l.passage) && !existsSync(passagePath(root, l.passage)))
    out.push(`${where}: the passage ${l.passage} names no file under corpus/passages/`);
  return out;
}

// Every refusal of one Stretch and of what it holds, at `at`; `seen` gathers the ids met so far.
function stretchRefusals(s, at, root, seen) {
  if (!isMap(s)) return [`${at} is not a map`];
  const out = [];
  const extra = Object.keys(s).filter((k) => !STRETCH_KEYS.includes(k));
  if (extra.length) out.push(`${at} carries keys other than id, title and holds: ${extra.join(", ")}`);
  if (!isText(s.title)) out.push(`${at} has no \`title\``);
  if (!Array.isArray(s.holds) || !s.holds.length) return [...out, `${at} holds no Leg and no Stretch`];
  s.holds.forEach((m, j) => {
    const named = isMap(m) && isText(m.id) ? ` (${m.id})` : "";
    const where = `${at}, member ${j + 1}${named}`;
    if (!isMap(m)) return out.push(`${where} is not a map`);
    out.push(...idRefusals(m, where, seen));
    out.push(...(isStretch(m) ? stretchRefusals(m, where, root, seen) : legRefusals(m, where, root)));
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

// Every refusal of a parsed ReaderPath, each naming what it found; an empty list where it is whole.
function refusals(doc, root) {
  if (isMap(doc) && Object.hasOwn(doc, "sections"))
    return ["the file holds `sections`; a ReaderPath holds `stretches`, each an id, a title and what it `holds`"];
  if (!isMap(doc) || !Array.isArray(doc.stretches) || !doc.stretches.length)
    return ["the file holds no `stretches` list with a Stretch in it"];
  const out = [];
  const stray = Object.keys(doc).filter((k) => !TOP_KEYS.includes(k));
  if (stray.length)
    out.push(`the file carries keys other than \`stretches\` and \`closing_note\`: ${stray.join(", ")}`);
  if (Object.hasOwn(doc, "closing_note") && !(isText(doc.closing_note) && !doc.closing_note.trim().includes("\n")))
    out.push("its `closing_note` is not one non-empty line of text");
  const seen = new Set();
  doc.stretches.forEach((s, i) => {
    const at = `Stretch ${i + 1}${isMap(s) && isText(s.id) ? ` (${s.id})` : ""}`;
    if (isMap(s) && !isStretch(s)) return out.push(`${at} holds no Leg and no Stretch`);
    if (isMap(s)) out.push(...idRefusals(s, at, seen));
    out.push(...stretchRefusals(s, at, root, seen));
  });
  return out;
}

// One Stretch as read: `{ kind, id, label, title, members, top, depth }`, its Legs pushed onto `legs` in reading order.
function readStretch(s, label, top, depth, legs) {
  const stretch = { kind: "stretch", id: s.id, label, title: s.title.trim(), top, depth, members: [] };
  let held = 0;
  for (const m of s.holds) {
    if (isStretch(m)) {
      stretch.members.push(readStretch(m, labelAt(label, held++, depth + 1), top, depth + 1, legs));
      continue;
    }
    const leg = {
      kind: "leg",
      id: m.id,
      statement: m.statement.trim(),
      passage: m.passage ?? null,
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

// READ THE READERPATH of the plan whose folder is `folder`: `{ stretches, legs, tops, closing_note }`, where `stretches` is the tree
// of Stretches and Legs, each Leg carrying its `number`, the `stretch` label it stands in directly, the index `top` of
// its top-level Stretch, its Statement and its Passage slug, null where none is chosen, and `tops` lists each
// top-level Stretch's title and every Leg under it, and `closing_note` is that line, null where the file holds none;
// `{ absent: true }` where the folder holds no file; or
// `{ refusals }`.
export function readReaderPath(folder) {
  const path = join(folder, READER_PATH_FILE);
  if (!existsSync(path)) return { absent: true };
  let doc;
  try {
    doc = parseYaml(readFileSync(path, "utf8"), READER_PATH_FILE);
  } catch (e) {
    return { refusals: [e.message] };
  }
  const bad = refusals(doc, rootOf(folder));
  if (bad.length) return { refusals: bad };
  const legs = [];
  const stretches = doc.stretches.map((s, i) => readStretch(s, labelAt("", i, 0), i, 0, legs));
  const tops = stretches.map((s) => ({ title: s.title, legs: legsUnder(s) }));
  const closing_note = Object.hasOwn(doc, "closing_note") ? doc.closing_note.trim() : null;
  return { stretches, legs, tops, closing_note };
}
