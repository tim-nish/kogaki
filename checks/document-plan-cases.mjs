// The cases of checks/check-document-plan.sh (kogaki#1976), each stated in that member's `contract` in
// checks/registry.json: (a) `create` over three RS files writes one DocumentPlan; (b) the file holds two keys alone;
// (c) no model is called; (d) each refusal writes nothing; (e) `readDocumentPlan`; (f) the `check` verb; (g) the
// relation list; (h) to (l) the shared Roles (kogaki#1981); (m) the plan's number and its label; (n) the RoleTree;
// (o) `open` and (p) the page drawn again (kogaki#2069), only once the plan's initial state is whole (kogaki#2103);
// (q) the connections confined to one Stretch of the plan's ReaderPath (kogaki#2104); (v) the plans of a series
// (kogaki#2131). The RS files are written into
// each plan's rs/, and its ReaderPath beside them, under a root of the cases' own.
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  renameSync,
  rmSync,
  chmodSync,
  statSync,
  utimesSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL, fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const repo = resolve(".");
const fails = [];
// Each assertion is one case; the member compares the count with its `case_floor` (kogaki#661).
let cases = 0;
const ok = (cond, msg) => {
  cases++;
  if (!cond) fails.push(msg);
};
const { parseYaml, stringifyYaml } = await import(pathToFileURL(join(repo, "src/yaml.mjs")).href);
const { planInFileOrder, readDocumentPlan } = await import(
  pathToFileURL(join(repo, "src/document-plan/file.mjs")).href
);
const root = mkdtempSync(join(tmpdir(), "document-plan-"));
const plansDir = join(root, "plans");
const pFile = join(plansDir, "001_p", "document-plan.yaml");
// The RS files of the plan whose folder is `folder`, in its rs/ (kogaki#2069).
const rsOf = (folder) => join(plansDir, folder, "rs");

// THE RS FILES, in the engine's form (kogaki#1991): one Relation between two Roles each; `broken` holds no Relation,
// which readRs refuses.
const roleOf = (id, name) => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text: "S1", words: [`${name} item`], attributes: [] }],
});
const rsFile = (name, x, y) => ({
  sources: [{ id: "S1", cite: `coding::lesson/${name}@${"a".repeat(64)}`, text: `The ${x} item meets the ${y} item.` }],
  roles: [roleOf("r_1", x), roleOf("r_2", y)],
  relations: [
    {
      id: "c_1",
      between: ["r_1", "r_2"],
      abstraction: { name: "meets", holds: "The {r_1} meets the {r_2}." },
      target: [{ text: "S1", words: ["meets"] }],
    },
  ],
  considered: [],
});
// THE READERPATH OF A FOLDER (kogaki#2104): its Stretches, by default one holding a Leg for each of `ids`.
const legOf = (id) => ({ id, statement: `The ${id} holds.` });
// The MoveSource every fixture ReaderPath names (kogaki#2126), a folder no Leg names a Passage of.
const SOURCE = "fixture_source";
mkdirSync(join(root, "move-sources", SOURCE), { recursive: true });
const writeReaderPath = (dir, ids = ["a", "b", "c"], stretches = [{ id: "s", title: "S", holds: ids.map(legOf) }]) =>
  writeFileSync(join(dir, "reader-path.yaml"), stringifyYaml({ move_source: SOURCE, stretches }));
const writeRs = (folder) => {
  writeReaderPath(join(plansDir, folder));
  writeFileSync(join(rsOf(folder), "a.yaml"), stringifyYaml(rsFile("a", "check", "runner")));
  writeFileSync(join(rsOf(folder), "b.yaml"), stringifyYaml(rsFile("b", "suite", "team")));
  writeFileSync(join(rsOf(folder), "c.yaml"), stringifyYaml(rsFile("c", "budget", "hour")));
  writeFileSync(join(rsOf(folder), "broken.yaml"), stringifyYaml({ ...rsFile("broken", "x", "y"), relations: [] }));
};

// A model binary that fails: any call to it would stop the command.
const failing = join(root, "failing.sh");
writeFileSync(failing, "#!/bin/sh\necho called >&2\nexit 3\n");
chmodSync(failing, 0o755);

// An act's output: `out` its lines before the last, which names the page drawn or says why none was, or before the
// page program's lines naming each part the plan lacks (kogaki#2103), `page`.
const PAGE_LINE =
  /(^|\n)((page: not drawn[^\n]*)|([^\n]*dossier\.html)|((?:dossier: not drawn:[^\n]*\n)*dossier: not drawn:[^\n]*))\n$/;
const run = (args, at = plansDir) => {
  const r = spawnSync(process.execPath, ["src/document-plan.mjs", ...args], {
    encoding: "utf8",
    timeout: 60000,
    env: {
      ...process.env,
      KOGAKI_PLANS_DIR: at,
      KOGAKI_JUDGE_CLI: failing,
      KOGAKI_RS_UNITS: join(root, "no-units.json"),
    },
  });
  const m = r.status === 0 ? PAGE_LINE.exec(r.stdout) : null;
  const out = m ? r.stdout.slice(0, m.index + m[1].length) : r.stdout;
  return { status: r.status, out, page: m ? m[2] : null, err: r.stderr };
};
const plans = () => (existsSync(plansDir) ? readdirSync(plansDir).sort() : []);
const pageOf = (folder) => join(plansDir, folder, "dossier.html");

// (o) OPEN MAKES A PLAN'S FOLDER BEFORE ITS FIRST RS FILE (kogaki#2069): the folder 001_p holding an empty rs/ and no
// plan file, its number printed, no page drawn and the act saying so; a label a folder holds, and a label that is not
// one snake_case word, are refused.
const o = run(["open", "--label", "p"]);
ok(
  o.status === 0 &&
    o.out.split("\n")[1] === "plan: 001" &&
    isDeepStrictEqual(plans(), ["001_p"]) &&
    isDeepStrictEqual(readdirSync(join(plansDir, "001_p")), ["rs"]) &&
    readdirSync(rsOf("001_p")).length === 0,
  `(o) open --label p did not make 001_p holding an empty rs/ alone and print its number: ${o.status} ${o.out}${o.err} ${plans()}`,
);
ok(
  o.page?.startsWith("page: not drawn") && o.page.includes("document-plan.yaml") && !existsSync(pageOf("001_p")),
  `(o) open drew a page, or did not say why none was drawn: ${o.page}`,
);
for (const [label, given, found] of [
  ["a label a folder holds", "p", "the label p is held"],
  ["a label that is not one snake_case word", "Bad-P", "Bad-P"],
]) {
  const r = run(["open", "--label", given]);
  ok(
    r.status === 1 && r.out.startsWith("refused: ") && r.out.includes(found) && isDeepStrictEqual(plans(), ["001_p"]),
    `(o) open over ${label} did not exit 1 naming ${JSON.stringify(found)} with nothing made: ${r.status} ${r.out}`,
  );
}
writeRs("001_p");

