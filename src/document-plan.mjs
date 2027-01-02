// document-plan — the command that opens a plan's folder plans/<number>_<label>/ (kogaki#2069) and joins the RS files
// in its rs/ into one DocumentPlan (kogaki#1976), the file document-plan.yaml there: the RSs in reading order and each
// connection's Satellite, relation and Nucleus, as the maintainer settled them with the Session, the shared Roles
// `share` adds (kogaki#1981) and the Role tree `tree` adds; `edit` applies lines of the Dossier's editor to both
// (kogaki#2114). Each act given a plan that is not refused ends by drawing
// the plan's page again (src/document-plan/page.mjs). It calls no model. The file's reader is
// src/document-plan/file.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  connectionRefusal,
  documentPlanRefusal,
  nucleusOf,
  orderRefusal,
  readDocumentPlan,
  readerPathOf,
  SHARED_ROLES,
} from "./document-plan/file.mjs";
import { redrawPage } from "./document-plan/page.mjs";
import {
  DOCUMENT_PLAN_FILE,
  nextPlanNumber,
  PLAN_RS_DIR,
  planFolders,
  planPathOf,
  planRsDir,
  plansDir,
  seriesRefusal,
} from "./document-plan/place.mjs";
import { applyRoleLine, planWithRoleState, roleDataOf, roleStateOf } from "./document-plan/role-lines.mjs";
import { treeAttachments } from "./document-plan/role-tree-file.mjs";
import { treeAdd, treeDetach, treeHeldRefusal, treeAttach, treeRemove } from "./document-plan/role-tree.mjs";
import {
  membersRefusal,
  PLAN_HEADER,
  roles,
  rsRecord,
  share,
  unshare,
  writePlan,
} from "./document-plan/shared-roles.mjs";
import { readRs, sentenceOf, SNAKE_WORD } from "./rs/file.mjs";
import { relFromRepo } from "./workflow/run-record.mjs";
import { stringifyYaml } from "./yaml.mjs";

const USAGE =
  "usage: node src/document-plan.mjs open --label <label> [--series <name>]\n" +
  "       node src/document-plan.mjs create --plan <number | series/number> --order <rs>[,<rs> ...] " +
  "--connect <satellite>:<relation>:<nucleus> [--connect ...]\n" +
  "       node src/document-plan.mjs share --plan <number | series/number | file> --name <name> --member <rs>:<role id> --member ... \n" +
  "       node src/document-plan.mjs unshare --plan <number | series/number | file> --name <name>\n" +
  "       node src/document-plan.mjs roles --plan <number | series/number | file>\n" +
  "       node src/document-plan.mjs tree add --plan <number | series/number | file> --name <name> [--mention <rs>:<words> ...]\n" +
  "       node src/document-plan.mjs tree remove --plan <number | series/number | file> --name <name>\n" +
  "       node src/document-plan.mjs tree attach --plan <number | series/number | file> --child <node> --parent <node>\n" +
  "       node src/document-plan.mjs tree detach --plan <number | series/number | file> --child <node>\n" +
  "       node src/document-plan.mjs edit --plan <number | series/number | file> --file <path>\n" +
  "       node src/document-plan.mjs check [<file> ...]";
const CONNECT = /^([^:]+):([^:]+):([^:]+)$/;

const refused = (line) => ({ status: 1, lines: [`refused: ${line}`] });

// OPEN (kogaki#2069): `{ status, lines, path }`; the folder of a new plan with an empty rs/ in it, before its first RS
// file. The plan takes the next number under plans/, or under the folder of the series given (kogaki#2131), and the
// label given, which names a folder and is read by no command afterwards. No plan file is written.
export function open({ label, series = null }) {
  if (label === null) return refused("no --label is given");
  if (!SNAKE_WORD.test(label)) return refused(`--label ${JSON.stringify(label)} is not one snake_case word`);
  const badSeries = series === null ? null : seriesRefusal(series);
  if (badSeries) return refused(`--series ${badSeries}`);
  const at = series === null ? plansDir() : join(plansDir(), series);
  const taken = planFolders(at).find((f) => f.label === label);
  if (taken) return refused(`the label ${label} is held by ${relFromRepo(taken.dir)}`);
  const number = nextPlanNumber(at);
  const folder = join(at, `${number}_${label}`);
  mkdirSync(join(folder, PLAN_RS_DIR), { recursive: true });
  return {
    status: 0,
    lines: [`opened: ${relFromRepo(folder)}`, `plan: ${number}`],
    path: join(folder, DOCUMENT_PLAN_FILE),
  };
}

