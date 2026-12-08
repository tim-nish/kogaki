// The cases of checks/check-paragraph-plan-job.sh: a ParagraphPlan job keeps every finished Leg (kogaki#1641, owner
// decision 2026-10-31), each Leg's two steps run as one unit (kogaki#1865, kogaki#1876). Driven end to end through
// `node src/paragraph-plan.mjs start|await` over the shared fixture, checks/fixtures/paragraph-plan/stage.mjs:
// (a) one Leg's call dies, its sibling finishes and is kept; (b) one Leg's reading is refused twice, its sibling is
// kept; (c) a run handed (b) as its prior run plans the refused Leg alone and writes the plan file whole; (d) a run
// over a changed Brief, and (d2) one after a written plan, carry nothing; (f) the job report lists each Leg's five
// reading Call Records and no sixth; (g) a fresh job writes the current record names only.
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  rmSync,
  utimesSync,
} from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const repo = resolve(".");
process.env.KOGAKI_JOB_HEARTBEAT_MS = "100";
const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases++;
  if (!cond) fails.push(msg);
};
const imp = (p) => import(pathToFileURL(join(repo, p)).href);
const { readReaderPathJob } = await imp("src/workflow/detached-job.mjs");
const { RETIRED_NAMES } = await imp("src/workflow/call-record.mjs");
const F = await imp("checks/fixtures/paragraph-plan/stage.mjs");
const root = mkdtempSync(join(tmpdir(), "paragraph-plan-job-"));
const F0 = F.makeFixture(root);
const { runStage, newBrief } = F0;
const table = JSON.parse(readFileSync("src/paragraph-plan-workflow.json", "utf8"));
ok(table.job.unit_isolation === true, "the ParagraphPlan job table does not set `unit_isolation: true`");
const unit = (job, id) => ((job && job.units) || []).find((u) => u.id === id);
const jobOf = (r) => readReaderPathJob(r.dir) || {};

// (a) ONE LEG DIES; ITS SIBLING FINISHES AND IS KEPT.
const a = runStage("die:s2");
{
  const j = jobOf(a);
  ok(a.wait.status !== 0 && !a.plan, `(a) the stage was not stopped, or a plan file was written: ${a.out}`);
  ok(j.state === "died", `(a) the job did not end died: ${j.state}`);
  ok(
    (unit(j, "leg-2") || {}).status === "died",
    `(a) the dying Leg's unit is not died: ${JSON.stringify(unit(j, "leg-2"))}`,
  );
  const u1 = unit(j, "leg-1") || {};
  ok(
    u1.status === "done" && u1.candidate_file && existsSync(u1.candidate_file),
    `(a) the sibling is not done and kept: ${JSON.stringify(u1)}`,
  );
  ok(!(j.units || []).some((u) => u.status === "killed"), "(a) a unit was killed on the tick the job ended died");
  ok(
    /Kept: Leg s1 finished and is kept in the run directory/.test(a.out),
    `(a) the stop lines do not name the kept Leg: ${a.out}`,
  );
  ok(/Leg s2: died/.test(a.out), `(a) the stop lines do not name the died Leg: ${a.out}`);
  ok(
    /Next: run \/paragraph-plan on the same Brief again; it plans Leg s2 only and carries the kept Legs/.test(a.out),
    `(a) the stop lines do not say the next run plans s2 only: ${a.out}`,
  );
}

// (b) ONE LEG'S READING IS REFUSED TWICE; ITS SIBLING IS KEPT.
const b = runStage("refuse-twice:s2");
{
  const j = jobOf(b);
  ok(b.wait.status !== 0 && !b.plan, `(b) the stage was not stopped, or a plan file was written: ${b.out}`);
  ok(j.state === "refused", `(b) the job did not end refused: ${j.state}`);
  ok(
    (unit(j, "leg-2") || {}).status === "refused",
    `(b) the refused Leg's unit is not refused: ${JSON.stringify(unit(j, "leg-2"))}`,
  );
  const u1 = unit(j, "leg-1") || {};
  ok(
    u1.status === "done" && u1.candidate_file && existsSync(u1.candidate_file),
    `(b) the sibling is not done and kept: ${JSON.stringify(u1)}`,
  );
  ok(
    /Leg s2: refused/.test(b.out) && /refused 2 times/.test(b.out),
    `(b) the stop lines do not name the refused Leg: ${b.out}`,
  );
}

// (c) THE RESUME PLANS THE REFUSED LEG ONLY, CARRIES THE OTHER, AND WRITES THE FILE WHOLE.
const c = runStage("ok", { brief: b.brief, priorRun: b.dir });
{
  const j = jobOf(c);
  ok(c.wait.status === 0 && c.plan, `(c) the resume did not finish: ${c.out}`);
  ok(
    c.calls.length === 5 && c.calls.every((x) => x.leg === "s2"),
    `(c) the resume did not plan the unfinished Leg alone: ${JSON.stringify(c.calls)}`,
  );
  const u1 = unit(j, "leg-1") || {};
  ok(
    u1.status === "done" && u1.carried_from && resolve(u1.carried_from) === resolve(b.dir),
    `(c) Leg s1 is not carried from the earlier run: ${JSON.stringify(u1)}`,
  );
  ok(
    u1.candidate_file && u1.candidate_file.startsWith(c.dir) && existsSync(u1.candidate_file),
    "(c) the carried candidate file was not copied",
  );
  const start = JSON.parse(readFileSync(join(c.dir, "paragraph-plan-start.json"), "utf8"));
  ok(
    JSON.stringify((start.carried || []).map((x) => `${x.unit}:${x.leg_id}`)) === '["leg-1:s1"]',
    `(c) the start record does not name the carried Leg: ${JSON.stringify(start.carried)}`,
  );
  ok(
    c.plan &&
      c.plan.legs.map((l) => l.leg_id).join() === "s1,s2" &&
      c.plan.legs.every((l) => Object.keys(l).sort().join() === "leg_id,segments"),
    `(c) the plan file does not carry every Leg whole: ${JSON.stringify(c.plan)}`,
  );
}

