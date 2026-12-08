// structure-mapping-playground/plan-trial-cell — the parts of a trial over a DocumentPlan (kogaki#2054): its trial file
// read and refused, the fitting of each named Leg made once, and one cell's Packet, Paragraph and debugging file. The
// command and the page are src/structure-mapping-playground/plan-trial.mjs and plan-trial-page.mjs.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { parseYaml, stringifyYaml } from "../yaml.mjs";
import { sha256 } from "../compose/record.mjs";
import { loadMoveContracts } from "../compose.mjs";
import { promptFilePath } from "../prompt-file.mjs";
import { packetStructureOfRs, readPlanLegs } from "../document-plan/legs.mjs";
import { PLAN_RS_DIR } from "../document-plan/place.mjs";
import { legRows } from "../structure-mapping/arguments.mjs";
import { resolveJudgeBinary, settingValue } from "../workflow/judge.mjs";
import { readRowTable } from "../workflow/run-record.mjs";
import { cliRecord } from "../workflow/call-record.mjs";
import { classifyDetachedJobUnit } from "../workflow/detached-job/units.mjs";
import { ParagraphPlanLegSteps } from "../paragraph-plan/steps.mjs";
import { CANDIDATES_SETTING } from "../paragraph-plan/move-choice.mjs";
import { PARAGRAPH_PLAN_TABLE } from "../paragraph-plan/stage.mjs";
import { PACKET_PASSAGE, WRITER_PROMPT, renderPacket } from "../draft/render-packet.mjs";
import { sectionOfLeg, sectionsOf } from "../draft/workspace.mjs";
import { callOnce, callWriter, sectionProseRefusal } from "../draft/writer.mjs";
import { debugMarkdown } from "../draft/packet-debug.mjs";
import * as RB from "../draft/readback.mjs";

export const TRIAL_YAML = "trial.yaml";
export const FIT_YAML = "fit.yaml";
export const LAST_RUN_FILE = "last-run.json";
export const PAGE_FILE = "page.html";
export const CELL_FILES = {
  packet: "packet.md",
  paragraph: "paragraph.md",
  debug: "debug.json",
  debugMd: "debug.md",
  readbackPrompt: "readback-prompt.md",
  readbackAnswer: "readback-answer.md",
};
export const CELL_RECORD = "cell.json";
export const FORMER_DIR = "former";
export const READINGS_PER_LEG = 5;
export const CALLS_PER_CELL = 2;
const TRIAL_KEYS = ["document_plan", "legs", "claims_block", "runs", "variants", "moves"];
const VARIANT_ID = /^[A-Za-z0-9_-]+$/;
const BRACE = /\{([^{}]+)\}/g;

