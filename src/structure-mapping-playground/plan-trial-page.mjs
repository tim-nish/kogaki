// structure-mapping-playground/plan-trial-page — the pages of a trial over a DocumentPlan (kogaki#2054, kogaki#2056):
// one page for each variant and run, each the Playground's page of src/structure-mapping-playground/sheet.mjs once for
// each named Leg, and `page.html` linking them. It reads what the run wrote in the trial's folder and makes no call.
import { existsSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { REPO } from "../workflow/run-record.mjs";
import { loadMoveContracts, moveContract } from "../compose.mjs";
import { packetStructureOfRs } from "../document-plan/legs.mjs";
import { loadSenses, senseNames, countPairs } from "../structure-mapping/edges.mjs";
import { settingValue } from "../workflow/judge.mjs";
import { callRows, callsRoot, CALL_FILES } from "../workflow/call-record.mjs";
import { CANDIDATES_SETTING } from "../paragraph-plan/move-choice.mjs";
import { NO_PARAGRAPH, legParts, sheetPage } from "./sheet.mjs";
import { legSentences, edgesMoveStructure } from "./move-structure.mjs";
import { edgeSegments, trialEdges } from "./leg-senses-section.mjs";
import { bindingLeaves, bindingRationale } from "./short.mjs";
import { CELL_FILES, LAST_RUN_FILE, cellDir, cellKey, readCell, sharedRun, topSentence } from "./plan-trial-cell.mjs";

export const PAGES_DIR = "pages";
const OWN = "own";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const text = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);

export const pageName = (variant, run) => `${variant}-run-${run}.html`;

// The rows of the table a Packet carries, as `{ symbol, sentence }`, read from the Packet as written.
export function packetRows(packet) {
  return String(packet)
    .split("\n")
    .map((l) => /^\| (\{[^{}]+\}) \| .* \| ([^|]*(?:\\\|[^|]*)*) \|$/.exec(l))
    .filter(Boolean)
    .map((m) => ({ symbol: m[1], sentence: m[2].replace(/\\\|/g, "|") }));
}

function marked(paragraph, run) {
  if (!run.length) return esc(paragraph);
  return `${esc(paragraph.slice(0, run.from))}<mark>${esc(paragraph.slice(run.from, run.to))}</mark>${esc(paragraph.slice(run.to))}`;
}

// THE FITTING'S READINGS of a Leg: per reading the answer that passed, in the order the calls were made.
function fitReadings(runDir) {
  const rows = callRows(callsRoot(runDir));
  const answers = rows
    .filter((r) => r.refusal === null && existsSync(join(r.dir, CALL_FILES.answer)))
    .map((r) => JSON.parse(readFileSync(join(r.dir, CALL_FILES.answer), "utf8")));
  return { rows, answers };
}

// The pairing the fitting gives: Bind target k of the Move given the sentence the fitted Segment of k is given.
function pairingOf(contract, entry, sentences) {
  const binds = [];
  contract.segments.forEach((s, i) => {
    const n = (entry.segments[i] || {}).bind;
    if (s.bind === null || s.bind === undefined || !sentences[n - 1]) return;
    binds.push({ bind: s.bind, kind: sentences[n - 1].kind, leg: sentences[n - 1].id });
  });
  return { binds: binds.sort((a, b) => a.bind - b.bind) };
}

// THE ROLES' WORDS: per Role of the RS file, the words its sources have for it.
const wordsTable = (rs, move) => ({
  move: move ?? "",
  base: { domain: null },
  correspondences: (rs.roles || []).flatMap((r) =>
    (r.target || []).map((t) => ({ role: r.id, expression: (t.words || []).join(", ") })),
  ),
});

function readbackOf(debug, debugPath) {
  const rb = debug && debug.readback;
  if (!rb) return null;
  if (rb.state === "answered") return { path: debugPath, plan: debug.parts.map((p) => p.line) };
  if (rb.state === "refused") return { refusal: rb.refusal, answer: rb.answer ?? null };
  return null;
}

