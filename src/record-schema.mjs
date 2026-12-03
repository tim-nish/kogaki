// record-schema — the one validator of the records Kogaki keeps as files. `schema/<record>.schema.json` states a
// record's shape and `schema/<record>.rules.json` names, one row each, what the schema does not state; the function
// under each row's name stands in `src/record-schema/<record>.mjs`. This file is the one importer of Ajv: it reads a
// record against its schema, words the first thing Ajv refuses, and then runs the named rules in their listed order.
// No reader of a record refuses its content anywhere else.
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { RULES as documentPlan } from "./record-schema/document-plan.mjs";
import { FORMATS } from "./record-schema/formats.mjs";
import { RULES as paragraphPlanMoves } from "./record-schema/paragraph-plan-moves.mjs";
import { RULES as paragraphPlan } from "./record-schema/paragraph-plan.mjs";
import { RULES as rsFile } from "./record-schema/rs-file.mjs";

const HOME = new URL("../schema/", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, HOME), "utf8"));

// EVERY RECORD THAT HAS A SCHEMA, under the name its two files carry, with the functions of its named rules.
const FUNCTIONS = Object.freeze({
  "rs-file": rsFile,
  "document-plan": documentPlan,
  "paragraph-plan": paragraphPlan,
  "paragraph-plan-moves": paragraphPlanMoves,
});
export const RECORDS = Object.freeze(Object.keys(FUNCTIONS));

// A record's schema and its list of named rules, as their files hold them.
export const schemaOf = (name) => read(`${name}.schema.json`);
export const rulesOf = (name) => read(`${name}.rules.json`);

// THE WORDING OF A REFUSAL, one function for each schema keyword a schema here may use. `e` is Ajv's error, read with
// `verbose`: `e.data` is the value refused and `e.schema` the keyword's own value.
const shown = (v) => JSON.stringify(v);
const TYPES = {
  object: "a record",
  array: "a list",
  string: "a text",
  integer: "a whole number",
  boolean: "true or false",
};
export const WORDING = Object.freeze({
  type: (e) => `is not ${TYPES[e.schema] ?? `of the type ${e.schema}`}`,
  required: (e) => `carries no \`${e.params.missingProperty}\``,
  additionalProperties: (e) => `carries the key \`${e.params.additionalProperty}\`, which it does not declare`,
  dependentRequired: (e) => `carries \`${e.params.property}\` and no \`${e.params.missingProperty}\``,
  minProperties: () => "carries no key",
  minItems: (e) =>
    e.data.length
      ? `holds ${e.data.length} ${e.data.length === 1 ? "entry" : "entries"}, fewer than ${e.schema}`
      : "holds no entry",
  uniqueItems: (e) => `holds ${shown(e.data[e.params.i])} twice`,
  minLength: () => "is empty",
  minimum: (e) => `is ${shown(e.data)}, below ${e.schema}`,
  format: (e) => `is ${shown(e.data)}, which is not ${FORMATS[e.schema].says}`,
  enum: (e) =>
    e.schema.length > 3
      ? `is ${shown(e.data)}, which is not listed`
      : `is ${shown(e.data)}, not ${e.schema.map(shown).join(" or ")}`,
  const: (e) => `is ${shown(e.data)}, not ${shown(e.schema)}`,
});

const ajv = new Ajv2020({ strict: true, verbose: true });
for (const [name, f] of Object.entries(FORMATS)) ajv.addFormat(name, f.form);
const compiled = new Map();
function validatorOf(name, part) {
  const key = part ? `${name}#/$defs/${part}` : name;
  if (!compiled.has(key)) {
    if (!ajv.getSchema(name)) ajv.addSchema(schemaOf(name));
    compiled.set(key, ajv.getSchema(key));
  }
  return compiled.get(key);
}

// Where in the record Ajv stopped, outermost first: a key in backticks, an entry of a list as "the `key` entry <n>",
// numbered from 1.
function placeOf(path) {
  const out = [];
  for (const p of path.split("/").slice(1)) {
    const key = p.replaceAll("~1", "/").replaceAll("~0", "~");
    if (/^\d+$/.test(key) && out.length) out[out.length - 1] = `the ${out.at(-1)} entry ${Number(key) + 1}`;
    else out.push(`\`${key}\``);
  }
  return out;
}

// THE SHAPE OF A RECORD REFUSED, the first thing its schema does not allow, or null. `part` names one of the schema's
// `$defs` to read a part of a record alone, and `named` is what that part is called in the refusal.
export function shapeRefusal(name, record, at, { part = null, named = null } = {}) {
  const validate = validatorOf(name, part);
  if (validate(record)) return null;
  const e = validate.errors[0];
  const word = WORDING[e.keyword];
  if (!word) throw new Error(`record-schema: the schema ${name} uses \`${e.keyword}\`, which has no wording here`);
  const place = [named, ...placeOf(e.instancePath)].filter(Boolean).join(": ");
  return place ? `${at}: ${place} ${word(e)}` : `${at} ${word(e)}`;
}

// THE REFUSAL OF A RECORD, the first one met, or null: its shape, then each named rule in the order its list holds
// them. `context` is handed to every rule; `skip` names rules a caller leaves out.
export function refusalOf(name, record, at, context = {}, { skip = [] } = {}) {
  const shape = shapeRefusal(name, record, at);
  if (shape) return shape;
  const functions = FUNCTIONS[name];
  for (const rule of rulesOf(name)) {
    if (skip.includes(rule.name)) continue;
    const refusal = functions[rule.name](record, at, context);
    if (refusal) return refusal;
  }
  return null;
}

// What the two homes of a record's rules hold that the other does not: a name listed with no function, or a function
// under no listed name. Empty where they agree.
export function rulesAdrift(name) {
  const listed = rulesOf(name).map((r) => r.name);
  const written = Object.keys(FUNCTIONS[name]);
  return [
    ...listed.filter((n) => !written.includes(n)).map((n) => `${name}: the rule ${n} is listed and has no function`),
    ...written.filter((n) => !listed.includes(n)).map((n) => `${name}: the function ${n} is under no listed rule`),
  ];
}
