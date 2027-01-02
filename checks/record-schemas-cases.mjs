// record-schemas cases — the folder `schema/` states what each record Kogaki keeps as a file may hold, and
// src/record-schema.mjs is the one program that refuses a record by it. No model call, no file written.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { RECORDS, refusalOf, rulesAdrift, rulesOf, schemaOf, shapeRefusal, WORDING } from "../src/record-schema.mjs";
import { FORMATS } from "../src/record-schema/formats.mjs";

let passed = 0;
const failures = [];
const ok = (cond, message) => (cond ? passed++ : failures.push(message));

// (a) THE FOLDER: for each record one schema file and one list of rules, and no other file.
const files = readdirSync("schema").sort();
const expected = RECORDS.flatMap((r) => [`${r}.rules.json`, `${r}.schema.json`]).sort();
ok(
  JSON.stringify(files) === JSON.stringify(expected),
  `(a) schema/ does not hold one schema file and one rules file for each record and nothing else: ${files.join(", ")}`,
);

// (b) EVERY SCHEMA COMPILES under Ajv's strict mode with the named forms, carries its own name as `$id`, and uses
// no keyword the module has no wording for and no form the module does not hold.
const STRUCTURE = ["$schema", "$id", "$defs", "$ref", "title", "description", "properties", "items"];
const keywordsOf = (schema, out = new Set(), forms = new Set()) => {
  if (Array.isArray(schema) || !schema || typeof schema !== "object") return { out, forms };
  for (const [k, v] of Object.entries(schema)) {
    out.add(k);
    if (k === "format") forms.add(v);
    if (k === "properties" || k === "$defs") for (const sub of Object.values(v)) keywordsOf(sub, out, forms);
    else if (k === "items") keywordsOf(v, out, forms);
  }
  return { out, forms };
};
for (const name of RECORDS) {
  const schema = schemaOf(name);
  const ajv = new Ajv2020({ strict: true });
  for (const [f, form] of Object.entries(FORMATS)) ajv.addFormat(f, form.form);
  let compiled = null;
  try {
    ajv.compile(schema);
  } catch (e) {
    compiled = e.message;
  }
  ok(compiled === null, `(b) schema/${name}.schema.json does not compile in strict mode: ${compiled}`);
  ok(schema.$id === name, `(b) schema/${name}.schema.json carries the $id ${JSON.stringify(schema.$id)}`);
  const { out, forms } = keywordsOf(schema);
  const unworded = [...out].filter((k) => !STRUCTURE.includes(k) && !Object.hasOwn(WORDING, k));
  ok(!unworded.length, `(b) schema/${name}.schema.json uses a keyword with no wording: ${unworded.join(", ")}`);
  const unheld = [...forms].filter((f) => !Object.hasOwn(FORMATS, f));
  ok(!unheld.length, `(b) schema/${name}.schema.json names a form the module does not hold: ${unheld.join(", ")}`);
}

// (c) THE RULES: each row a name in words joined by hyphens and one sentence, no name twice, and the listed names
// are the functions' names, both ways.
for (const name of RECORDS) {
  const rows = rulesOf(name);
  const bad = rows.filter(
    (r) =>
      Object.keys(r).join() !== "name,says" || !/^[a-z]+(-[a-z]+)*$/.test(r.name) || !/\S.*\.$/.test(String(r.says)),
  );
  ok(
    rows.length > 0 && !bad.length,
    `(c) schema/${name}.rules.json holds a row that is not a name and its sentence: ${JSON.stringify(bad)}`,
  );
  ok(new Set(rows.map((r) => r.name)).size === rows.length, `(c) schema/${name}.rules.json holds a name twice`);
  ok(!rulesAdrift(name).length, `(c) the listed rules and the functions differ: ${rulesAdrift(name).join("; ")}`);
}

// (d) THE WORDING of each keyword, over a DocumentPlan and an RS file changed in one place.
const plan = () => ({
  order: ["a", "b", "c"],
  connections: [
    { satellite: "b", relation: "evidence", nucleus: "a" },
    { satellite: "c", relation: "background", nucleus: "a" },
  ],
});
const rs = () => ({
  sources: [{ id: "S1", text: "One.", cite: "coding::lesson/a-name@0f" }],
  roles: [],
  relations: [],
  considered: [],
});
const discarded = () => ({
  ...rs(),
  discarded: [{ name: "a_relation", depth: 1, sentence: "One.", words: [], roles: [] }],
});
const made = { "document-plan": plan, "rs-file": rs, "rs-file-discarded": discarded };
const worded = new Set();
for (const [keyword, record, change, said] of [
  ["type", "document-plan", (r) => (r.connections = "none"), "f: `connections` is not a list"],
  ["type", "document-plan", (r) => (r.connections[1] = "b:evidence:a"), "f: the `connections` entry 2 is not a record"],
  [
    "required",
    "document-plan",
    (r) => delete r.connections[1].nucleus,
    "f: the `connections` entry 2 carries no `nucleus`",
  ],
  ["dependentRequired", "document-plan", (r) => delete r.order, "f carries `connections` and no `order`"],
  [
    "additionalProperties",
    "document-plan",
    (r) => (r.note = "x"),
    "f carries the key `note`, which it does not declare",
  ],
  ["minItems", "document-plan", (r) => (r.order = ["a"]), "f: `order` holds 1 entry, fewer than 2"],
  ["minItems", "document-plan", (r) => (r.shared_roles = []), "f: `shared_roles` holds no entry"],
  ["uniqueItems", "document-plan", (r) => r.order.push("a"), 'f: `order` holds "a" twice'],
  [
    "format",
    "document-plan",
    (r) => (r.order[1] = "Not This"),
    'f: the `order` entry 2 is "Not This", which is not one snake_case word',
  ],
  [
    "enum",
    "document-plan",
    (r) => (r.connections[0].relation = "contrast"),
    'f: the `connections` entry 1: `relation` is "contrast", which is not listed',
  ],
  [
    "minLength",
    "document-plan",
    (r) => (r.connections[0].nucleus = ""),
    "f: the `connections` entry 1: `nucleus` is empty",
  ],
  ["minProperties", "document-plan", (r) => (r.role_tree = {}), "f: `role_tree` carries no key"],
  [
    "format",
    "rs-file",
    (r) => (r.sources[0].cite = "a lesson"),
    'f: the `sources` entry 1: `cite` is "a lesson", which is not <address>@<hash>',
  ],
  [
    "minimum",
    "rs-file-discarded",
    (r) => (r.discarded[0].depth = 0),
    "f: the `discarded` entry 1: `depth` is 0, below 1",
  ],
]) {
  worded.add(keyword);
  const r = made[record]();
  const name = record.replace(/-discarded$/, "");
  const before = shapeRefusal(name, r, "f");
  change(r);
  const got = shapeRefusal(name, r, "f");
  ok(before === null && got === said, `(d) ${keyword} over ${record}: said ${JSON.stringify(got)}, not ${said}`);
}
const unworded = Object.keys(WORDING).filter((k) => !worded.has(k));
ok(!unworded.length, `(d) a keyword has wording and no case here: ${unworded.join(", ")}`);

