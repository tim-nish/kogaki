// document-plan/runs — where the runs of one DocumentPlan leave their files: the folder `<root>/runs/<number>_<label>/`,
// `<root>` the folder `plans/` stands in. It holds `draft-<n>/`, the Draft workspace of the ParagraphPlan numbered
// `n`; `paragraph-plan/<start instant>/`, one folder for each /paragraph-plan job; and `page/`, the plan's page. The
// folder is found by the plan's number, and its label is read by no command. No model call is made here.
import { mkdirSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { keepLast, pruneWithin } from "../runs.mjs";
import { planFolder, planFolders } from "./place.mjs";

export const PLAN_JOBS_DIR = "paragraph-plan";
export const PLAN_PAGE_DIR = "page";
const DRAFT_WORKSPACE = /^draft-[1-9]\d*$/;

// THE FOLDER of the plan whose file is `planPath`, a `plans/<number>_<label>/document-plan.yaml`: `{ dir }`, the one
// folder under `<root>/runs/` that carries the plan's number or, where none does, the folder named as the plan's is
// now, not yet made; or `{ error }` naming the folders where more than one carries the number.
export function planRunsDir(planPath) {
  const folder = dirname(planPath);
  const runs = join(dirname(dirname(folder)), "runs");
  const { number } = planFolder(basename(folder));
  const found = planFolders(runs).filter((f) => Number(f.number) === Number(number));
  if (found.length > 1)
    return {
      error: `the number ${number} names ${found.length} folders under ${runs}: ${found.map((f) => basename(f.dir)).join(", ")}`,
    };
  return { dir: found.length ? found[0].dir : join(runs, basename(folder)) };
}

function said(removed, dir) {
  if (removed.length)
    process.stderr.write(
      `runs: pruned ${removed.length} run(s) beyond keep-last from ${dir} (${removed.join(", ")})\n`,
    );
}

// THE DRAFT WORKSPACE of the ParagraphPlan numbered `n`, resolved and not made.
export const planDraftDir = (runsDir, n) => join(runsDir, `draft-${n}`);

// ENTER IT, as `resolve` does: the plan's `draft-<n>` folders beyond the draft lane's keep-last bound are removed,
// oldest first, and this one is made. A folder of another name in the plan's folder is neither counted nor removed.
export function enterPlanDraft(runsDir, n, { keep = null } = {}) {
  mkdirSync(runsDir, { recursive: true });
  const dir = planDraftDir(runsDir, n);
  const others = readdirSync(runsDir).filter((name) => !DRAFT_WORKSPACE.test(name));
  said(pruneWithin(runsDir, basename(dir), keep ?? keepLast("draft"), others), runsDir);
  mkdirSync(dir, { recursive: true });
  return dir;
}

// THE FOLDER OF THE PLAN'S /paragraph-plan JOBS, one folder in it for each job, named by its start instant.
export const planJobsDir = (runsDir) => join(runsDir, PLAN_JOBS_DIR);

// ENTER A JOB'S FOLDER: the plan's job folders beyond the brief lane's keep-last bound, the bound they were under in
// `runs/brief/`, are removed, oldest first, and this one is made.
export function enterPlanJob(runsDir, stamp, { keep = null } = {}) {
  const jobs = planJobsDir(runsDir);
  mkdirSync(jobs, { recursive: true });
  said(pruneWithin(jobs, stamp, keep ?? keepLast("brief")), jobs);
  const dir = join(jobs, stamp);
  mkdirSync(dir, { recursive: true });
  return dir;
}

// THE FOLDER OF THE PLAN'S PAGE, written over at each showing.
export const planPageDir = (runsDir) => join(runsDir, PLAN_PAGE_DIR);
