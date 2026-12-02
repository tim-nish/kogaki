// The cases of check-draft-document-plan.sh: `node src/draft.mjs resolve|section|emit --document-plan` over a
// DocumentPlan of two RS files, the ParagraphPlans made from it and a stand-in Writer. No model call is made.
import {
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
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = (p) => import(pathToFileURL(join(repo, p)).href);
const { stringifyYaml } = await load("src/yaml.mjs");
const { readPlanLegs, planParagraphPlanRecord, planParagraphPlanText, paragraphPlanPathOfPlan } =
  await load("src/document-plan/legs.mjs");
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
for (const d of [join(root, "rs"), folder]) mkdirSync(d, { recursive: true });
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
      id: "h_1",
      relates: ["c_1", "c_2"],
      abstraction: {
        name: "misread",
        holds: "The {r_3} trusts a {r_2} no one read.",
        holds_over_relations: "The {c_2} trusts what the {c_1} left unread.",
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
      id: "h_1",
      relates: ["c_1", "c_2"],
      abstraction: {
        name: "so",
        holds: "The {r_1} looking only at a {r_2} is why it misses the {r_3}.",
        holds_over_relations: "The {c_1} is why the {c_2}.",
      },
      target: [{ text: "S1", words: ["so"] }],
    },
  ],
  considered: joined("The statement joins the two by so."),
  rests_on: [cite("scope_lesson")],
};
const rsFile = (n) => join(root, "rs", `${n}.yaml`);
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

// THE STAND-IN WRITER answers with one paragraph naming the first claim of the Packet it was handed.
const writer = join(root, "writer.mjs");
writeFileSync(
  writer,
  `#!/usr/bin/env node
const c = []; process.stdin.on("data", (d) => c.push(d)); process.stdin.on("end", () => {
  const packet = Buffer.concat(c).toString("utf8");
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
    pb.includes("The CentralClaim of this paragraph is {h_1}."),
  `(b) b's Packet does not hold its RS's Roles, each sentence opening with the statement's words, and its Relations by name: ${pb.slice(0, 900)}`,
);
ok(
  JSON.stringify(claimsOf(pb)) === JSON.stringify([`- ${STATEMENT}`]),
  `(b) the claims of b's Packet are not its statement alone: ${JSON.stringify(claimsOf(pb))}`,
);
// THE MOVE FILE IS READ BY NO DRAFT VERB: with paragraph-plan-1.moves.yaml in the folder, holding text that is no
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

// (e) EMIT: one article in the plan's folder, numbered as its ParagraphPlan, titled by what the top Nucleus was read
// from, both paragraphs in the plan's order, its head naming the DocumentPlan, the ParagraphPlan and the two hashes,
// and nothing written under theses/.
const early = onPlan("emit");
ok(
  early.status === 1 && early.stderr.includes("leg(s) a") && !existsSync(join(folder, "draft-1.md")),
  `(e) emit before a's section was not refused naming a: ${early.status} ${said(early)}`,
);
const sa = onPlan("section", "--leg", "a");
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
onPlan("section", "--leg", "b");
onPlan("section", "--leg", "a");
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
  older.status === 1 && older.stderr.includes('paragraph-plan-3.yaml carries version "2", not "3"'),
  `(i) a ParagraphPlan file naming its plan's path was not refused by its version: ${older.status} ${said(older)}`,
);
rmSync(join(moved, "paragraph-plan-3.yaml"));

// (j) WITH NO --workspace THE WORKSPACE STANDS IN THE PLAN'S OWN FOLDER UNDER runs/, `draft-<n>/` for the ParagraphPlan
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
  `(j) resolve with no --workspace did not make draft-1 in the plan's folder under runs/: ${own1.status} ${said(own1)}`,
);
const ownSection = here("section", "--leg", "b", "--paragraph-plan", "1");
ok(
  ownSection.status === 0 &&
    existsSync(join(runsOfPlan, "draft-1", "sections", "b.md")) &&
    existsSync(join(runsOfPlan, "draft-1", "packets", "a.md")),
  `(j) section with no --workspace did not record b's paragraph and render a's Packet in draft-1: ${ownSection.status} ${said(ownSection)}`,
);
const own2 = here("resolve");
ok(
  own2.status === 0 &&
    own2.stdout.includes(`workspace: ${join(runsOfPlan, "draft-2")} `) &&
    existsSync(join(runsOfPlan, "draft-2", "packets", "b.md")) &&
    existsSync(join(runsOfPlan, "draft-1", "sections", "b.md")),
  `(j) resolve of the second ParagraphPlan did not make draft-2 beside draft-1 and leave draft-1 as it was: ${own2.status} ${said(own2)}`,
);
// The plan's label changed back by hand: the folder under runs/ keeps its name and is found by the number.
renameSync(moved, folder);
const ownRenamed = here("resolve", "--paragraph-plan", "1");
ok(
  ownRenamed.status === 0 &&
    ownRenamed.stdout.includes(`workspace: ${join(runsOfPlan, "draft-1")} `) &&
    !existsSync(join(root, "runs", "001_p")),
  `(j) after the plan's label changed, resolve did not find the plan's folder under runs/ by its number: ${ownRenamed.status} ${said(ownRenamed)}`,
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
  `(j) a number two folders under runs/ carry was not refused naming both: ${ownTwin.status} ${said(ownTwin)}`,
);
rmSync(join(root, "runs", "001_twin"), { recursive: true });
ok(
  planRunsDir(join(folder, "document-plan.yaml")).dir === runsRenamed &&
    planRunsDir(join(root, "plans", "002_none_yet", "document-plan.yaml")).dir === join(root, "runs", "002_none_yet"),
  `(j) planRunsDir does not give the folder carrying the plan's number, or, for a plan with none, the plan folder's own name: ${JSON.stringify(planRunsDir(join(folder, "document-plan.yaml")))}`,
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
  `(j) entering draft-3 with two kept did not remove draft-1 alone: ${existsSync(join(runsRenamed, "draft-1"))} ${existsSync(join(runsRenamed, "draft-2"))} ${existsSync(join(runsRenamed, "paragraph-plan"))} ${existsSync(join(runsRenamed, "page"))}`,
);

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`draft-document-plan: ${cases} case(s) pass`);
