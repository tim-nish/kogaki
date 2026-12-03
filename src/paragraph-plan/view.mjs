// paragraph-plan/view — the view: per Leg each Segment with what is bound to it and its Edges (kogaki#1865,
// kogaki#1876). Cut from src/paragraph-plan.mjs along its headed sections (kogaki#1792).
// SPEC REFERENCES IN THIS FILE (kogaki#902; one carrier, kogaki#982): the rule lives in
// `src/SPEC-REFERENCES.md`. This module names no spec content, so its names table is empty.
import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseYaml } from "../yaml.mjs";
import { paragraphPlanPathFor, readParagraphPlanBeside } from "../compose.mjs";
import { REPO, relFromRepo } from "../workflow/run-record.mjs";
import { readReaderPathJob } from "../workflow/detached-job.mjs";
import { readMovesOfPlan, readParagraphPlanOfPlan, readPlanLegs } from "../document-plan/legs.mjs";
import { DOCUMENT_PLAN_FILE, paragraphPlanNumberOf } from "../document-plan/place.mjs";
import { readAdoptedBrief } from "./brief.mjs";
import { legSentences } from "../structure-mapping/arguments.mjs";
import { START_FILE } from "./stage.mjs";
import { unitIdFor } from "./units.mjs";

// ---------------------------------------------------------------------------
// THE VIEW (kogaki#1650, kogaki#1876): per Leg, its text; per Segment, the Leg's sentence bound to it and its Edges;
// with a run, the refusals the Leg met. A rendering that writes nothing; the plan is read through /draft's own
// reader, so a moved Brief is refused alike.
export const escapeRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oneLineText = (v) =>
  String(v)
    .replace(/\s*\n\s*/g, " ")
    .trim();
const cell = (v) => oneLineText(v ?? "").replace(/\|/g, "\\|");
const edgesText = (edges) =>
  (edges || []).map((e) => `${e.sense === null ? "(none)" : e.sense} to ${e.to.join(", ")}`).join("; ") || "(none)";

function viewRun(runDir, briefSha, shaKey = "brief_sha256", from = "Brief") {
  let start;
  try {
    start = JSON.parse(readFileSync(join(runDir, START_FILE), "utf8"));
  } catch (e) {
    return { error: `the run at ${relFromRepo(runDir)} has no start record a reader can read (${e.message})` };
  }
  if (start[shaKey] !== briefSha) {
    return {
      error:
        `the run at ${relFromRepo(runDir)} was made from a different ${from}: its start record names sha256 ` +
        `${start[shaKey]}, and the plan names sha256 ${briefSha}`,
    };
  }
  const job = readReaderPathJob(runDir);
  if (!job) return { error: `the run at ${relFromRepo(runDir)} has no job record` };
  return { start, job };
}

// The refusals of one Leg's unit, each with the paragraphs it names (none: the whole Leg) and the ids of `axisIds`
// it names. A refusal names its site as `Leg <id>, paragraph <n>` or opens with `paragraph <n>:`.
const REFUSAL_SITE = /(?:^|Leg [^,\s]+, )paragraph (\d+)/gi;
export function legRefusals(job, unitId, axisIds = []) {
  const u = (job.units || []).find((x) => x.id === unitId);
  return ((u && u.refusals) || [])
    .map((r) => String(r))
    .map((text) => ({
      text: oneLineText(text),
      paragraphs: [...new Set([...text.matchAll(REFUSAL_SITE)].map((m) => Number(m[1])))],
      axes: axisIds.filter((a) => new RegExp(`\\b${escapeRe(a)}\\b`).test(text)),
    }));
}

// The Leg's sentences, read from the Brief's `structure` at the Leg's relation; none where it carries none.
function sentencesOf(brief, leg) {
  const st = brief.record.structure;
  try {
    return st ? legSentences({ roles: st.roles || [], relations: st.relations || [] }, leg.relation) : [];
  } catch {
    return [];
  }
}

