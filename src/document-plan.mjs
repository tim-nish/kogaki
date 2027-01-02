// document-plan — the command over a plan's one file, plans/<number>_<label>/document-plan.yaml (kogaki#1976,
// kogaki#2134): `create` makes the plan's folder (kogaki#2069) and writes the file with nothing filled in; `share` adds
// the shared Roles of its RS part (kogaki#1981) and `tree` the Role tree; `edit` applies lines of the Dossier's editor
// to both (kogaki#2114). Each act given a plan that is not refused ends by drawing the plan's page again
// (src/document-plan/page.mjs). `select-passages` selects the plan's Passages (kogaki#2140) and is the one act that calls
// a model. The file's reader is src/document-plan/file.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { documentPlanRefusal, readDocumentPlan, readRsPart, SHARED_ROLES } from "./document-plan/file.mjs";
import { redrawPage } from "./document-plan/page.mjs";
import {
  DOCUMENT_PLAN_FILE,
  nextPlanNumber,
  oldFormRefusal,
  planFolders,
  planPathOf,
  planRsDir,
  plansDir,
  seriesRefusal,
} from "./document-plan/place.mjs";
import { selectPassages, setPassage } from "./document-plan/select-passages.mjs";
import { applyRoleLine, planWithRoleState, roleDataOf, roleStateOf } from "./document-plan/role-lines.mjs";
import { treeAttachments } from "./document-plan/role-tree-file.mjs";
import { treeAdd, treeDetach, treeHeldRefusal, treeAttach, treeRemove } from "./document-plan/role-tree.mjs";
import { membersRefusal, roles, rsRecord, share, unshare, writePlan } from "./document-plan/shared-roles.mjs";
import { readReaderPath } from "./reader-path/file.mjs";
import { SNAKE_WORD } from "./rs/file.mjs";
import { relFromRepo } from "./workflow/run-record.mjs";

const USAGE =
  "usage: node src/document-plan.mjs create --label <label> [--series <name>]\n" +
  "       node src/document-plan.mjs share --plan <number | series/number | file> --name <name> --member <rs>:<role id> --member ... \n" +
  "       node src/document-plan.mjs unshare --plan <number | series/number | file> --name <name>\n" +
  "       node src/document-plan.mjs roles --plan <number | series/number | file>\n" +
  "       node src/document-plan.mjs tree add --plan <number | series/number | file> --name <name> [--mention <rs>:<words> ...]\n" +
  "       node src/document-plan.mjs tree remove --plan <number | series/number | file> --name <name>\n" +
  "       node src/document-plan.mjs tree attach --plan <number | series/number | file> --child <node> --parent <node>\n" +
  "       node src/document-plan.mjs tree detach --plan <number | series/number | file> --child <node>\n" +
  "       node src/document-plan.mjs edit --plan <number | series/number | file> --file <path>\n" +
  "       node src/document-plan.mjs select-passages --plan <number | series/number | file> [--leg <id> --passage <slug>]\n" +
  "       node src/document-plan.mjs check [<file> ...]";

const refused = (line) => ({ status: 1, lines: [`refused: ${line}`] });

// THE FILE `create` WRITES: what a Draft needs, with no value given.
const EMPTY_PLAN = `# The one file a plan's Draft is written from.
# \`node src/reader-path.mjs check --plan <number | series/number>\` names what it still lacks.
move_source:
stretches:
  - id: stretch_1
    holds:
      - id: leg_1
        statement:
`;

