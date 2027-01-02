// rs — the command that reads served Lessons or Decisions, or a written statement, into one RelationalStructure and
// keeps it in the rs/ of the plan it is given (kogaki#1970, kogaki#1973, kogaki#1975, kogaki#2069). `create` makes one
// reading and keeps it; each Relation no other names is a candidate, written at once where it is the only one and
// otherwise by `--reading --apex` with no call. `check` reads the files named, or those of a plan. An act given a plan
// that is not refused ends by drawing the plan's page again (src/document-plan/page.mjs). The file's reader is
// src/rs/file.mjs; the reading is the engine's `read`, through src/rs/engine.mjs, whose three calls are the limit
// (kogaki#1991).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { redrawPage } from "./document-plan/page.mjs";
import { planPathOf, planRsDir } from "./document-plan/place.mjs";
import { engineMissing, engineRead } from "./rs/engine.mjs";
import {
  readRs,
  refusalsOf,
  relationsUnder,
  sentenceOf,
  depthOf,
  topsOf,
  holdsOf,
  nameOf,
  sourcesOf,
  DISCARDED,
  RESTS_ON,
  SNAKE_WORD,
} from "./rs/file.mjs";
import { resolveJudgeBinary } from "./workflow/judge.mjs";
import { REPO, relFromRepo } from "./workflow/run-record.mjs";
import {
  CITED_ADDRESS,
  CITED_KINDS,
  READ_ADDRESS,
  READ_KINDS,
  formsOf,
  headlineOf,
  servedUnit as readServedUnit,
} from "./unit-address.mjs";
import { stringifyYaml } from "./yaml.mjs";

// `KOGAKI_RS_RUNS` replaces runs/rs/ and `KOGAKI_RS_UNITS` the gateway, FOR FIXTURES ONLY.
const runsRoot = () => process.env.KOGAKI_RS_RUNS || join(REPO, "runs", "rs");
const JOURNEY = /^[^\s:/@]+::journey\//;
const BRACED = /\{([^{}]*)\}/g;
// THE MODEL COMMAND the engine runs for each of its calls (kogaki#1991).
const MODEL_CALL = fileURLToPath(new URL("./rs/model-call.mjs", import.meta.url));
const shellWord = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
const modelCommand = () => `${shellWord(process.execPath)} ${shellWord(MODEL_CALL)}`;
const HEADER =
  "A RelationalStructure read by `node src/rs.mjs create` from the served Units under `sources`: its Roles, with " +
  "each source's own words for them, and its Relations. Edited by hand; `node src/rs.mjs check` reads it.";
const STATEMENT_HEADER =
  "A RelationalStructure read by `node src/rs.mjs create --statement` from the written statement under `sources`: " +
  "its Roles, with the statement's own words for them, and its Relations; `rests_on` cites the served Units the " +
  "statement rests on. Edited by hand; `node src/rs.mjs check` reads it.";
const USAGE =
  "usage: node src/rs.mjs create --plan <number | series/number> [--name <name>] <address> [<address> ...]\n" +
  "       node src/rs.mjs create --plan <number | series/number> --statement <file> [--name <name>] [<address> ...]\n" +
  "       node src/rs.mjs create --plan <number | series/number> --reading <stamp> --apex <n> [--name <name>]\n" +
  "       node src/rs.mjs check --plan <number | series/number>\n" +
  "       node src/rs.mjs check <file> [<file> ...]";

// A source as the file holds it: a statement's carries no cite (kogaki#1975).
const sourceEntry = ({ id, cite, text }) => (cite === undefined ? { id, text } : { id, cite, text });
const citeOf = (s) => s.cite ?? "statement";

// THE WORDS READ FROM A SERVED UNIT (kogaki#1970, kogaki#1989): its headline where src/unit-address.mjs finds one,
// otherwise the whole text.
export const unitText = (kind, text) => headlineOf(kind, text) ?? String(text ?? "");

// The served line of one address: `{ cite, text }` or null.
function servedUnit(address, pkg) {
  const file = process.env.KOGAKI_RS_UNITS;
  if (file) {
    const units = JSON.parse(readFileSync(file, "utf8"));
    return Object.hasOwn(units, address) ? units[address] : null;
  }
  return readServedUnit(address, pkg);
}