export function paragraphPlanView(planPath, { runDir = null } = {}) {
  let record;
  try {
    record = parseYaml(readFileSync(planPath, "utf8"), planPath);
  } catch (e) {
    return { error: `the ParagraphPlan file at ${planPath} cannot be read (${e.message})` };
  }
  if (record && record.document_plan) return viewOfPlan(planPath, runDir);
  const named = record && record.brief && record.brief.path;
  if (typeof named !== "string" || named === "")
    return { error: `the ParagraphPlan file at ${planPath} names no Brief` };
  const briefPath = resolve(REPO, named);
  if (paragraphPlanPathFor(briefPath) !== resolve(planPath)) {
    return { error: `the ParagraphPlan file at ${planPath} is not beside the Brief it names (${named})` };
  }
  const brief = readAdoptedBrief(briefPath);
  if (brief.error) return { error: brief.error };
  const plan = readParagraphPlanBeside(briefPath, brief.text, brief.legs);
  if (plan.error) return { error: plan.error };
  const run = runDir ? viewRun(runDir, plan.record.brief.sha256) : null;
  if (run && run.error) return { error: run.error };
  const lines = [
    `# ParagraphPlan view: ${relFromRepo(resolve(planPath))}`,
    "",
    `Brief: \`${plan.record.brief.path}\` (sha256 \`${plan.record.brief.sha256}\`). ` +
      `Run: ${run ? `\`${relFromRepo(resolve(runDir))}\`` : "none given"}.`,
  ];
  lines.push(
    ...legBlocks(
      brief.legs,
      plan.record.legs,
      brief.legs.map((leg) => sentencesOf(brief, leg)),
      run,
    ),
  );
  return { lines };
}

// THE VIEW OF A PARAGRAPHPLAN MADE FROM A DOCUMENTPLAN: the file `paragraph-plan-<n>.yaml` in the plan's folder, read
// against the `document-plan.yaml` beside it and its RS files as they stand. Each Leg names the Move it was fitted
// to, read from `paragraph-plan-<n>.moves.yaml` where that file stands.
function viewOfPlan(planPath, runDir) {
  const path = resolve(planPath);
  const number = paragraphPlanNumberOf(basename(path));
  if (number === null)
    return {
      error: `${planPath} is not a paragraph-plan-<n>.yaml in a plan's folder beside its ${DOCUMENT_PLAN_FILE}`,
    };
  const read = readPlanLegs(join(dirname(path), DOCUMENT_PLAN_FILE));
  if (read.error) return { error: read.error };
  const plan = readParagraphPlanOfPlan(read, number);
  if (plan.absent) return { error: `${plan.absent} does not exist` };
  if (plan.error) return { error: plan.error };
  const run = runDir ? viewRun(runDir, plan.record.document_plan.sha256, "document_plan_sha256", "DocumentPlan") : null;
  if (run && run.error) return { error: run.error };
  const fitted = readMovesOfPlan(read, number);
  if (fitted.error) return { error: fitted.error };
  return {
    lines: [
      `# ParagraphPlan view: ${plan.at}`,
      "",
      `DocumentPlan: \`${read.at}\` (sha256 \`${plan.record.document_plan.sha256}\`). ` +
        `Run: ${run ? `\`${relFromRepo(resolve(runDir))}\`` : "none given"}.`,
      "",
      fitted.absent ? `Moves: none recorded, \`${fitted.absent}\` does not exist.` : `Moves: \`${fitted.at}\`.`,
      ...legBlocks(read.legs, plan.record.legs, read.sentences, run, fitted.moves || null),
    ],
  };
}

// One block per Leg: its text, with `moves` the Move it was fitted to, each Segment with the Leg's sentence bound to
// it and its Edges, and, with a run, the refusals the Leg met.
function legBlocks(legs, entries, sentencesByLeg, run, moves = null) {
  const lines = [];
  for (const [li, leg] of legs.entries()) {
    const entry = entries[li];
    lines.push("", `## Leg ${leg.leg_id}`, "", `- **Text:** ${oneLineText(leg.text)}`);
    if (moves) {
      const m = moves.get(leg.leg_id);
      lines.push(
        `- **Move:** ${m ? `\`${m.move}\`${m.pinned ? ", named for this Leg at the start" : ""}, ${m.met} of ${m.compared} compared Edge(s) met` : "none"}`,
      );
    }
    if (!entry.segments) lines.push("- **Segments:** none");
    else {
      const sentences = sentencesByLeg[li];
      lines.push("", "| Segment | Bound | Edges |", "|---|---|---|");
      for (const [k, g] of entry.segments.entries()) {
        const s = g.bind === null ? null : sentences[g.bind - 1];
        const bound = g.bind === null ? "Neither" : s ? `${g.bind}. ${s.sentence}` : `sentence ${g.bind}`;
        lines.push(`| ${k + 1} | ${cell(bound)} | ${cell(edgesText(g.edges))} |`);
      }
    }
    if (run) {
      const met = legRefusals(run.job, unitIdFor(li));
      lines.push("", `- **Refusals in this run:** ${met.length ? "" : "none"}`, ...met.map((r) => `  - ${r.text}`));
    }
  }
  return lines;
}