// (a) THREE RS FILES, TWO CONNECTIONS: one file in the folder 001_p, `a` the top Nucleus, and no page beside it, as the
// plan has no shared Role: the line naming it is the last printed (kogaki#2103).
const a = run([
  "create",
  "--plan",
  "1",
  "--order",
  "a,b,c",
  "--connect",
  "b:evidence:a",
  "--connect",
  "c:background:b",
]);
ok(a.status === 0, `(a) create exited ${a.status}: ${a.out}${a.err}`);
ok(
  isDeepStrictEqual(plans(), ["001_p"]) &&
    isDeepStrictEqual(readdirSync(join(plansDir, "001_p")).sort(), ["document-plan.yaml", "reader-path.yaml", "rs"]),
  `(a) plans/ does not hold the folder 001_p alone, holding document-plan.yaml, reader-path.yaml and rs: ${plans()}`,
);
ok(
  a.page?.split("\n").length === 1 && a.page.includes("shared Role") && !existsSync(pageOf("001_p")),
  `(a) create drew a page, or did not end with the line naming what the plan lacks: ${a.page}`,
);
const p = existsSync(pFile) ? parseYaml(readFileSync(pFile, "utf8"), "p") : {};
ok(isDeepStrictEqual(p.order, ["a", "b", "c"]), `(a) the order is not a, b, c: ${JSON.stringify(p.order)}`);
ok(
  isDeepStrictEqual(p.connections, [
    { satellite: "b", relation: "evidence", nucleus: "a" },
    { satellite: "c", relation: "background", nucleus: "b" },
  ]),
  `(a) the connections are not the two given in order: ${JSON.stringify(p.connections)}`,
);
const lines = a.out.trim().split("\n");
ok(
  lines[0]?.startsWith("written: ") && lines[0].endsWith("001_p/document-plan.yaml"),
  `(a) no written: line first: ${a.out}`,
);
ok(
  lines[1] === "top nucleus: a The check meets the runner.",
  `(a) the top nucleus line is not a with its sentence: ${a.out}`,
);
ok(
  lines[2] === "rs: 3" && lines[3] === "connections: 2" && lines.length === 4,
  `(a) the counts are not printed: ${a.out}`,
);

// (b) THE FILE HOLDS TWO KEYS ALONE.
ok(
  isDeepStrictEqual(Object.keys(p), ["order", "connections"]),
  `(b) the file does not hold order and connections alone: ${Object.keys(p)}`,
);

// (c) NO MODEL IS CALLED: the failing binary was never run.
ok(!a.err.includes("called"), `(c) create ran the model binary: ${a.err}`);

// (d) EACH REFUSAL EXITS 1, NAMES WHAT IT FOUND, AND WRITES NOTHING: over a second plan opened with the same RS
// files, and over the first, which holds its plan file.
run(["open", "--label", "q"]);
writeRs("002_q");
for (const [label, args, found] of [
  [
    "a plan that holds its plan file",
    ["--plan", "1", "--order", "a,b", "--connect", "b:evidence:a"],
    "001_p/document-plan.yaml exists",
  ],
  ["no --plan", ["--order", "a,b", "--connect", "b:evidence:a"], "no --plan is given"],
  ["a number no folder carries", ["--plan", "9", "--order", "a,b", "--connect", "b:evidence:a"], "the number 9"],
  ["an RS with no file", ["--plan", "2", "--order", "a,zed", "--connect", "zed:evidence:a"], "zed"],
  ["an RS file readRs refuses", ["--plan", "2", "--order", "a,broken", "--connect", "broken:evidence:a"], "broken"],
  [
    "an order naming one RS twice",
    ["--plan", "2", "--order", "a,b,a", "--connect", "b:evidence:a"],
    '`order` holds "a" twice',
  ],
  ["a relation that is not listed", ["--plan", "2", "--order", "a,b", "--connect", "b:contrast:a"], "contrast"],
  [
    "a connection naming no Leg and no Stretch",
    ["--plan", "2", "--order", "a,b", "--connect", "zz:evidence:a"],
    "zz is no Leg and no Stretch of the ReaderPath",
  ],
  [
    "a Satellite that is its own Nucleus",
    ["--plan", "2", "--order", "a,b", "--connect", "a:evidence:a"],
    "own Nucleus",
  ],
  [
    "c the Satellite of two connections",
    [
      "--plan",
      "2",
      "--order",
      "a,b,c",
      "--connect",
      "b:evidence:a",
      "--connect",
      "c:evidence:a",
      "--connect",
      "c:background:b",
    ],
    "c is the Satellite of two",
  ],
  ["a and c the Satellite of none", ["--plan", "2", "--order", "a,b,c", "--connect", "b:evidence:a"], "a, c"],
  [
    "a:evidence:b beside b:evidence:a",
    ["--plan", "2", "--order", "a,b,c", "--connect", "a:evidence:b", "--connect", "b:evidence:a"],
    "return to",
  ],
]) {
  const r = run(["create", ...args]);
  ok(
    r.status === 1 &&
      r.out.startsWith("refused: ") &&
      r.out.includes(found) &&
      isDeepStrictEqual(plans(), ["001_p", "002_q"]) &&
      isDeepStrictEqual(readdirSync(join(plansDir, "002_q")).sort(), ["reader-path.yaml", "rs"]),
    `(d) ${label}: did not exit 1 naming ${JSON.stringify(found)} with nothing written: ${r.status} ${r.out}${r.err} ${plans()}`,
  );
}

ok(!existsSync(pageOf("001_p")), "(d) a refused create drew the first plan's page");