const fileAt = (dir, name) => join(dir, `${name}.yaml`);

// The arguments refused, or null.
function argumentsRefusal(addresses, name, dir) {
  if (!addresses.length) return "no address is given";
  const twice = addresses.find((a, i) => addresses.indexOf(a) !== i);
  if (twice !== undefined) return `the address ${twice} is given twice`;
  const journey = addresses.find((a) => JOURNEY.test(a));
  if (journey !== undefined) return `the address ${journey} is of kind journey, and a Journey is not read`;
  const bad = addresses.find((a) => !READ_ADDRESS.test(a));
  if (bad !== undefined) return `the address ${bad} is not ${formsOf(READ_KINDS)}`;
  return nameRefusal(name, dir);
}

// The arguments beside `--statement` refused, or null.
function statementRefusal(addresses, name, dir) {
  const twice = addresses.find((a, i) => addresses.indexOf(a) !== i);
  if (twice !== undefined) return `the address ${twice} is given twice`;
  const bad = addresses.find((a) => !CITED_ADDRESS.test(a));
  if (bad !== undefined) return `the address ${bad} is not ${formsOf(CITED_KINDS)}`;
  return nameRefusal(name, dir);
}

// The `--name` refused, or null.
function nameRefusal(name, dir) {
  if (name !== null && !SNAKE_WORD.test(name)) return `--name ${JSON.stringify(name)} is not one snake_case word`;
  if (name !== null && existsSync(fileAt(dir, name))) return `${relFromRepo(fileAt(dir, name))} exists`;
  return null;
}

const stop = (key, lines) => ({ status: 1, lines: [`stopped: ${key}`, ...lines] });

// THE CANDIDATES OF A READING (kogaki#1973): each Relation no other names, with every Relation under it, the Roles their
// `between` names, the sources their `target` names and the `considered` rows naming only them (kogaki#1991), ordered
// by sources adopted, most first, then by depth, deepest first, then by the reading's order.
export function candidatesOf(record) {
  const order = new Map(record.relations.map((c, i) => [c.id, i]));
  return topsOf(record)
    .map((top, index) => {
      const relations = relationsUnder(record, top.id).sort((x, y) => order.get(x.id) - order.get(y.id));
      const named = new Set(relations.flatMap((c) => c.between || []));
      const from = new Set(relations.flatMap(sourcesOf));
      const held = new Set(relations.map((c) => c.id));
      return {
        top,
        index,
        depth: depthOf(record, top.id),
        relations,
        roles: record.roles.filter((r) => named.has(r.id)),
        sources: record.sources.filter((s) => from.has(s.id)),
        considered: (record.considered || []).filter((row) => row.relations.every((id) => held.has(id))),
        restsOn: record[RESTS_ON] ?? null,
      };
    })
    .sort((x, y) => y.sources.length - x.sources.length || y.depth - x.depth || x.index - y.index);
}

// THE FILE OF ONE CANDIDATE: its sources, Roles, Relations and `considered` rows alone, each renumbered in the
// reading's order in the engine's id forms (kogaki#1991): `r_<n>` for a Role and `c_<n>` for every Relation.
export function candidateRecord(candidate) {
  const sourceId = new Map(candidate.sources.map((s, i) => [s.id, `S${i + 1}`]));
  const roleId = new Map(candidate.roles.map((r, i) => [r.id, `r_${i + 1}`]));
  const relationId = new Map(candidate.relations.map((c, i) => [c.id, `c_${i + 1}`]));
  const swap = (text, ids) => text.replace(BRACED, (m, id) => (ids.has(id) ? `{${ids.get(id)}}` : m));
  const target = (list) => list.filter((e) => sourceId.has(e.text)).map((e) => ({ ...e, text: sourceId.get(e.text) }));
  const file = {
    sources: candidate.sources.map((s) => sourceEntry({ ...s, id: sourceId.get(s.id) })),
    roles: candidate.roles.map((r) => ({ id: roleId.get(r.id), abstraction: r.abstraction, target: target(r.target) })),
    relations: candidate.relations.map((c) => {
      const out = { id: relationId.get(c.id) };
      if (c.between) out.between = c.between.map((id) => roleId.get(id));
      else out.relates = c.relates.map((id) => relationId.get(id));
      out.abstraction = { ...c.abstraction, holds: swap(holdsOf(c), c.between ? roleId : relationId) };
      out.target = target(c.target);
      return out;
    }),
    considered: candidate.considered.map((row) => ({
      ...row,
      relations: row.relations.map((id) => relationId.get(id)),
    })),
  };
  if (candidate.restsOn) file[RESTS_ON] = candidate.restsOn;
  return file;
}