// (d) A DIFFERENT BRIEF CARRIES NOTHING; (d2) NOR DOES A PRIOR RUN WHOSE PLAN FILE WAS WRITTEN.
{
  const other = newBrief();
  writeFileSync(
    other,
    readFileSync(other, "utf8").replace(
      "What the rule starts stops the request.\n",
      "What the rule starts stops the request, edited.\n",
    ),
  );
  const d = runStage("ok", { brief: other, priorRun: b.dir });
  ok(d.calls.length === 10, `(d) a run over a changed Brief did not plan every Leg: ${d.calls.length} calls, ${d.out}`);
  ok(!(jobOf(d).units || []).some((u) => u.carried_from), "(d) a run over a changed Brief carried a Leg");
  const d2 = runStage("ok", { brief: c.brief, priorRun: c.dir });
  ok(d2.calls.length === 10, `(d2) a run after a written plan did not plan every Leg: ${d2.calls.length} calls`);
  ok(!(jobOf(d2).units || []).some((u) => u.carried_from), "(d2) a run after a written plan carried a Leg");
}

// (f) THE JOB REPORT LISTS EACH LEG'S CALL RECORDS: five readings and no sixth call, under the Leg's unit; the unit
// ends once the Move is fitted, its record carrying the Move, its fit and the Segments.
{
  const out = spawnSync(process.execPath, ["src/workflow/job-report.mjs", c.dir], { encoding: "utf8" }).stdout || "";
  const want = [1, 2, 3, 4, 5].map((k) => `unit leg-2/reading-${k}:`);
  const missing = want.filter((w) => !out.includes(w));
  ok(
    !missing.length && (out.match(/call \d+ —/g) || []).length === 5,
    `(f) the job report does not list the Leg's five Call Records and no other (missing ${missing.join(", ")}): ${out}`,
  );
  const recorded = readdirSync(join(c.dir, "calls", "leg-2"))
    .sort()
    .join();
  ok(
    recorded === "reading-1,reading-2,reading-3,reading-4,reading-5",
    `(f) the Leg's unit wrote a Call Record beside its five readings: ${recorded}`,
  );
  const ended = (unit(jobOf(c), "leg-2") || {}).candidate || {};
  ok(
    Object.keys(ended).sort().join() === "fit,leg_id,move,segments",
    `(f) the unit's record is not the Leg's id, the Move, its fit and the Segments: ${JSON.stringify(ended)}`,
  );
  const refused =
    spawnSync(process.execPath, ["src/workflow/job-report.mjs", b.dir], { encoding: "utf8" }).stdout || "";
  ok(
    /unit leg-2\/reading-1:[\s\S]*pairs[^\n]*: /.test(refused),
    `(f) the report does not show the refused reading's refusal: ${refused}`,
  );
}

// (g) A FRESH JOB WRITES THE CURRENT NAMES ONLY (kogaki#1760): `calls/<unit>/`, `unit_rounds`, and per unit `rounds`
// and `call_records`, with no retired name anywhere on the record.
{
  const j = jobOf(c);
  const retired = Object.values(RETIRED_NAMES);
  ok(
    !existsSync(join(c.dir, RETIRED_NAMES.dir)) &&
      existsSync(join(c.dir, "calls", "leg-2", "reading-5", "1")) &&
      Number.isInteger(j.unit_rounds) &&
      [j, ...(j.units || [])].every((o) => !Object.keys(o).some((k) => retired.includes(k))),
    `(g) a fresh ParagraphPlan job wrote a retired name, or not calls/ and unit_rounds: ${JSON.stringify(j).slice(0, 800)}`,
  );
}