// THE TRIAL FILE, READ: `{ trial, read, named }` or `{ error }`. `read` is the DocumentPlan as `readPlanLegs` reads it,
// and `named` holds for each named RS, in the plan's order, its Leg, its RS record, the path and hash of its RS file and
// the symbols of its table.
export function readTrial(folder) {
  const file = join(folder, TRIAL_YAML);
  if (!existsSync(file)) return { error: `${file} does not exist` };
  let trial;
  try {
    trial = parseYaml(readFileSync(file, "utf8"), file);
  } catch (e) {
    return { error: `${file} is not YAML (${e.message})` };
  }
  if (!trial || typeof trial !== "object" || Array.isArray(trial)) return { error: `${file} is not a map` };
  const extra = Object.keys(trial).find((k) => !TRIAL_KEYS.includes(k));
  if (extra) return { error: `${file} carries \`${extra}\`; a trial file carries ${TRIAL_KEYS.join(", ")}` };
  if (trial.document_plan === undefined || trial.document_plan === null || trial.document_plan === "")
    return { error: `${file} names no document_plan` };
  const read = readPlanLegs(String(trial.document_plan));
  if (read.error) return { error: `document_plan: ${read.error}` };
  const order = read.legs.map((l) => l.leg_id);
  const legs = trial.legs;
  if (!Array.isArray(legs) || legs.length < 2 || !legs.every((l) => typeof l === "string"))
    return { error: "`legs` is not a list of two or more RS names" };
  const absent = legs.find((l) => !order.includes(l));
  if (absent) return { error: `the plan holds no RS ${JSON.stringify(absent)}; it holds ${order.join(", ")}` };
  const first = order.indexOf(legs[0]);
  if (!legs.every((l, k) => order[first + k] === l))
    return {
      error: `the named Legs ${legs.join(", ")} do not stand one after another in the plan's order (${order.join(", ")})`,
    };
  if (trial.claims_block !== true && trial.claims_block !== false)
    return { error: "`claims_block` is neither true nor false" };
  if (!Number.isInteger(trial.runs) || trial.runs < 1) return { error: "`runs` is not a count of one or more" };
  const named = legs.map((id, k) => {
    const i = first + k;
    const structure = packetStructureOfRs(read.records[i]);
    const rsPath = join(read.folder, PLAN_RS_DIR, `${id}.yaml`);
    return {
      id,
      leg: read.legs[i],
      record: read.records[i],
      rsPath,
      rsSha: sha256(readFileSync(rsPath, "utf8")),
      symbols: new Set(legRows(structure, read.legs[i].relation).map((r) => r.symbol)),
    };
  });
  if (!Array.isArray(trial.variants) || !trial.variants.length)
    return { error: "`variants` is not a list of one or more" };
  const ids = new Set();
  for (const [n, v] of trial.variants.entries()) {
    const at = `variant ${n + 1}`;
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: `${at} is not a map` };
    const bad = Object.keys(v).find((k) => !["id", "central_claim"].includes(k));
    if (bad) return { error: `${at} carries \`${bad}\`; a variant carries id and central_claim` };
    if (typeof v.id !== "string" || !VARIANT_ID.test(v.id))
      return { error: `${at}'s id is not a name of letters, digits, _ and -` };
    if (ids.has(v.id)) return { error: `the variant id ${v.id} is written twice` };
    ids.add(v.id);
    const cc = v.central_claim ?? {};
    if (typeof cc !== "object" || Array.isArray(cc)) return { error: `variant ${v.id}'s central_claim is not a map` };
    for (const [rs, sentence] of Object.entries(cc)) {
      const leg = named.find((l) => l.id === rs);
      if (!leg) return { error: `variant ${v.id} gives a sentence for ${rs}, which is not a named Leg` };
      if (typeof sentence !== "string" || sentence.trim() === "")
        return { error: `variant ${v.id}'s sentence for ${rs} is not a sentence` };
      const stray = [...sentence.matchAll(BRACE)].find((m) => !leg.symbols.has(`{${m[1]}}`));
      if (stray)
        return { error: `variant ${v.id}'s sentence for ${rs} writes ${stray[0]}, which names no row of its table` };
    }
  }
  const moves = trial.moves ?? {};
  if (typeof moves !== "object" || Array.isArray(moves)) return { error: "`moves` is not a map of RS to Move" };
  const stray = Object.keys(moves).find((rs) => !legs.includes(rs));
  if (stray) return { error: `\`moves\` names ${stray}, which is not a named Leg` };
  return { trial, read, named };
}

// The sentence of a Leg's top Relation under a variant: the variant's, or the RS file's.
export const topSentence = (variant, leg) =>
  (variant.central_claim || {})[leg.id] ??
  leg.record.relations.find((r) => r.id === leg.leg.relation).abstraction.holds;

// ---------------------------------------------------------------------------
// THE FITTING: the five readings of a Leg's Senses and the Move chosen and fitted, by `ParagraphPlanLegSteps`
// (src/paragraph-plan/steps.mjs) over the input `/paragraph-plan` hands it for a Leg of a DocumentPlan, one call at a
// time with the same command and arguments its supervisor uses.