// (q) A CONNECTION JOINS TWO MEMBERS OF ONE STRETCH, OR TWO TOP-LEVEL STRETCHES (kogaki#2104): over 002_q's ReaderPath
// rewritten as `top_one` holding a and b, and `top_two` holding c and the Stretches `two_a` and `two_b`.
{
  const q = join(plansDir, "002_q");
  const qFile = join(q, "document-plan.yaml");
  writeReaderPath(
    q,
    [],
    [
      { id: "top_one", title: "One", holds: [legOf("a"), legOf("b")] },
      {
        id: "top_two",
        title: "Two",
        holds: [
          legOf("c"),
          { id: "two_a", title: "Two a", holds: [legOf("d")] },
          { id: "two_b", title: "Two b", holds: [legOf("e")] },
        ],
      },
    ],
  );
  const base = ["create", "--plan", "2", "--order", "a,b,c", "--connect", "b:evidence:a"];
  const across = run([...base, "--connect", "c:evidence:a"]);
  ok(
    across.status === 1 &&
      across.out.includes("c stands in Stretch 2 (top_two) and a in Stretch 1 (top_one)") &&
      !existsSync(qFile),
    `(q) a connection whose ends stand in two Stretches was not refused naming both ends and both: ${across.out}`,
  );
  const unjoined = run([...base, "--connect", "two_a:elaboration:c", "--connect", "top_two:background:top_one"]);
  ok(
    unjoined.status === 1 &&
      unjoined.out.includes("in Stretch 2 (top_two) the members c, two_b are each the Satellite of no connection") &&
      !existsSync(qFile),
    `(q) a Stretch whose two members no connection joins was not refused: ${unjoined.out}`,
  );
  const joined = run([
    ...base,
    "--connect",
    "two_a:elaboration:c",
    "--connect",
    "two_b:elaboration:c",
    "--connect",
    "top_two:background:top_one",
  ]);
  ok(
    joined.status === 0 && joined.out.includes("top nucleus: a ") && existsSync(qFile),
    `(q) connections between a Leg and a Stretch of one Stretch, and between two top-level Stretches, were refused: ${joined.out}`,
  );
  rmSync(qFile, { force: true });
  rmSync(pageOf("002_q"), { force: true });
  writeReaderPath(q, ["a", "c"]);
}
writeFileSync(join(rsOf("001_p"), "only_here.yaml"), stringifyYaml(rsFile("only_here", "lamp", "desk")));
const elsewhere = run(["create", "--plan", "2", "--order", "a,only_here", "--connect", "only_here:evidence:a"]);
ok(
  elsewhere.status === 1 &&
    elsewhere.out.includes("002_q/rs/only_here.yaml") &&
    !existsSync(join(plansDir, "002_q", "document-plan.yaml")),
  `(d) an order naming an RS file that stands only in another plan's rs/ was not refused: ${elsewhere.status} ${elsewhere.out}`,
);

// (e) THE READER: the written file, and two files it refuses.
const read = readDocumentPlan(pFile, "p");
ok(
  !read.error &&
    isDeepStrictEqual(read.plan.order, ["a", "b", "c"]) &&
    read.plan.connections.length === 2 &&
    read.top === "a",
  `(e) readDocumentPlan does not answer the order, the connections and the top Nucleus a: ${JSON.stringify(read)}`,
);
// The edited files stand in one folder, beside a ReaderPath of a, b and c (kogaki#2104).
const editedDir = join(root, "edited", "001_e");
mkdirSync(editedDir, { recursive: true });
writeReaderPath(editedDir);
const edited = (label, mutate) => {
  const f = structuredClone(p);
  mutate(f);
  const at = join(editedDir, `${label}.yaml`);
  writeFileSync(at, stringifyYaml(f));
  return at;
};
const third = readDocumentPlan(
  edited("third", (f) => (f.title = "x")),
  "third",
);
ok(third.error?.includes("`title`"), `(e) a file with a third key is not refused: ${JSON.stringify(third)}`);
const lacks = readDocumentPlan(
  edited("lacks", (f) => delete f.connections[0].relation),
  "lacks",
);
ok(
  lacks.error?.includes("no `relation`"),
  `(e) a connection lacking relation is not refused: ${JSON.stringify(lacks)}`,
);

// (f) THE CHECK VERB.
const c = run(["check"]);
ok(
  c.status === 0 &&
    c.out.trim().split("\n").length === 1 &&
    c.out.includes("001_p/document-plan.yaml\ttop nucleus a\trs 3\tconnections 2"),
  `(f) check does not print one line for the written file: ${c.status} ${c.out}`,
);
const unlisted = edited("unlisted", (f) => (f.connections[0].relation = "contrast"));
const cu = run(["check", unlisted]);
ok(
  cu.status === 1 && cu.out.startsWith("refused: ") && cu.out.includes("contrast"),
  `(f) check passes an unlisted relation: ${cu.status} ${cu.out}`,
);

// (g) THE RELATION LIST.
const listed = JSON.parse(readFileSync("schema/document-plan.schema.json", "utf8")).$defs.relation.enum;
ok(
  isDeepStrictEqual(listed, [
    "antithesis",
    "background",
    "circumstance",
    "concession",
    "condition",
    "elaboration",
    "enablement",
    "evaluation",
    "evidence",
    "interpretation",
    "justify",
    "motivation",
    "non_volitional_cause",
    "non_volitional_result",
    "otherwise",
    "purpose",
    "restatement",
    "solutionhood",
    "summary",
    "volitional_cause",
    "volitional_result",
  ]),
  `(g) the schema does not list the twenty-one relations alone: ${JSON.stringify(listed)}`,
);

// (h) SHARE (kogaki#1981): `a:r_1` and `b:r_1` are one shared Role, `reader`.
const pPath = pFile;
const pText = () => readFileSync(pPath, "utf8");
ok(!Object.hasOwn(p, "shared_roles"), `(h) a plan written by create carries shared_roles: ${Object.keys(p)}`);
const sharedRuns = [];
const shared = (args) => {
  const r = run(args);
  sharedRuns.push(r);
  return r;
};
const h = shared(["share", "--plan", pPath, "--name", "reader", "--member", "a:r_1", "--member", "b:r_1"]);
ok(h.status === 0, `(h) share exited ${h.status}: ${h.out}${h.err}`);
const ph = parseYaml(pText(), "p");
ok(
  isDeepStrictEqual(Object.keys(ph), ["order", "connections", "shared_roles"]) &&
    isDeepStrictEqual(ph.shared_roles, [
      {
        name: "reader",
        members: [
          { rs: "a", role: "r_1" },
          { rs: "b", role: "r_1" },
        ],
      },
    ]),
  `(h) the file does not carry one shared Role reader of a:r_1 and b:r_1: ${JSON.stringify(ph)}`,
);
ok(
  isDeepStrictEqual(h.out.trim().split("\n"), [
    "shared: reader",
    "a\tr_1\tcheck\tcheck item",
    "b\tr_1\tsuite\tsuite item",
  ]),
  `(h) share does not print shared: reader and two member lines: ${h.out}`,
);

// (i) EACH REFUSAL EXITS 1, NAMES WHAT IT FOUND, AND LEAVES THE FILE AS IT WAS.
for (const [label, args, found] of [
  ["one member", ["share", "--name", "x", "--member", "a:r_1"], "fewer than two"],
  [
    "a name that is not one snake_case word",
    ["share", "--name", "Bad-Name", "--member", "a:r_1", "--member", "b:r_1"],
    "Bad-Name",
  ],
  ["a member with no colon", ["share", "--name", "x", "--member", "a", "--member", "b:r_2"], "<rs>:<role id>"],
  [
    "a member naming an RS outside the order",
    ["share", "--name", "x", "--member", "zed:r_1", "--member", "b:r_2"],
    "zed",
  ],
  ["a member naming a:r_9", ["share", "--name", "x", "--member", "a:r_9", "--member", "b:r_2"], "r_9"],
  ["b:r_1 given to a second shared Role", ["share", "--name", "x", "--member", "b:r_1", "--member", "c:r_1"], "reader"],
  ["unshare of a name not held", ["unshare", "--name", "x"], "no shared Role x"],
]) {
  const before = pText();
  const r = shared([args[0], "--plan", pPath, ...args.slice(1)]);
  ok(
    r.status === 1 && r.out.startsWith("refused: ") && r.out.includes(found) && pText() === before,
    `(i) ${label}: did not exit 1 naming ${JSON.stringify(found)} with the file unchanged: ${r.status} ${r.out}${r.err}`,
  );
}