// CREATE (kogaki#1976): `{ status, lines, path }`; nothing is written unless `written:` is printed. The plan is the
// folder `open` made, and its RS files are read from the rs/ in it (kogaki#2069); each end of a connection is a Leg or
// a Stretch of the ReaderPath in it (kogaki#2104).
export function create({ plan: given, order, connects }) {
  if (given === null) return refused("no --plan is given; a plan's folder is made by `open --label <label>`");
  const named = planPathOf(given);
  if (named.error) return refused(named.error);
  const { path } = named;
  if (existsSync(path)) return refused(`${relFromRepo(path)} exists`);
  const read = readerPathOf(path, relFromRepo(path));
  if (read.error) return refused(read.error);
  const { rp } = read;
  const rsDir = planRsDir(path);
  const badOrder = orderRefusal(order, "--order");
  if (badOrder) return refused(badOrder);
  const records = new Map();
  for (const rs of order) {
    const file = join(rsDir, `${rs}.yaml`);
    if (!existsSync(file)) return refused(`the RS ${rs} has no file ${relFromRepo(file)}`);
    const r = readRs(file, relFromRepo(file));
    if (r.error) return refused(`the RS ${rs} is refused by readRs: ${r.error}`);
    records.set(rs, r);
  }
  const connections = [];
  for (const given of connects) {
    const m = CONNECT.exec(given);
    if (!m) return refused(`--connect ${JSON.stringify(given)} is not <satellite>:<relation>:<nucleus>`);
    const c = { satellite: m[1], relation: m[2], nucleus: m[3] };
    const bad = connectionRefusal(c, rp, "--connect");
    if (bad) return refused(bad);
    connections.push(c);
  }
  const plan = { order, connections };
  const refusal = documentPlanRefusal(plan, "the plan", rp);
  if (refusal) return refused(refusal);
  const top = nucleusOf(plan, rp);
  const held = records.get(top);
  writeFileSync(path, stringifyYaml(plan, { header: PLAN_HEADER }));
  return {
    status: 0,
    path,
    lines: [
      `written: ${relFromRepo(path)}`,
      held ? `top nucleus: ${top} ${sentenceOf(held.record, held.apex)}` : `top nucleus: ${top}`,
      `rs: ${order.length}`,
      `connections: ${connections.length}`,
    ],
  };
}

// CHECK (kogaki#1976): every file named, or the DocumentPlan of every folder under plans/; `{ status, lines }`.
export function check(files) {
  const paths = files.length
    ? files.map((f) => resolve(f))
    : planFolders()
        .map((f) => join(f.dir, DOCUMENT_PLAN_FILE))
        .filter((p) => existsSync(p));
  let status = 0;
  const lines = [];
  for (const path of paths) {
    const at = relFromRepo(path);
    const r = readDocumentPlan(path, at);
    if (r.error) {
      status = 1;
      lines.push(`refused: ${r.error}`);
      continue;
    }
    const rsDir = planRsDir(path);
    const members = membersRefusal(r.plan, at, rsDir) ?? treeHeldRefusal(r.plan, at, rsDir);
    if (members) {
      status = 1;
      lines.push(`refused: ${members}`);
      continue;
    }
    const shared = (r.plan[SHARED_ROLES] || []).length;
    lines.push(
      `${at}\ttop nucleus ${r.top}\trs ${r.plan.order.length}\tconnections ${r.plan.connections.length}\t` +
        `shared roles ${shared}\ttree attachments ${treeAttachments(r.plan).length}`,
    );
  }
  return { status, lines };
}

// The act's result with the plan's file it was given, which the page is drawn from.
const over = (path, r) => ({ ...r, path });

// SHARE, UNSHARE, ROLES (kogaki#1981): the arguments each takes, read into the verb of src/document-plan/shared-roles.mjs.
function sharedVerb(verb, rest) {
  let plan = null;
  let name = null;
  const members = [];
  let stray = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--plan") plan = rest[++i] ?? "";
    else if (rest[i] === "--name" && verb !== "roles") name = rest[++i] ?? "";
    else if (rest[i] === "--member" && verb === "share") members.push(rest[++i] ?? "");
    else stray ??= rest[i];
  }
  if (stray !== null) return refused(`the argument ${JSON.stringify(stray)} is not declared`);
  if (!plan) return refused("no --plan is given");
  const named = planPathOf(plan);
  if (named.error) return refused(named.error);
  const { path } = named;
  const at = relFromRepo(path);
  if (!existsSync(path)) return refused(`${at} does not exist`);
  const rsDir = planRsDir(path);
  if (verb === "share") return over(path, share({ path, at, name, members, rsDir }));
  if (verb === "unshare") return over(path, unshare({ path, at, name }));
  return over(path, roles({ path, at, rsDir }));
}

