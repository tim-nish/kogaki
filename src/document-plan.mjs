// document-plan — the command that joins RS files under rs/ into one DocumentPlan (kogaki#1976), the file
// plans/<number>_<label>/document-plan.yaml: the RSs in reading order and each connection's Satellite, relation and
// Nucleus, as the maintainer settled them with the Session, the shared Roles `share` adds (kogaki#1981) and the Role
// tree `tree` adds. It calls no model. The file's reader is src/document-plan/file.mjs.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  connectionRefusal,
  documentPlanRefusal,
  orderRefusal,
  readDocumentPlan,
  SHARED_ROLES,
  topsOf,
} from "./document-plan/file.mjs";
import { DOCUMENT_PLAN_FILE, nextPlanNumber, planFolders, planPathOf, plansDir } from "./document-plan/place.mjs";
import { treeAttachments } from "./document-plan/role-tree-file.mjs";
import { treeAdd, treeDetach, treeHeldRefusal, treeAttach, treeRemove } from "./document-plan/role-tree.mjs";
import { membersRefusal, PLAN_HEADER, roles, share, unshare } from "./document-plan/shared-roles.mjs";
import { readRs, sentenceOf, SNAKE_WORD } from "./rs/file.mjs";
import { REPO, relFromRepo } from "./workflow/run-record.mjs";
import { stringifyYaml } from "./yaml.mjs";

// `KOGAKI_RS_DIR` replaces rs/, and `KOGAKI_PLANS_DIR` (src/document-plan/place.mjs) plans/, FOR FIXTURES ONLY.
const rsDir = () => process.env.KOGAKI_RS_DIR || join(REPO, "rs");
const USAGE =
  "usage: node src/document-plan.mjs create --label <label> --order <rs>[,<rs> ...] " +
  "--connect <satellite>:<relation>:<nucleus> [--connect ...]\n" +
  "       node src/document-plan.mjs share --plan <number | file> --name <name> --member <rs>:<role id> --member ... \n" +
  "       node src/document-plan.mjs unshare --plan <number | file> --name <name>\n" +
  "       node src/document-plan.mjs roles --plan <number | file>\n" +
  "       node src/document-plan.mjs tree add --plan <number | file> --name <name> [--mention <rs>:<words> ...]\n" +
  "       node src/document-plan.mjs tree remove --plan <number | file> --name <name>\n" +
  "       node src/document-plan.mjs tree attach --plan <number | file> --child <node> --parent <node> --holds <sentence>\n" +
  "       node src/document-plan.mjs tree detach --plan <number | file> --child <node>\n" +
  "       node src/document-plan.mjs check [<file> ...]";
const CONNECT = /^([^:]+):([^:]+):([^:]+)$/;

const refused = (line) => ({ status: 1, lines: [`refused: ${line}`] });

// CREATE (kogaki#1976): `{ status, lines }`; nothing is written unless `written:` is printed. The plan takes the next
// number under plans/ and the label given, which names a folder and is read by no command afterwards.
export function create({ label, order, connects }) {
  if (label === null) return refused("no --label is given");
  if (!SNAKE_WORD.test(label)) return refused(`--label ${JSON.stringify(label)} is not one snake_case word`);
  const taken = planFolders().find((f) => f.label === label);
  if (taken) return refused(`the label ${label} is held by ${relFromRepo(taken.dir)}`);
  const folder = join(plansDir(), `${nextPlanNumber()}_${label}`);
  const path = join(folder, DOCUMENT_PLAN_FILE);
  const badOrder = orderRefusal(order, "--order");
  if (badOrder) return refused(badOrder);
  const records = new Map();
  for (const rs of order) {
    const file = join(rsDir(), `${rs}.yaml`);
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
    const bad = connectionRefusal(c, order, "--connect");
    if (bad) return refused(bad);
    connections.push(c);
  }
  const plan = { order, connections };
  const refusal = documentPlanRefusal(plan, "the plan");
  if (refusal) return refused(refusal);
  const [top] = topsOf(plan);
  const { record, apex } = records.get(top);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, stringifyYaml(plan, { header: PLAN_HEADER }));
  return {
    status: 0,
    lines: [
      `written: ${relFromRepo(path)}`,
      `top nucleus: ${top} ${sentenceOf(record, apex)}`,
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
    const members = membersRefusal(r.plan, at, rsDir()) ?? treeHeldRefusal(r.plan, at, rsDir());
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
  if (verb === "share") return share({ path, at, name, members, rsDir: rsDir() });
  if (verb === "unshare") return unshare({ path, at, name });
  return roles({ path, at, rsDir: rsDir() });
}

// TREE: the arguments `add`, `remove`, `attach` and `detach` each take, read into the verb of src/document-plan/role-tree.mjs.
const TREE_OPTIONS = {
  add: ["--plan", "--name", "--mention"],
  remove: ["--plan", "--name"],
  attach: ["--plan", "--child", "--parent", "--holds"],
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
  const on = { path, at, rsDir: rsDir() };
  const name = given["--name"] ?? null;
  const child = given["--child"] ?? null;
  if (act === "add") return treeAdd({ ...on, name, mentions: given["--mention"] });
  if (act === "remove") return treeRemove({ ...on, name });
  if (act === "detach") return treeDetach({ ...on, child });
  return treeAttach({ ...on, child, parent: given["--parent"] ?? null, holds: given["--holds"] ?? null });
}

function main(argv) {
  const [verb, ...rest] = argv;
  let r;
  if (verb === "create") {
    let label = null;
    let order = [];
    const connects = [];
    let stray = null;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--label") label = rest[++i] ?? "";
      else if (rest[i] === "--order") order = (rest[++i] ?? "").split(",").filter((s) => s !== "");
      else if (rest[i] === "--connect") connects.push(rest[++i] ?? "");
      else stray ??= rest[i];
    }
    r =
      stray !== null
        ? refused(`the argument ${JSON.stringify(stray)} is not declared`)
        : create({ label, order, connects });
  } else if (verb === "share" || verb === "unshare" || verb === "roles") r = sharedVerb(verb, rest);
  else if (verb === "tree") r = treeVerb(rest[0], rest.slice(1));
  else if (verb === "check") r = check(rest);
  else {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  if (r.lines.length) process.stdout.write(`${r.lines.join("\n")}\n`);
  process.exit(r.status);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