// (e) A PART READ ALONE is named as its caller names it.
ok(
  shapeRefusal("document-plan", ["a"], "--order", { part: "order", named: "`order`" }) ===
    "--order: `order` holds 1 entry, fewer than 2",
  "(e) an order read alone is not refused under its own name",
);
ok(
  shapeRefusal("document-plan", { satellite: "b", relation: "evidence" }, "--connect", {
    part: "connection",
    named: "a connection",
  }) === "--connect: a connection carries no `nucleus`",
  "(e) a connection read alone is not refused under its own name",
);

// (f) THE NAMED RULES run after the shape, in the order listed, and stop at the first refusal; a rule a caller
// leaves out is not run. A DocumentPlan's rules read its ReaderPath, here one Stretch holding a, b and c (kogaki#2104).
const leg = (id) => ({ kind: "leg", id });
const rp = { stretches: [{ kind: "stretch", id: "s", label: "1", members: [leg("a"), leg("b"), leg("c")] }] };
const twoTops = { ...plan(), connections: [{ satellite: "b", relation: "evidence", nucleus: "a" }] };
const said = refusalOf("document-plan", twoTops, "f", { rp });
ok(
  refusalOf("document-plan", plan(), "f", { rp }) === null &&
    said === "f: in Stretch 1 (s) the members a, c are each the Satellite of no connection; one is",
  `(f) a plan with two members under no connection is not refused by its rule: ${said}`,
);
const selfAndOutside = plan();
selfAndOutside.connections[0] = { satellite: "z", relation: "evidence", nucleus: "z" };
ok(
  refusalOf("document-plan", selfAndOutside, "f", { rp }) ===
    "f: the connection z:evidence:z: its Satellite is its own Nucleus",
  "(f) of two rules a plan breaks, the one listed first does not answer",
);
const shapeFirst = { ...twoTops, note: "x" };
ok(
  refusalOf("document-plan", shapeFirst, "f", { rp }) === "f carries the key `note`, which it does not declare",
  "(f) a plan breaking its schema and a rule is not refused by its schema first",
);
const twoRelations = {
  ...rs(),
  relations: [
    { id: "c_1", between: ["r_1", "r_2"] },
    { id: "c_2", between: ["r_2", "r_3"] },
  ],
};
ok(
  refusalOf("rs-file", twoRelations, "f") === "f: the Relations c_1, c_2 are each named by no other; one is" &&
    refusalOf("rs-file", twoRelations, "f", {}, { skip: ["one-relation-named-by-no-other"] }) === null,
  "(f) the rule a caller leaves out is run, or the rule is not run for a caller that leaves none out",
);

// (g) ONE PROGRAM REFUSES: no file under src/ or checks/ but the module and this file imports Ajv, and each record
// is handed to the module by a file under src/ outside it.
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".mjs") ? [join(dir, e.name)] : [],
  );
const sources = [...walk("src"), ...walk("checks")].map((p) => p.split("\\").join("/"));
const importers = sources.filter((p) => /from "ajv[/"]/.test(readFileSync(p, "utf8")));
ok(
  importers.sort().join() === "checks/record-schemas-cases.mjs,src/record-schema.mjs",
  `(g) a file other than the module imports Ajv: ${importers.join(", ")}`,
);
const outside = sources.filter((p) => p.startsWith("src/") && !p.startsWith("src/record-schema"));
for (const name of RECORDS)
  ok(
    outside.some(
      (p) => readFileSync(p, "utf8").includes(`("${name}"`) || readFileSync(p, "utf8").includes(`RECORD = "${name}"`),
    ),
    `(g) no file under src/ hands a record to the module as ${name}`,
  );

// (h) THE DEPENDENCY: package.json names Ajv at one exact version, the one installed.
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const installed = JSON.parse(readFileSync("node_modules/ajv/package.json", "utf8")).version;
ok(
  /^\d+\.\d+\.\d+$/.test(String(pkg.dependencies?.ajv)) && pkg.dependencies.ajv === installed,
  `(h) package.json names ajv ${pkg.dependencies?.ajv} and ${installed} is installed`,
);

if (failures.length) {
  for (const f of failures) console.log(`FAIL: ${f}`);
  console.log(`record-schemas: ${failures.length} of ${passed + failures.length} case(s) failed`);
  process.exit(1);
}
console.log(`record-schemas: ${passed} case(s) pass`);