// (j) A SECOND SHARE OF ONE NAME REPLACES ITS MEMBERS; `roles` MARKS THEM.
const j = shared(["share", "--plan", pPath, "--name", "reader", "--member", "a:r_1", "--member", "c:r_1"]);
ok(
  j.status === 0 &&
    isDeepStrictEqual(parseYaml(pText(), "p").shared_roles, [
      {
        name: "reader",
        members: [
          { rs: "a", role: "r_1" },
          { rs: "c", role: "r_1" },
        ],
      },
    ]),
  `(j) the second share does not leave reader of a:r_1 and c:r_1: ${j.status} ${j.out} ${pText()}`,
);
const rl = shared(["roles", "--plan", pPath]);
ok(
  rl.status === 0 &&
    isDeepStrictEqual(rl.out.trim().split("\n"), [
      "a\tr_1\tcheck\tcheck item\treader",
      "a\tr_2\trunner\trunner item\t-",
      "b\tr_1\tsuite\tsuite item\t-",
      "b\tr_2\tteam\tteam item\t-",
      "c\tr_1\tbudget\tbudget item\treader",
      "c\tr_2\thour\thour item\t-",
    ]),
  `(j) roles does not print each Role in the plan's order with reader on the two members: ${rl.status} ${rl.out}`,
);

// (k) THE READER over shared Roles, and the `check` verb.
const pj = parseYaml(pText(), "p");
const sharedRead = readDocumentPlan(pPath, "p");
ok(
  !sharedRead.error && isDeepStrictEqual(sharedRead.plan.shared_roles, pj.shared_roles),
  `(k) readDocumentPlan does not answer the shared Roles: ${JSON.stringify(sharedRead)}`,
);
const withShared = (label, mutate) => {
  const f = structuredClone(pj);
  mutate(f);
  const at = join(editedDir, `${label}.yaml`);
  writeFileSync(at, stringifyYaml(f));
  return readDocumentPlan(at, label);
};
const twice = withShared("twice", (f) =>
  f.shared_roles.push({
    name: "reader",
    members: [
      { rs: "a", role: "r_2" },
      { rs: "b", role: "r_2" },
    ],
  }),
);
ok(twice.error?.includes("reader is repeated"), `(k) a name held twice is not refused: ${JSON.stringify(twice)}`);
const keyed = withShared("keyed", (f) => (f.shared_roles[0].why = "x"));
ok(keyed.error?.includes("`why`"), `(k) a shared Role with a third key is not refused: ${JSON.stringify(keyed)}`);
const ck = run(["check"]);
ok(
  ck.status === 0 && ck.out.includes("001_p/document-plan.yaml\ttop nucleus a\trs 3\tconnections 2\tshared roles 1"),
  `(k) check does not print shared roles 1: ${ck.status} ${ck.out}`,
);

// (l) UNSHARE removes the key with its last shared Role; `check` finds a member its RS file no longer holds.
const u = shared(["unshare", "--plan", pPath, "--name", "reader"]);
ok(
  u.status === 0 && isDeepStrictEqual(Object.keys(parseYaml(pText(), "p")), ["order", "connections"]),
  `(l) unshare does not leave order and connections alone: ${u.status} ${u.out} ${pText()}`,
);
shared(["share", "--plan", pPath, "--name", "reader", "--member", "a:r_1", "--member", "b:r_1"]);
const bAgain = rsFile("b", "suite", "team");
bAgain.roles = bAgain.roles.map((r) => ({ ...r, id: r.id === "r_1" ? "r_3" : r.id }));
bAgain.relations[0] = {
  ...bAgain.relations[0],
  between: ["r_3", "r_2"],
  abstraction: { name: "meets", holds: "The {r_3} meets the {r_2}." },
};
writeFileSync(join(rsOf("001_p"), "b.yaml"), stringifyYaml(bAgain));
const cr = run(["check"]);
ok(
  cr.status === 1 && cr.out.includes("refused: ") && cr.out.includes("reader") && cr.out.includes("b:r_1 names a Role"),
  `(l) check does not refuse reader's member b:r_1 once b no longer holds it: ${cr.status} ${cr.out}`,
);
ok(
  sharedRuns.every((r) => !r.err.includes("called")),
  `(l) share, unshare or roles ran the model binary: ${sharedRuns.map((r) => r.err).join("")}`,
);

// (m) THE NUMBER NAMES THE PLAN, AND ITS LABEL IS READ BY NO COMMAND: a second plan takes the next number, a verb
// given that number reads it, the same verb reads it after its folder's label is changed, and a number no folder
// carries and a path that is no plan's file are refused.
const m = run(["create", "--plan", "2", "--order", "a,c", "--connect", "c:evidence:a"]);
ok(
  m.status === 0 && isDeepStrictEqual(plans(), ["001_p", "002_q"]) && m.out.includes("002_q/document-plan.yaml"),
  `(m) a second create did not write the folder 002_q: ${m.status} ${m.out}${m.err} ${plans()}`,
);
const byNumber = run(["roles", "--plan", "2"]);
ok(
  byNumber.status === 0 && byNumber.out.trim().split("\n").length === 4 && byNumber.out.startsWith("a\tr_1\tcheck\t"),
  `(m) roles --plan 2 did not print the four Roles of the second plan: ${byNumber.status} ${byNumber.out}${byNumber.err}`,
);
renameSync(join(plansDir, "002_q"), join(plansDir, "002_another_label"));
const renamed = run(["roles", "--plan", "2"]);
ok(
  renamed.status === 0 && renamed.out === byNumber.out,
  `(m) roles --plan 2 does not read the plan after its label changed: ${renamed.status} ${renamed.out}${renamed.err}`,
);
const noNumber = run(["roles", "--plan", "7"]);
ok(
  noNumber.status === 1 && noNumber.out.startsWith("refused: ") && noNumber.out.includes("the number 7"),
  `(m) roles --plan 7 was not refused naming the number: ${noNumber.status} ${noNumber.out}`,
);
const noPlan = run(["roles", "--plan", unlisted]);
ok(
  noPlan.status === 1 && noPlan.out.includes("is not a plan's number or a plans/<number>_<label>/document-plan.yaml"),
  `(m) roles over a file that is no plan's document-plan.yaml was not refused: ${noPlan.status} ${noPlan.out}`,
);
const opened = run(["open", "--label", "r"]);
writeRs("003_r");
writeReaderPath(join(plansDir, "003_r"), ["a", "c"]);
const next = run(["create", "--plan", "3", "--order", "a,c", "--connect", "c:evidence:a"]);
ok(
  opened.out.includes("plan: 003") && next.status === 0 && plans().includes("003_r"),
  `(m) a third open did not take the number after the highest standing: ${opened.out} ${next.status} ${next.out} ${plans()}`,
);