export function readFit(folder) {
  const file = join(folder, FIT_YAML);
  return existsSync(file) ? parseYaml(readFileSync(file, "utf8"), file) || {} : {};
}

// The Legs the run fits: every named Leg under `--fit`, else each that fit.yaml does not hold or holds under another Move.
export function legsToFit(named, fit, trial, again) {
  const pins = trial.moves || {};
  return named.filter((l) => again || !fit[l.id] || (fit[l.id].pinned_move ?? null) !== (pins[l.id] ?? null));
}

// FIT ONE LEG: its entry of fit.yaml and the number of calls made, or `{ error }`.
export function fitLeg({ folder, read, leg, movesDir, pin }) {
  const table = readRowTable(PARAGRAPH_PLAN_TABLE);
  const library = loadMoveContracts(movesDir);
  if (library.error) return { error: library.error };
  if (pin && !library.moves.some((m) => m.id === pin)) return { error: `the Move library holds no Move ${pin}` };
  const i = read.legs.findIndex((l) => l.leg_id === leg.id);
  const keep = Number(settingValue({ setting: CANDIDATES_SETTING }));
  const callLimitS = Number(settingValue(table.job.call_limit_s));
  const binary = resolveJudgeBinary(String(process.env.KOGAKI_JUDGE_CLI || table.judge.command), process.env.PATH);
  const model = String(settingValue(table.judge.model));
  const argv = [
    "-p",
    "--model",
    model,
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--tools",
    "",
    "--disable-slash-commands",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
  ];
  const steps = new ParagraphPlanLegSteps(
    {
      legs: [{ leg_id: leg.id }],
      sentences: [read.sentences[i]],
      readings: [read.readings[i]],
      moves: library.moves.map((m) => ({
        id: m.id,
        segments: m.segments.map((s) => ({
          bind: s.bind,
          ...(s.domain !== undefined ? { domain: s.domain } : {}),
          edges: s.edges,
        })),
      })),
      keep,
      pins: pin ? { [leg.id]: pin } : {},
    },
    {
      runDir: join(folder, "fit-calls", leg.id),
      cli: cliRecord(binary.path, binary.version ?? null),
      callArgv: { argv, model, output_format: "stream-json", timeout_s: callLimitS },
    },
  );
  let calls = 0;
  /** @type {any} */
  let act = steps.begin("leg-1");
  while (act.call) {
    calls += 1;
    const r = spawnSync(binary.path, argv, {
      input: act.call.prompt,
      timeout: 1000 * callLimitS,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" },
    });
    const raw = String(r.stdout ?? "");
    let out;
    if (r.error) out = { raw, unread: `the call could not be read (${r.error.message})` };
    else {
      const c = classifyDetachedJobUnit(
        { chunks: [r.stdout], errChunks: [r.stderr], exitCode: r.status, bytes: r.stdout.length },
        null,
        false,
      );
      out =
        c.status === "died"
          ? { raw, died: c.failure.stderr_tail }
          : c.status === "malformed"
            ? { raw, unread: c.failure.stderr_tail }
            : { raw, record: c.candidate };
    }
    act = steps.answered("leg-1", out);
  }
  if (act.stopped) return { error: act.stopped, calls };
  const d = act.done;
  return {
    calls,
    entry: {
      move: d.move ?? null,
      pinned_move: pin ?? null,
      met: d.fit?.met ?? null,
      compared: d.fit?.compared ?? null,
      segments: d.segments ?? [],
      ...(d.note ? { note: d.note } : {}),
      rs_sha256: leg.rsSha,
    },
  };
}

export function writeFit(folder, fit) {
  writeFileSync(join(folder, FIT_YAML), stringifyYaml(fit));
}

// ---------------------------------------------------------------------------
// A CELL: one variant, one run and one Leg, in `cells/<variant>/run-<n>/<RS>/`.

