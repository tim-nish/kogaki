// document-plan/legs — a DocumentPlan read as Legs, one for each RS in its order, and the ParagraphPlan file
// /paragraph-plan writes from them (kogaki#1996). No model call is made here.
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { planLegEntries, planLegRefusal, sha256 } from "../compose/record.mjs";
import { nameOf, readRs, sentenceOf } from "../rs/file.mjs";
import { legSentences } from "../structure-mapping/arguments.mjs";
import { parseYaml, stringifyYaml } from "../yaml.mjs";
import { readDocumentPlan } from "./file.mjs";
import { paragraphPlanFile, paragraphPlanNumbers, planFolder, planPathOf } from "./place.mjs";

const KEYS = ["version", "document_plan", "legs"];
const HEADER = [
  "The paragraph plan for one article. Under every RS of the DocumentPlan in this folder, in its order: the Leg's",
  "Segments -- for each, the number of the Leg's sentence bound to it or null, its domain, and its Edges. A Leg's",
  "sentences are those of what its RS's top Relation stands over, then the top Relation's own. A Leg given no",
  "Segments carries its id alone. /paragraph-plan writes it from the DocumentPlan and its RS files and names the one",
  "hash taken over them.",
].join(" ");

// An RS file's Roles and Relations as the sentences of a Leg are read from them: each Role its name and its
// context, each Relation what it stands over and its sentence.
export const structureOfRs = (record) => ({
  roles: record.roles.map((r) => ({ id: r.id, name: nameOf(r), context: r.abstraction.context })),
  relations: record.relations.map((c) => ({
    id: c.id,
    ...(c.relates ? { relates: [...c.relates] } : { between: [...c.between] }),
    holds: c.abstraction.holds,
  })),
});

// READ A DOCUMENTPLAN AS LEGS, the plan at `<root>/plans/<number>_<label>/document-plan.yaml`, named by its number or
// by that path, and its RS files at `<root>/rs/`:
// `{ name, number, folder, root, path, at, text, plan, top, legs, sentences, structures, records }` or `{ error }`.
// `name` is the folder's name and `number` its number. A Leg is one RS: its id the RS's name, its relation the RS's
// top Relation, its text that Relation's sentence. `text` is the plan file's text and each RS file's, in the plan's
// order, the one text the ParagraphPlan's hash is taken over. `records` holds each RS file's record, and `top` names
// the top Nucleus.
export function readPlanLegs(planPath) {
  const named = planPathOf(planPath);
  if (named.error) return { error: named.error };
  const { path } = named;
  const folder = dirname(path);
  const root = dirname(dirname(folder));
  const at = (p) => relative(root, p).split("\\").join("/");
  if (!existsSync(path)) return { error: `${at(path)} does not exist` };
  const read = readDocumentPlan(path, at(path));
  if (read.error) return { error: read.error };
  const texts = [readFileSync(path, "utf8")];
  const legs = [];
  const sentences = [];
  const structures = [];
  const records = [];
  for (const rs of read.plan.order) {
    const file = join(root, "rs", `${rs}.yaml`);
    if (!existsSync(file)) return { error: `the RS ${rs} has no file ${at(file)}` };
    const r = readRs(file, at(file));
    if (r.error) return { error: `the RS ${rs}: ${r.error}` };
    texts.push(readFileSync(file, "utf8"));
    const structure = structureOfRs(r.record);
    legs.push({ leg_id: rs, relation: r.apex.id, text: sentenceOf(r.record, r.apex), claims: [] });
    sentences.push(legSentences(structure, r.apex.id));
    structures.push(structure);
    records.push(r.record);
  }
  return {
    name: basename(folder),
    number: planFolder(basename(folder)).number,
    folder,
    root,
    path,
    at: at(path),
    text: texts.join("\n"),
    plan: read.plan,
    top: read.top,
    legs,
    sentences,
    structures,
    records,
  };
}

