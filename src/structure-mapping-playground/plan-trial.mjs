// structure-mapping-playground/plan-trial — a trial over a DocumentPlan (kogaki#2054): consecutive Legs written as
// Paragraphs under several wordings of each Leg's top Relation, each variant and run on a page of its own, and a model called again
// only where a cell's Packet changed.
//
//   node src/structure-mapping-playground/plan-trial.mjs run --trial <folder> [--fit] [--dry] [--moves-dir <dir>]
//   node src/structure-mapping-playground/plan-trial.mjs page --trial <folder> [--moves-dir <dir>]
//
// The folder holds `trial.yaml`; everything else in it is written here. The parts are plan-trial-cell.mjs, and the
// page is plan-trial-page.mjs.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { writerSettings } from "../draft/writer.mjs";
import { sha256 as sha } from "../compose/record.mjs";
import {
  CALLS_PER_CELL,
  LAST_RUN_FILE,
  PAGE_FILE,
  READINGS_PER_LEG,
  REASONS,
  cellDir,
  cellInputs,
  cellKey,
  cellPacket,
  fitLeg,
  legsToFit,
  readCell,
  readFit,
  readTrial,
  writeCell,
  writeFit,
} from "./plan-trial-cell.mjs";
import { PAGES_DIR, indexPage, pageName, variantPage } from "./plan-trial-page.mjs";

const USAGE =
  "usage: node src/structure-mapping-playground/plan-trial.mjs run --trial <folder> [--fit] [--dry] [--moves-dir <dir>] | page --trial <folder> [--moves-dir <dir>]";