// (n) THE ROLE TREE: `tree add`, `tree attach`, `tree detach` and `tree remove` over a fourth plan of a, b and c whose shared
// Role `reader` holds a:r_1 and b:r_1; `tree add` under the name `reader` records where c mentions the shared Role;
// each refusal leaves the file as it was, and the last detach and remove leave no `role_tree`.
run(["open", "--label", "t"]);
writeRs("004_t");
run(["create", "--plan", "4", "--order", "a,b,c", "--connect", "b:evidence:a", "--connect", "c:background:b"]);
const tPath = join(plansDir, "004_t", "document-plan.yaml");
const tText = () => readFileSync(tPath, "utf8");
const tPlan = () => parseYaml(tText(), "t");
const treeRuns = [];
const tree = (args) => {
  const r = run(
    args[0] === "tree"
      ? [args[0], args[1], "--plan", "4", ...args.slice(2)]
      : [args[0], "--plan", "4", ...args.slice(1)],
  );
  treeRuns.push(r);
  return r;
};
tree(["share", "--name", "reader", "--member", "a:r_1", "--member", "b:r_1"]);
const nAdd = tree(["tree", "add", "--name", "host"]);
ok(
  nAdd.status === 0 &&
    nAdd.out === "added: host\n" &&
    isDeepStrictEqual(tPlan().role_tree, { roles: [{ name: "host", mentions: [] }] }) &&
    isDeepStrictEqual(Object.keys(tPlan()), ["order", "connections", "shared_roles", "role_tree"]),
  `(n) tree add with no mention does not write host in no text, role_tree last: ${nAdd.status} ${nAdd.out}${nAdd.err} ${tText()}`,
);
tree(["tree", "add", "--name", "setting", "--mention", "a:check item"]);
const nAgain = tree([
  "tree",
  "add",
  "--name",
  "setting",
  "--mention",
  "b:The suite item",
  "--mention",
  "c:budget item",
]);
ok(
  nAgain.status === 0 &&
    nAgain.out === "added: setting\nb\tThe suite item\nc\tbudget item\n" &&
    isDeepStrictEqual(tPlan().role_tree.roles[1], {
      name: "setting",
      mentions: [
        { rs: "b", words: "The suite item" },
        { rs: "c", words: "budget item" },
      ],
    }),
  `(n) a second tree add of one name does not replace its mentions: ${nAgain.status} ${nAgain.out}${nAgain.err} ${tText()}`,
);
const nAttach = tree(["tree", "attach", "--child", "reader", "--parent", "host"]);
const nUnder = tree(["tree", "attach", "--child", "c:r_2", "--parent", "reader"]);
ok(
  nAttach.status === 0 &&
    nAttach.out === "attached: reader under host\n" &&
    nUnder.status === 0 &&
    isDeepStrictEqual(tPlan().role_tree.attachments, [
      { child: "reader", parent: "host" },
      { child: "c:r_2", parent: "reader" },
    ]),
  `(n) tree attach does not write a shared Role under a Role of the tree and an RS file's Role under the shared Role: ${nAttach.status} ${nAttach.out}${nAttach.err} ${nUnder.out}${nUnder.err} ${tText()}`,
);
const nCheck = run(["check", tPath]);
ok(
  nCheck.status === 0 && nCheck.out.includes("shared roles 1\ttree attachments 2"),
  `(n) check does not print tree attachments 2: ${nCheck.status} ${nCheck.out}`,
);
const nMention = tree(["tree", "add", "--name", "reader", "--mention", "c:The budget item"]);
ok(
  nMention.status === 0 &&
    nMention.out === "added: reader\nc\tThe budget item\n" &&
    isDeepStrictEqual(tPlan().role_tree.roles[2], {
      name: "reader",
      mentions: [{ rs: "c", words: "The budget item" }],
    }) &&
    tPlan().role_tree.attachments.length === 2,
  `(n) tree add under a shared Role's name does not record where c mentions it: ${nMention.status} ${nMention.out}${nMention.err} ${tText()}`,
);
for (const [label, args, found] of [
  ["a name of two words", ["tree", "add", "--name", "Host X"], "not one snake_case word"],
  [
    "a shared Role with no mention",
    ["tree", "add", "--name", "reader"],
    "reader is a shared Role and carries no mention",
  ],
  [
    "a mention where the shared Role is held",
    ["tree", "add", "--name", "reader", "--mention", "a:check item"],
    "holds the shared Role as a:r_1",
  ],
  [
    "share under the name of a Role in no text",
    ["share", "--name", "host", "--member", "a:r_2", "--member", "b:r_2"],
    "host is a shared Role and carries no mention",
  ],
  ["a mention with no colon", ["tree", "add", "--name", "x", "--mention", "check item"], "<rs>:<words>"],
  ["a mention naming an RS outside the order", ["tree", "add", "--name", "x", "--mention", "zed:item"], "zed"],
  ["a mention no text holds", ["tree", "add", "--name", "x", "--mention", "a:no such words"], "no such words"],
  ["a child that has a parent", ["tree", "attach", "--child", "reader", "--parent", "setting"], "under host already"],
  ["a Role under itself", ["tree", "attach", "--child", "host", "--parent", "host"], "under itself"],
  [
    "an attachment closing a loop",
    ["tree", "attach", "--child", "host", "--parent", "c:r_2"],
    "-> c:r_2 -> reader return to reader",
  ],
  [
    "a member named beside its shared Role",
    ["tree", "attach", "--child", "a:r_1", "--parent", "host"],
    "named by that name",
  ],
  [
    "a node the plan does not hold",
    ["tree", "attach", "--child", "ghost", "--parent", "host"],
    "ghost is no shared Role",
  ],
  [
    "a Role its RS file does not hold",
    ["tree", "attach", "--child", "c:r_9", "--parent", "host"],
    "c:r_9 names a Role",
  ],
  [
    "an attachment with --holds",
    ["tree", "attach", "--child", "setting", "--parent", "host", "--holds", "x"],
    "--holds",
  ],
  ["remove of a Role an attachment names", ["tree", "remove", "--name", "host"], "the attachment reader under host"],
  ["remove of a name not held", ["tree", "remove", "--name", "x"], "no Role x"],
  ["detach of a child no attachment holds", ["tree", "detach", "--child", "setting"], "no attachment putting setting"],
  ["unshare of a shared Role an attachment names", ["unshare", "--name", "reader"], "the attachment reader under host"],
  ["an act that is none of the four", ["tree", "prune", "--name", "host"], "not add, remove, attach or detach"],
]) {
  const before = tText();
  const r = tree(args);
  ok(
    r.status === 1 && r.out.startsWith("refused: ") && r.out.includes(found) && tText() === before,
    `(n) ${label}: did not exit 1 naming ${JSON.stringify(found)} with the file unchanged: ${r.status} ${r.out}${r.err}`,
  );
}
const tj = tPlan();
const tRead = readDocumentPlan(tPath, "t");
ok(
  !tRead.error && isDeepStrictEqual(tRead.plan.role_tree, tj.role_tree),
  `(n) readDocumentPlan does not answer the RoleTree: ${JSON.stringify(tRead)}`,
);
const withTree = (label, mutate) => {
  const f = structuredClone(tj);
  mutate(f);
  const at = join(editedDir, `${label}.yaml`);
  writeFileSync(at, stringifyYaml(f));
  return readDocumentPlan(at, label);
};
for (const [label, mutate, found] of [
  ["a third key", (f) => (f.role_tree.notes = ["x"]), "`notes`"],
  [
    "an attachment with a fourth key",
    (f) => (f.role_tree.attachments[0].label = "part_of"),
    "the `attachments` entry 1 carries the key `label`, which it does not declare",
  ],
  [
    "a sentence of two lines",
    (f) => (f.role_tree.attachments[0].holds = "One.\nTwo."),
    '`holds` is "One.\\nTwo.", which is not one line holding a word',
  ],
  ["a name held twice", (f) => f.role_tree.roles.push({ name: "host", mentions: [] }), "host is repeated"],
  ["an empty list", (f) => (f.role_tree.attachments = []), "`role_tree`: `attachments` holds no entry"],
]) {
  const r = withTree("tree-broken", mutate);
  ok(r.error?.includes(found), `(n) the reader does not refuse ${label} naming ${found}: ${JSON.stringify(r)}`);
}
const nUnmention = tree(["tree", "remove", "--name", "reader"]);
ok(
  nUnmention.status === 0 &&
    nUnmention.out === "removed: the mentions of the shared Role reader\n" &&
    isDeepStrictEqual(tPlan().role_tree.roles, tj.role_tree.roles.slice(0, 2)) &&
    isDeepStrictEqual(tPlan().role_tree.attachments, tj.role_tree.attachments),
  `(n) tree remove under a shared Role's name does not remove its mentions alone, the attachments on it kept: ${nUnmention.status} ${nUnmention.out}${nUnmention.err} ${tText()}`,
);
const nShare = tree(["share", "--name", "clock", "--member", "a:r_2", "--member", "b:r_2"]);
ok(
  nShare.status === 0 && isDeepStrictEqual(Object.keys(tPlan()), ["order", "connections", "shared_roles", "role_tree"]),
  `(n) a share after the tree does not leave role_tree last: ${nShare.status} ${nShare.out} ${Object.keys(tPlan())}`,
);
const nDetachs = [
  tree(["tree", "detach", "--child", "c:r_2"]),
  tree(["tree", "detach", "--child", "reader"]),
  tree(["tree", "remove", "--name", "setting"]),
  tree(["tree", "remove", "--name", "host"]),
];
ok(
  isDeepStrictEqual(
    nDetachs.map((r) => r.out),
    ["detach: c:r_2 from reader\n", "detach: reader from host\n", "removed: setting\n", "removed: host\n"],
  ) && isDeepStrictEqual(Object.keys(tPlan()), ["order", "connections", "shared_roles"]),
  `(n) the last detach and remove do not leave the plan with no role_tree: ${nDetachs.map((r) => r.out + r.err)} ${tText()}`,
);
const nKept = planInFileOrder({ later: 1, role_tree: 2, order: 3 });
ok(
  isDeepStrictEqual(Object.keys(nKept), ["order", "role_tree", "later"]) && nKept.later === 1,
  `(n) planInFileOrder does not carry a key it does not name, after the keys it orders: ${JSON.stringify(nKept)}`,
);
tree(["tree", "add", "--name", "reader", "--mention", "c:The budget item"]);
const nHeldText = tText();
const nHeld = tree(["unshare", "--name", "reader"]);
const nLet = tree(["tree", "remove", "--name", "reader"]);
ok(
  nHeld.status === 1 &&
    nHeld.out.includes("the shared Role reader carries mentions") &&
    nLet.status === 0 &&
    tText() !== nHeldText &&
    !Object.hasOwn(tPlan(), "role_tree"),
  `(n) unshare of a shared Role carrying mentions is not refused until tree remove takes them: ${nHeld.status} ${nHeld.out} ${nLet.status} ${nLet.out}${nLet.err}`,
);
const nFree = tree(["unshare", "--name", "reader"]);
ok(
  nFree.status === 0,
  `(n) unshare is refused after the attachment naming reader is detached: ${nFree.status} ${nFree.out}`,
);
ok(
  treeRuns.every((r) => !r.err.includes("called")),
  `(n) a tree verb ran the model binary: ${treeRuns.map((r) => r.err).join("")}`,
);