// THE FILE'S RECORD: `version` "3", `document_plan` (the one hash, and no path: the file stands in the plan's folder),
// and `legs`, one per RS in the plan's order, each `leg_id` and, where a Move was fitted, `segments`.
export function planParagraphPlanRecord({ text, legs }) {
  return { version: "3", document_plan: { sha256: sha256(text) }, legs: planLegEntries(legs) };
}

export function planParagraphPlanText(record) {
  return stringifyYaml(record, { width: 120, header: HEADER });
}

// THE NAME A PLAN'S RUN FOLDERS CARRY under runs/: its number, which a change of label leaves standing.
export const planSlug = (read) => `plan-${read.number}`;

// The ParagraphPlan file numbered `n` of the plan read as `read`, and the number the next one written takes.
export const paragraphPlanPathOfPlan = (read, n) => join(read.folder, paragraphPlanFile(n));
export const nextParagraphPlanNumber = (read) => (paragraphPlanNumbers(read.folder).at(-1) || 0) + 1;

// THE READ OF A PARAGRAPHPLAN FILE of the DocumentPlan read as `read` (`readPlanLegs`), the one numbered `n` or, with
// no number, the highest in the folder: `{ number, path, at, record, segments }`, `{ absent }` where no such file
// stands, or `{ error }` naming both files where the two disagree.
export function readParagraphPlanOfPlan(read, n = null) {
  const number = n ?? paragraphPlanNumbers(read.folder).at(-1) ?? null;
  const folderAt = dirname(read.at);
  if (number === null) return { absent: `${folderAt}/${paragraphPlanFile("<n>")}` };
  const path = paragraphPlanPathOfPlan(read, number);
  const rel = `${folderAt}/${paragraphPlanFile(number)}`;
  if (!existsSync(path)) return { absent: rel };
  let record;
  try {
    record = parseYaml(readFileSync(path, "utf8"), rel);
  } catch (e) {
    return { error: `the ParagraphPlan file ${rel} is not a YAML record this reader can read: ${e.message}` };
  }
  if (!record || typeof record !== "object" || Array.isArray(record))
    return { error: `the ParagraphPlan file ${rel} is not a YAML map` };
  const extra = Object.keys(record).find((k) => !KEYS.includes(k));
  if (extra) return { error: `the ParagraphPlan file ${rel} carries \`${extra}\`, which its record does not declare` };
  if (String(record.version) !== "3")
    return { error: `the ParagraphPlan file ${rel} carries version ${JSON.stringify(record.version)}, not "3"` };
  const d = record.document_plan;
  if (!d || typeof d.sha256 !== "string" || Object.keys(d).length !== 1)
    return {
      error: `the ParagraphPlan file ${rel} does not carry \`document_plan\` as the \`sha256\` of the plan it was made from and nothing else`,
    };
  const want = sha256(read.text);
  if (d.sha256 !== want)
    return {
      error:
        `the ParagraphPlan file ${rel} was made from another state: it names sha256 ${d.sha256}, and ` +
        `${read.at} with its RS files is sha256 ${want} — run /paragraph-plan on this DocumentPlan again`,
    };
  const ids = read.legs.map((l) => l.leg_id);
  if (
    !Array.isArray(record.legs) ||
    record.legs.length !== ids.length ||
    record.legs.some((l, i) => !l || l.leg_id !== ids[i])
  )
    return {
      error:
        `the ParagraphPlan file ${rel} carries the Legs ${JSON.stringify((record.legs || []).map((l) => l && l.leg_id))}, ` +
        `and the DocumentPlan's order is ${JSON.stringify(ids)} — one entry per RS, in order`,
    };
  for (const l of record.legs) {
    const bad = planLegRefusal(l, `the ParagraphPlan file ${rel}, leg ${l.leg_id}`);
    if (bad) return { error: bad };
  }
  return {
    number,
    path,
    at: rel,
    record,
    segments: new Map(record.legs.map((l) => [l.leg_id, l.segments || null])),
  };
}
