// reader-path — the one command that writes a Draft from a plan's ReaderPath (kogaki#2064): `check`, `status`, `write`
// and `choose`, over `document-plan.yaml` in the plan's folder, each writing left under `draft/` there. The Writer is
// called once for each writing, the Packet its whole input, with no tool; `check`, `status` and `choose` make no call.
// `write` refuses a plan that is not finished, and `check` names what it would refuse (kogaki#2134). Over a plan that
// names a character limit, `write` and `choose` print the Draft's length against it (kogaki#2135).
// `write` has the plan's Passages selected first wherever they are not the recorded selection (kogaki#2140).
// Each verb, once it is past its refusals, ends by drawing the plan's page again (src/document-plan/page.mjs,
// kogaki#2069).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { redrawPage } from "./document-plan/page.mjs";
import { DOCUMENT_PLAN_FILE, planPathOf } from "./document-plan/place.mjs";
import { selectionFaults, selectPassages, usesFaults } from "./document-plan/select-passages.mjs";
import { callModel, modelBinary } from "./reader-path/call.mjs";
import { readReaderPath } from "./reader-path/file.mjs";
import {
  characterShare,
  draftDir,
  draftText,
  legStates,
  lengthOf,
  missingOf,
  packetOf,
  readChosen,
  stateText,
  TO_BE_WRITTEN,
  unwrittenLength,
  writingDir,
  writingsOf,
} from "./reader-path/writings.mjs";
import { stringifyYaml } from "./yaml.mjs";

const SETTINGS = JSON.parse(readFileSync(new URL("./reader-path-workflow.json", import.meta.url), "utf8")).writer;
const USAGE =
  "usage: node src/reader-path.mjs check --plan <number | series/number>\n" +
  "       node src/reader-path.mjs status --plan <number | series/number>\n" +
  "       node src/reader-path.mjs write --plan <number | series/number> [--leg <id>]\n" +
  "       node src/reader-path.mjs choose --plan <number | series/number> --leg <id> --writing <k>";

/** @param {number} code @param {string[]} lines @param {NodeJS.WritableStream} [stream] */
function exit(code, lines, stream = process.stderr) {
  for (const l of lines) stream.write(`${l}\n`);
  process.exit(code);
}

// The plan's page drawn again, its line the last on stdout.
const pageLine = (folder) => redrawPage(join(folder, DOCUMENT_PLAN_FILE));
const redraw = (folder) => process.stdout.write(`${pageLine(folder)}\n`);

// The plan's folder and its ReaderPath, or an exit naming what stopped it.
function planOf(given) {
  const named = planPathOf(String(given ?? ""));
  if (named.error) exit(2, [`reader-path: ${named.error}`]);
  const folder = dirname(named.path);
  const rp = readReaderPath(folder);
  if (rp.absent) exit(1, [`refused: ${named.path} does not exist`]);
  if (rp.refusals)
    exit(
      1,
      rp.refusals.map((r) => `refused: ${DOCUMENT_PLAN_FILE}: ${r}`),
    );
  return { folder, rp };
}

// THE DRAFT WRITTEN to `draft.md` and its lines printed: its path, and its length where the plan names a limit.
function writeDraft(folder, rp) {
  const path = join(draftDir(folder), "draft.md");
  const text = draftText(rp, folder);
  if (!existsSync(path) || readFileSync(path, "utf8") !== text) writeFileSync(path, text);
  process.stdout.write(`draft: ${path}\n`);
  if (rp.character_limit !== null)
    process.stdout.write(`length: ${lengthOf(text.slice(0, -1))} of ${rp.character_limit} characters\n`);
}

function saveChosen(folder, chosen) {
  const path = join(draftDir(folder), "state.yaml");
  const text = stateText(chosen);
  if (!existsSync(path) || readFileSync(path, "utf8") !== text) writeFileSync(path, text);
}

// ONE WRITING OF `leg`: its Packet built from what is chosen now, the call, and its three files; the writing chosen.
async function writeLeg(binary, folder, rp, leg) {
  const chosen = readChosen(folder);
  const { packet, hashes } = packetOf(rp, folder, chosen, leg);
  const got = await callModel(binary, SETTINGS, packet);
  if (got.died) return { died: `Leg ${leg.number} ${leg.id}: ${got.died}` };
  const k = (writingsOf(folder, leg.id).at(-1) ?? 0) + 1;
  const dir = writingDir(folder, leg.id, k);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "packet.md"), packet);
  writeFileSync(join(dir, "prose.md"), got.text);
  writeFileSync(join(dir, "call.yaml"), stringifyYaml({ model: SETTINGS.model, seconds: got.seconds, hashes }));
  saveChosen(folder, { ...readChosen(folder), [leg.id]: k });
  process.stdout.write(`written: Leg ${leg.number} ${leg.id}, writing ${k} (${got.seconds} s)\n`);
  return { k };
}