// (p) EVERY ACT OVER A PLAN DRAWS ITS PAGE AGAIN (kogaki#2069): with its ReaderPath file written, `share` draws the page
// and `tree add` leaves it newer than it was, each printing its path last; a refused act leaves its bytes as they were.
{
  const page = pageOf("004_t");
  const past = new Date(2000, 0, 1);
  writeFileSync(
    join(plansDir, "004_t", "reader-path.yaml"),
    stringifyYaml({
      move_source: SOURCE,
      stretches: [{ id: "only", title: "Only", holds: ["a", "b", "c"].map(legOf) }],
    }),
  );
  for (const args of [
    ["share", "--plan", "4", "--name", "reader", "--member", "a:r_1", "--member", "b:r_1"],
    ["tree", "add", "--plan", "4", "--name", "host"],
  ]) {
    if (existsSync(page)) utimesSync(page, past, past);
    const r = run(args);
    ok(
      r.status === 0 && r.page === page && statSync(page).mtimeMs > past.getTime(),
      `(p) ${args.slice(0, 2).join(" ")} did not draw the page again and print its path last: ${r.status} ${r.page} ${r.out}`,
    );
  }
  const before = readFileSync(page);
  const refused = run(["tree", "add", "--plan", "4", "--name", "Bad-Name"]);
  ok(
    refused.status === 1 && refused.page === null && readFileSync(page).equals(before),
    `(p) a refused tree add changed the page or printed its path: ${refused.status} ${refused.out}`,
  );
}

