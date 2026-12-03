// rs/file — the one reader of an RS file under rs/ (kogaki#1970, kogaki#1991): the engine's record, its sources carrying
// a cite each, or one statement beside `rests_on` (kogaki#1975), and under `discarded` the top Relations its reading
// gave that the file does not keep. The engine's check reads the Roles, the Relations and `considered`; the rules here
// are Kogaki's own. The ApexRelation and the depth are derived, never stored.
import { readFileSync } from "node:fs";
import { CITE } from "../unit-address.mjs";
import { parseYaml } from "../yaml.mjs";
import { engineCheck, engineRecordOf } from "./engine.mjs";

export const FILE_KEYS = Object.freeze(["sources", "roles", "relations", "considered"]);
export const RESTS_ON = "rests_on";
// THE TOP RELATIONS THE READING GAVE AND THE FILE DOES NOT KEEP, for the maintainer to review what the file was read
// from: each its name, its depth, its sentence with every Role's name written in, the source's words that state it,
// its Roles with the source's words for them, the Relations under it and the reading's reason it joined no other.
// Nothing reads them but the page.
export const DISCARDED = "discarded";
const DISCARDED_KEYS = ["name", "depth", "sentence", "words", "roles"];
const DISCARDED_MAY = ["under", "why"];
const SOURCE_KEYS = ["id", "text"];
const SOURCE_ID = /^S[1-9][0-9]*$/;
// The engine's id forms (its schema/record.schema.json), which its check does not test.
const ROLE_ID = /^r_[1-9][0-9]*$/;
const PAIR_ID = /^c_[1-9][0-9]*$/;
const JOIN_ID = /^h_[1-9][0-9]*$/;
export const SNAKE_WORD = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const BRACED = /\{([^{}]*)\}/g;

const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";

// An element's general name, its sentence, and the sources its Target names.
export const nameOf = (el) => el.abstraction.name;
export const holdsOf = (el) => el.abstraction.holds;
export const sourcesOf = (el) => el.target.map((e) => e.text);

// The Relations no other Relation's `relates` names.
export const topsOf = (record) => {
  const named = new Set(record.relations.flatMap((c) => c.relates || []));
  return record.relations.filter((c) => !named.has(c.id));
};

// The depth of a Relation: 1 with `between`, one more than the deeper of its two with `relates`.
export function depthOf(record, id) {
  const byId = new Map(record.relations.map((c) => [c.id, c]));
  const depth = (cid) => {
    const c = byId.get(cid);
    return c.between ? 1 : 1 + Math.max(...c.relates.map(depth));
  };
  return depth(id);
}