/** @returns {never} */
function refuse(msg) {
  process.stderr.write(`plan-trial: ${msg}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { _cmd: argv[0] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) refuse(`${a} is not a flag. ${USAGE}`);
    const key = a.slice(2);
    if (["fit", "dry"].includes(key)) args[key] = true;
    else if (["trial", "moves-dir"].includes(key) && i + 1 < argv.length) args[key] = argv[++i];
    else refuse(`${a} is not taken here. ${USAGE}`);
  }
  return args;
}

// THE CELLS A RUN WRITES, in the order they are written, each with why: a cell not yet written, a cell whose Packet
// built now is not the one its Paragraph was written from, and every later Leg of the same variant and run after one
// of them, since its Packet carries that Paragraph. A Packet that cannot be built before an earlier cell is written
// is not built here. A written cell of a Leg in `refit`, which this run fits again, is written again under the fitting.
function planCells({ folder, trial, named, fit, refit = new Set() }) {
  const plan = [];
  for (let run = 1; run <= trial.runs; run++)
    for (const variant of trial.variants) {
      let earlier = false;
      const prior = [];
      for (const leg of named) {
        const dir = cellDir(folder, variant.id, run, leg.id);
        const cell = readCell(dir);
        const inputs = cellInputs({ variant, leg, trial, fitEntry: fit[leg.id] });
        let why = null;
        if (!cell || cell.paragraph === null) why = "not yet written";
        else if (earlier) why = "an earlier Paragraph";
        else if (refit.has(leg.id)) why = "the fitting";
        else {
          const built = cellPacket({ named, variant, trial, fit, legId: leg.id, prior });
          if (built.error) refuse(built.error);
          if (built.packet !== null && cell.packet_sha256 !== sha(built.packet)) {
            const changed = Object.keys(REASONS).find((k) => (cell.inputs || {})[k] !== inputs[k]);
            why = changed ? REASONS[changed] : "an earlier Paragraph";
          }
        }
        if (why) {
          earlier = true;
          plan.push({ variant, run, leg, dir, inputs, why });
        } else prior.push({ leg_id: leg.id, text: cell.paragraph.trim() });
      }
    }
  return plan;
}

// THE PAGES (kogaki#2056): one for each variant and run under pages/, and page.html linking them. The Move library is
// the one named, else the one the last run used, else moves/.
function writePage(folder, movesDir = null) {
  const got = readTrial(folder);
  if (got.error) refuse(got.error);
  const lastPath = join(folder, LAST_RUN_FILE);
  const last = existsSync(lastPath) ? JSON.parse(readFileSync(lastPath, "utf8")) : {};
  const library = resolve(movesDir ?? last.moves_dir ?? "moves");
  const given = { folder, ...got, fit: readFit(folder), library };
  const pagesDir = join(folder, PAGES_DIR);
  rmSync(pagesDir, { recursive: true, force: true });
  mkdirSync(pagesDir, { recursive: true });
  for (const variant of got.trial.variants)
    for (let run = 1; run <= got.trial.runs; run++)
      writeFileSync(join(pagesDir, pageName(variant.id, run)), variantPage({ ...given, variant, run }));
  const out = join(folder, PAGE_FILE);
  writeFileSync(out, indexPage(given));
  return out;
}

function run(args) {
  const folder = resolve(args.trial);
  const got = readTrial(folder);
  if (got.error) refuse(got.error);
  const { trial, read, named } = got;
  const fit = readFit(folder);
  const toFit = legsToFit(named, fit, trial, args.fit === true);
  const stale = named.filter((l) => fit[l.id] && !toFit.includes(l) && fit[l.id].rs_sha256 !== l.rsSha);
  for (const l of stale)
    process.stdout.write(
      `the RS file of Leg ${l.id} has changed since its fitting; the fitting is kept (run --fit to fit again)\n`,
    );
  const cells = planCells({ folder, trial, named, fit, refit: new Set(toFit.map((l) => l.id)) });
  const fitCalls = toFit.length * READINGS_PER_LEG;
  const cellCalls = cells.length * CALLS_PER_CELL;
  for (const l of toFit) process.stdout.write(`fit Leg ${l.id}: ${READINGS_PER_LEG} readings\n`);
  for (const c of cells) process.stdout.write(`write ${cellKey(c.variant.id, c.run, c.leg.id)}: ${c.why}\n`);
  process.stdout.write(
    `calls: ${fitCalls} for the fitting, ${cellCalls} for the cells, ${fitCalls + cellCalls} in all\n`,
  );
  if (args.dry) return;
  const movesDir = typeof args["moves-dir"] === "string" ? args["moves-dir"] : "moves";
  for (const leg of toFit) {
    const f = fitLeg({ folder, read, leg, movesDir, pin: (trial.moves || {})[leg.id] ?? null });
    if (f.error) refuse(`the fitting of Leg ${leg.id} stopped: ${f.error}`);
    fit[leg.id] = f.entry;
    writeFit(folder, fit);
  }
  const settings = cells.length ? writerSettings() : null;
  const rewritten = [];
  for (const c of cells) {
    const prior = [];
    for (const l of named) {
      if (l.id === c.leg.id) break;
      const p = readCell(cellDir(folder, c.variant.id, c.run, l.id));
      if (p?.paragraph) prior.push({ leg_id: l.id, text: p.paragraph.trim() });
    }
    const built = cellPacket({ named, variant: c.variant, trial, fit, legId: c.leg.id, prior });
    if (built.error) refuse(built.error);
    const had = readCell(c.dir)?.paragraph != null;
    const inputs = cellInputs({ variant: c.variant, leg: c.leg, trial, fitEntry: fit[c.leg.id] });
    writeCell({ dir: c.dir, built, settings, move: fit[c.leg.id]?.move ?? null, inputs, reason: c.why });
    if (had) rewritten.push(cellKey(c.variant.id, c.run, c.leg.id));
  }
  writeFileSync(
    join(folder, LAST_RUN_FILE),
    JSON.stringify(
      { written: cells.map((c) => cellKey(c.variant.id, c.run, c.leg.id)), rewritten, moves_dir: resolve(movesDir) },
      null,
      2,
    ) + "\n",
  );
  process.stdout.write(`page: ${writePage(folder, movesDir)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  if (!["run", "page"].includes(args._cmd)) refuse(USAGE);
  if (typeof args.trial !== "string" || args.trial === "") refuse(`--trial <folder> is needed. ${USAGE}`);
  if (!existsSync(resolve(args.trial))) refuse(`${args.trial} does not exist`);
  if (args._cmd === "page")
    process.stdout.write(
      `page: ${writePage(resolve(args.trial), typeof args["moves-dir"] === "string" ? args["moves-dir"] : null)}\n`,
    );
  else run(args);
}
