// document-plan/legs — a DocumentPlan read as Legs, one for each RS in its order, and the ParagraphPlan file
// /paragraph-plan writes from them (kogaki#1996). No model call is made here.
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { planLegEntries, planLegRefusal, sha256 } from "../compose/record.mjs";
import { nameOf, readRs, sentenceOf } from "../rs/file.mjs";
import { legRows, legSentences, legSymbolSentences } from "../structure-mapping/arguments.mjs";
import { parseYaml, stringifyYaml } from "../yaml.mjs";
import { readDocumentPlan } from "./file.mjs";
import { paragraphPlanFile, paragraphPlanMovesFile, paragraphPlanNumbers, planFolder, planPathOf } from "./place.mjs";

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

// THE STRUCTURE A LEG'S PACKET IS RENDERED FROM, and the one a reading of the Leg's Senses is handed the table of: the
// RS file's, each Role's sentence opening with the words its sources have for the Role, and each Relation under its
// name.
const wordsOf = (role) => role.target.flatMap((e) => e.words).join(", ");
export function packetStructureOfRs(record) {
  const structure = structureOfRs(record);
  return {
    ...structure,
    roles: structure.roles.map((r, i) => ({ ...r, context: `${wordsOf(record.roles[i])}: ${r.context}` })),
    relations: structure.relations.map((c, i) => ({ ...c, name: nameOf(record.relations[i]) })),
  };
}