// (r) THE THREE LINES (kogaki#2114), each applied by `applyRoleLine` over the RS files a, b and c: their Roles check
// and runner, suite and team, budget and hour. The shared Role reader holds a:r_1 and b:r_1, and the tree of three
// Roles puts runner under reader and team under runner.
{
  const { applyRoleLine, roleStateOf } = await import(
    pathToFileURL(join(repo, "src/document-plan/role-lines.mjs")).href
  );
  const roleOfRs = (id, name) => ({ id, name, words: [`${name} item`] });
  const data = {
    order: ["a", "b", "c"],
    number: { a: 1, b: 2, c: 3 },
    roles: {
      a: [roleOfRs("r_1", "check"), roleOfRs("r_2", "runner")],
      b: [roleOfRs("r_1", "suite"), roleOfRs("r_2", "team")],
      c: [roleOfRs("r_1", "budget"), roleOfRs("r_2", "hour")],
    },
  };
  const reader = {
    name: "reader",
    members: [
      { rs: "a", role: "r_1" },
      { rs: "b", role: "r_1" },
    ],
  };
  const base = roleStateOf({
    shared_roles: [reader],
    role_tree: {
      attachments: [
        { child: "a:r_2", parent: "reader" },
        { child: "b:r_2", parent: "a:r_2" },
      ],
    },
  });
  const apply = (line, state = base) => applyRoleLine(state, data, line);
  const membersOf = (r, name) => r.state?.shared_roles.find((s) => s.name === name)?.members;

  // Connect.
  const c1 = apply("reader: hour");
  ok(
    c1.state?.attachments.length === 3 &&
      c1.state.attachments[2].child === "c:r_2" &&
      c1.state.attachments[2].parent === "reader",
    `(r) "reader: hour" does not give one more connection, hour under reader: ${JSON.stringify(c1)}`,
  );
  const c2 = apply("budget: runner");
  ok(
    c2.refusal?.includes("reader") && !c2.state,
    `(r) "budget: runner" is not refused naming reader, the Role runner stands under: ${JSON.stringify(c2)}`,
  );
  const c3 = apply("team: reader");
  ok(!!c3.refusal && !c3.state, `(r) "team: reader", a loop, is not refused: ${JSON.stringify(c3)}`);
  const c4 = apply("host: budget");
  ok(
    isDeepStrictEqual(c4.state?.roles, [{ name: "host", mentions: [] }]) &&
      c4.state.attachments.some((j) => j.child === "c:r_1" && j.parent === "host"),
    `(r) "host: budget" does not make host, a Role in no RS file, with budget under it: ${JSON.stringify(c4)}`,
  );

  // Merge: a shared Role and a Role not shared, written either way round.
  const team = { child: "b:r_2", parent: "reader" };
  for (const line of ["reader = runner", "runner = reader"]) {
    const r = apply(line);
    ok(
      isDeepStrictEqual(membersOf(r, "reader"), [...reader.members, { rs: "a", role: "r_2" }]) &&
        isDeepStrictEqual(r.state.attachments, [team]),
      `(r) "${line}" does not give reader the member a:r_2, with team, under runner before, under reader: ${JSON.stringify(r)}`,
    );
  }
  // Two Roles not shared: a new shared Role named after the left side, standing where runner stood.
  const m2 = apply("runner = hour");
  ok(
    isDeepStrictEqual(membersOf(m2, "runner"), [
      { rs: "a", role: "r_2" },
      { rs: "c", role: "r_2" },
    ]) &&
      isDeepStrictEqual(m2.state.attachments, [
        { child: "runner", parent: "reader" },
        { child: "b:r_2", parent: "runner" },
      ]),
    `(r) "runner = hour" does not make the shared Role runner of a:r_2 and c:r_2, team under it: ${JSON.stringify(m2)}`,
  );
  // Two shared Roles: the left one takes the members of the right one, and its Roles.
  const withClock = roleStateOf({
    shared_roles: [
      reader,
      {
        name: "clock",
        members: [
          { rs: "c", role: "r_1" },
          { rs: "c", role: "r_2" },
        ],
      },
    ],
    role_tree: { attachments: [{ child: "b:r_2", parent: "clock" }] },
  });
  const m3 = apply("reader = clock", withClock);
  ok(
    m3.state?.shared_roles.length === 1 &&
      isDeepStrictEqual(membersOf(m3, "reader"), [
        ...reader.members,
        { rs: "c", role: "r_1" },
        { rs: "c", role: "r_2" },
      ]) &&
      isDeepStrictEqual(m3.state.attachments, [{ child: "b:r_2", parent: "reader" }]),
    `(r) "reader = clock" does not leave reader with the members of both, team under it, and no clock: ${JSON.stringify(m3)}`,
  );

  // Disconnect.
  const d1 = apply("reader x runner");
  ok(
    isDeepStrictEqual(d1.state?.attachments, [{ child: "b:r_2", parent: "a:r_2" }]),
    `(r) "reader x runner" does not remove that connection: ${JSON.stringify(d1)}`,
  );
  const d2 = apply("reader x team");
  ok(
    !!d2.refusal && !d2.state,
    `(r) "reader x team", team standing under runner, is not refused: ${JSON.stringify(d2)}`,
  );
}

// (s) TWO ROLES OF ONE RS, AND `edit` (kogaki#2114): over a fifth plan of a, b and c with reader of a:r_1 and b:r_1, a
// merge of budget and hour, both of c, is applied, as is `share` of two members of one RS, and `check` passes the plan;
// a file of three lines whose third is refused leaves the plan file as it was, naming line 3; three lines that apply
// leave the state the function gives for them, and the page is drawn again.
{
  const { applyRoleLine, roleDataOf, roleStateOf } = await import(
    pathToFileURL(join(repo, "src/document-plan/role-lines.mjs")).href
  );
  const { rsRecord } = await import(pathToFileURL(join(repo, "src/document-plan/shared-roles.mjs")).href);
  run(["open", "--label", "e"]);
  writeRs("005_e");
  run(["create", "--plan", "5", "--order", "a,b,c", "--connect", "b:evidence:a", "--connect", "c:background:b"]);
  const ePath = join(plansDir, "005_e", "document-plan.yaml");
  const eText = () => readFileSync(ePath, "utf8");
  run(["share", "--plan", "5", "--name", "reader", "--member", "a:r_1", "--member", "b:r_1"]);
  const linesFile = join(root, "lines.txt");
  const edit = (lines) => {
    writeFileSync(linesFile, lines.map((l) => `${l}\n`).join(""));
    return run(["edit", "--plan", "5", "--file", linesFile]);
  };
  const before = eText();
  const refused = edit(["reader: runner", "runner: hour", "hour: reader"]);
  ok(
    refused.status === 1 && refused.out.includes("line 3") && eText() === before,
    `(s) edit with a refused third line did not exit 1 naming line 3 with the file unchanged: ${refused.status} ${refused.out}${refused.err}`,
  );
  const lines = ["reader: runner", "budget = hour", "runner: budget"];
  const read = readDocumentPlan(ePath, "e");
  const data = roleDataOf(read.plan, read.rp, (rs) => rsRecord(join(plansDir, "005_e", "rs"), rs)).data;
  let state = roleStateOf(read.plan);
  for (const l of lines) state = applyRoleLine(state, data, l).state;
  const done = edit(lines);
  const after = parseYaml(eText(), "e");
  ok(
    done.status === 0 &&
      done.page === pageOf("005_e") &&
      isDeepStrictEqual(after.shared_roles, state.shared_roles) &&
      isDeepStrictEqual(after.role_tree, { attachments: state.attachments }),
    `(s) edit of three lines does not leave the state the function gives and draw the page again: ${done.status} ${done.out}${done.err} ${eText()}`,
  );
  ok(
    isDeepStrictEqual(after.shared_roles[1], {
      name: "budget",
      members: [
        { rs: "c", role: "r_1" },
        { rs: "c", role: "r_2" },
      ],
    }),
    `(s) a merge of two Roles of the RS c was not applied: ${eText()}`,
  );
  const sameRs = run(["share", "--plan", "3", "--name", "both", "--member", "a:r_1", "--member", "a:r_2"]);
  const checked = run(["check", ePath, join(plansDir, "003_r", "document-plan.yaml")]);
  ok(
    sameRs.status === 0 && checked.status === 0,
    `(s) share of a:r_1 and a:r_2 was refused, or check does not pass it: ${sameRs.status} ${sameRs.out}${sameRs.err} ${checked.status} ${checked.out}`,
  );
}

