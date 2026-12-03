// paragraph-plan/run-dir — the run directory and the start act that opens it. Cut from src/paragraph-plan.mjs along its headed
// sections (kogaki#1792); the design and its rulings are stated at the entry and in the Issues each
// block below names.
// SPEC REFERENCES IN THIS FILE (kogaki#902; one carrier, kogaki#982): the rule lives in
// `src/SPEC-REFERENCES.md`. This module names no spec content, so its names table is empty.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { loadMoveContracts, personaPriorKnowledgeLine, readerPersona, sha256 } from "../compose.mjs";
import { resolveJudgeBinary, settingValue } from "../workflow/judge.mjs";
import { relFromRepo, readRowTable } from "../workflow/run-record.mjs";
import {
  jobHeartbeatMs,
  jobStallS,
  readReaderPathJob,
  readerPathJobPath,
  readerPathUnitCandidatePath,
  startDetachedJobSupervisor,
} from "../workflow/detached-job.mjs";
import { enterRun, laneDir } from "../runs.mjs";
import { audiencePathOf, readAdoptedBrief } from "./brief.mjs";
import { CANDIDATES_SETTING, NAME_ROW, SYMBOLS_ROW } from "./move-choice.mjs";
import { legSentences } from "../structure-mapping/arguments.mjs";
import { DONE_FILE, PARAGRAPH_PLAN_TABLE, START_FILE, fail, writeJson } from "./stage.mjs";
import { readPlanLegs } from "../document-plan/legs.mjs";
import { planPathOf } from "../document-plan/place.mjs";
import { enterPlanJob, planJobsDir, planRunsDir } from "../document-plan/runs.mjs";
import { legRoles, planLeg, planLegOptions, toldBefore, unitIdFor } from "./units.mjs";

// ---------------------------------------------------------------------------
// THE RUN DIRECTORY. In the Brief's lane, under the Brief's slug and the start instant,
// so a re-run on the same Brief opens a new one and the newest is found by name.

function runPrefix(slug) {
  return `paragraph-plan-${slug}-`;
}

export function latestRunDir(slug, root = laneDir("brief")) {
  return latestIn(root, runPrefix(slug));
}

function latestIn(root, prefix) {
  if (!existsSync(root)) return null;
  const names = readdirSync(root)
    .filter((n) => n.startsWith(prefix))
    .sort();
  return names.length ? join(root, names[names.length - 1]) : null;
}

// A DOCUMENTPLAN'S JOBS stand in `paragraph-plan/` of the plan's own folder under `runs/` (src/document-plan/runs.mjs),
// each folder named by its start instant alone. `{ dir }`, the latest or null, or `{ error }` naming what was given.
export function latestPlanRunDir(planPath) {
  const named = planPathOf(planPath);
  if (named.error) return { error: named.error };
  const home = planRunsDir(named.path);
  if (home.error) return { error: home.error };
  return { dir: latestIn(planJobsDir(home.dir), "") };
}

