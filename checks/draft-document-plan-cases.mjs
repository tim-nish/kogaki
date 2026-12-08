// The cases of check-draft-document-plan.sh: `node src/draft.mjs resolve|section|emit --document-plan` over a
// DocumentPlan of two RS files, the ParagraphPlans made from it and a stand-in Writer. No model call is made.
import {
  cpSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = (p) => import(pathToFileURL(join(repo, p)).href);
const { stringifyYaml } = await load("src/yaml.mjs");
const {
  readPlanLegs,
  planParagraphPlanRecord,
  planParagraphPlanText,
  paragraphPlanPathOfPlan,
  planMovesRecord,
  planMovesText,
} = await load("src/document-plan/legs.mjs");
const { sha256 } = await load("src/compose/record.mjs");
const { enterPlanDraft, planRunsDir } = await load("src/document-plan/runs.mjs");

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

const root = mkdtempSync(join(tmpdir(), "draft-document-plan-"));
const folder = join(root, "plans", "001_p");
mkdirSync(join(folder, "rs"), { recursive: true });
const cite = (n) => `coding::lesson/${n}@${"b".repeat(64)}`;
const role = (id, name, words, text = "S1") => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text, words: [words], attributes: [] }],
});
const pair = (id, name, between, holds, text, words) => ({
  id,
  between,
  abstraction: { name, holds },
  target: [{ text, words: [words] }],
});
const joined = (why) => [{ relations: ["c_1", "c_2"], verdict: "connected", why }];
// `a` was read from two Lessons, `b` from one statement.
const A = {
  sources: [
    { id: "S1", cite: cite("walker_skips"), text: "A walker skips a file." },
    { id: "S2", cite: cite("team_reads_green"), text: "A team reads green as whole." },
  ],
  roles: [role("r_1", "traverser", "walker"), role("r_2", "document", "file"), role("r_3", "crew", "team", "S2")],
  relations: [
    pair("c_1", "skips", ["r_1", "r_2"], "The {r_1} skips a {r_2}.", "S1", "skips"),
    pair("c_2", "reads", ["r_3", "r_1"], "The {r_3} reads the {r_1}.", "S2", "reads green"),
    {
      id: "c_3",
      relates: ["c_1", "c_2"],
      abstraction: {
        name: "misread",
        holds: "The {c_2} trusts what the {c_1} left unread.",
      },
      target: [
        { text: "S1", words: [] },
        { text: "S2", words: [] },
      ],
    },
  ],
  considered: joined("The two Lessons state one misreading."),
};
const STATEMENT = "A check runs only where it is told to look, so a skipped file stays green.";
const B = {
  sources: [{ id: "S1", text: STATEMENT }],
  roles: [
    role("r_1", "inspector", "A check"),
    role("r_2", "place", "where it is told to look"),
    role("r_3", "skipped", "a skipped file"),
  ],
  relations: [
    pair("c_1", "looks", ["r_1", "r_2"], "The {r_1} looks only at a {r_2}.", "S1", "runs only"),
    pair("c_2", "misses", ["r_1", "r_3"], "The {r_1} never sees the {r_3}.", "S1", "stays green"),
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
  considered: joined("The statement joins the two by so."),
  rests_on: [cite("scope_lesson")],
};
const rsFile = (n) => join(folder, "rs", `${n}.yaml`);
writeFileSync(rsFile("a"), stringifyYaml(A));
writeFileSync(rsFile("b"), stringifyYaml(B));
const plan = join(folder, "document-plan.yaml");
writeFileSync(
  plan,
  stringifyYaml({ order: ["b", "a"], connections: [{ satellite: "b", relation: "evidence", nucleus: "a" }] }),
);

// The ParagraphPlans made from the plan, numbered: in each the first Segment of `b` carries the domain `apart`, which
// a Brief's Leg is given a Base for, and the second's Leg `a` carries a Segment the first's does not.
const read = readPlanLegs(plan);
const planFileOf = (n) => paragraphPlanPathOfPlan(read, n);
const planFile = planFileOf(1);
const writePlanFile = (n = 1) =>
  writeFileSync(
    planFileOf(n),
    planParagraphPlanText(
      planParagraphPlanRecord({
        text: read.text,
        legs: [
          {
            leg_id: "b",
            segments: [
              { bind: 1, domain: "apart", edges: [] },
              { bind: 3, domain: "own", edges: [{ sense: "Conjunction", to: [1] }] },
            ],
          },
          {
            leg_id: "a",
            segments: [
              { bind: 3, domain: "own", edges: [] },
              ...(n > 1 ? [{ bind: 1, domain: "own", edges: [{ sense: "Conjunction", to: [1] }] }] : []),
            ],
          },
        ],
      }),
    ),
  );

// THE STAND-IN WRITER answers with one paragraph naming the first claim of the Packet it was handed. Handed the
// Readback's input, it answers as the file `readback-mode` says: one Readback and one Sample for each part of the
// plan, a sentence that is no record (`prose`), or nothing and an exit of 3 (`exit`). It writes down every input; the
// run that asks the binary its version hands it none.
const writer = join(root, "writer.mjs");
const callsFile = join(root, "calls.jsonl");
const modeFile = join(root, "readback-mode");
const READBACK_OPENS = "# Read back the plan of one paragraph";
writeFileSync(
  writer,
  `#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from "node:fs";
const c = []; process.stdin.on("data", (d) => c.push(d)); process.stdin.on("end", () => {
  const packet = Buffer.concat(c).toString("utf8");
  appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify({ input: packet }) + "\\n");
  if (packet.startsWith(${JSON.stringify(READBACK_OPENS)})) {
    const mode = existsSync(${JSON.stringify(modeFile)}) ? readFileSync(${JSON.stringify(modeFile)}, "utf8").trim() : "ok";
    if (mode === "exit") { process.stderr.write("the stand-in was told to fail\\n"); process.exit(3); }
    if (mode === "prose") { process.stdout.write("I would rather not.\\n"); return; }
    const plan = packet.slice(packet.indexOf("## The plan of this paragraph"));
    const n = plan.slice(0, plan.indexOf("\\n## ", 3)).split("\\n").filter((l) => /^\\d+\\. /.test(l)).length;
    const parts = Array.from({ length: n }, (_, i) => ({ part: i + 1, readback: "Do part " + (i + 1) + ".", sample: "Sample " + (i + 1) + "." }));
    process.stdout.write(JSON.stringify({ parts }));
    return;
  }
  const claims = packet.slice(packet.indexOf("## The claims this Leg asserts"));
  const first = (claims.split("\\n").find((l) => l.startsWith("- ")) || "- none").slice(2);
  process.stdout.write("A paragraph written for the claim that " + first.toLowerCase() + "\\n");
});
`,
);
chmodSync(writer, 0o755);
const wsRoot = join(root, "ws");
const ws = join(wsRoot, "plan-001-1");
const draft = (...a) =>
  spawnSync(process.execPath, [join(repo, "src", "draft.mjs"), ...a, "--workspace", wsRoot], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, KOGAKI_JUDGE_CLI: writer, KOGAKI_PLANS_DIR: join(root, "plans") },
    timeout: 120000,
  });