export const cellDir = (folder, variant, run, legId) => join(folder, "cells", variant, `run-${run}`, legId);
export const cellKey = (variant, run, legId) => `${variant}/run-${run}/${legId}`;

export function readCell(dir) {
  const rec = join(dir, CELL_RECORD);
  if (!existsSync(rec)) return null;
  const cell = JSON.parse(readFileSync(rec, "utf8"));
  const text = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8") : null);
  return {
    ...cell,
    paragraph: text(CELL_FILES.paragraph),
    debug: existsSync(join(dir, CELL_FILES.debug)) ? JSON.parse(text(CELL_FILES.debug)) : null,
    former: existsSync(join(dir, FORMER_DIR, CELL_FILES.paragraph))
      ? readFileSync(join(dir, FORMER_DIR, CELL_FILES.paragraph), "utf8")
      : null,
  };
}

// The hashes a cell's reason is read from: what the trial file gives the Leg, the prompt files, the RS file, the fitting.
export function cellInputs({ variant, leg, trial, fitEntry }) {
  const prompts = [WRITER_PROMPT, PACKET_PASSAGE, RB.READBACK_PROMPT].map((n) =>
    readFileSync(promptFilePath(n), "utf8"),
  );
  return {
    trial: sha256(JSON.stringify({ sentence: topSentence(variant, leg), claims_block: trial.claims_block })),
    prompts: sha256(prompts.join("\n")),
    rs: leg.rsSha,
    fit: sha256(JSON.stringify(fitEntry ?? null)),
  };
}

export const REASONS = { trial: "the trial file", prompts: "a prompt file", rs: "the RS file", fit: "the fitting" };

// THE PACKET OF A CELL, built with no call: `{ packet, values, brief }` or `{ error }`. `prior` holds the Paragraphs of
// the earlier named Legs of the same variant and run, as `{ leg_id, text }`.
export function cellPacket({ named, variant, trial, fit, legId, prior }) {
  const legs = named.map((l) => {
    const structure = packetStructureOfRs(l.record);
    const relations = structure.relations.map((r) =>
      r.id === l.leg.relation ? { ...r, holds: topSentence(variant, l) } : r,
    );
    const claims = trial.claims_block
      ? l.record.sources.map((s) => ({ proposition: String(s.text).replace(/\s+/g, " ").trim() }))
      : [];
    return {
      leg_id: l.id,
      relation: l.leg.relation,
      text: l.leg.text,
      claims,
      structure: { ...structure, relations },
      segments: fit[l.id]?.segments ?? [],
    };
  });
  const brief = { path: named[0].rsPath, documentPlan: { name: "trial" }, legs, strands: [], record: {} };
  const leg = legs.find((l) => l.leg_id === legId);
  const r = renderPacket({
    brief,
    leg,
    priorSections: prior,
    section: sectionOfLeg(legs).get(legId),
    sections: sectionsOf(legs),
  });
  return r.error ? { error: r.error } : { packet: r.packet, values: r.values, brief, leg };
}

// THE READBACK AND THE SAMPLE of a cell's Packet: one call with the Writer's settings, as `section` of /draft makes them
// for a Leg of a DocumentPlan (src/draft/packet-debug.mjs). Returns the debugging record.
export function readBack({ settings, packet, values, leg, move }) {
  const segments = (leg.segments || []).map((g) => ({ ...g, edges: g.edges || [] }));
  const cut = RB.planBlock(packet);
  const lines = cut.error ? [] : RB.partLines(cut.block);
  const base = {
    leg: leg.leg_id,
    packet: { file: CELL_FILES.packet, sha256: sha256(packet) },
    ...RB.debugRecord(move, segments, lines),
    ...(move ? {} : { move_note: "the fitting gave the Leg no Move" }),
  };
  const notAsked = (why) => ({
    record: { ...base, readback: { state: "not asked", why } },
    calls: 0,
    prompt: null,
    answer: null,
  });
  if (cut.error) return notAsked(cut.error);
  if (!lines.length || lines.length !== segments.length)
    return notAsked(`the Packet's plan holds ${lines.length} part(s) and the fitting ${segments.length}`);
  const prompt = RB.readbackPrompt(values);
  const call = callOnce({ settings, input: prompt });
  const asked = { prompt, answer: call.stopped ? null : String(call.text) };
  const a = call.stopped ? { refusal: call.stopped } : RB.readbackAnswer(call.text);
  const refusal = a.refusal || RB.readbackRefusal(a.record, lines.length);
  if (refusal)
    return {
      record: { ...base, readback: { state: "refused", refusal, answer: call.text ?? null } },
      calls: 1,
      ...asked,
    };
  return { record: { ...RB.withAnswer(base, a.record), readback: { state: "answered" } }, calls: 1, ...asked };
}