// THE TOP RELATIONS OF A READING OTHER THAN THE ONE KEPT, in the order the candidates are printed, each as the file
// keeps it under `discarded`: review information for what the file was read from, since each further top Relation is
// a further thing the source says.
export function discardedOf(record, kept) {
  const why = new Map();
  for (const row of record.considered || [])
    if (row.verdict === "not_connected") for (const id of row.relations) if (!why.has(id)) why.set(id, row.why);
  const words = (el) => [...new Set(el.target.flatMap((e) => e.words))];
  const said = (c) => ({ name: nameOf(c), sentence: sentenceOf(record, c), words: words(c) });
  return candidatesOf(record)
    .filter((k) => k.top.id !== kept.top.id)
    .map((k) => {
      const { name, sentence, words: stated } = said(k.top);
      const under = k.relations.filter((c) => c !== k.top).map(said);
      return {
        name,
        depth: k.depth,
        sentence,
        words: stated,
        roles: k.roles.map((r) => ({ name: nameOf(r), words: words(r) })),
        ...(under.length ? { under } : {}),
        ...(why.has(k.top.id) ? { why: why.get(k.top.id) } : {}),
      };
    });
}

// The `not_connected` rows of a reading, each as its Relations' names and its reason.
export function unjoinedOf(record) {
  const nameOfId = new Map(record.relations.map((c) => [c.id, nameOf(c)]));
  return (record.considered || [])
    .filter((row) => row.verdict === "not_connected")
    .map((row) => ({ names: row.relations.map((id) => nameOfId.get(id) ?? id), why: row.why }));
}

// The line the last call kept where it died, if any.
function diedLines(dir) {
  const calls = readdirSync(dir)
    .filter((f) => /^call-[0-9]+$/.test(f))
    .sort((x, y) => Number(x.slice(5)) - Number(y.slice(5)));
  const died = calls.length ? join(dir, calls.at(-1), "died.txt") : null;
  return died && existsSync(died) ? [readFileSync(died, "utf8").trim()] : [];
}

const readingFile = (stamp) => join(runsRoot(), stamp, "reading.json");
const STAMP = /^[0-9TZ-]+$/;

// The candidate written as a file in `dir`, the plan's rs/: `{ status, lines }`.
function writeCandidate(record, candidate, name, dir) {
  const file = candidateRecord(candidate);
  const discarded = discardedOf(record, candidate);
  if (discarded.length) file[DISCARDED] = discarded;
  const refusals = refusalsOf(file, "the candidate");
  if (refusals.length) return stop("form", refusals);
  const [apex] = topsOf(file);
  let base = name ?? nameOf(apex);
  for (let k = 2; name === null && existsSync(fileAt(dir, base)); k++) base = `${nameOf(apex)}_${k}`;
  const path = fileAt(dir, base);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, stringifyYaml(file, { header: file[RESTS_ON] ? STATEMENT_HEADER : HEADER }));
  const adopted = new Set(candidate.sources.map((s) => s.id));
  return {
    status: 0,
    lines: [
      `written: ${relFromRepo(path)}`,
      `apex: ${apex.id} ${sentenceOf(file, apex)}`,
      `depth: ${depthOf(file, apex.id)}`,
      ...file.sources.map((s) => `source: ${s.id} ${citeOf(s)}`),
      ...(file[RESTS_ON] ?? []).map((c) => `rests on: ${c}`),
      ...record.sources.filter((s) => !adopted.has(s.id)).map((s) => `left out: ${citeOf(s)}`),
      ...discarded.map((d) => `discarded: ${d.name}: ${d.sentence}`),
    ],
  };
}