// THE READERPATH WITH ITS PASSAGES SELECTED (kogaki#2140): `rp` where they are the recorded selection, and otherwise
// the plan read again after the step, whose lines are printed; or an exit with the step's refusal, or with the Passages
// more Legs use than the plan allows.
async function withPassagesSelected(folder, rp) {
  let now = rp;
  if (selectionFaults(rp, folder).length) {
    const step = await selectPassages(folder, rp);
    if (step.status) exit(1, step.lines);
    for (const l of step.lines) process.stdout.write(`${l}\n`);
    now = planOf(join(folder, DOCUMENT_PLAN_FILE)).rp;
  }
  const over = usesFaults(now);
  if (over.length)
    exit(
      1,
      over.map((o) => `refused: ${o}`),
    );
  return now;
}

async function write(folder, given, one) {
  // AN UNFINISHED PLAN IS REFUSED BEFORE ANY CALL (kogaki#2103, kogaki#2134), one line for each thing it lacks. A Leg
  // with no Passage is none of them: the step gives it one.
  const missing = missingOf(given, one ? [one] : given.legs, { passages: false });
  if (missing.length)
    exit(
      1,
      missing.map((m) => `refused: ${m}`),
    );
  const share = characterShare(given);
  if (share !== null && share < 1)
    exit(1, [
      `refused: the \`character_limit\` of ${given.character_limit} characters leaves no room for the Legs the Writer writes: the Draft holds ${unwrittenLength(given)} without them`,
    ]);
  const rp = await withPassagesSelected(folder, given);
  const only = one && rp.legs.find((l) => l.id === one.id);
  const due = only
    ? [only]
    : legStates(rp, folder)
        .filter((s) => s.state === TO_BE_WRITTEN)
        .map((s) => s.leg);
  const binary = modelBinary();
  mkdirSync(draftDir(folder), { recursive: true });
  let died = [];
  if (only) {
    const got = await writeLeg(binary, folder, rp, only);
    if (got.died) died = [got.died];
  } else {
    const ids = new Set(due.map((l) => l.id));
    // Within a top-level Stretch each Leg is written after the one before it; the Stretches are written at the same time.
    const runs = rp.tops.map(async (s) => {
      for (const leg of s.legs.filter((l) => ids.has(l.id))) {
        const got = await writeLeg(binary, folder, rp, leg);
        if (got.died) return got.died;
      }
      return null;
    });
    died = (await Promise.all(runs)).filter(Boolean);
  }
  writeDraft(folder, rp);
  redraw(folder);
  if (died.length)
    exit(
      1,
      died.map((d) => `died: ${d}`),
    );
}

async function main(argv) {
  const arg = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const verb = argv[0];
  if (!["check", "status", "write", "choose"].includes(verb) || !arg("plan")) exit(2, [USAGE]);
  const { folder, rp } = planOf(arg("plan"));
  const named = arg("leg");
  const leg = named === undefined ? null : rp.legs.find((l) => l.id === named);
  if (named !== undefined && !leg) exit(1, [`refused: the ReaderPath holds no Leg ${named}`]);
  if (leg?.fixed && (verb === "write" || verb === "choose"))
    exit(1, [`refused: Leg ${leg.number} ${leg.id} is fixed: its Statement is its prose`]);
  if (verb === "check") {
    const lines = rp.tops.flatMap((s) => [s.title, ...s.legs.map((l) => `  ${l.number} ${l.id}`)]);
    const missing = missingOf(rp).map((m) => `missing: ${m}`);
    const selection = [...selectionFaults(rp, folder), ...usesFaults(rp)].map((f) => `selection: ${f}`);
    const found = [...missing, ...selection];
    return exit(found.length ? 1 : 0, [...lines, ...found, pageLine(folder)], process.stdout);
  }
  if (verb === "status") {
    const lines = legStates(rp, folder).map(
      (s) => `${s.leg.number} ${s.leg.id}: ${s.state}${s.reason ? ` (${s.reason})` : ""}`,
    );
    return exit(0, [...lines, pageLine(folder)], process.stdout);
  }
  if (verb === "write") return write(folder, rp, leg);
  const k = Number(arg("writing"));
  if (!leg || !writingsOf(folder, leg.id).includes(k))
    exit(1, [`refused: choose needs --leg <id> and --writing <k> naming a writing that Leg has`]);
  saveChosen(folder, { ...readChosen(folder), [leg.id]: k });
  process.stdout.write(`chosen: Leg ${leg.number} ${leg.id}, writing ${k}\n`);
  writeDraft(folder, rp);
  redraw(folder);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