// WRITE A CELL: the Packet built here is the one the Writer is handed. The Packet and the Paragraph the cell held move
// to `former/`, replacing what stood there. Returns the number of calls made.
export function writeCell({ dir, built, settings, move, inputs, reason }) {
  if (existsSync(join(dir, CELL_FILES.paragraph))) {
    rmSync(join(dir, FORMER_DIR), { recursive: true, force: true });
    mkdirSync(join(dir, FORMER_DIR), { recursive: true });
    for (const f of [CELL_FILES.packet, CELL_FILES.paragraph])
      if (existsSync(join(dir, f))) renameSync(join(dir, f), join(dir, FORMER_DIR, f));
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, CELL_FILES.packet), built.packet);
  const rb = readBack({ settings, packet: built.packet, values: built.values, leg: built.leg, move });
  writeFileSync(join(dir, CELL_FILES.debug), JSON.stringify(rb.record, null, 2) + "\n");
  writeFileSync(join(dir, CELL_FILES.debugMd), debugMarkdown(rb.record));
  // The call for Readback and Sample, kept beside the Packet so the page shows it (kogaki#2056); none where it was not asked.
  for (const [k, v] of [
    ["readbackPrompt", rb.prompt],
    ["readbackAnswer", rb.answer],
  ]) {
    rmSync(join(dir, CELL_FILES[k]), { force: true });
    if (typeof v === "string") writeFileSync(join(dir, CELL_FILES[k]), v);
  }
  const written = callWriter({
    settings,
    act: "section",
    legId: built.leg.leg_id,
    input: built.packet,
    refuse: (text) => sectionProseRefusal(text, built.leg.leg_id, built.brief),
  });
  writeFileSync(join(dir, CELL_FILES.paragraph), written.text);
  writeFileSync(
    join(dir, CELL_RECORD),
    JSON.stringify(
      { packet_sha256: sha256(built.packet), inputs, reason, written_at: new Date().toISOString() },
      null,
      2,
    ) + "\n",
  );
  return rb.calls + written.calls;
}

// ---------------------------------------------------------------------------
// THE COUNT: the longest run of words a Paragraph shares with one sentence of its Packet's table, braces left out.
const wordsOf = (text) =>
  [...String(text).matchAll(/[\p{L}\p{N}'’-]+/gu)].map((m) => ({
    w: m[0].toLowerCase(),
    at: m.index,
    end: m.index + m[0].length,
  }));

export function sharedRun(paragraph, sentences) {
  const p = wordsOf(paragraph);
  let best = { length: 0, from: 0, to: 0, sentence: null };
  for (const s of sentences) {
    const t = wordsOf(String(s).replace(BRACE, " ")).map((x) => x.w);
    for (let i = 0; i < p.length; i++)
      for (let j = 0; j < t.length; j++) {
        let k = 0;
        while (i + k < p.length && j + k < t.length && p[i + k].w === t[j + k]) k += 1;
        if (k > best.length) best = { length: k, from: p[i].at, to: p[i + k - 1].end, sentence: s };
      }
  }
  return best;
}