// THE MODEL CALLS of a Leg: the fitting's readings, the call for Readback and Sample, and the Writer's.
function modelCalls({ rows, dir, cell }) {
  const calls = rows.map((r) => ({
    stage: r.unit.split("/").slice(1).join("/") || r.unit,
    n: r.n,
    stdin: text(join(r.dir, CALL_FILES.prompt)),
    stdout: text(join(r.dir, CALL_FILES.raw)) ?? "",
  }));
  if (!cell) return calls;
  const rb = cell.debug && cell.debug.readback;
  if (rb && rb.state !== "not asked") {
    const kept = text(join(dir, CELL_FILES.readbackAnswer));
    const fromDebug =
      rb.state === "answered"
        ? JSON.stringify(
            { parts: cell.debug.parts.map((p) => ({ part: p.part, readback: p.readback, sample: p.sample })) },
            null,
            2,
          )
        : String(rb.answer ?? rb.refusal ?? "");
    calls.push({
      stage: "readback",
      n: 1,
      stdin: text(join(dir, CELL_FILES.readbackPrompt)),
      stdout: kept ?? fromDebug,
    });
  }
  if (cell.paragraph !== null)
    calls.push({ stage: "write", n: 1, stdin: text(join(dir, CELL_FILES.packet)) ?? "", stdout: cell.paragraph });
  return calls;
}

function propositionParagraph({ l, cell, dir, former }) {
  const sources = (l.record.sources || []).map((s) => String(s.text).replace(/\s+/g, " ").trim()).join(" ");
  const head = `<p>${esc(sources)}</p><p class="meta">cite: ${esc(l.rsPath)}</p>`;
  if (!cell || cell.paragraph === null) return `${head}<p class="muted">${esc(NO_PARAGRAPH)}</p>`;
  const paragraph = cell.paragraph.trim();
  const shared = sharedRun(
    paragraph,
    packetRows(text(join(dir, CELL_FILES.packet)) ?? "").map((r) => r.sentence),
  );
  return (
    `${head}<div class="prose">${marked(paragraph, shared)}</div>` +
    `<p class="meta">longest run of words shared with a sentence of the table: ${shared.length}</p>` +
    (former
      ? `<details class="part"><summary>the Paragraph before the last run</summary><div class="prose">${esc(former)}</div></details>`
      : "")
  );
}