// The candidates printed under their numbers, for the maintainer to choose one, then each joining the reading left
// unwritten with its reason (kogaki#1984).
function candidateLines(record, candidates, stamp) {
  return [
    `candidates: ${candidates.length}`,
    `reading: ${stamp}`,
    ...candidates.flatMap((k, i) => [
      `${i + 1}: ${nameOf(k.top)}: ${sentenceOf(record, k.top)}`,
      `\tdepth: ${k.depth}`,
      ...k.sources.map((s) => `\tadopts: ${citeOf(s)}`),
      `\tleaves out: ${record.sources.length - k.sources.length}`,
      ...k.relations.filter((c) => c !== k.top).map((c) => `\tunder: ${nameOf(c)}: ${sentenceOf(record, c)}`),
    ]),
    ...unjoinedOf(record).map((u) => `not joined: ${u.names.join(", ")}: ${u.why}`),
  ];
}

// The text of the `--statement` file, trimmed: `{ text }` or `{ refusal }`.
function statementText(path) {
  if (!path) return { refusal: "--statement names no file" };
  let text;
  try {
    text = readFileSync(path, "utf8").trim();
  } catch {
    return { refusal: `--statement names ${path}, which is no file` };
  }
  return text ? { text } : { refusal: `the statement ${path} holds no text` };
}

// CREATE (kogaki#1970, kogaki#1973): `{ status, lines }`; nothing is written in `dir`, the plan's rs/, unless a file
// line is printed. With `statement`, the file's text is the one source and the addresses are the Units it rests on
// (kogaki#1975).
export function create(addresses, { name = null, statement = null, dir: into }) {
  const missing = engineMissing();
  if (missing) return stop("engine", [missing]);
  const bad = statement === null ? argumentsRefusal(addresses, name, into) : statementRefusal(addresses, name, into);
  if (bad) return stop("arguments", [bad]);
  const said = statement === null ? null : statementText(statement);
  if (said?.refusal) return stop("arguments", [said.refusal]);
  const lines = [];
  for (const address of addresses) {
    const [, pkg] = CITED_ADDRESS.exec(address);
    const line = servedUnit(address, pkg);
    if (!line || typeof line.cite !== "string") return stop("not-served", [`the served Units hold no ${address}`]);
    lines.push(line);
  }
  const sources = said
    ? [{ id: "S1", text: said.text }]
    : lines.map((line, i) => ({
        id: `S${i + 1}`,
        cite: line.cite,
        text: unitText(READ_ADDRESS.exec(addresses[i])[2], line.text),
      }));
  const restsOn = said ? lines.map((line) => line.cite) : null;
  const binary = resolveJudgeBinary(process.env.KOGAKI_JUDGE_CLI || "claude", process.env.PATH).path;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = join(runsRoot(), stamp);
  mkdirSync(dir, { recursive: true });
  const texts = sources.map(({ id, text }) => ({ id, text }));
  writeFileSync(join(dir, "input.json"), `${JSON.stringify({ texts }, null, 2)}\n`);
  // The model command runs the binary resolved here and no other (kogaki#1991).
  const read = engineRead(texts, modelCommand(), { ...process.env, KOGAKI_RS_JUDGE: binary, KOGAKI_RS_CALLS: dir });
  if (read.refusals) return stop("form", read.refusals);
  if (read.failed) return stop("call", [read.failed, ...diedLines(dir)]);
  const record = {
    sources: sources.map(sourceEntry),
    roles: read.record.roles,
    relations: read.record.relations,
    considered: read.record.considered,
  };
  if (restsOn) record[RESTS_ON] = restsOn;
  writeFileSync(readingFile(stamp), `${JSON.stringify(record, null, 2)}\n`);
  const candidates = candidatesOf(record);
  if (candidates.length === 1) return writeCandidate(record, candidates[0], name, into);
  return { status: 0, lines: candidateLines(record, candidates, stamp) };
}