// (u) NO SENTENCE ON A CONNECTION (kogaki#2114): a plan file whose attachments carry `holds` passes `check`, and after
// `tree detach` of another attachment the file holds no `holds`.
{
  const uPath = join(plansDir, "005_e", "document-plan.yaml");
  const old = parseYaml(readFileSync(uPath, "utf8"), "u");
  old.role_tree.attachments = old.role_tree.attachments.map((j) => ({ ...j, holds: "It stands under it." }));
  writeFileSync(uPath, stringifyYaml(old));
  const checked = run(["check", uPath]);
  const detached = run(["tree", "detach", "--plan", "5", "--child", old.role_tree.attachments[0].child]);
  ok(
    checked.status === 0 && detached.status === 0 && !readFileSync(uPath, "utf8").includes("holds"),
    `(u) a file whose attachments carry holds is not read, or holds is written again: ${checked.status} ${checked.out} ${detached.status} ${detached.out}${detached.err} ${readFileSync(uPath, "utf8")}`,
  );
}

// (v) A SERIES IS A FOLDER OF PLANS WITH NUMBERS OF ITS OWN (kogaki#2131), over a plans folder of the case's own.
{
  const at = join(root, "series", "plans");
  const columns = join(at, "columns");
  const held = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
  const act = (...args) => run(args, at);
  act("open", "--label", "a");
  act("open", "--label", "x");
  const first = act("open", "--label", "a", "--series", "columns");
  ok(
    first.status === 0 &&
      first.out.split("\n")[1] === "plan: 001" &&
      isDeepStrictEqual(held(columns), ["001_a"]) &&
      isDeepStrictEqual(held(join(columns, "001_a")), ["rs"]),
    `(v) open in a series that does not stand did not make columns/001_a holding rs/: ${first.status} ${first.out}${first.err} ${held(columns)}`,
  );
  const second = act("open", "--series", "columns", "--label", "c");
  ok(
    second.status === 0 && isDeepStrictEqual(held(columns), ["001_a", "002_c"]),
    `(v) a second open in the series did not make columns/002_c: ${second.status} ${second.out} ${held(columns)}`,
  );
  const again = act("open", "--label", "c", "--series", "columns");
  ok(
    again.status === 1 && again.out.includes("the label c is held by") && held(columns).length === 2,
    `(v) a label a plan of the series holds was not refused: ${again.status} ${again.out} ${held(columns)}`,
  );
  act("open", "--label", "d", "--series", "columns");
  const beside = act("open", "--label", "b");
  ok(
    beside.status === 0 && isDeepStrictEqual(held(at), ["001_a", "002_x", "003_b", "columns"]),
    `(v) open with no --series beside a series of three plans did not make 003_b: ${beside.status} ${beside.out} ${held(at)}`,
  );
  for (const name of ["Columns", "1st", "a_b", "", "../out"]) {
    const r = act("open", "--label", "z", "--series", name);
    ok(
      r.status === 1 && r.out.startsWith(`refused: --series ${JSON.stringify(name)} `) && held(at).length === 4,
      `(v) --series ${JSON.stringify(name)} was not refused by its name with nothing made: ${r.status} ${r.out} ${held(at)}`,
    );
  }

  // The plan 001 in the plans folder holds the Legs a, b and c, and the one in the series a and c alone.
  for (const [folder, ids] of [
    [join(at, "001_a"), ["a", "b", "c"]],
    [join(columns, "001_a"), ["a", "c"]],
  ]) {
    mkdirSync(join(folder, "rs"), { recursive: true });
    writeReaderPath(folder, ids);
    for (const id of ids) writeFileSync(join(folder, "rs", `${id}.yaml`), stringifyYaml(rsFile(id, "check", "runner")));
  }
  mkdirSync(join(root, "series", "move-sources", SOURCE), { recursive: true });
  const bare = act(
    "create",
    "--plan",
    "1",
    "--order",
    "a,b,c",
    "--connect",
    "b:evidence:a",
    "--connect",
    "c:evidence:b",
  );
  const inSeries = act("create", "--plan", "columns/1", "--order", "a,c", "--connect", "c:evidence:a");
  ok(
    bare.status === 0 &&
      inSeries.status === 0 &&
      existsSync(join(at, "001_a", "document-plan.yaml")) &&
      existsSync(join(columns, "001_a", "document-plan.yaml")),
    `(v) create over 1 and over columns/1 did not write each plan's file: ${bare.status} ${bare.out} ${inSeries.status} ${inSeries.out}`,
  );
  const rolesOf = (plan) => act("roles", "--plan", plan);
  const rows = (r) => r.out.trim().split("\n").length;
  const short = rolesOf("columns/1");
  ok(
    short.status === 0 && rows(short) === 4 && rolesOf("columns/001").out === short.out,
    `(v) columns/1 and columns/001 do not name the same plan: ${short.status} ${short.out} ${rolesOf("columns/001").out}`,
  );
  ok(rows(rolesOf("1")) === 6, `(v) 1 does not name the plan directly in the plans folder: ${rolesOf("1").out}`);
  const byFile = rolesOf(join(columns, "001_a", "document-plan.yaml"));
  ok(
    byFile.status === 0 && byFile.out === short.out,
    `(v) the plan's file in the series does not name it: ${byFile.status} ${byFile.out}`,
  );
  for (const [plan, looked] of [
    ["nosuch/1", join(at, "nosuch")],
    ["columns/9", columns],
    ["Columns/1", '"Columns" is not a series\' name'],
  ]) {
    const r = rolesOf(plan);
    ok(
      r.status === 1 && r.out.startsWith("refused: ") && r.out.includes(looked),
      `(v) --plan ${plan} was not refused naming ${looked}: ${r.status} ${r.out}`,
    );
  }
}

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`document-plan: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`document-plan: ${cases} case(s) pass`);