// READ A DOCUMENTPLAN AS LEGS, the plan at `<root>/plans/<number>_<label>/document-plan.yaml`, named by its number or
// by that path, and its RS files at `<root>/rs/`:
// `{ name, number, folder, root, path, at, text, plan, top, legs, sentences, readings, structures, records }` or
// `{ error }`. `readings` holds, per Leg, what a reading of its Senses is handed: the sentences in symbols and the table.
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
  const readings = [];
  for (const rs of read.plan.order) {
    const file = join(root, "rs", `${rs}.yaml`);
    if (!existsSync(file)) return { error: `the RS ${rs} has no file ${at(file)}` };
    const r = readRs(file, at(file));
    if (r.error) return { error: `the RS ${rs}: ${r.error}` };
    texts.push(readFileSync(file, "utf8"));
    const structure = structureOfRs(r.record);
    legs.push({ leg_id: rs, relation: r.apex.id, text: sentenceOf(r.record, r.apex), claims: [] });
    sentences.push(legSentences(structure, r.apex.id));
    // What a reading of the Leg's Senses is handed: its sentences in symbols, and the table its Packet carries.
    const packet = packetStructureOfRs(r.record);
    readings.push({ sentences: legSymbolSentences(packet, r.apex.id), table: legRows(packet, r.apex.id) });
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
    readings,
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

// THE MOVE EACH LEG WAS FITTED TO, written for a person who reviews the article: the file
// `paragraph-plan-<n>.moves.yaml` beside `paragraph-plan-<n>.yaml`. Its record is `version` "1", `paragraph_plan` (the
// hash of that ParagraphPlan file's text) and `legs`, one per RS in the plan's order: `leg_id` and, where a Move was
// fitted, `move`, `met` and `compared`, with `pinned: true` where the Move was named for the Leg at the start and not
// chosen for it. A Packet is built from the ParagraphPlan file alone; `section` of /draft
// copies the Move's id from this one into the debugging file of a Leg's Packet (src/draft/packet-debug.mjs).
const MOVES_KEYS = ["version", "paragraph_plan", "legs"];
const MOVES_HEADER = [
  "The Move each Leg of the ParagraphPlan file beside this one was fitted to, for a person's reading: under every RS",
  "of the DocumentPlan, in its order, the Move's id, and how many of the Edges compared the Leg's sentences met. A Leg",
  "fitted to no Move carries its id alone. `pinned: true` marks a Move a person named for the Leg at the start, where",
  "every other was chosen for its Leg by the Edges met. /paragraph-plan writes it with the ParagraphPlan file and names that file's",
  "hash. No Packet is built from it.",
].join(" ");

export const paragraphPlanMovesPathOfPlan = (read, n) => join(read.folder, paragraphPlanMovesFile(n));

// `legs` are `{ leg_id }`, with `move`, `met` and `compared` where a Move was fitted, and `pinned` where it was named.
export function planMovesRecord({ paragraphPlanText, legs }) {
  return {
    version: "1",
    paragraph_plan: { sha256: sha256(paragraphPlanText) },
    legs: legs.map((l) =>
      l.move
        ? {
            leg_id: l.leg_id,
            move: l.move,
            met: l.met,
            compared: l.compared,
            ...(l.pinned === true ? { pinned: true } : {}),
          }
        : { leg_id: l.leg_id },
    ),
  };
}

export function planMovesText(record) {
  return stringifyYaml(record, { width: 120, header: MOVES_HEADER });
}

// THE READ OF THAT FILE for the ParagraphPlan numbered `number` of the plan read as `read`: `{ at, moves }`, `moves`
// a Map from a Leg's id to `{ move, met, compared }` or null, `{ absent }` where no such file stands, or `{ error }`
// naming both files where the two disagree.
export function readMovesOfPlan(read, number) {
  const folderAt = dirname(read.at);
  const rel = `${folderAt}/${paragraphPlanMovesFile(number)}`;
  const planRel = `${folderAt}/${paragraphPlanFile(number)}`;
  const path = paragraphPlanMovesPathOfPlan(read, number);
  if (!existsSync(path)) return { absent: rel };
  let record;
  try {
    record = parseYaml(readFileSync(path, "utf8"), rel);
  } catch (e) {
    return { error: `the Move file ${rel} is not a YAML record this reader can read: ${e.message}` };
  }
  if (!record || typeof record !== "object" || Array.isArray(record))
    return { error: `the Move file ${rel} is not a YAML map` };
  const extra = Object.keys(record).find((k) => !MOVES_KEYS.includes(k));
  if (extra) return { error: `the Move file ${rel} carries \`${extra}\`, which its record does not declare` };
  if (String(record.version) !== "1")
    return { error: `the Move file ${rel} carries version ${JSON.stringify(record.version)}, not "1"` };
  const want = sha256(readFileSync(paragraphPlanPathOfPlan(read, number), "utf8"));
  const p = record.paragraph_plan;
  if (!p || p.sha256 !== want)
    return {
      error:
        `the Move file ${rel} was written with another ParagraphPlan: it names sha256 ${p && p.sha256}, and ` +
        `${planRel} is sha256 ${want}`,
    };
  const ids = read.legs.map((l) => l.leg_id);
  const legs = Array.isArray(record.legs) ? record.legs : [];
  const whole = (n) => Number.isInteger(n) && n >= 0;
  const bad =
    legs.length !== ids.length ||
    legs.some(
      (l, i) =>
        !l ||
        l.leg_id !== ids[i] ||
        (l.move === undefined
          ? Object.keys(l).length !== 1
          : typeof l.move !== "string" ||
            l.move === "" ||
            !whole(l.met) ||
            !whole(l.compared) ||
            (l.pinned !== undefined && l.pinned !== true) ||
            Object.keys(l).length !== (l.pinned === undefined ? 4 : 5)),
    );
  if (bad)
    return {
      error:
        `the Move file ${rel} does not carry one entry per RS in the DocumentPlan's order ${JSON.stringify(ids)}, each ` +
        "`leg_id` alone or with `move`, `met` and `compared`, and `pinned: true` where the Move was named",
    };
  return {
    at: rel,
    moves: new Map(
      legs.map((l) => [
        l.leg_id,
        l.move ? { move: l.move, met: l.met, compared: l.compared, pinned: l.pinned === true } : null,
      ]),
    ),
  };
}