// CREATE (kogaki#2134): `{ status, lines, path }`; a new plan's folder with the plan's file in it, nothing filled in. The
// plan takes the next number under plans/, or under the folder of the series given (kogaki#2131), and the label given,
// which names a folder and is read by no command afterwards.
export function create({ label, series = null }) {
  if (label === null) return refused("no --label is given");
  if (!SNAKE_WORD.test(label)) return refused(`--label ${JSON.stringify(label)} is not one snake_case word`);
  const badSeries = series === null ? null : seriesRefusal(series);
  if (badSeries) return refused(`--series ${badSeries}`);
  const at = series === null ? plansDir() : join(plansDir(), series);
  const taken = planFolders(at).find((f) => f.label === label);
  if (taken) return refused(`the label ${label} is held by ${relFromRepo(taken.dir)}`);
  const number = nextPlanNumber(at);
  const folder = join(at, `${number}_${label}`);
  const path = join(folder, DOCUMENT_PLAN_FILE);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, EMPTY_PLAN);
  return { status: 0, lines: [`created: ${relFromRepo(folder)}`, `plan: ${number}`], path };
}

// CHECK (kogaki#1976): every file named, or the DocumentPlan of every folder under plans/; `{ status, lines }`. A folder
// in the form before kogaki#2134 is refused.
export function check(files) {
  const paths = files.length
    ? files.map((f) => resolve(f))
    : planFolders()
        .map((f) => join(f.dir, DOCUMENT_PLAN_FILE))
        .filter((p) => existsSync(p) || oldFormRefusal(dirname(p)));
  let status = 0;
  const lines = [];
  for (const path of paths) {
    const at = relFromRepo(path);
    const old = oldFormRefusal(dirname(path));
    const r = old ? { error: old } : readDocumentPlan(path, at);
    if (r.error) {
      status = 1;
      lines.push(`refused: ${r.error}`);
      continue;
    }
    if (!r.plan.order) {
      lines.push(`${at}\tlegs ${r.rp.legs.length}\tno \`order\``);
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
  const read = readRsPart(path, at);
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

// SELECT-PASSAGES (kogaki#2140): the step over the whole plan, or with --leg and --passage one Leg's Passage set.
async function selectVerb(rest) {
  const given = {};
  let stray = null;
  for (let i = 0; i < rest.length; i++) {
    if (["--plan", "--leg", "--passage"].includes(rest[i])) given[rest[i]] = rest[++i] ?? "";
    else stray ??= rest[i];
  }
  if (stray !== null) return refused(`the argument ${JSON.stringify(stray)} is not declared`);
  if (!given["--plan"]) return refused("no --plan is given");
  const [leg, passage] = [given["--leg"], given["--passage"]];
  if ((leg === undefined) !== (passage === undefined)) return refused("--leg and --passage are given together");
  const named = planPathOf(given["--plan"]);
  if (named.error) return refused(named.error);
  const { path } = named;
  const folder = dirname(path);
  const rp = readReaderPath(folder);
  if (rp.absent) return refused(`${relFromRepo(path)} does not exist`);
  if (rp.refusals) return refused(`${DOCUMENT_PLAN_FILE}: ${rp.refusals.join("; ")}`);
  return over(path, leg === undefined ? await selectPassages(folder, rp) : setPassage(folder, rp, leg, passage));
}

function usage() {
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}

function createVerb(rest) {
  let label = null;
  let series = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--label") label = rest[++i] ?? "";
    else if (rest[i] === "--series") series = rest[++i] ?? "";
    else usage();
  }
  return create({ label, series });
}

async function main(argv) {
  const [verb, ...rest] = argv;
  let r;
  if (verb === "create") r = createVerb(rest);
  else if (verb === "share" || verb === "unshare" || verb === "roles") r = sharedVerb(verb, rest);
  else if (verb === "tree") r = treeVerb(rest[0], rest.slice(1));
  else if (verb === "edit") r = editVerb(rest);
  else if (verb === "select-passages") r = await selectVerb(rest);
  else if (verb === "check") r = check(rest);
  else usage();
  // EVERY ACT GIVEN A PLAN, refused by none, draws the plan's page again (kogaki#2069).
  const lines = r.status === 0 && r.path ? [...r.lines, redrawPage(r.path)] : r.lines;
  if (lines.length) process.stdout.write(`${lines.join("\n")}\n`);
  process.exit(r.status);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