// (h) A JOB STARTED FROM A DOCUMENTPLAN (kogaki#1996): one Leg for each RS in the plan's order, the Leg's sentences those of what the
// RS's top Relation stands over and then its own, and the file written in the plan's folder as paragraph-plan-<n>.yaml,
// a second job writing the next number and leaving the first file as it was. Beside each stands
// paragraph-plan-<n>.moves.yaml, the Move each Leg was fitted to, which the ParagraphPlan file does not name.
{
  const { stringifyYaml, parseYaml } = await imp("src/yaml.mjs");
  const hRoot = join(root, "document-plan");
  const hFolder = join(hRoot, "plans", "001_p");
  mkdirSync(join(hFolder, "rs"), { recursive: true });
  const hRole = (id, name, words) => ({
    id,
    abstraction: { name, context: `A kind of ${name}.` },
    target: [{ text: "S1", words: [words], attributes: [] }],
  });
  const hPair = (id, name, between, holds, words) => ({
    id,
    between,
    abstraction: { name, holds },
    target: [{ text: "S1", words: [words] }],
  });
  const hA = {
    sources: [{ id: "S1", text: "A check runs only where it is told to look, so a skipped file stays green." }],
    roles: [
      hRole("r_1", "inspector", "A check"),
      hRole("r_2", "place", "where it is told to look"),
      hRole("r_3", "skipped", "a skipped file"),
    ],
    relations: [
      hPair("c_1", "looks", ["r_1", "r_2"], "The {r_1} looks only at a {r_2}.", "runs only"),
      hPair("c_2", "misses", ["r_1", "r_3"], "The {r_1} never sees the {r_3}.", "stays green"),
      {
        id: "c_3",
        relates: ["c_1", "c_2"],
        abstraction: {
          name: "so",
          holds: "The {c_1} is why the {c_2}.",
        },
        target: [{ text: "S1", words: ["so"] }],
      },
    ],
    considered: [{ relations: ["c_1", "c_2"], verdict: "connected", why: "The statement joins the two by so." }],
    rests_on: [`coding::lesson/scope_lesson@${"b".repeat(64)}`],
  };
  const hB = {
    sources: [{ id: "S1", text: "A suite has a budget." }],
    roles: [hRole("r_1", "collection", "suite"), hRole("r_2", "allowance", "budget")],
    relations: [hPair("c_1", "bounded", ["r_1", "r_2"], "The {r_1} stays under its {r_2}.", "has")],
    considered: [],
    rests_on: [`coding::lesson/budget_lesson@${"b".repeat(64)}`],
  };
  const hRs = (n) => join(hFolder, "rs", `${n}.yaml`);
  writeFileSync(hRs("a"), stringifyYaml(hA));
  writeFileSync(hRs("b"), stringifyYaml(hB));
  const hPlan = join(hFolder, "document-plan.yaml");
  const hPlanText = stringifyYaml({
    order: ["b", "a"],
    connections: [{ satellite: "b", relation: "background", nucleus: "a" }],
  });
  writeFileSync(hPlan, hPlanText);
  const hOut = join(hFolder, "paragraph-plan-1.yaml");
  const hOut2 = join(hFolder, "paragraph-plan-2.yaml");
  const hMoves = join(hFolder, "paragraph-plan-1.moves.yaml");
  const hMoves2 = join(hFolder, "paragraph-plan-2.moves.yaml");
  const { createHash } = await import("node:crypto");
  const hSha = (text) => createHash("sha256").update(text).digest("hex");
  let hN = 0;
  const hRun = (args, fixture) =>
    spawnSync(process.execPath, ["src/paragraph-plan.mjs", ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        KOGAKI_JUDGE_CLI: F0.judge,
        PP_FIXTURE_DIR: fixture,
        KOGAKI_PLANS_DIR: join(hRoot, "plans"),
      },
      timeout: 180000,
    });
  // `own`: no --run-dir is given, so the job's folder is the one the command makes in the plan's folder under runs/.
  const hJobs = join(hRoot, "runs", "001_p", "paragraph-plan");
  const hStage = (plan = hPlan, between = () => {}, own = false) => {
    let dir = join(hRoot, `run-${++hN}`);
    const fixture = join(hRoot, `fixture-${hN}`);
    mkdirSync(fixture);
    writeFileSync(join(fixture, "mode"), "ok");
    writeFileSync(join(fixture, "firsts.json"), "{}");
    const tail = ["--document-plan", plan, ...(own ? [] : ["--run-dir", dir])];
    const start = hRun(["start", ...tail, "--moves-dir", F0.MOVES, "--prior-run", ""], fixture);
    if (own) dir = existsSync(hJobs) ? join(hJobs, readdirSync(hJobs).sort().at(-1) || "none") : join(hJobs, "none");
    between();
    const wait = start.status === 0 ? hRun(["await", ...tail, "--wait-s", "120"], fixture) : { stdout: "", stderr: "" };
    const calls = existsSync(join(fixture, "calls.jsonl"))
      ? readFileSync(join(fixture, "calls.jsonl"), "utf8").split("\n").filter(Boolean).length
      : 0;
    return { start, wait, dir, calls, out: `${start.stdout}${start.stderr}${wait.stdout}${wait.stderr}` };
  };
  const h = hStage();
  const hRecord = existsSync(hOut) ? parseYaml(readFileSync(hOut, "utf8"), hOut) : null;
  ok(
    h.start.status === 0 && h.wait.status === 0 && hRecord !== null && h.calls === 10,
    `(h) a job started from a DocumentPlan did not write paragraph-plan-1.yaml in its folder after five calls for each RS: ${h.calls} call(s), ${h.out}`,
  );
  ok(
    hRecord !== null &&
      Object.keys(hRecord).join() === "version,document_plan,legs" &&
      String(hRecord.version) === "3" &&
      Object.keys(hRecord.document_plan).join() === "sha256" &&
      /^[0-9a-f]{64}$/.test(hRecord.document_plan.sha256) &&
      hRecord.legs.map((l) => l.leg_id).join() === "b,a" &&
      hRecord.legs.every((l) => Object.keys(l).join() === "leg_id,segments" && l.segments.length === 3),
    `(h) the file is not version 3, the one hash with no path, and one Leg of Segments for each RS in the plan's order: ${JSON.stringify(hRecord)}`,
  );
  // The Move file: the hash of the ParagraphPlan file beside it, and under each RS the Move its unit's record names.
  const hFitted = existsSync(hMoves) ? parseYaml(readFileSync(hMoves, "utf8"), hMoves) : null;
  const hUnitMove = (unit) => {
    const c = (readReaderPathJob(h.dir).units.find((u) => u.id === unit) || {}).candidate || {};
    return c.move ? { move: c.move, met: c.fit.met, compared: c.fit.compared } : {};
  };
  ok(
    hFitted !== null &&
      Object.keys(hFitted).join() === "version,paragraph_plan,legs" &&
      String(hFitted.version) === "1" &&
      isDeepStrictEqual(hFitted.paragraph_plan, { sha256: hSha(readFileSync(hOut, "utf8")) }) &&
      isDeepStrictEqual(hFitted.legs, [
        { leg_id: "b", ...hUnitMove("leg-1") },
        { leg_id: "a", ...hUnitMove("leg-2") },
      ]) &&
      hFitted.legs.every((l) => existsSync(join(F0.MOVES, `${l.move}.yaml`))) &&
      !/move/i.test(readFileSync(hOut, "utf8")) &&
      h.wait.stdout.includes("The Move of each Leg written: ") &&
      h.wait.stdout.includes("paragraph-plan-1.moves.yaml"),
    `(h) paragraph-plan-1.moves.yaml does not name the ParagraphPlan file's hash and the Move of each RS's unit, or the ParagraphPlan file names a Move: ${JSON.stringify(hFitted)} ${h.wait.stdout}`,
  );
  const hStart = existsSync(join(h.dir, "paragraph-plan-start.json"))
    ? JSON.parse(readFileSync(join(h.dir, "paragraph-plan-start.json"), "utf8"))
    : {};
  const hInput = (unit) => (readReaderPathJob(h.dir).units.find((u) => u.id === unit) || {}).input || {};
  const hSentences = (unit) => {
    const f = join(h.dir, "calls", unit, "reading-1", "1", "input.json");
    return existsSync(f)
      ? JSON.parse(readFileSync(f, "utf8")).sentences.map((x) => x.sentence)
      : hInput(unit).sentences;
  };
  // A LEG OF A DOCUMENTPLAN IS READ IN SYMBOLS BESIDE ITS TABLE, by the row written for that.
  const hCall = (dir, unit) => {
    const d = join(dir, "calls", unit, "reading-1", "1");
    const read = (f) => JSON.parse(readFileSync(join(d, f), "utf8"));
    return existsSync(join(d, "input.json"))
      ? { input: read("input.json"), row: read("row.json").row.id, prompt: readFileSync(join(d, "prompt.md"), "utf8") }
      : { input: {}, row: null, prompt: "" };
  };
  ok(
    isDeepStrictEqual(hSentences("leg-2"), [
      "The {r_1} looks only at a {r_2}.",
      "The {r_1} never sees the {r_3}.",
      "The {c_1} is why the {c_2}.",
    ]) &&
      isDeepStrictEqual(hSentences("leg-1"), [
        "suite: A kind of collection.",
        "budget: A kind of allowance.",
        "The {r_1} stays under its {r_2}.",
      ]),
    `(h) the sentences read for an RS are not those under its top Relation and then its own, each as the file writes it in braces: ${JSON.stringify([hSentences("leg-1"), hSentences("leg-2")])}`,
  );
  const hRead = hCall(h.dir, "leg-2");
  const hSymbolLine = "A name in braces in a sentence is a symbol.";
  ok(
    hRead.row === "paragraph_plan_name_senses_symbols" &&
      hRead.prompt.includes(hSymbolLine) &&
      isDeepStrictEqual(
        (hRead.input.sentences || []).map((x) => [x.number, x.symbol]),
        [
          [1, "{c_1}"],
          [2, "{c_2}"],
          [3, "{c_3}"],
        ],
      ) &&
      Object.keys(hRead.input).join() === "sentences,table,senses",
    `(h) the reading of an RS was not sent by the row for symbols, each sentence under its symbol, with the table: ${hRead.row} ${JSON.stringify(Object.keys(hRead.input))}`,
  );
  ok(
    isDeepStrictEqual(
      (hRead.input.table || []).map((x) => x.symbol),
      ["{r_1}", "{r_2}", "{r_3}", "{c_1}", "{c_2}", "{c_3}"],
    ) &&
      isDeepStrictEqual(hRead.input.table[0], {
        symbol: "{r_1}",
        name: "inspector",
        kind: "Role",
        arguments: "",
        sentence: "A check: A kind of inspector.",
      }) &&
      isDeepStrictEqual(hRead.input.table[5], {
        symbol: "{c_3}",
        name: "so",
        kind: "Relation",
        arguments: "{c_1}, {c_2}",
        sentence: "The {c_1} is why the {c_2}.",
      }),
    `(h) the table handed to the reading does not hold every Role and Relation of the Leg under its symbol, name, kind, what it is over and its sentence: ${JSON.stringify(hRead.input.table)}`,
  );
  // A Brief's Leg is read as before: the first row, its sentences alone, and no line about symbols.
  const hBriefRead = hCall(c.dir, "leg-2");
  ok(
    hBriefRead.row === "paragraph_plan_name_senses" &&
      Object.keys(hBriefRead.input).join() === "sentences,senses" &&
      hBriefRead.input.sentences.every((x) => Object.keys(x).join() === "number,sentence") &&
      !hBriefRead.prompt.includes(hSymbolLine),
    `(h) the reading of a Brief's Leg was sent a table or by the row for symbols: ${hBriefRead.row} ${JSON.stringify(Object.keys(hBriefRead.input))}`,
  );
  ok(
    hStart.document_plan !== undefined &&
      hStart.brief === undefined &&
      hStart.legs.map((l) => `${l.leg_id}:${l.relation}`).join() === "b:c_1,a:c_3" &&
      readFileSync(hPlan, "utf8") === hPlanText,
    `(h) the start record does not name the DocumentPlan and each RS's top Relation, or the plan was rewritten: ${JSON.stringify(hStart).slice(0, 400)}`,
  );
  const hView = hRun(["view", "--plan", hOut], h.dir);
  ok(
    hView.status === 0 &&
      /^## Leg b$/m.test(hView.stdout) &&
      /^## Leg a$/m.test(hView.stdout) &&
      hView.stdout.includes("# ParagraphPlan view: plans/001_p/paragraph-plan-1.yaml\n") &&
      hView.stdout.includes("DocumentPlan: `plans/001_p/document-plan.yaml`") &&
      hView.stdout.includes("| 1 | 1. The inspector looks only at a place. |"),
    `(h) the view of the file does not show each RS's Leg with the sentence bound to a Segment: ${hView.stdout}${hView.stderr}`,
  );
  // The view names the Move under each Leg, read from the Move file.
  const hMoveLine = (l) => `- **Move:** \`${l.move}\`, ${l.met} of ${l.compared} compared Edge(s) met`;
  const hBlock = (out, leg) => (out.split(`## Leg ${leg}\n`)[1] || "").split("\n## Leg ")[0];
  ok(
    hFitted !== null &&
      hView.stdout.includes("Moves: `plans/001_p/paragraph-plan-1.moves.yaml`.") &&
      hBlock(hView.stdout, "b").includes(hMoveLine(hFitted.legs[0])) &&
      hBlock(hView.stdout, "a").includes(hMoveLine(hFitted.legs[1])),
    `(h) the view does not name under each Leg the Move the Move file gives it: ${hView.stdout}${hView.stderr}`,
  );
  // With the Move file taken away the view says none is recorded and shows the Legs; a Move file written with another
  // ParagraphPlan is refused naming both files.
  const hFittedText = readFileSync(hMoves, "utf8");
  rmSync(hMoves);
  const hBare = hRun(["view", "--plan", hOut], h.dir);
  ok(
    hBare.status === 0 &&
      hBare.stdout.includes("Moves: none recorded, `plans/001_p/paragraph-plan-1.moves.yaml` does not exist.") &&
      !hBare.stdout.includes("**Move:**") &&
      hBare.stdout.includes("| 1 | 1. The inspector looks only at a place. |"),
    `(h) the view of a ParagraphPlan with no Move file does not say so and show its Legs: ${hBare.status} ${hBare.stdout}${hBare.stderr}`,
  );
  writeFileSync(hMoves, hFittedText.replace(hFitted.paragraph_plan.sha256, "f".repeat(64)));
  const hOther = hRun(["view", "--plan", hOut], h.dir);
  ok(
    hOther.status === 1 &&
      /was written with another ParagraphPlan/.test(hOther.stderr) &&
      /paragraph-plan-1\.moves\.yaml/.test(hOther.stderr) &&
      /plans\/001_p\/paragraph-plan-1\.yaml/.test(hOther.stderr),
    `(h) the view was not refused over a Move file written with another ParagraphPlan: ${hOther.status} ${hOther.stderr}`,
  );
  writeFileSync(hMoves, hFittedText);
  // A second job, the plan named by its number: the next file is written and the first stands as it was.
  const hFirst = readFileSync(hOut, "utf8");
  const h2 = hStage("1", () => {}, true);
  ok(
    h2.start.status === 0 &&
      h2.wait.status === 0 &&
      existsSync(hOut2) &&
      h2.wait.stdout.includes("paragraph-plan-2.yaml") &&
      readFileSync(hOut, "utf8") === hFirst,
    `(h) a second job did not write paragraph-plan-2.yaml and leave paragraph-plan-1.yaml as it was: ${h2.out}`,
  );
  // THE SECOND JOB WAS GIVEN NO --run-dir: its folder is the one folder of `paragraph-plan/` in the plan's own folder
  // under runs/, named by its start instant, `await` and `status` find it by the plan's number, and no folder of the
  // brief lane is made for a plan.
  const hStatus = hRun(["status", "--document-plan", "1"], h.dir);
  ok(
    existsSync(hJobs) &&
      readdirSync(hJobs).length === 1 &&
      /^\d{4}-\d{2}-\d{2}T[\d-]+Z$/.test(readdirSync(hJobs)[0]) &&
      h2.dir === join(hJobs, readdirSync(hJobs)[0]) &&
      existsSync(join(h2.dir, "paragraph-plan-done.json")) &&
      !existsSync(join(hRoot, "runs", "brief")) &&
      hStatus.status === 0 &&
      hStatus.stdout.includes(`runs/001_p/paragraph-plan/${readdirSync(hJobs)[0]}/`),
    `(h) a job given no --run-dir did not stand in paragraph-plan/ of the plan's folder under runs/, found by the plan's number: ${existsSync(hJobs) ? readdirSync(hJobs) : "no folder"} ${hStatus.stdout}${hStatus.stderr} ${h2.out}`,
  );
  ok(
    existsSync(hMoves2) &&
      parseYaml(readFileSync(hMoves2, "utf8"), hMoves2).paragraph_plan.sha256 === hSha(readFileSync(hOut2, "utf8")) &&
      readFileSync(hMoves, "utf8") === hFittedText,
    `(h) the second job did not write paragraph-plan-2.moves.yaml naming the second file's hash, or it changed the first Move file: ${h2.out}`,
  );
  const hView2 = hRun(["view", "--plan", hOut2], h.dir);
  ok(
    hView2.status === 0 && hView2.stdout.includes("# ParagraphPlan view: plans/001_p/paragraph-plan-2.yaml\n"),
    `(h) the view of the second file does not name it: ${hView2.stdout}${hView2.stderr}`,
  );
  // An RS file changed after the file was written: the view refuses, naming both.
  const hAText = readFileSync(hRs("a"), "utf8");
  writeFileSync(hRs("a"), `${hAText}# a later note\n`);
  const hStale = hRun(["view", "--plan", hOut], h.dir);
  ok(
    hStale.status === 1 &&
      /was made from another state/.test(hStale.stderr) &&
      /paragraph-plan-1\.yaml/.test(hStale.stderr) &&
      /plans\/001_p\/document-plan\.yaml/.test(hStale.stderr),
    `(h) the view of a file made before an RS file changed was not refused: ${hStale.status} ${hStale.stderr}`,
  );
  // An RS file changed while the job ran: nothing is written.
  const hThird = join(hFolder, "paragraph-plan-3.yaml");
  const hMoved = hStage(hPlan, () => writeFileSync(hRs("a"), hAText));
  ok(
    hMoved.start.status === 0 &&
      hMoved.wait.status === 1 &&
      !existsSync(hThird) &&
      !existsSync(join(hFolder, "paragraph-plan-3.moves.yaml")) &&
      /changed while the job ran/.test(hMoved.out),
    `(h) a job whose RS file changed while it ran wrote a file or did not say so: ${hMoved.out}`,
  );
  // A plan naming an RS with no file, and both flags at once, start nothing.
  const hLone = join(hRoot, "plans", "002_lone", "document-plan.yaml");
  cpSync(join(hFolder, "rs"), join(hRoot, "plans", "002_lone", "rs"), { recursive: true });
  writeFileSync(
    hLone,
    stringifyYaml({ order: ["a", "z"], connections: [{ satellite: "z", relation: "evidence", nucleus: "a" }] }),
  );
  const hNone = hStage(hLone);
  ok(
    hNone.start.status === 1 &&
      /the RS z has no file plans\/002_lone\/rs\/z\.yaml/.test(hNone.start.stderr) &&
      !existsSync(hNone.dir),
    `(h) a plan naming an RS with no file was not refused before anything started: ${hNone.out}`,
  );
  // A plan no job was started for: `status` says so, naming the command that starts one.
  const hUnstarted = hRun(["status", "--document-plan", "2"], h.dir);
  ok(
    hUnstarted.status === 1 &&
      /no ParagraphPlan job has been started for the DocumentPlan at 2/.test(hUnstarted.stderr),
    `(h) status of a plan no job was started for did not say so: ${hUnstarted.status} ${hUnstarted.stderr}`,
  );
  // THE BOUND: with two kept, entering a third job folder removes the oldest and leaves the plan's draft-1 where it is;
  // a number two folders under runs/ carry starts nothing and names both.
  {
    const { enterPlanJob } = await imp("src/document-plan/runs.mjs");
    const { latestPlanRunDir } = await imp("src/paragraph-plan/run-dir.mjs");
    const bRuns = join(hRoot, "runs", "001_p");
    const [bFirst] = readdirSync(hJobs);
    mkdirSync(join(hJobs, "2000-01-01T00-00-00-000Z"));
    mkdirSync(join(bRuns, "draft-1"));
    utimesSync(join(hJobs, "2000-01-01T00-00-00-000Z"), new Date(1000), new Date(1000));
    utimesSync(join(bRuns, "draft-1"), new Date(500), new Date(500));
    const bThird = enterPlanJob(bRuns, "2099-01-01T00-00-00-000Z", { keep: 2 });
    process.env.KOGAKI_PLANS_DIR = join(hRoot, "plans");
    const bLatest = latestPlanRunDir("1");
    delete process.env.KOGAKI_PLANS_DIR;
    ok(
      bThird === join(hJobs, "2099-01-01T00-00-00-000Z") &&
        isDeepStrictEqual(readdirSync(hJobs).sort(), [bFirst, "2099-01-01T00-00-00-000Z"].sort()) &&
        existsSync(join(bRuns, "draft-1")) &&
        bLatest.dir === bThird,
      `(h) entering a third job folder with two kept did not remove the oldest alone, or the latest is not the one entered: ${readdirSync(hJobs)} ${JSON.stringify(bLatest)}`,
    );
    mkdirSync(join(hRoot, "runs", "001_twin"));
    const bTwin = hRun(["start", "--document-plan", "1", "--moves-dir", F0.MOVES, "--prior-run", ""], h.dir);
    ok(
      bTwin.status === 1 &&
        bTwin.stderr.includes("the number 001 names 2 folders under") &&
        bTwin.stderr.includes("001_p, 001_twin") &&
        readdirSync(hJobs).length === 2 &&
        readdirSync(join(hRoot, "runs", "001_twin")).length === 0,
      `(h) a start over a number two folders under runs/ carry was not refused naming both: ${bTwin.status} ${bTwin.stderr}`,
    );
    rmSync(join(hRoot, "runs", "001_twin"), { recursive: true });
  }
  const hBoth = hRun(["start", "--document-plan", hPlan, "--brief", newBrief()], h.dir);
  ok(
    hBoth.status === 1 && /--brief or --document-plan, not both/.test(hBoth.stderr),
    `(h) a start naming a Brief and a DocumentPlan was not refused: ${hBoth.stderr}`,
  );
  // EACH LEG'S OWN MOVE AND FIT: a copy of the first job's folder, its first unit's record naming another Move met 1 of
  // 3 and its second naming none, is finished; the Move file and the view give each Leg what its own record names.
  const hCopy = join(hRoot, "run-copy");
  cpSync(h.dir, hCopy, { recursive: true });
  rmSync(join(hCopy, "paragraph-plan-done.json"));
  const hJob = readReaderPathJob(hCopy);
  for (const u of hJob.units) {
    u.candidate = { ...u.candidate };
    if (u.id === "leg-1") Object.assign(u.candidate, { move: "z_other", fit: { met: 1, compared: 3 } });
    else for (const k of ["move", "fit"]) delete u.candidate[k];
  }
  writeFileSync(join(hCopy, "reader-path-job.json"), JSON.stringify(hJob));
  const hOwn = hRun(["await", "--document-plan", hPlan, "--run-dir", hCopy, "--wait-s", "0"], h.dir);
  const hMoves3 = join(hFolder, "paragraph-plan-3.moves.yaml");
  const hFitted3 = existsSync(hMoves3) ? parseYaml(readFileSync(hMoves3, "utf8"), hMoves3) : null;
  ok(
    hOwn.status === 0 &&
      hFitted3 !== null &&
      isDeepStrictEqual(hFitted3.legs, [{ leg_id: "b", move: "z_other", met: 1, compared: 3 }, { leg_id: "a" }]),
    `(h) the Move file does not give each Leg the Move and fit of its own unit's record, a Leg fitted to none its id alone: ${JSON.stringify(hFitted3)} ${hOwn.stdout}${hOwn.stderr}`,
  );
  const hView3 = hRun(["view", "--plan", hThird], h.dir);
  ok(
    hView3.status === 0 &&
      hBlock(hView3.stdout, "b").includes("- **Move:** `z_other`, 1 of 3 compared Edge(s) met") &&
      hBlock(hView3.stdout, "a").includes("- **Move:** none"),
    `(h) the view does not name each Leg's own Move, and none for a Leg fitted to none: ${hView3.stdout}${hView3.stderr}`,
  );
  // (i) A MOVE NAMED FOR A LEG AT THE START: `--move a=a_more` fits the RS `a` to that Move in place of the one chosen
  // for it, after the same five readings, and the Move file and the view say which Leg's Move was named. A Leg is
  // carried from an unfinished run only where the same Move, or none, was named for it then.
  {
    const iFolder = join(hRoot, "plans", "003_pin");
    cpSync(join(hFolder, "rs"), join(iFolder, "rs"), { recursive: true });
    const iPlan = join(iFolder, "document-plan.yaml");
    writeFileSync(iPlan, hPlanText);
    let iN = 0;
    const iStage = (extra, prior = "") => {
      const dir = join(hRoot, `pin-run-${++iN}`);
      const fixture = join(hRoot, `pin-fixture-${iN}`);
      mkdirSync(fixture);
      writeFileSync(join(fixture, "mode"), "ok");
      writeFileSync(join(fixture, "firsts.json"), "{}");
      const tail = ["--document-plan", iPlan, "--run-dir", dir];
      const start = hRun(["start", ...tail, "--moves-dir", F0.MOVES, "--prior-run", prior, ...extra], fixture);
      const wait =
        start.status === 0 ? hRun(["await", ...tail, "--wait-s", "120"], fixture) : { stdout: "", stderr: "" };
      const calls = existsSync(join(fixture, "calls.jsonl"))
        ? readFileSync(join(fixture, "calls.jsonl"), "utf8").split("\n").filter(Boolean).length
        : 0;
      return { start, wait, dir, calls, out: `${start.stdout}${start.stderr}${wait.stdout}${wait.stderr}` };
    };
    const iMovesOf = (n) => {
      const f = join(iFolder, `paragraph-plan-${n}.moves.yaml`);
      return existsSync(f) ? parseYaml(readFileSync(f, "utf8"), f).legs : null;
    };
    const iStartOf = (dir) => JSON.parse(readFileSync(join(dir, "paragraph-plan-start.json"), "utf8"));
    const i1 = iStage(["--move", "a=a_more"]);
    ok(
      i1.start.status === 0 &&
        i1.wait.status === 0 &&
        i1.calls === 10 &&
        isDeepStrictEqual(iStartOf(i1.dir).pins, { a: "a_more" }) &&
        isDeepStrictEqual(iMovesOf(1), [
          { leg_id: "b", move: "z_fewer", met: 1, compared: 1 },
          { leg_id: "a", move: "a_more", met: 1, compared: 2, pinned: true },
        ]) &&
        !/pinned|a_more/.test(readFileSync(join(iFolder, "paragraph-plan-1.yaml"), "utf8")),
      `(i) a start naming a Move for one RS did not fit that RS to it after five calls for each RS, mark it in the Move file alone, or leave the other RS its chosen Move: ${i1.calls} call(s), ${JSON.stringify(iMovesOf(1))} ${i1.out}`,
    );
    const iView = hRun(["view", "--plan", join(iFolder, "paragraph-plan-1.yaml")], h.dir);
    ok(
      iView.status === 0 &&
        hBlock(iView.stdout, "a").includes(
          "- **Move:** `a_more`, named for this Leg at the start, 1 of 2 compared Edge(s) met",
        ) &&
        hBlock(iView.stdout, "b").includes("- **Move:** `z_fewer`, 1 of 1 compared Edge(s) met"),
      `(i) the view does not say which Leg's Move was named at the start: ${iView.stdout}${iView.stderr}`,
    );
    // An unfinished run of the same plan, both of its Legs done: the first job's folder less its end record.
    const iPrior = join(hRoot, "pin-prior");
    cpSync(i1.dir, iPrior, { recursive: true });
    rmSync(join(iPrior, "paragraph-plan-done.json"));
    const i2 = iStage(["--move", "a=a_more"], iPrior);
    ok(
      i2.wait.status === 0 &&
        i2.calls === 0 &&
        isDeepStrictEqual(iMovesOf(2), iMovesOf(1)) &&
        (iStartOf(i2.dir).carried || []).length === 2,
      `(i) a start naming the same Move did not carry both Legs with no call: ${i2.calls} call(s), ${JSON.stringify(iMovesOf(2))} ${i2.out}`,
    );
    const i3 = iStage([], iPrior);
    ok(
      i3.wait.status === 0 &&
        i3.calls === 5 &&
        iStartOf(i3.dir).pins === undefined &&
        isDeepStrictEqual(
          (iStartOf(i3.dir).carried || []).map((c) => c.leg_id),
          ["b"],
        ) &&
        isDeepStrictEqual(iMovesOf(3), [
          { leg_id: "b", move: "z_fewer", met: 1, compared: 1 },
          { leg_id: "a", move: "z_fewer", met: 1, compared: 1 },
        ]),
      `(i) a start naming no Move carried the Leg a Move was named for, or did not read it again and choose its Move: ${i3.calls} call(s), ${JSON.stringify(iMovesOf(3))} ${i3.out}`,
    );
    // What starts nothing: each exits 1 saying so, and writes no run folder.
    for (const [value, said] of [
      ["a", /"a" is not written <RS>=<Move>/],
      ["z=a_more", /the plan orders no RS "z"; it orders b, a/],
      ["a=a_more,a=z_fewer", /the RS a is named twice/],
      ["a=nope", /the Move library holds no Move "nope"/],
    ]) {
      const r = iStage(["--move", value]);
      ok(
        r.start.status === 1 &&
          said.test(r.start.stderr) &&
          /Nothing was started/.test(r.start.stderr) &&
          !existsSync(r.dir),
        `(i) --move ${value} was not refused before anything started: ${r.start.status} ${r.start.stderr}`,
      );
    }
    const iBare = hRun(["start", "--document-plan", iPlan, "--moves-dir", F0.MOVES, "--move"], h.dir);
    ok(
      iBare.status === 1 && /--move: names no Leg/.test(iBare.stderr),
      `(i) --move with no value was not refused: ${iBare.status} ${iBare.stderr}`,
    );
    const iBrief = hRun(["start", "--brief", newBrief(), "--move", "s1=a_more"], h.dir);
    ok(
      iBrief.status === 1 && /--move is taken with --document-plan/.test(iBrief.stderr),
      `(i) --move with a Brief was not refused: ${iBrief.status} ${iBrief.stderr}`,
    );
    const iStatus = hRun(["status", "--document-plan", iPlan, "--move", "a=a_more"], h.dir);
    ok(
      iStatus.status === 1 && /--move is taken by start alone/.test(iStatus.stderr),
      `(i) --move on status was not refused: ${iStatus.status} ${iStatus.stderr}`,
    );
    // A Move file whose `pinned` is not `true` is refused by its reader.
    const iFile = join(iFolder, "paragraph-plan-1.moves.yaml");
    writeFileSync(iFile, readFileSync(iFile, "utf8").replace(/^(?<pad> +)pinned: true$/m, "$<pad>pinned: yes please"));
    const iBad = hRun(["view", "--plan", join(iFolder, "paragraph-plan-1.yaml")], h.dir);
    ok(
      iBad.status === 1 && /the `legs` entry 2: `pinned` is "yes please", not true/.test(iBad.stderr),
      `(i) a Move file whose pinned is not true was not refused: ${iBad.status} ${iBad.stderr}`,
    );
  }
}

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`paragraph-plan-job: ${cases} case(s) pass`);
