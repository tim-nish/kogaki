// reader-path/file — the one reader of a ReaderPath, `reader-path.yaml` in a plan's folder (kogaki#2064): Sections in
// order, each a title and its Legs, each Leg an id, a Statement and, once one is chosen, the slug of a Passage under
// `corpus/passages/` (kogaki#2103). A Leg's number is its place in the file. No model call is made here.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseYaml } from "../yaml.mjs";

export const READER_PATH_FILE = "reader-path.yaml";
const SECTION_KEYS = ["title", "legs"];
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

// Every refusal of a parsed ReaderPath, each naming what it found; an empty list where it is whole.
function refusals(doc, root) {
  if (!isMap(doc) || !Array.isArray(doc.sections) || !doc.sections.length)
    return ["the file holds no `sections` list with a Section in it"];
  const out = [];
  const stray = Object.keys(doc).filter((k) => k !== "sections");
  if (stray.length) out.push(`the file carries keys other than \`sections\`: ${stray.join(", ")}`);
  const seen = new Set();
  doc.sections.forEach((s, i) => {
    const at = `Section ${i + 1}`;
    if (!isMap(s)) return out.push(`${at} is not a map`);
    const extra = Object.keys(s).filter((k) => !SECTION_KEYS.includes(k));
    if (extra.length) out.push(`${at} carries keys other than title and legs: ${extra.join(", ")}`);
    if (!isText(s.title)) out.push(`${at} has no \`title\``);
    if (!Array.isArray(s.legs) || !s.legs.length) return out.push(`${at} (${s.title ?? "no title"}) has no Leg`);
    s.legs.forEach((l, j) => {
      const where = `${at}, Leg ${j + 1}${isMap(l) && isText(l.id) ? ` (${l.id})` : ""}`;
      if (!isMap(l)) return out.push(`${where} is not a map`);
      for (const k of LEG_NEEDS) if (!isText(l[k])) out.push(`${where} has no \`${k}\``);
      if (Object.hasOwn(l, "passage") && !isText(l.passage)) out.push(`${where}: its \`passage\` names no slug`);
      const more = Object.keys(l).filter((k) => !LEG_KEYS.includes(k));
      if (more.length) out.push(`${where} carries keys other than id, statement and passage: ${more.join(", ")}`);
      if (isText(l.id) && !SNAKE.test(l.id)) out.push(`${where}: the id ${l.id} is not one snake_case word`);
      if (isText(l.id) && seen.has(l.id)) out.push(`${where}: the id ${l.id} is found twice`);
      if (isText(l.id)) seen.add(l.id);
      if (isText(l.passage) && !existsSync(passagePath(root, l.passage)))
        out.push(`${where}: the passage ${l.passage} names no file under corpus/passages/`);
    });
  });
  return out;
}

// READ THE READERPATH of the plan whose folder is `folder`: `{ sections, legs }`, each Leg carrying its `number`,
// `section` index, Statement and Passage slug, null where none is chosen; `{ absent: true }` where the folder holds no
// file; or `{ refusals }`.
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
  const sections = doc.sections.map((s, i) => ({
    title: s.title.trim(),
    legs: s.legs.map((l) => {
      const leg = {
        id: l.id,
        statement: l.statement.trim(),
        passage: l.passage ?? null,
        section: i,
        number: legs.length + 1,
      };
      legs.push(leg);
      return leg;
    }),
  }));
  return { sections, legs };
}
