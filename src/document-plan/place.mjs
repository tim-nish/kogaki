// document-plan/place — where a DocumentPlan stands, and where the files made from it stand beside it: the folder
// `plans/<number>_<label>/` holds `rs/` with the plan's RS files, `document-plan.yaml`, the page `dossier.html`
// (kogaki#2069), each `paragraph-plan-<n>.yaml` and each `draft-<n>.md`. The number names the plan and the label is
// read by no command. A series is a folder `plans/<series>/` of such folders, its plans named `<series>/<number>`
// (kogaki#2131). No model call is made here.
import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { REPO } from "../workflow/run-record.mjs";

export const PLANS_DIR = "plans";
export const DOCUMENT_PLAN_FILE = "document-plan.yaml";
export const PLAN_RS_DIR = "rs";
export const PAGE_FILE = "dossier.html";
const FOLDER = /^(\d+)_([a-z][a-z0-9]*(?:_[a-z0-9]+)*)$/;
const SERIES = /^[a-z][a-z0-9-]*$/;
const IN_SERIES = /^([^/]+)\/(\d+)$/;
const PARAGRAPH_PLAN = /^paragraph-plan-([1-9]\d*)\.yaml$/;

// `KOGAKI_PLANS_DIR` replaces plans/, FOR FIXTURES ONLY.
export const plansDir = () => process.env.KOGAKI_PLANS_DIR || join(REPO, PLANS_DIR);

// Why `name` is not a series' name, or null where it is one.
export const seriesRefusal = (name) =>
  SERIES.test(name)
    ? null
    : `${JSON.stringify(name)} is not a series' name, one word of lower-case letters, digits and hyphens that begins with a letter`;

// A folder's name read as `{ number, label }`, or null where it is not `<number>_<label>`.
export function planFolder(name) {
  const m = FOLDER.exec(name);
  return m ? { number: m[1], label: m[2] } : null;
}

// The plan folders under `dir`, lowest number first: each `{ number, label, dir }`.
export function planFolders(dir = plansDir()) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((n) => ({ ...planFolder(n), dir: join(dir, n) }))
    .filter((f) => f.number !== undefined)
    .sort((a, b) => Number(a.number) - Number(b.number));
}

// THE NUMBER `create` GIVES A NEW PLAN: one more than the highest under `dir`, three digits wide.
export function nextPlanNumber(dir = plansDir()) {
  const highest = planFolders(dir).reduce((n, f) => Math.max(n, Number(f.number)), 0);
  return String(highest + 1).padStart(3, "0");
}

// The plan numbered `number` among the plan folders of `dir`, as `planPathOf` answers.
function numberedPlan(number, dir) {
  const found = planFolders(dir).filter((f) => Number(f.number) === Number(number));
  if (found.length === 1) return { path: join(found[0].dir, DOCUMENT_PLAN_FILE) };
  return {
    error: found.length
      ? `the number ${number} names ${found.length} folders under ${dir}: ${found.map((f) => basename(f.dir)).join(", ")}`
      : `no folder under ${dir} carries the number ${number}`,
  };
}

// Why the plan's folder `folder` is refused in the form before kogaki#2134, or null where it is not in it.
export function oldFormRefusal(folder) {
  const old = join(folder, "reader-path.yaml");
  return existsSync(old) ? `the keys of ${old} now stand in ${DOCUMENT_PLAN_FILE}` : null;
}

// THE PLAN A COMMAND IS GIVEN, its number alone, `<series>/<number>` or the path of its file: `{ path }`, or `{ error }`
// naming what was given, or the file of a folder in the old form.
export function planPathOf(given, dir = plansDir()) {
  const named = planNamed(given, dir);
  const old = named.error ? null : oldFormRefusal(dirname(named.path));
  return old ? { error: old } : named;
}

function planNamed(given, dir) {
  if (/^\d+$/.test(given)) return numberedPlan(given, dir);
  const m = IN_SERIES.exec(given);
  if (m) {
    const [, series, number] = m;
    const bad = seriesRefusal(series);
    if (bad) return { error: bad };
    const at = join(dir, series);
    return existsSync(at) ? numberedPlan(number, at) : { error: `${given}: the series folder ${at} does not exist` };
  }
  const path = resolve(given);
  if (basename(path) !== DOCUMENT_PLAN_FILE || !planFolder(basename(dirname(path))))
    return { error: `${given} is not a plan's number or a ${PLANS_DIR}/<number>_<label>/${DOCUMENT_PLAN_FILE}` };
  return { path };
}

// THE FOLDER OF A PLAN'S RS FILES, `rs/` in the folder that holds its `document-plan.yaml`.
export const planRsDir = (planPath) => join(dirname(planPath), PLAN_RS_DIR);

export const paragraphPlanFile = (n) => `paragraph-plan-${n}.yaml`;
// The file naming the Move each Leg of `paragraph-plan-<n>.yaml` was fitted to. A person reads it; no command that
// builds a Packet does.
export const paragraphPlanMovesFile = (n) => `paragraph-plan-${n}.moves.yaml`;
export const draftFile = (n, lang = "en") => (lang === "en" ? `draft-${n}.md` : `draft-${n}.${lang}.md`);

// The number of a ParagraphPlan file's name, or null where the name is not `paragraph-plan-<n>.yaml`.
export function paragraphPlanNumberOf(name) {
  const m = PARAGRAPH_PLAN.exec(name);
  return m ? Number(m[1]) : null;
}

// The numbers of the ParagraphPlan files in a plan's folder, lowest first.
export function paragraphPlanNumbers(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .map(paragraphPlanNumberOf)
    .filter((n) => n !== null)
    .sort((a, b) => a - b);
}