const onPlan = (...a) => draft(...a, "--document-plan", plan);
const said = (r) => `${r.stdout || ""}${r.stderr || ""}`.slice(0, 700);
const callsMade = () =>
  existsSync(callsFile)
    ? readFileSync(callsFile, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l).input)
        .filter((input) => input !== "")
    : [];
const isReadback = (input) => input.startsWith(READBACK_OPENS);
const debugOf = (space, id) => {
  const f = join(space, "packets", `${id}.debug.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
};
const debugPageOf = (space, id) => {
  const f = join(space, "packets", `${id}.debug.md`);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};
// The lines of a Packet's plan that open with a part's number, in order.
const partLinesOf = (text) => {
  const from = text.slice(text.indexOf("## The plan of this paragraph"));
  return from
    .slice(0, from.indexOf("\n## ", 3))
    .split("\n")
    .filter((l) => /^\d+\. /.test(l));
};
// What a call's input holds between its first line and its closing section.
const passageOf = (input, closing) => input.slice(input.indexOf("\n"), input.lastIndexOf(`\n## ${closing}\n`));
const packet = (id) => readFileSync(join(ws, "packets", `${id}.md`), "utf8");
const claimsOf = (text) => {
  const from = text.slice(text.indexOf("## The claims this Leg asserts"));
  return from
    .slice(0, from.indexOf("\n## ", 3))
    .split("\n")
    .filter((l) => l.startsWith("- "));
};

// (a) NO PARAGRAPHPLAN: `resolve` is refused naming the file and the command that makes it, and no workspace is made.
const none = onPlan("resolve");
ok(
  none.status === 1 &&
    none.stderr.includes("plans/001_p/paragraph-plan-<n>.yaml") &&
    none.stderr.includes("/paragraph-plan") &&
    !existsSync(ws),
  `(a) resolve with no ParagraphPlan file was not refused naming the file and /paragraph-plan: ${none.status} ${said(none)}`,
);

// (b) RESOLVE: the Legs are the RS files in the plan's order, and the first Leg's Packet is rendered.
writePlanFile();
const resolved = onPlan("resolve");
ok(
  resolved.status === 0 &&
    resolved.stdout.includes(`document plan: ${plan}\n`) &&
    resolved.stdout.includes("reader path: b → a ") &&
    existsSync(join(ws, "packets", "b.md")) &&
    !existsSync(join(ws, "packets", "a.md")),
  `(b) resolve did not name the plan, the path b → a and render b's Packet alone: ${resolved.status} ${said(resolved)}`,
);
const pb = existsSync(join(ws, "packets", "b.md")) ? packet("b") : "";
ok(
  pb.includes("| {r_1} | inspector | Role |  | A check: A kind of inspector. |") &&
    pb.includes("| {c_1} | looks | Relation | {r_1}, {r_2} | The {r_1} looks only at a {r_2}. |") &&
    pb.includes("The CentralClaim of this paragraph is {c_3}."),
  `(b) b's Packet does not hold its RS's Roles, each sentence opening with the statement's words, and its Relations by name: ${pb.slice(0, 900)}`,
);
ok(
  pb.includes("| {c_3} | so | Relation | {c_1}, {c_2} | The {c_1} is why the {c_2}. |") &&
    pb.includes("Its Arguments are {c_1}, {c_2}."),
  `(b) the row of b's top Relation does not carry its one sentence over its two Arguments and no Role: ${pb.slice(0, 900)}`,
);
ok(
  JSON.stringify(claimsOf(pb)) === JSON.stringify([`- ${STATEMENT}`]),
  `(b) the claims of b's Packet are not its statement alone: ${JSON.stringify(claimsOf(pb))}`,
);
// THE TABLE A READING OF THE LEG'S SENSES IS HANDED IS THE PACKET'S: every row /paragraph-plan hands a reading of b is a
// line of b's Packet, and the Packet's table holds no other row.
{
  const handed = read.error ? [] : read.readings[read.legs.findIndex((l) => l.leg_id === "b")].table;
  const lines = handed.map((r) => `| ${r.symbol} | ${r.name} | ${r.kind} | ${r.arguments} | ${r.sentence} |`);
  const packetRows = pb.split("\n").filter((l) => /^\| \{[rc]_\d+\} \|/.test(l));
  ok(
    handed.length === 6 && JSON.stringify(lines) === JSON.stringify(packetRows),
    `(b) the table a reading of b is handed is not the table of b's Packet, row for row: ${JSON.stringify(lines)} against ${JSON.stringify(packetRows)}`,
  );
}
// NO PACKET IS RENDERED FROM THE MOVE FILE: with paragraph-plan-1.moves.yaml in the folder, holding text that is no
// record, `resolve` renders b's Packet byte for byte as it did with none.
writeFileSync(join(folder, "paragraph-plan-1.moves.yaml"), "legs: [not a record\n");
const withMoves = onPlan("resolve");
ok(
  withMoves.status === 0 && existsSync(join(ws, "packets", "b.md")) && packet("b") === pb,
  `(b) with a Move file in the plan's folder resolve did not render b's Packet as it did with none: ${withMoves.status} ${said(withMoves)}`,
);
// (c) NO BASE IS READ: the Segment of domain `apart` is a part like any other, and the Packet holds no situation.
ok(
  pb.includes("\n1. {c_1}. Pointed to by part 2.\n") &&
    !pb.includes("in the situation") &&
    !pb.includes("a situation the reader knows"),
  `(c) b's Packet marks a part for a Base or holds a situation: ${pb.slice(pb.indexOf("\n1. "), pb.indexOf("\n1. ") + 300)}`,
);

// (d) SECTION: the Writer's paragraph is recorded and the next Leg's Packet is rendered, holding the article so far
// and one claim for each source of an RS read from Lessons.
const beforeB = callsMade().length;
const sb = onPlan("section", "--leg", "b");
ok(
  sb.status === 0 && sb.stdout.includes("section b recorded (1 of 2 legs)") && existsSync(join(ws, "packets", "a.md")),
  `(d) section --leg b did not record the Leg and render a's Packet: ${sb.status} ${said(sb)}`,
);
const pa = existsSync(join(ws, "packets", "a.md")) ? packet("a") : "";
ok(
  JSON.stringify(claimsOf(pa)) === JSON.stringify(["- A walker skips a file.", "- A team reads green as whole."]) &&
    pa.includes("## The article so far, up to this Leg:") &&
    pa.includes(`A paragraph written for the claim that ${STATEMENT.toLowerCase()}`),
  `(d) a's Packet does not hold one claim for each of its sources and b's paragraph as the article so far: ${JSON.stringify(claimsOf(pa))}`,
);

// (j) THE READBACK AND THE SAMPLE OF A LEG'S PACKET: `section` makes one call more, handed the Packet's passage under
// another closing section, and writes what it answers beside the Packet with each part's line and Edges. The Move file
// in the folder holds no record, so the file names no Move and says why.
const bCalls = callsMade().slice(beforeB);
ok(
  bCalls.length === 2 &&
    isReadback(bCalls[0]) &&
    bCalls[1] === pb &&
    passageOf(bCalls[0], "Read back") === passageOf(pb, "Write") &&
    passageOf(pb, "Write").includes("### The parts of the paragraph, in order"),
  `(j) section --leg b did not make two calls, the Readback's and then the Writer's, the Writer handed the Packet and the Readback its passage: ${bCalls.length} call(s), ${bCalls.map((x) => x.slice(0, 40))}`,
);
const dB = debugOf(ws, "b");
ok(
  dB !== null &&
    Object.keys(dB).join() === "leg,packet,move,parts,move_note,readback" &&
    dB.leg === "b" &&
    isDeepStrictEqual(dB.packet, { file: "b.md", sha256: sha256(pb) }) &&
    isDeepStrictEqual(dB.parts, [
      { part: 1, line: partLinesOf(pb)[0], bind: 1, edges: [], readback: "Do part 1.", sample: "Sample 1." },
      {
        part: 2,
        line: partLinesOf(pb)[1],
        bind: 3,
        edges: [{ sense: "Conjunction", to: [1] }],
        readback: "Do part 2.",
        sample: "Sample 2.",
      },
    ]) &&
    partLinesOf(pb).length === 2 &&
    isDeepStrictEqual(dB.readback, { state: "answered" }),
  `(j) b.debug.json does not hold the Packet's hash and, for each part, its line of the Packet, its Edges, its Readback and its Sample: ${JSON.stringify(dB)}`,
);
ok(
  dB !== null && dB.move === null && /paragraph-plan-1\.moves\.yaml is not a YAML record/.test(dB.move_note),
  `(j) with a Move file that holds no record b.debug.json does not carry no Move and say why: ${JSON.stringify(dB && [dB.move, dB.move_note])}`,
);
const mdB = debugPageOf(ws, "b");
ok(
  mdB.startsWith("# Packet debug: Leg b\n") &&
    mdB.includes(`- Packet: \`b.md\` (sha256 \`${sha256(pb)}\`)`) &&
    mdB.includes("- Move: none recorded — ") &&
    mdB.includes("- Readback: answered\n") &&
    mdB.includes(`| 2 | ${partLinesOf(pb)[1]} | 3 | Conjunction to 1 | Do part 2. | Sample 2. |`),
  `(j) b.debug.md does not show the Packet, the Move, and a row for each part with its line, Edges, Readback and Sample: ${mdB}`,
);
ok(
  readFileSync(join(ws, "sections", "b.md"), "utf8") ===
    `A paragraph written for the claim that ${STATEMENT.toLowerCase()}\n` && packet("b") === pb,
  `(j) the paragraph recorded for b is not the Writer's answer alone, or b's Packet changed: ${readFileSync(join(ws, "sections", "b.md"), "utf8")}`,
);

// (e) EMIT: one article in the plan's folder, numbered as its ParagraphPlan, titled by what the top Nucleus was read
// from, both paragraphs in the plan's order, its head naming the DocumentPlan, the ParagraphPlan and the two hashes,
// and nothing written under theses/.
const early = onPlan("emit");
ok(
  early.status === 1 && early.stderr.includes("leg(s) a") && !existsSync(join(folder, "draft-1.md")),
  `(e) emit before a's section was not refused naming a: ${early.status} ${said(early)}`,
);
// The Move file now names the Move of `a` and none for `b`: a's debugging file carries the Move's id.
writeFileSync(
  join(folder, "paragraph-plan-1.moves.yaml"),
  planMovesText(
    planMovesRecord({
      paragraphPlanText: readFileSync(planFile, "utf8"),
      legs: [{ leg_id: "b" }, { leg_id: "a", move: "z_fits", met: 1, compared: 2 }],
    }),
  ),
);
const sa = onPlan("section", "--leg", "a");
const dA = debugOf(ws, "a");
ok(
  sa.status === 0 &&
    dA !== null &&
    dA.move === "z_fits" &&
    !Object.hasOwn(dA, "move_note") &&
    dA.parts.length === 1 &&
    debugPageOf(ws, "a").includes("- Move: `z_fits`\n"),
  `(j) a.debug.json does not carry the Move the Move file names for a: ${said(sa)} ${JSON.stringify(dA)}`,
);
const emitted = onPlan("emit");
const out = join(folder, "draft-1.md");
const article = existsSync(out) ? readFileSync(out, "utf8") : "";
const body = article.slice(article.indexOf("\n---\n", 4) + 5);
ok(
  sa.status === 0 &&
    emitted.status === 0 &&
    emitted.stdout.includes(`CanonicalDraft: ${out} (one per ParagraphPlan of the DocumentPlan,`),
  `(e) section --leg a or emit did not exit 0 naming draft-1.md in the plan's folder: ${said(sa)} ${said(emitted)}`,
);
ok(
  body.trim().split(/\n\n+/).length === 3 &&
    body.trim().startsWith("# A walker skips a file. A team reads green as whole.\n") &&
    body.indexOf(STATEMENT.toLowerCase()) > 0 &&
    body.indexOf(STATEMENT.toLowerCase()) < body.indexOf("a walker skips a file."),
  `(e) the article is not the title and the two paragraphs, b's before a's: ${body}`,
);
ok(
  article.includes("\ndocument_plan: document-plan.yaml\n") &&
    article.includes("\nparagraph_plan: paragraph-plan-1.yaml\n") &&
    article.includes(`\ndocument_plan_pin: sha256:${sha256(read.text)}\n`) &&
    article.includes(`\nplan_pin: sha256:${sha256(readFileSync(planFile, "utf8"))}\n`) &&
    !/^brief(_pin)?:/m.test(article) &&
    !existsSync(join(root, "theses")) &&
    !existsSync(join(root, "drafts")),
  `(e) the article's head does not name the DocumentPlan, the ParagraphPlan and the two hashes, or names a Brief: ${article.slice(0, 500)}`,
);

// (f) A CHANGED RS FILE: the ParagraphPlan was made from another state, and `resolve` says so.
const aText = readFileSync(rsFile("a"), "utf8");
writeFileSync(rsFile("a"), `${aText}# a later note\n`);
const stale = onPlan("resolve");
ok(
  stale.status === 1 && stale.stderr.includes("plans/001_p/paragraph-plan-1.yaml was made from another state"),
  `(f) resolve after an RS file changed was not refused naming the ParagraphPlan file: ${stale.status} ${said(stale)}`,
);
writeFileSync(rsFile("a"), aText);

// (g) A BRIEF AND A DOCUMENTPLAN TOGETHER are refused.
const both = draft("resolve", "--brief", join(root, "theses", "x", "brief.yaml"), "--document-plan", plan);
ok(
  both.status === 1 && both.stderr.includes("--brief or --document-plan, not both"),
  `(g) resolve with both a Brief and a DocumentPlan was not refused: ${both.status} ${said(both)}`,
);

// (h) A SECOND PARAGRAPHPLAN: with no number given the highest is read, into a workspace and an article of its own, and
// the article written from the first stands as it was; a number names the earlier one, and one no file carries is
// refused.
writePlanFile(2);
const ws2 = join(wsRoot, "plan-001-2");
const second = onPlan("resolve");
ok(
  second.status === 0 && existsSync(join(ws2, "packets", "b.md")) && second.stdout.includes(`workspace: ${ws2} `),
  `(h) resolve with two ParagraphPlans did not read the second into its own workspace: ${second.status} ${said(second)}`,
);
// (j) A READBACK THAT IS NO RECORD, AND A READBACK CALL THAT FAILS, STOP NOTHING: each Leg is written and recorded, the
// file says what was refused, and no part carries a Readback.
writeFileSync(modeFile, "prose");
const sb2 = onPlan("section", "--leg", "b");
const dB2 = debugOf(ws2, "b");
ok(
  sb2.status === 0 &&
    sb2.stdout.includes("section b recorded (1 of 2 legs)") &&
    dB2 !== null &&
    dB2.readback.state === "refused" &&
    /not one JSON record/.test(dB2.readback.refusal) &&
    dB2.readback.answer === "I would rather not.\n" &&
    dB2.parts.length === 2 &&
    dB2.parts.every((x) => !Object.hasOwn(x, "readback") && !Object.hasOwn(x, "sample")) &&
    /paragraph-plan-2\.moves\.yaml does not exist/.test(dB2.move_note) &&
    debugPageOf(ws2, "b").includes("- Readback: refused — the answer is not one JSON record") &&
    debugPageOf(ws2, "b").includes("I would rather not."),
  `(j) a Readback that is no record stopped section, or the file does not say it was refused and keep the answer: ${sb2.status} ${said(sb2)} ${JSON.stringify(dB2)}`,
);
writeFileSync(modeFile, "exit");
const sa2 = onPlan("section", "--leg", "a");
const dA2 = debugOf(ws2, "a");
ok(
  sa2.status === 0 &&
    sa2.stdout.includes("section a recorded (2 of 2 legs)") &&
    dA2 !== null &&
    dA2.readback.state === "refused" &&
    /the call exited 3 — the stand-in was told to fail/.test(dA2.readback.refusal) &&
    dA2.readback.answer === null,
  `(j) a Readback call that failed stopped section, or the file does not say how the call ended: ${sa2.status} ${said(sa2)} ${JSON.stringify(dA2)}`,
);
// A Packet whose Readback was refused is asked again by the next `section` over it; one answered is kept, with no call.
writeFileSync(modeFile, "ok");
const beforeAgain = callsMade().length;
const again = onPlan("section", "--leg", "a");
const askedAgain = callsMade().slice(beforeAgain).filter(isReadback).length;
const beforeKept = callsMade().length;
const kept = onPlan("section", "--leg", "a");
const keptCalls = callsMade().slice(beforeKept);
ok(
  again.status === 0 &&
    askedAgain === 1 &&
    kept.status === 0 &&
    keptCalls.length === 1 &&
    !isReadback(keptCalls[0]) &&
    kept.stderr.includes("(Readback answered before, kept)") &&
    debugOf(ws2, "a").readback.state === "answered" &&
    debugOf(ws2, "a").parts.length === 2,
  `(j) a refused Readback was not asked again by the next section, or an answered one was asked again: ${askedAgain} then ${keptCalls.filter(isReadback).length} Readback call(s), ${said(kept)}`,
);
const emitted2 = onPlan("emit");
const out2 = join(folder, "draft-2.md");
ok(
  emitted2.status === 0 &&
    existsSync(out2) &&
    readFileSync(out2, "utf8").includes("\nparagraph_plan: paragraph-plan-2.yaml\n") &&
    readFileSync(out, "utf8") === article,
  `(h) emit did not write draft-2.md from the second ParagraphPlan and leave draft-1.md as it was: ${said(emitted2)}`,
);
const first = onPlan("resolve", "--paragraph-plan", "1");
ok(
  first.status === 0 && first.stdout.includes(`workspace: ${ws} `),
  `(h) resolve --paragraph-plan 1 did not read the first ParagraphPlan in its own workspace: ${first.status} ${said(first)}`,
);
const fifth = onPlan("resolve", "--paragraph-plan", "5");
ok(
  fifth.status === 1 && fifth.stderr.includes("plans/001_p/paragraph-plan-5.yaml"),
  `(h) resolve --paragraph-plan 5 was not refused naming the file: ${fifth.status} ${said(fifth)}`,
);
const withBrief = draft("resolve", "--brief", join(root, "theses", "x", "brief.yaml"), "--paragraph-plan", "1");
ok(
  withBrief.status === 1 && withBrief.stderr.includes("--paragraph-plan is taken with --document-plan alone"),
  `(h) --paragraph-plan beside --brief was not refused: ${withBrief.status} ${said(withBrief)}`,
);

// (i) THE NUMBER NAMES THE PLAN, AND ITS LABEL IS READ BY NO COMMAND: `--document-plan 1` reads the plan, and after the
// folder's label is changed it reads the same ParagraphPlans, made from the same state.
const byNumber = draft("resolve", "--document-plan", "1");
ok(
  byNumber.status === 0 && byNumber.stdout.includes(`document plan: ${plan}\n`),
  `(i) resolve --document-plan 1 did not read the plan: ${byNumber.status} ${said(byNumber)}`,
);
const moved = join(root, "plans", "001_another_label");
renameSync(folder, moved);
const renamed = draft("resolve", "--document-plan", "1");
ok(
  renamed.status === 0 &&
    renamed.stdout.includes(`document plan: ${join(moved, "document-plan.yaml")}\n`) &&
    renamed.stdout.includes(`workspace: ${ws2} `),
  `(i) resolve --document-plan 1 after the label changed did not read the plan and its second ParagraphPlan: ${renamed.status} ${said(renamed)}`,
);
// A file of the form the command wrote before, naming the plan's path: refused naming its version.
writeFileSync(
  join(moved, "paragraph-plan-3.yaml"),
  stringifyYaml({
    version: "2",
    document_plan: { path: "document-plans/p.yaml", sha256: sha256(read.text) },
    legs: [],
  }),
);
const older = draft("resolve", "--document-plan", "1");
ok(
  older.status === 1 && older.stderr.includes('paragraph-plan-3.yaml: `version` is "2", not "3" or 3'),
  `(i) a ParagraphPlan file naming its plan's path was not refused by its version: ${older.status} ${said(older)}`,
);
rmSync(join(moved, "paragraph-plan-3.yaml"));

// (j) A LEG GIVEN NO SEGMENTS: its Packet's plan holds no part, so no Readback is asked and the file says so. A second
// plan over the same RS files, whose ParagraphPlan gives `a` no Segments.
{
  const folder2 = join(root, "plans", "002_q");
  cpSync(join(moved, "rs"), join(folder2, "rs"), { recursive: true });
  const plan2 = join(folder2, "document-plan.yaml");
  writeFileSync(plan2, readFileSync(join(moved, "document-plan.yaml"), "utf8"));
  const read2 = readPlanLegs(plan2);
  writeFileSync(
    paragraphPlanPathOfPlan(read2, 1),
    planParagraphPlanText(
      planParagraphPlanRecord({
        text: read2.text,
        legs: [{ leg_id: "b", segments: [{ bind: 3, domain: "own", edges: [] }] }, { leg_id: "a" }],
      }),
    ),
  );
  const ws3 = join(wsRoot, "plan-002-1");
  const on2 = (...a) => draft(...a, "--document-plan", "2");
  const r3 = on2("resolve");
  const b3 = on2("section", "--leg", "b");
  const before3 = callsMade().length;
  const a3 = on2("section", "--leg", "a");
  const calls3 = callsMade().slice(before3);
  const d3 = debugOf(ws3, "a");
  ok(
    r3.status === 0 &&
      b3.status === 0 &&
      a3.status === 0 &&
      calls3.length === 1 &&
      !isReadback(calls3[0]) &&
      d3 !== null &&
      isDeepStrictEqual(d3.parts, []) &&
      d3.readback.state === "not asked" &&
      /carries no Segments/.test(d3.readback.why) &&
      debugPageOf(ws3, "a").includes("- Readback: not asked — "),
    `(j) for a Leg given no Segments a Readback was asked, or the file does not say none was: ${said(r3)} ${said(b3)} ${said(a3)} ${calls3.length} call(s) ${JSON.stringify(d3)}`,
  );
}

// (k) WITH NO --workspace THE WORKSPACE STANDS IN THE PLAN'S OWN FOLDER UNDER runs/, `draft-<n>/` for the ParagraphPlan
// numbered `n`: the folder under runs/ is named as the plan's folder is when it is first made, it is found by the
// plan's number after either label is changed, a number two folders carry is refused, and the plan's workspaces
// beyond the bound are removed, oldest first, with no other folder of the plan touched.
const here = (...a) =>
  spawnSync(process.execPath, [join(repo, "src", "draft.mjs"), ...a, "--document-plan", "1"], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, KOGAKI_JUDGE_CLI: writer, KOGAKI_PLANS_DIR: join(root, "plans") },
    timeout: 120000,
  });