// ONE LEG of one variant and run, under its RS name, as the Playground's parts.
function legSection({ folder, pagesDir, read, variant, run, l, fitEntry, library, rewritten, keep, names }) {
  const dir = cellDir(folder, variant.id, run, l.id);
  const cell = readCell(dir);
  const i = read.legs.findIndex((x) => x.leg_id === l.id);
  const structure = packetStructureOfRs(l.record);
  const relation = l.leg.relation;
  const given = legSentences(
    {
      ...structure,
      relations: structure.relations.map((r) => (r.id === relation ? { ...r, holds: topSentence(variant, l) } : r)),
    },
    relation,
  );
  const runDir = join(folder, "fit-calls", l.id);
  const { rows, answers } = fitReadings(runDir);
  const move = fitEntry && fitEntry.move ? fitEntry.move : null;
  const contract = move ? moveContract(move, library) : null;
  const usable = contract && !contract.error ? contract : null;
  const pairing = usable ? pairingOf(usable, fitEntry, given) : null;
  const sentences = read.sentences[i];
  const reading =
    answers.length && sentences
      ? { path: runDir, sentences, pairs: countPairs(answers, sentences.length, names, keep) }
      : null;
  const contracts = loadMoveContracts(library);
  const full = move && !contracts.error ? contracts.moves.find((m) => m.id === move) : null;
  const paragraphs = move
    ? [
        {
          move,
          binding_rationale: bindingRationale({ base_move: move, case: OWN, inference_move: null }),
          leaves: bindingLeaves(full, OWN, null),
        },
      ]
    : null;
  const record = {
    // The Playground reads the library under the repository; a library outside it is reached by a relative path.
    library: relative(REPO, library),
    base: null,
    analogy: null,
    readback: readbackOf(cell && cell.debug, join(dir, CELL_FILES.debug)),
    bind: { author: fitEntry && fitEntry.pinned_move ? "owner" : "paragraph-plan", case: OWN },
    stages: [
      { stage: "reading", call_records: existsSync(callsRoot(runDir)) ? [callsRoot(runDir)] : [] },
      ...(cell && cell.paragraph !== null ? [{ stage: "write", packet: join(dir, CELL_FILES.packet) }] : []),
    ],
  };
  const former =
    rewritten.has(cellKey(variant.id, run, l.id)) && cell && cell.former !== null ? cell.former.trim() : null;
  const legSenses = reading && usable ? { reading, edges: trialEdges(edgeSegments(usable), reading, pairing) } : null;
  return (
    `<h2 id="leg-${esc(l.id)}">Leg ${esc(l.id)}</h2>` +
    legParts({
      outDir: pagesDir,
      record,
      proposition: null,
      paragraphPath: null,
      structure,
      tables: [wordsTable(l.record, move)],
      paragraphs,
      moveRoute: move
        ? {
            move,
            moveStructure: usable ? edgesMoveStructure(edgeSegments(usable)) : null,
            pairing,
            choice: {
              by: fitEntry.pinned_move ? "named" : "chosen",
              met: fitEntry.met,
              compared: fitEntry.compared,
            },
            sentences: given,
            legSenses,
          }
        : {
            move: null,
            moveStructure: null,
            pairing: null,
            sentences: given,
            legSenses: null,
          },
      idPrefix: `${l.id}-`,
      propositionParagraph: propositionParagraph({ l, cell, dir, former }),
      calls: modelCalls({ rows, dir, cell }),
    })
  );
}

/** One variant and run's page. @param {any} given */
export function variantPage(given) {
  const { folder, read, named, fit, variant, run, library } = given;
  let last = { rewritten: [] };
  if (existsSync(join(folder, LAST_RUN_FILE))) last = JSON.parse(readFileSync(join(folder, LAST_RUN_FILE), "utf8"));
  const rewritten = new Set(last.rewritten || []);
  const keep = Number(settingValue({ setting: CANDIDATES_SETTING }));
  const names = senseNames(loadSenses());
  const changed = named
    .filter((l) => fit[l.id] && fit[l.id].rs_sha256 !== l.rsSha)
    .map((l) => `<p class="stop">The RS file of ${esc(l.id)} has changed since its Move was chosen.</p>`)
    .join("");
  const top = `<p class="meta">Plan: ${esc(read.at)}. Claims block: ${given.trial.claims_block ? "yes" : "no"}.</p>${changed}`;
  const pagesDir = join(folder, PAGES_DIR);
  const name = basename(folder);
  return sheetPage({
    title: `Playground trial ${name} ${variant.id} run ${run}`,
    heading: `Structure-Mapping Playground — trial ${name}, variant ${variant.id}, run ${run}`,
    top,
    body: named
      .map((l) =>
        legSection({ folder, pagesDir, read, variant, run, l, fitEntry: fit[l.id], library, rewritten, keep, names }),
      )
      .join(""),
  });
}

/** The list of a trial's pages, one line each naming the variant and the run. @param {any} given */
export function indexPage(given) {
  const { folder, trial } = given;
  const items = [];
  for (const v of trial.variants)
    for (let run = 1; run <= trial.runs; run++)
      items.push(
        `<li><a href="${esc(`${PAGES_DIR}/${pageName(v.id, run)}`)}">variant ${esc(v.id)}, run ${run}</a></li>`,
      );
  return sheetPage({
    title: `Playground trial ${basename(folder)}`,
    heading: `Structure-Mapping Playground — trial ${basename(folder)}`,
    top: "",
    body: `<ul>${items.join("")}</ul>`,
  });
}