// TREE: the arguments `add`, `remove`, `attach` and `detach` each take, read into the verb of src/document-plan/role-tree.mjs.
const TREE_OPTIONS = {
  add: ["--plan", "--name", "--mention"],
  remove: ["--plan", "--name"],
  attach: ["--plan", "--child", "--parent"],
  detach: ["--plan", "--child"],
};
function treeVerb(act, rest) {
  const options = TREE_OPTIONS[act];
  if (!options) return refused(`tree ${JSON.stringify(act ?? "")} is not add, remove, attach or detach`);
  const given = { "--mention": [] };
  let stray = null;
  for (let i = 0; i < rest.length; i++) {
    if (!options.includes(rest[i])) stray ??= rest[i];
    else if (rest[i] === "--mention") given["--mention"].push(rest[++i] ?? "");
    else given[rest[i]] = rest[++i] ?? "";
  }
  if (stray !== null) return refused(`the argument ${JSON.stringify(stray)} is not declared`);
  if (!given["--plan"]) return refused("no --plan is given");
  const named = planPathOf(given["--plan"]);
  if (named.error) return refused(named.error);
  const { path } = named;
  const at = relFromRepo(path);
  if (!existsSync(path)) return refused(`${at} does not exist`);
  const on = { path, at, rsDir: planRsDir(path) };
  const name = given["--name"] ?? null;
  const child = given["--child"] ?? null;
  if (act === "add") return over(path, treeAdd({ ...on, name, mentions: given["--mention"] }));
  if (act === "remove") return over(path, treeRemove({ ...on, name }));
  if (act === "detach") return over(path, treeDetach({ ...on, child }));
  return over(path, treeAttach({ ...on, child, parent: given["--parent"] ?? null }));
}

// EDIT (kogaki#2114): the lines of a file, one to a line as the Dossier's editor copies them, applied in order through
// `applyRoleLine`; the plan is written once, and not at all where a line is refused or the result is.
export function edit({ path, at, file }) {
  if (file === null || file === "") return refused("no --file is given");
  if (!existsSync(file)) return refused(`${file} does not exist`);
  const read = readDocumentPlan(path, at);
  if (read.error) return refused(read.error);
  const { plan, rp } = read;
  const rsDir = planRsDir(path);
  const data = roleDataOf(plan, rp, (rs) => rsRecord(rsDir, rs));
  if (data.error) return refused(data.error);
  let state = roleStateOf(plan);
  const lines = readFileSync(file, "utf8").split("\n");
  let applied = 0;
  for (const [i, line] of lines.entries()) {
    if (line.trim() === "") continue;
    const r = applyRoleLine(state, data.data, line);
    if (r.refusal) return refused(`line ${i + 1}, ${JSON.stringify(line.trim())}: ${r.refusal}`);
    state = r.state;
    applied++;
  }
  const next = planWithRoleState(plan, state);
  const refusal =
    documentPlanRefusal(next, at, rp) ?? membersRefusal(next, at, rsDir) ?? treeHeldRefusal(next, at, rsDir);
  if (refusal) return refused(refusal);
  writePlan(path, next);
  return { status: 0, lines: [`edited: ${at}`, `lines: ${applied}`] };
}

function editVerb(rest) {
  let plan = null;
  let file = null;
  let stray = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--plan") plan = rest[++i] ?? "";
    else if (rest[i] === "--file") file = rest[++i] ?? "";
    else stray ??= rest[i];
  }
  if (stray !== null) return refused(`the argument ${JSON.stringify(stray)} is not declared`);
  if (!plan) return refused("no --plan is given");
  const named = planPathOf(plan);
  if (named.error) return refused(named.error);
  const { path } = named;
  const at = relFromRepo(path);
  if (!existsSync(path)) return refused(`${at} does not exist`);
  return over(path, edit({ path, at, file }));
}

function main(argv) {
  const [verb, ...rest] = argv;
  let r;
  if (verb === "open") {
    let label = null;
    let series = null;
    let stray = null;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--label") label = rest[++i] ?? "";
      else if (rest[i] === "--series") series = rest[++i] ?? "";
      else stray ??= rest[i];
    }
    r = stray !== null ? refused(`the argument ${JSON.stringify(stray)} is not declared`) : open({ label, series });
  } else if (verb === "create") {
    let plan = null;
    let order = [];
    const connects = [];
    let stray = null;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--plan") plan = rest[++i] ?? "";
      else if (rest[i] === "--order") order = (rest[++i] ?? "").split(",").filter((s) => s !== "");
      else if (rest[i] === "--connect") connects.push(rest[++i] ?? "");
      else stray ??= rest[i];
    }
    r =
      stray !== null
        ? refused(`the argument ${JSON.stringify(stray)} is not declared`)
        : create({ plan, order, connects });
  } else if (verb === "share" || verb === "unshare" || verb === "roles") r = sharedVerb(verb, rest);
  else if (verb === "tree") r = treeVerb(rest[0], rest.slice(1));
  else if (verb === "edit") r = editVerb(rest);
  else if (verb === "check") r = check(rest);
  else {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  // EVERY ACT GIVEN A PLAN, refused by none, draws the plan's page again (kogaki#2069).
  const lines = r.status === 0 && r.path ? [...r.lines, redrawPage(r.path)] : r.lines;
  if (lines.length) process.stdout.write(`${lines.join("\n")}\n`);
  process.exit(r.status);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