const runsOfPlan = join(root, "runs", "001_another_label");
const own1 = here("resolve", "--paragraph-plan", "1");
ok(
  own1.status === 0 &&
    own1.stdout.includes(`workspace: ${join(runsOfPlan, "draft-1")} `) &&
    existsSync(join(runsOfPlan, "draft-1", "packets", "b.md")) &&
    existsSync(join(runsOfPlan, "draft-1", "run.json")) &&
    !existsSync(join(root, "runs", "draft")),
  `(k) resolve with no --workspace did not make draft-1 in the plan's folder under runs/: ${own1.status} ${said(own1)}`,
);
const ownSection = here("section", "--leg", "b", "--paragraph-plan", "1");
ok(
  ownSection.status === 0 &&
    existsSync(join(runsOfPlan, "draft-1", "sections", "b.md")) &&
    existsSync(join(runsOfPlan, "draft-1", "packets", "a.md")),
  `(k) section with no --workspace did not record b's paragraph and render a's Packet in draft-1: ${ownSection.status} ${said(ownSection)}`,
);
const own2 = here("resolve");
ok(
  own2.status === 0 &&
    own2.stdout.includes(`workspace: ${join(runsOfPlan, "draft-2")} `) &&
    existsSync(join(runsOfPlan, "draft-2", "packets", "b.md")) &&
    existsSync(join(runsOfPlan, "draft-1", "sections", "b.md")),
  `(k) resolve of the second ParagraphPlan did not make draft-2 beside draft-1 and leave draft-1 as it was: ${own2.status} ${said(own2)}`,
);
// The plan's label changed back by hand: the folder under runs/ keeps its name and is found by the number.
renameSync(moved, folder);
const ownRenamed = here("resolve", "--paragraph-plan", "1");
ok(
  ownRenamed.status === 0 &&
    ownRenamed.stdout.includes(`workspace: ${join(runsOfPlan, "draft-1")} `) &&
    !existsSync(join(root, "runs", "001_p")),
  `(k) after the plan's label changed, resolve did not find the plan's folder under runs/ by its number: ${ownRenamed.status} ${said(ownRenamed)}`,
);
// The folder under runs/ renamed by hand is found the same way.
const runsRenamed = join(root, "runs", "001_kept_by_hand");
renameSync(runsOfPlan, runsRenamed);
// Two folders under runs/ carry the number: refused naming both, and nothing is written.
mkdirSync(join(root, "runs", "001_twin"));
const ownTwin = here("resolve", "--paragraph-plan", "1");
ok(
  ownTwin.status === 1 &&
    ownTwin.stderr.includes("the number 001 names 2 folders under") &&
    ownTwin.stderr.includes("001_kept_by_hand, 001_twin") &&
    !existsSync(join(root, "runs", "001_twin", "draft-1")),
  `(k) a number two folders under runs/ carry was not refused naming both: ${ownTwin.status} ${said(ownTwin)}`,
);
rmSync(join(root, "runs", "001_twin"), { recursive: true });
ok(
  planRunsDir(join(folder, "document-plan.yaml")).dir === runsRenamed &&
    planRunsDir(join(root, "plans", "002_none_yet", "document-plan.yaml")).dir === join(root, "runs", "002_none_yet"),
  `(k) planRunsDir does not give the folder carrying the plan's number, or, for a plan with none, the plan folder's own name: ${JSON.stringify(planRunsDir(join(folder, "document-plan.yaml")))}`,
);
// THE BOUND: with two kept, entering draft-3 removes the older of draft-1 and draft-2 and leaves the plan's job
// folders and its page where they are.
for (const d of ["paragraph-plan", "page"]) mkdirSync(join(runsRenamed, d), { recursive: true });
utimesSync(join(runsRenamed, "draft-1"), new Date(1000), new Date(1000));
utimesSync(join(runsRenamed, "paragraph-plan"), new Date(500), new Date(500));
utimesSync(join(runsRenamed, "page"), new Date(500), new Date(500));
const entered = enterPlanDraft(runsRenamed, 3, { keep: 2 });
ok(
  entered === join(runsRenamed, "draft-3") &&
    existsSync(entered) &&
    !existsSync(join(runsRenamed, "draft-1")) &&
    existsSync(join(runsRenamed, "draft-2")) &&
    existsSync(join(runsRenamed, "paragraph-plan")) &&
    existsSync(join(runsRenamed, "page")),
  `(k) entering draft-3 with two kept did not remove draft-1 alone: ${existsSync(join(runsRenamed, "draft-1"))} ${existsSync(join(runsRenamed, "draft-2"))} ${existsSync(join(runsRenamed, "paragraph-plan"))} ${existsSync(join(runsRenamed, "page"))}`,
);

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`draft-document-plan: ${cases} case(s) pass`);