// CREATE FROM A KEPT READING (kogaki#1973): candidate `apex`, counted from 1 in the order printed, with no call.
export function createFromReading(stamp, apex, { name = null, dir }) {
  const missing = engineMissing();
  if (missing) return stop("engine", [missing]);
  if (!STAMP.test(stamp) || !existsSync(readingFile(stamp)))
    return stop("arguments", [`no reading is kept under ${stamp}`]);
  const bad = nameRefusal(name, dir);
  if (bad) return stop("arguments", [bad]);
  const record = JSON.parse(readFileSync(readingFile(stamp), "utf8"));
  const candidates = candidatesOf(record);
  const n = /^[1-9][0-9]*$/.test(apex) ? Number(apex) : 0;
  if (n < 1 || n > candidates.length)
    return stop("arguments", [`--apex ${apex} names no candidate; the reading holds ${candidates.length}`]);
  return writeCandidate(record, candidates[n - 1], name, dir);
}

// CHECK (kogaki#1970): every file named, or every file in `dir`, a plan's rs/ (kogaki#2069); `{ status, lines }`.
export function check(files, dir = null) {
  const missing = engineMissing();
  if (missing) return stop("engine", [missing]);
  const paths = files.length
    ? files.map((f) => resolve(f))
    : existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".yaml"))
          .sort()
          .map((f) => join(dir, f))
      : [];
  let status = 0;
  const lines = [];
  for (const path of paths) {
    const at = relFromRepo(path);
    const r = readRs(path, at);
    if (r.error) {
      status = 1;
      lines.push(...r.errors.map((e) => `refused: ${e}`));
      continue;
    }
    const { record, apex, depth } = r;
    lines.push(
      `${at}\tapex ${apex.id}\t${sentenceOf(record, apex)}\tdepth ${depth}\t` +
        `${record.sources.length} sources, ${record.roles.length} roles, ${record.relations.length} relations`,
    );
  }
  return { status, lines };
}

// THE PLAN `--plan` NAMES: `{ path, dir }`, its plan file and its rs/, or `{ refusal }`.
function planOf(plan) {
  if (plan === null) return { refusal: "no --plan is given; an RS file stands in a plan's rs/" };
  const named = planPathOf(plan);
  if (named.error) return { refusal: named.error };
  return { path: named.path, dir: planRsDir(named.path) };
}

function main(argv) {
  const [verb, ...rest] = argv;
  let r;
  let plan = null;
  let on = null;
  if (verb === "create") {
    let name = null;
    let stamp = null;
    let apex = null;
    const statements = [];
    const addresses = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--name") name = rest[++i] ?? "";
      else if (rest[i] === "--plan") plan = rest[++i] ?? "";
      else if (rest[i] === "--reading") stamp = rest[++i] ?? "";
      else if (rest[i] === "--apex") apex = rest[++i] ?? "";
      else if (rest[i] === "--statement") statements.push(rest[++i] ?? "");
      else addresses.push(rest[i]);
    }
    on = planOf(plan);
    const dir = on.dir;
    if (on.refusal) r = stop("arguments", [on.refusal]);
    else if (statements.length > 1) r = stop("arguments", ["--statement is given twice"]);
    else if (statements.length && (stamp !== null || apex !== null))
      r = stop("arguments", ["--statement is given beside --reading or --apex"]);
    else if (stamp === null && apex === null) r = create(addresses, { name, statement: statements[0] ?? null, dir });
    else if (stamp === null || apex === null) r = stop("arguments", ["--reading and --apex are given together"]);
    else if (addresses.length) r = stop("arguments", ["an address is given beside --reading"]);
    else r = createFromReading(stamp, apex, { name, dir });
  } else if (verb === "check") {
    const at = rest.indexOf("--plan");
    if (at < 0) r = rest.length ? check(rest) : stop("arguments", ["check names no file and no --plan"]);
    else {
      plan = rest[at + 1] ?? "";
      on = planOf(plan);
      const files = rest.filter((_, i) => i !== at && i !== at + 1);
      if (on.refusal) r = stop("arguments", [on.refusal]);
      else if (files.length) r = stop("arguments", ["a file is named beside --plan"]);
      else r = check([], on.dir);
    }
  } else {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  // AN ACT GIVEN A PLAN, refused by none, draws the plan's page again (kogaki#2069).
  const lines = r.status === 0 && on?.path ? [...r.lines, redrawPage(on.path)] : r.lines;
  if (lines.length) process.stdout.write(`${lines.join("\n")}\n`);
  process.exit(r.status);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
