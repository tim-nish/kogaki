// rs/file — the one reader of an RS file under rs/ (kogaki#1970, kogaki#1991): the engine's record, its sources carrying
// a cite each, or one statement beside `rests_on` (kogaki#1975), and under `discarded` the top Relations its reading
// gave that the file does not keep. The engine's check reads the Roles, the Relations and `considered`; the rules here
// are Kogaki's own. The ApexRelation and the depth are derived, never stored.
import { readFileSync } from "node:fs";
import { refusalOf } from "../record-schema.mjs";
import { SNAKE_WORD } from "../record-schema/formats.mjs";
import { topsOf } from "../record-schema/rs-file.mjs";
import { parseYaml } from "../yaml.mjs";
import { engineCheck, engineRecordOf } from "./engine.mjs";

export const FILE_KEYS = Object.freeze(["sources", "roles", "relations", "considered"]);
export const RESTS_ON = "rests_on";
// THE TOP RELATIONS THE READING GAVE AND THE FILE DOES NOT KEEP, for the maintainer to review what the file was read
// from: each its name, its depth, its sentence with every Role's name written in, the source's words that state it,
// its Roles with the source's words for them, the Relations under it and the reading's reason it joined no other.
// Nothing reads them but the page.
export const DISCARDED = "discarded";
export { SNAKE_WORD, topsOf };
const BRACED = /\{([^{}]*)\}/g;

// An element's general name, its sentence, and the sources its Target names.
export const nameOf = (el) => el.abstraction.name;
export const holdsOf = (el) => el.abstraction.holds;
export const sourcesOf = (el) => el.target.map((e) => e.text);

// The depth of a Relation: 1 with `between`, one more than the deeper of its two with `relates`.
export function depthOf(record, id) {
  const byId = new Map(record.relations.map((c) => [c.id, c]));
  const depth = (cid) => {
    const c = byId.get(cid);
    return c.between ? 1 : 1 + Math.max(...c.relates.map(depth));
  };
  return depth(id);
}

// A Relation's sentence with the name of each of its two, Roles or Relations, in place of its id.
export function sentenceOf(record, relation) {
  const names = new Map([...record.roles, ...record.relations].map((e) => [e.id, nameOf(e)]));
  return holdsOf(relation).replace(BRACED, (m, id) => (names.has(id) ? names.get(id) : m));
}

// The Relations under one, itself first.
export function relationsUnder(record, id) {
  const byId = new Map(record.relations.map((c) => [c.id, c]));
  const out = [];
  const walk = (cid) => {
    if (out.includes(cid)) return;
    out.push(cid);
    for (const r of byId.get(cid).relates || []) walk(r);
  };
  walk(id);
  return out.map((cid) => byId.get(cid));
}

// KOGAKI'S OWN REFUSAL OF AN RS FILE (kogaki#1970, kogaki#1991), the first one met, or null: what
// schema/rs-file.schema.json states and the rules listed beside it. `oneApex: false` leaves out the rule that one
// Relation is named by no other. The id of a Role or a Relation, and what a Relation's sentence writes in braces, are
// the engine's.
export const rsRefusal = (record, at, { oneApex = true } = {}) =>
  refusalOf("rs-file", record, at, {}, { skip: oneApex ? [] : ["one-relation-named-by-no-other"] });

// THE REFUSALS OF ONE RECORD: the engine's lines, each after `<at>: `, then Kogaki's own refusal.
export function refusalsOf(record, at) {
  const lines = engineCheck(engineRecordOf(record)).map((l) => `${at}: ${l}`);
  const own = rsRefusal(record, at);
  return own ? [...lines, own] : lines;
}

// READ ONE RS FILE: `{ record, apex, depth }` or `{ error, errors }`, each error naming the file and the entry.
export function readRs(path, at = path) {
  let record;
  try {
    record = parseYaml(readFileSync(path, "utf8"), at);
  } catch (e) {
    return { error: `${at}: ${e.message}`, errors: [`${at}: ${e.message}`] };
  }
  const errors = refusalsOf(record, at);
  if (errors.length) return { error: errors.join("; "), errors };
  const [apex] = topsOf(record);
  return { record, apex, depth: depthOf(record, apex.id) };
}