// A Relation's sentence with each Role's name in place of its id.
export function sentenceOf(record, relation) {
  const names = new Map(record.roles.map((r) => [r.id, nameOf(r)]));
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

// The keys of an entry refused: one it does not declare, or one it declares and lacks. `extra` are keys it may carry.
function keysRefusal(entry, keys, extra, at) {
  if (!isMap(entry)) return `${at} is not a record`;
  const stray = Object.keys(entry).find((k) => !keys.includes(k) && !extra.includes(k));
  if (stray !== undefined) return `${at} carries the key \`${stray}\`, which it does not declare`;
  const missing = keys.find((k) => !Object.hasOwn(entry, k));
  return missing === undefined ? null : `${at} carries no \`${missing}\``;
}

// The `discarded` list refused, or null.
function discardedRefusal(list, at) {
  if (!Array.isArray(list)) return `${at}: \`${DISCARDED}\` is not a list`;
  const words = (v) => Array.isArray(v) && v.every((w) => typeof w === "string");
  for (const [i, e] of list.entries()) {
    const here = `${at}: the \`${DISCARDED}\` entry ${i + 1}`;
    const bad = keysRefusal(e, DISCARDED_KEYS, DISCARDED_MAY, here);
    if (bad) return bad;
    if (typeof e.name !== "string" || !SNAKE_WORD.test(e.name))
      return `${here} carries a \`name\` that is not one snake_case word`;
    if (!Number.isInteger(e.depth) || e.depth < 1)
      return `${here} carries a \`depth\` that is not a whole number from 1`;
    if (!isText(e.sentence)) return `${here} carries no sentence`;
    if (!words(e.words)) return `${here} carries \`words\` that are not a list of texts`;
    if (!Array.isArray(e.roles) || !e.roles.every((r) => isMap(r) && isText(r.name) && words(r.words)))
      return `${here} carries \`roles\` that are not each a \`name\` and its \`words\``;
    if (
      Object.hasOwn(e, "under") &&
      !(
        Array.isArray(e.under) &&
        e.under.every((u) => isMap(u) && isText(u.name) && isText(u.sentence) && words(u.words))
      )
    )
      return `${here} carries \`under\` entries that are not each a \`name\`, a \`sentence\` and its \`words\``;
    if (Object.hasOwn(e, "why") && !isText(e.why)) return `${here} carries an empty \`why\``;
  }
  return null;
}

// The first element whose id is not of the engine's form, as a refusal, or null.
function idFormRefusal(record, at) {
  const formOf = (k, e) => (k === "roles" ? ROLE_ID : Object.hasOwn(e, "relates") ? JOIN_ID : PAIR_ID);
  for (const k of ["roles", "relations"]) {
    if (!Array.isArray(record[k])) continue;
    const bad = record[k].find((e) => isMap(e) && !(typeof e.id === "string" && formOf(k, e).test(e.id)));
    if (bad) return `${at}: \`${k}\`: the id ${JSON.stringify(bad.id)} is not of its form`;
  }
  return null;
}

// KOGAKI'S OWN REFUSAL OF AN RS FILE (kogaki#1970, kogaki#1991), the first one met, or null: the file's keys, the
// sources' ids and cites, `rests_on`, `discarded`, the id forms, and one Relation no other names. `oneApex: false`
// leaves the last to the caller.
export function rsRefusal(record, at, { oneApex = true } = {}) {
  if (!isMap(record)) return `${at} is not a record of ${FILE_KEYS.join(", ")}`;
  const top = keysRefusal(record, FILE_KEYS, [RESTS_ON, DISCARDED], at);
  if (top) return top;
  if (!Array.isArray(record.sources)) return `${at}: \`sources\` is not a list`;
  const statement = Object.hasOwn(record, RESTS_ON);
  for (const s of record.sources) {
    const bad = keysRefusal(s, SOURCE_KEYS, ["cite"], `${at}: the source ${isMap(s) ? s.id : JSON.stringify(s)}`);
    if (bad) return bad;
    if (typeof s.id !== "string" || !SOURCE_ID.test(s.id))
      return `${at}: \`sources\`: the id ${JSON.stringify(s.id)} is not of its form`;
    if (statement && Object.hasOwn(s, "cite"))
      return `${at}: the source ${s.id} carries a cite beside \`${RESTS_ON}\`, which a file read from Units does not carry`;
    if (!statement && !isText(s.cite))
      return `${at}: the source ${s.id} carries no cite, and the file carries no \`${RESTS_ON}\``;
    if (!statement && !CITE.test(s.cite)) return `${at}: the source ${s.id}'s cite ${s.cite} is not <address>@<hash>`;
  }
  if (statement) {
    if (!Array.isArray(record[RESTS_ON])) return `${at}: \`${RESTS_ON}\` is not a list`;
    if (record.sources.length !== 1)
      return `${at}: \`${RESTS_ON}\` stands beside ${record.sources.length} sources, and a statement is one`;
    const bad = record[RESTS_ON].find((c) => typeof c !== "string" || !CITE.test(c));
    if (bad !== undefined) return `${at}: the \`${RESTS_ON}\` entry ${JSON.stringify(bad)} is not <address>@<hash>`;
  }
  if (Object.hasOwn(record, DISCARDED)) {
    const bad = discardedRefusal(record[DISCARDED], at);
    if (bad) return bad;
  }
  const ids = idFormRefusal(record, at);
  if (ids) return ids;
  if (!oneApex || !Array.isArray(record.relations) || !record.relations.every(isMap)) return null;
  const tops = topsOf(record);
  if (tops.length > 1)
    return `${at}: the Relations ${tops.map((c) => c.id).join(", ")} are each named by no other; one is`;
  return null;
}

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
