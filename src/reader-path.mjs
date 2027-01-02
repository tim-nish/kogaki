// reader-path — the one command that writes a Draft from a plan's ReaderPath (kogaki#2064): `check`, `status`, `write`
// and `choose`, over `document-plan.yaml` in the plan's folder, each writing left under `draft/` there. The Writer is
// called once for each writing, the Packet its whole input, with no tool; `check`, `status` and `choose` make no call.
// `write` refuses a plan that is not finished, and `check` names what it would refuse (kogaki#2134). Over a plan that
// names a character limit, `write` and `choose` print the Draft's length against it (kogaki#2135).
// Each verb, once it is past its refusals, ends by drawing the plan's page again (src/document-plan/page.mjs,
// kogaki#2069).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { answerText } from "./rs/model-output.mjs";
import { redrawPage } from "./document-plan/page.mjs";
import { DOCUMENT_PLAN_FILE, planPathOf } from "./document-plan/place.mjs";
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
import { resolveJudgeBinary } from "./workflow/judge.mjs";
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

// ONE CALL OF THE WRITER: `{ prose, seconds }` or `{ died }`.
function callWriter(binary, packet) {
  const argv = ["-p", "--model", SETTINGS.model, "--output-format", "json", "--tools", ""];
  argv.push("--disable-slash-commands", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence");
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(binary, argv, { stdio: ["pipe", "pipe", "pipe"], timeout: 1000 * SETTINGS.call_limit_s });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) =>
      done({ died: `the call could not run (${/** @type {NodeJS.ErrnoException} */ (e).code || e.message})` }),
    );
    child.on("close", (code, signal) => {
      if (code !== 0) return done({ died: `the call exited ${code ?? `on ${signal}`}: ${err.trim().split("\n")[0]}` });
      let prose;
      try {
        prose = answerText(out);
      } catch (e) {
        return done({ died: `the call's answer carries no text: ${e.message}` });
      }
      if (!prose.trim()) return done({ died: "the call answered nothing" });
      done({ prose, seconds: Math.round((Date.now() - started) / 100) / 10 });
    });
    child.stdin.end(packet);
  });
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
  const got = await callWriter(binary, packet);
  if (got.died) return { died: `Leg ${leg.number} ${leg.id}: ${got.died}` };
  const k = (writingsOf(folder, leg.id).at(-1) ?? 0) + 1;
  const dir = writingDir(folder, leg.id, k);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "packet.md"), packet);
  writeFileSync(join(dir, "prose.md"), got.prose);
  writeFileSync(join(dir, "call.yaml"), stringifyYaml({ model: SETTINGS.model, seconds: got.seconds, hashes }));
  saveChosen(folder, { ...readChosen(folder), [leg.id]: k });
  process.stdout.write(`written: Leg ${leg.number} ${leg.id}, writing ${k} (${got.seconds} s)\n`);
  return { k };
}

async function write(folder, rp, only) {
  // AN UNFINISHED PLAN IS REFUSED BEFORE ANY CALL (kogaki#2103, kogaki#2134), one line for each thing it lacks.
  const missing = missingOf(rp, only ? [only] : rp.legs);
  if (missing.length)
    exit(
      1,
      missing.map((m) => `refused: ${m}`),
    );
  const share = characterShare(rp);
  if (share !== null && share < 1)
    exit(1, [
      `refused: the \`character_limit\` of ${rp.character_limit} characters leaves no room for the Legs the Writer writes: the Draft holds ${unwrittenLength(rp)} without them`,
    ]);
  const due = only
    ? [only]
    : legStates(rp, folder)
        .filter((s) => s.state === TO_BE_WRITTEN)
        .map((s) => s.leg);
  const binary = resolveJudgeBinary(process.env.KOGAKI_JUDGE_CLI || "claude", process.env.PATH).path;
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
    return exit(missing.length ? 1 : 0, [...lines, ...missing, pageLine(folder)], process.stdout);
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