export function supervisorAlive(pid) {
  if (!Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

export function slugOf(record, briefPath) {
  return typeof record.slug === "string" && record.slug !== "" ? record.slug : basename(dirname(resolve(briefPath)));
}

function loadTable() {
  return readRowTable(PARAGRAPH_PLAN_TABLE);
}

function positiveSetting(row, key) {
  const n = Number(settingValue(row && row[key]));
  return Number.isInteger(n) && n > 0
    ? n
    : fail(
        `src/paragraph-plan-workflow.json's \`job\` declares no positive \`${key}\` -- it names a setting in kogaki.settings.json. Nothing was started.`,
      );
}

// THE LEGS A PRIOR RUN FINISHED, CARRIED INTO THIS ONE (kogaki#1641, owner decision
// 2026-10-31): a ParagraphPlan is designed for one Leg alone, so a Leg a prior run of the
// SAME inputs already finished -- the same Brief by content hash, the same Move library --
// is not planned again. Its candidate file is copied into the new run directory and its row
// is written `done` with `carried_from` naming the earlier run; no call is made for it. A
// prior run whose plan file was already written carries nothing, as does one over a
// different Brief or library. A job started from a DocumentPlan carries alike, by the one hash of the plan and its RS
// files.
function carriedUnits(source, dir, { shaKey, sha, movesDir, legs, pins }) {
  if (!source || resolve(source) === resolve(dir)) return [];
  if (existsSync(join(source, DONE_FILE)) || !existsSync(join(source, START_FILE))) return [];
  const job = readReaderPathJob(source);
  if (!job || !Array.isArray(job.units)) return [];
  let start;
  try {
    start = JSON.parse(readFileSync(join(source, START_FILE), "utf8"));
  } catch {
    return [];
  }
  if (start[shaKey] !== sha || start.moves_dir !== movesDir) return [];
  // A Leg is carried only where the Move named for it is the one named for it then, or none was named either time.
  const then = start.pins || {};
  const ids = new Set(
    legs.map((leg, i) => ((then[leg.leg_id] ?? null) === (pins[leg.leg_id] ?? null) ? unitIdFor(i) : null)),
  );
  return job.units
    .filter((u) => u.status === "done" && u.candidate && ids.has(u.id))
    .map((u) => {
      const to = readerPathUnitCandidatePath(dir, u.id);
      const copied = u.candidate_file && existsSync(u.candidate_file);
      if (copied) copyFileSync(u.candidate_file, to);
      return {
        id: u.id,
        status: "done",
        bytes: u.bytes || 0,
        rounds: u.rounds || 1,
        phase: u.phase || "reading",
        candidate: u.candidate,
        ...(copied ? { candidate_file: to } : {}),
        carried_from: relFromRepo(resolve(source)),
      };
    });
}

// THE LEG'S SENTENCES (kogaki#1865): its Arguments and CentralClaim, `legSentences` at the Leg's `relation` in the
// Brief's `structure`; the Senses are read between them. A Brief with no `structure`, or a Leg whose relation it
// does not carry, is refused before anything starts.
function sentencesOfLegs(brief) {
  const structure = brief.record.structure;
  if (!structure)
    fail(
      "the Brief carries no `structure`, and each Leg's Senses are read between the sentences of its relation in it (kogaki#1865). Nothing was started.",
    );
  const whole = { roles: structure.roles || [], relations: structure.relations || [] };
  return brief.legs.map((leg) => {
    if (!whole.relations.some((r) => r.id === leg.relation))
      fail(
        `the Brief's Leg ${leg.leg_id} names the relation ${JSON.stringify(leg.relation)}, which its \`structure\` does not carry, so the Leg has no sentences to read (kogaki#1865). Nothing was started.`,
      );
    return legSentences(whole, leg.relation);
  });
}

// WHAT A JOB IS STARTED FROM: an adopted Brief, or a DocumentPlan with its RS files. Each gives the slug its run
// directories are named by, the key its start record names it under, the one hash of what was read, and its Legs
// with their sentences.
function briefSource(briefPath) {
  const brief = readAdoptedBrief(briefPath);
  if (brief.error) fail(brief.error);
  const rel = relFromRepo(resolve(briefPath));
  const slug = slugOf(brief.record, briefPath);
  return {
    latest: () => latestRunDir(slug),
    enter: (stamp) => enterRun("brief", `${runPrefix(slug)}${stamp}`),
    named: { brief: rel },
    shaKey: "brief_sha256",
    sha: sha256(brief.text),
    of: "this Brief",
    flag: `--brief ${rel}`,
    audience: audiencePathOf(brief.record),
    legsFor: (priorKnowledge) => {
      const sentences = sentencesOfLegs(brief);
      const options = planLegOptions(brief.legs, brief.record.structure || null, priorKnowledge);
      return { sentences, legs: brief.legs.map((leg, i) => planLeg(leg, options[i])) };
    },
  };
}

// A DOCUMENTPLAN'S LEGS: one for each RS in the plan's order, its sentences those of what the RS's top Relation
// stands over, then the top Relation's own (`readPlanLegs`, src/document-plan/legs.mjs). The reader is the one
// `brief.audience_file` names, a DocumentPlan naming none.
function planSource(planPath) {
  const read = readPlanLegs(planPath);
  if (read.error) fail(`${read.error}. Nothing was started.`);
  const rel = relFromRepo(read.path);
  const home = planRunsDir(read.path);
  if (home.error) fail(`${home.error}. Nothing was started.`);
  return {
    latest: () => latestIn(planJobsDir(home.dir), ""),
    enter: (stamp) => enterPlanJob(home.dir, stamp),
    named: { document_plan: rel },
    shaKey: "document_plan_sha256",
    sha: sha256(read.text),
    of: "this DocumentPlan",
    flag: `--document-plan ${rel}`,
    audience: audiencePathOf(null),
    legsFor: (priorKnowledge) => ({
      sentences: read.sentences,
      readings: read.readings,
      legs: read.legs.map((leg, i) =>
        planLeg(leg, {
          told: toldBefore(read.legs, i),
          roles: legRoles(read.structures[i], leg.relation),
          priorKnowledge,
        }),
      ),
    }),
  };
}

// START: read the adopted Brief, the Move library and the Audience's persona, and hand one unit per Leg to the shared
// supervisor, each unit's two steps run by `ParagraphPlanLegSteps` (src/paragraph-plan/steps.mjs, kogaki#1876).
// Returns the run directory. `priorRun` names the run whose finished Legs are carried; it is the latest run of the
// same Brief unless handed in (a fixture's run directories live outside the lane).
export function startParagraphPlan(briefPath, opts = {}) {
  return startJob(briefSource(briefPath), opts);
}

// START FROM A DOCUMENTPLAN: the same job over the Legs of `planSource`.
export function startParagraphPlanOfPlan(planPath, opts = {}) {
  return startJob(planSource(planPath), opts);
}

function startJob(source, { runDir = null, movesDir = "moves", priorRun = undefined, pins: pinsText = null } = {}) {
  const latest = priorRun !== undefined ? priorRun || null : source.latest();
  const prior = runDir ? (existsSync(readerPathJobPath(runDir)) ? runDir : null) : latest;
  if (prior) {
    const job = readReaderPathJob(prior);
    if (job && job.state === "running" && supervisorAlive(job.supervisor_pid)) {
      fail(
        `a ParagraphPlan job for ${source.of} is still running at ${relFromRepo(prior)} — run ` +
          `\`node src/paragraph-plan.mjs await ${source.flag}\` to poll it. Nothing was started.`,
      );
    }
  }
  const table = loadTable();
  if (!table[NAME_ROW]) fail(`src/paragraph-plan-workflow.json declares no ${NAME_ROW} row. Nothing was started.`);
  const library = loadMoveContracts(movesDir);
  if (library.error) fail(library.error);
  if (!library.moves.length)
    fail(`the Move library at ${movesDir} holds no Move — there is nothing to choose. Nothing was started.`);
  const unedged = library.moves.find((m) => !m.segments.every((s) => Array.isArray(s.edges)));
  if (unedged)
    fail(
      `the Move ${unedged.id} in ${movesDir} carries no \`bind\` and \`edges\` on its Segments, and a Move is chosen by its Edges (kogaki#1865). Nothing was started.`,
    );
  const persona = readerPersona(source.audience);
  if (persona.error) fail(persona.error);
  // `readings` is given by a DocumentPlan alone: per Leg, the sentences in symbols and the table a reading is handed.
  const { sentences, legs, readings = null } = source.legsFor(personaPriorKnowledgeLine(persona));
  if (readings && !table[SYMBOLS_ROW])
    fail(`src/paragraph-plan-workflow.json declares no ${SYMBOLS_ROW} row. Nothing was started.`);
  const keep = Number(settingValue({ setting: CANDIDATES_SETTING }));
  if (!Number.isInteger(keep) || keep <= 0)
    fail(`kogaki.settings.json's \`${CANDIDATES_SETTING}\` is not a positive integer. Nothing was started.`);
  const pins = pinsOf(pinsText, legs, library.moves);
  const callLimitS = positiveSetting(table.job, "call_limit_s");
  const unitRounds = positiveSetting(table.job, "unit_rounds");
  const declared = process.env.KOGAKI_JUDGE_CLI || table.judge.command;
  const binary = resolveJudgeBinary(String(declared), process.env.PATH);
  const model = String(settingValue(table.judge.model));
  const dir = runDir || source.enter(new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(dir, { recursive: true });
  const carried = carriedUnits(latest, dir, { shaKey: source.shaKey, sha: source.sha, movesDir, legs, pins });
  const carriedIds = new Set(carried.map((u) => u.id));
  writeJson(join(dir, START_FILE), {
    ...source.named,
    [source.shaKey]: source.sha,
    started_at: new Date().toISOString(),
    moves_dir: movesDir,
    ...(Object.keys(pins).length ? { pins } : {}),
    legs,
    ...(carried.length
      ? {
          carried: carried.map((u) => ({
            unit: u.id,
            leg_id: legs[Number(u.id.split("-")[1]) - 1].leg_id,
            from: u.carried_from,
          })),
        }
      : {}),
  });
  const units = legs
    .map((leg, i) => ({ id: unitIdFor(i), prompt: "", input: { leg_id: leg.leg_id, sentences: sentences[i] } }))
    .filter((u) => !carriedIds.has(u.id));
  startDetachedJobSupervisor(dir, {
    units,
    carried,
    command: binary.path,
    commandVersion: binary.version,
    model,
    outputFormat: String(table.judge.output_format || "json"),
    callLimitS,
    unitRounds,
    unitIsolation: table.job.unit_isolation === true,
    stallS: jobStallS(table.job.stall_s),
    heartbeatMs: jobHeartbeatMs(table.job.heartbeat_ms),
    recordArray: false,
    validator: { module: "src/paragraph-plan/steps.mjs", export: "validateParagraphPlanLeg" },
    mapper: {
      module: "src/paragraph-plan/steps.mjs",
      export: "ParagraphPlanLegSteps",
      // Each Segment's `bind`, `domain` and `edges`: no call reads its `domain`, and the plan keeps it (kogaki#1959).
      inputs: {
        legs,
        sentences,
        ...(readings ? { readings } : {}),
        moves: library.moves.map((m) => ({
          id: m.id,
          segments: m.segments.map((s) => ({
            bind: s.bind,
            ...(s.domain !== undefined ? { domain: s.domain } : {}),
            edges: s.edges,
          })),
        })),
        keep,
        pins,
      },
    },
  });
  return dir;
}

// THE MOVES NAMED FOR LEGS, read from `--move <RS>=<Move>[,<RS>=<Move>...]`: a map from a Leg's id to a Move's id, empty
// where the flag is not given. A pair that is not `<RS>=<Move>`, an RS the plan does not order, an RS named twice and
// a Move the library does not hold each start nothing.
function pinsOf(text, legs, moves) {
  const pins = {};
  if (text === null) return pins;
  const refuse = (what) => fail(`--move: ${what}. Nothing was started.`);
  const pairs = String(text)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!pairs.length) refuse("names no Leg, and is written <RS>=<Move>[,<RS>=<Move>...]");
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const leg = at > 0 ? pair.slice(0, at).trim() : "";
    const move = at > 0 ? pair.slice(at + 1).trim() : "";
    if (!leg || !move) refuse(`${JSON.stringify(pair)} is not written <RS>=<Move>`);
    if (!legs.some((l) => l.leg_id === leg))
      refuse(`the plan orders no RS ${JSON.stringify(leg)}; it orders ${legs.map((l) => l.leg_id).join(", ")}`);
    if (Object.hasOwn(pins, leg)) refuse(`the RS ${leg} is named twice`);
    if (!moves.some((m) => m.id === move)) refuse(`the Move library holds no Move ${JSON.stringify(move)}`);
    pins[leg] = move;
  }
  return pins;
}
