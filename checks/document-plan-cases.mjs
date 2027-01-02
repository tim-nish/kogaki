// The cases of checks/check-document-plan.sh (kogaki#1976), each stated in that member's `contract` in
// checks/registry.json: (a) `create` makes a plan with nothing filled in (kogaki#2134); (c) no model is called; (d)
// each refusal of a plan file; (e) `readDocumentPlan`; (f) the `check` verb; (g) the relation list; (h) to (l) the
// shared Roles (kogaki#1981); (m) the plan's number and its label; (n) the RoleTree; (p) the page drawn again
// (kogaki#2069), only once the plan's initial state is whole (kogaki#2103); (q) the connections confined to one Stretch
// of the plan's ReaderPath (kogaki#2104); (v) the plans of a series (kogaki#2131); (w) the lines an act leaves as they
// stand, (x) a plan with no RS part and (y) a folder in the old form (kogaki#2134). The RS files are written into each
// plan's rs/, and its plan file by hand, under a root of the cases' own.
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
const { planText, readDocumentPlan } = await import(pathToFileURL(join(repo, "src/document-plan/file.mjs")).href);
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
const stretchOf = (ids) => [{ id: "s", title: "S", holds: ids.map(legOf) }];
const ABC = ["a", "b", "c"];
// A PLAN FILE AS A PERSON WRITES IT (kogaki#2134): its ReaderPath, then its RS part, `connect` holding each connection as
// `<satellite>:<relation>:<nucleus>`.
const joinOf = (given) => {
  const [satellite, relation, nucleus] = given.split(":");
  return { satellite, relation, nucleus };
};
const planOf = ({ ids = ABC, stretches = stretchOf(ids), order = ids, connect }) => ({
  move_source: SOURCE,
  stretches,
  order,
  connections: connect.map(joinOf),
});
const writePlan = (dir, plan) => writeFileSync(join(dir, "document-plan.yaml"), stringifyYaml(planOf(plan)));
const CHAIN = { connect: ["b:evidence:a", "c:background:b"] };
const writeRs = (folder) => {
  mkdirSync(rsOf(folder), { recursive: true });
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

// (a) CREATE MAKES A PLAN WITH NOTHING FILLED IN (kogaki#2134): the folder 001_p holding the plan's file and its page,
// the folder, the number and the page printed; the file names no MoveSource and holds one Stretch of one Leg with no
// Statement, and is the same whatever the label; a label a folder holds and one that is not one snake_case word are
// refused; `--order` and the verb `open` give the usage lines. Nothing is made by any of these.
const a = run(["create", "--label", "p"]);
ok(
  a.status === 0 &&
    a.out.split("\n")[0].startsWith("created: ") &&
    a.out.split("\n")[0].endsWith("001_p") &&
    a.out.split("\n")[1] === "plan: 001" &&
    a.page === pageOf("001_p"),
  `(a) create --label p did not print the folder, its number and its page: ${a.status} ${a.out}${a.err} ${a.page}`,
);
ok(
  isDeepStrictEqual(plans(), ["001_p"]) &&
    isDeepStrictEqual(readdirSync(join(plansDir, "001_p")).sort(), ["document-plan.yaml", "dossier.html"]),
  `(a) plans/ does not hold the folder 001_p alone, holding the plan's file and its page: ${plans()}`,
);
ok(
  isDeepStrictEqual(parseYaml(readFileSync(pFile, "utf8"), "p"), {
    move_source: null,
    stretches: [{ id: "stretch_1", holds: [{ id: "leg_1", statement: null }] }],
  }),
  `(a) the file is not one Stretch of one Leg with no MoveSource and no Statement: ${readFileSync(pFile, "utf8")}`,
);
run(["create", "--label", "q"]);
ok(
  readFileSync(join(plansDir, "002_q", "document-plan.yaml")).equals(readFileSync(pFile)),
  "(a) a second create with another label does not write the same file byte for byte",
);
for (const [label, args, found] of [
  ["a label a folder holds", ["--label", "p"], "the label p is held"],
  ["a label that is not one snake_case word", ["--label", "Bad-P"], "Bad-P"],
  ["no label", [], "no --label is given"],
]) {
  const r = run(["create", ...args]);
  ok(
    r.status === 1 && r.out.startsWith("refused: ") && r.out.includes(found) && plans().length === 2,
    `(a) create over ${label} did not exit 1 naming ${JSON.stringify(found)} with nothing made: ${r.status} ${r.out}`,
  );
}
for (const args of [
  ["create", "--label", "z", "--order", "a,b"],
  ["open", "--label", "z"],
]) {
  const r = run(args);
  ok(
    r.status === 2 && r.out === "" && r.err.startsWith("usage: ") && plans().length === 2,
    `(a) ${args.join(" ")} did not exit 2 with the usage lines and nothing made: ${r.status} ${r.out}${r.err} ${plans()}`,
  );
}
// (c) NO MODEL IS CALLED: the failing binary was never run.
ok(!a.err.includes("called"), `(c) create ran the model binary: ${a.err}`);

// THE PLAN 001_p of a, b and c, `a` its top Nucleus, with no shared Role: no page is drawn over it, and the line naming
// that is the last an act prints (kogaki#2103).
writeRs("001_p");
writePlan(join(plansDir, "001_p"), CHAIN);
rmSync(pageOf("001_p"));
const p = parseYaml(readFileSync(pFile, "utf8"), "p");
const bareRoles = run(["roles", "--plan", "1"]);
ok(
  bareRoles.status === 0 &&
    bareRoles.page?.split("\n").length === 1 &&
    bareRoles.page.includes("shared Role") &&
    !existsSync(pageOf("001_p")),
  `(p) an act over a plan with no shared Role drew a page, or did not end with the line naming it: ${bareRoles.page}`,
);

// (d) EACH REFUSAL OF A PLAN FILE: `check` exits 1 naming what it found.
writeRs("002_q");
const q = join(plansDir, "002_q");
const qFile = join(q, "document-plan.yaml");
for (const [label, plan, found] of [
  ["an order naming one RS twice", { order: ["a", "b", "a"], connect: ["b:evidence:a"] }, '`order` holds "a" twice'],
  ["a relation that is not listed", { connect: ["b:contrast:a"] }, "contrast"],
  [
    "a connection naming no Leg and no Stretch",
    { connect: ["zz:evidence:a"] },
    "zz is no Leg and no Stretch of the ReaderPath",
  ],
  ["a Satellite that is its own Nucleus", { connect: ["a:evidence:a"] }, "own Nucleus"],
  [
    "c the Satellite of two connections",
    { connect: ["b:evidence:a", "c:evidence:a", "c:background:b"] },
    "c is the Satellite of two",
  ],
  ["a and c the Satellite of none", { connect: ["b:evidence:a"] }, "a, c"],
  ["a:evidence:b beside b:evidence:a", { connect: ["a:evidence:b", "b:evidence:a"] }, "return to"],
]) {
  writePlan(q, plan);
  const r = run(["check", qFile]);
  ok(
    r.status === 1 && r.out.startsWith("refused: ") && r.out.includes(found),
    `(d) ${label}: check did not exit 1 naming ${JSON.stringify(found)}: ${r.status} ${r.out}${r.err}`,
  );
}

// (q) A CONNECTION JOINS TWO MEMBERS OF ONE STRETCH, OR TWO TOP-LEVEL STRETCHES (kogaki#2104): over a ReaderPath of
// `top_one` holding a and b, and `top_two` holding c and the Stretches `two_a` and `two_b`.
{
  const stretches = [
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
  ];
  const checked = (...connect) => {
    writePlan(q, { stretches, connect: ["b:evidence:a", ...connect] });
    return run(["check", qFile]);
  };
  const across = checked("c:evidence:a");
  ok(
    across.status === 1 && across.out.includes("c stands in Stretch 2 (top_two) and a in Stretch 1 (top_one)"),
    `(q) a connection whose ends stand in two Stretches was not refused naming both ends and both: ${across.out}`,
  );
  const unjoined = checked("two_a:elaboration:c", "top_two:background:top_one");
  ok(
    unjoined.status === 1 &&
      unjoined.out.includes("in Stretch 2 (top_two) the members c, two_b are each the Satellite of no connection"),
    `(q) a Stretch whose two members no connection joins was not refused: ${unjoined.out}`,
  );
  const joined = checked("two_a:elaboration:c", "two_b:elaboration:c", "top_two:background:top_one");
  ok(
    joined.status === 0 && joined.out.includes("top nucleus a\t"),
    `(q) connections between a Leg and a Stretch of one Stretch, and between two top-level Stretches, were refused: ${joined.out}`,
  );
}
writePlan(q, { ids: ["a", "c"], connect: ["c:evidence:a"] });
// AN ORDER NAMING AN RS FILE that stands only in another plan's rs/ is refused by the act that reads the files.
writeFileSync(join(rsOf("001_p"), "only_here.yaml"), stringifyYaml(rsFile("only_here", "lamp", "desk")));
writePlan(q, { ids: ["a", "only_here"], connect: ["only_here:evidence:a"] });
const elsewhere = run(["roles", "--plan", "2"]);
ok(
  elsewhere.status === 1 && elsewhere.out.includes("002_q/rs/only_here.yaml"),
  `(d) an order naming an RS file that stands only in another plan's rs/ was not refused: ${elsewhere.status} ${elsewhere.out}`,
);
rmSync(qFile);

// (e) THE READER: the written file, and two files it refuses.
const read = readDocumentPlan(pFile, "p");
ok(
  !read.error &&
    isDeepStrictEqual(read.plan.order, ["a", "b", "c"]) &&
    read.plan.connections.length === 2 &&
    read.top === "a",
  `(e) readDocumentPlan does not answer the order, the connections and the top Nucleus a: ${JSON.stringify(read)}`,
);
// The edited files stand in one folder.
const editedDir = join(root, "edited", "001_e");
mkdirSync(editedDir, { recursive: true });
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
ok(third.error?.includes("`title`"), `(e) a file with an eighth key is not refused: ${JSON.stringify(third)}`);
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
ok(!Object.hasOwn(p, "shared_roles"), `(h) a plan written with no shared Role carries shared_roles: ${Object.keys(p)}`);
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
  isDeepStrictEqual(Object.keys(ph), ["move_source", "stretches", "order", "connections", "shared_roles"]) &&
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
  u.status === 0 &&
    isDeepStrictEqual(Object.keys(parseYaml(pText(), "p")), ["move_source", "stretches", "order", "connections"]),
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
writePlan(q, { ids: ["a", "c"], connect: ["c:evidence:a"] });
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
const thirdPlan = run(["create", "--label", "r"]);
writeRs("003_r");
writePlan(join(plansDir, "003_r"), { ids: ["a", "c"], connect: ["c:evidence:a"] });
ok(
  thirdPlan.out.includes("plan: 003") && plans().includes("003_r"),
  `(m) a third create did not take the number after the highest standing: ${thirdPlan.out} ${plans()}`,
);

// (n) THE ROLE TREE: `tree add`, `tree attach`, `tree detach` and `tree remove` over a fourth plan of a, b and c whose shared
// Role `reader` holds a:r_1 and b:r_1; `tree add` under the name `reader` records where c mentions the shared Role;
// each refusal leaves the file as it was, and the last detach and remove leave no `role_tree`.
run(["create", "--label", "t"]);
writeRs("004_t");
writePlan(join(plansDir, "004_t"), CHAIN);
rmSync(pageOf("004_t"));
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
    isDeepStrictEqual(Object.keys(tPlan()), [
      "move_source",
      "stretches",
      "order",
      "connections",
      "shared_roles",
      "role_tree",
    ]),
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
  nShare.status === 0 &&
    isDeepStrictEqual(Object.keys(tPlan()), [
      "move_source",
      "stretches",
      "order",
      "connections",
      "shared_roles",
      "role_tree",
    ]),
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
  ) && isDeepStrictEqual(Object.keys(tPlan()), ["move_source", "stretches", "order", "connections", "shared_roles"]),
  `(n) the last detach and remove do not leave the plan with no role_tree: ${nDetachs.map((r) => r.out + r.err)} ${tText()}`,
);
const nKept = planText("# head\nrole_tree: 2\n# about later\nlater: 1\norder: 3\n", {
  role_tree: 2,
  later: 1,
  order: 5,
});
ok(
  nKept === "# head\nrole_tree: 2\n# about later\nlater: 1\norder: 5\n",
  `(n) the one changed key is not the one key written again: ${nKept}`,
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

// (p) EVERY ACT OVER A PLAN DRAWS ITS PAGE AGAIN (kogaki#2069): `share` draws the page
// and `tree add` leaves it newer than it was, each printing its path last; a refused act leaves its bytes as they were.
{
  const page = pageOf("004_t");
  const past = new Date(2000, 0, 1);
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
  run(["create", "--label", "e"]);
  writeRs("005_e");
  writePlan(join(plansDir, "005_e"), CHAIN);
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
    checked.status === 0 && detached.status === 0 && !readFileSync(uPath, "utf8").includes("It stands under it."),
    `(u) a file whose attachments carry holds is not read, or holds is written again: ${checked.status} ${checked.out} ${detached.status} ${detached.out}${detached.err} ${readFileSync(uPath, "utf8")}`,
  );
}

// (v) A SERIES IS A FOLDER OF PLANS WITH NUMBERS OF ITS OWN (kogaki#2131), over a plans folder of the case's own.
{
  const at = join(root, "series", "plans");
  const columns = join(at, "columns");
  const held = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
  const act = (...args) => run(args, at);
  act("create", "--label", "a");
  act("create", "--label", "x");
  const first = act("create", "--label", "a", "--series", "columns");
  ok(
    first.status === 0 &&
      first.out.split("\n")[1] === "plan: 001" &&
      isDeepStrictEqual(held(columns), ["001_a"]) &&
      isDeepStrictEqual(held(join(columns, "001_a")), ["document-plan.yaml", "dossier.html"]),
    `(v) create in a series that does not stand did not make columns/001_a holding its file and its page: ${first.status} ${first.out}${first.err} ${held(columns)}`,
  );
  const second = act("create", "--series", "columns", "--label", "c");
  ok(
    second.status === 0 && isDeepStrictEqual(held(columns), ["001_a", "002_c"]),
    `(v) a second create in the series did not make columns/002_c: ${second.status} ${second.out} ${held(columns)}`,
  );
  const again = act("create", "--label", "c", "--series", "columns");
  ok(
    again.status === 1 && again.out.includes("the label c is held by") && held(columns).length === 2,
    `(v) a label a plan of the series holds was not refused: ${again.status} ${again.out} ${held(columns)}`,
  );
  act("create", "--label", "d", "--series", "columns");
  const beside = act("create", "--label", "b");
  ok(
    beside.status === 0 && isDeepStrictEqual(held(at), ["001_a", "002_x", "003_b", "columns"]),
    `(v) create with no --series beside a series of three plans did not make 003_b: ${beside.status} ${beside.out} ${held(at)}`,
  );
  for (const name of ["Columns", "1st", "a_b", "", "../out"]) {
    const r = act("create", "--label", "z", "--series", name);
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
    writePlan(folder, { ids, connect: ids.slice(1).map((id, i) => `${id}:evidence:${ids[i]}`) });
    for (const id of ids) writeFileSync(join(folder, "rs", `${id}.yaml`), stringifyYaml(rsFile(id, "check", "runner")));
  }
  mkdirSync(join(root, "series", "move-sources", SOURCE), { recursive: true });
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

// (w) EVERY LINE OF A KEY AN ACT DOES NOT CHANGE STAYS BYTE FOR BYTE (kogaki#2134): over a sixth plan written by hand with
// comments, a folded Statement and quotes, its RS part between its other keys, `share`, `tree add` and `edit` leave each
// line that was there; taking the two added keys away gives back the file as it was.
{
  run(["create", "--label", "w"]);
  writeRs("006_w");
  const wPath = join(plansDir, "006_w", "document-plan.yaml");
  const text = `# A plan written by hand.
move_source: '${SOURCE}'   # the MoveSource

# The RS part.
order: [a, b]
connections:
  - satellite: b   # the second
    relation: evidence
    nucleus: a
# The ReaderPath.
stretches:
  - id: "s"
    title: 'S: one'
    holds:
      # The first Leg.
      - id: a
        statement: >-
          The a
          holds.
      - id: b
        statement: "The b holds."
closing_note: "A note."   # the last line
`;
  writeFileSync(wPath, text);
  const now = () => readFileSync(wPath, "utf8");
  const kept = () => {
    const held = now().split("\n");
    return text.split("\n").every((l) => {
      const at = held.indexOf(l);
      if (at >= 0) held.splice(0, at + 1);
      return at >= 0;
    });
  };
  const linesFile = join(root, "w-lines.txt");
  writeFileSync(linesFile, "reader: runner\n");
  for (const args of [
    ["share", "--plan", "6", "--name", "reader", "--member", "a:r_1", "--member", "b:r_1"],
    ["tree", "add", "--plan", "6", "--name", "host"],
    ["edit", "--plan", "6", "--file", linesFile],
  ]) {
    const r = run(args);
    ok(
      r.status === 0 && kept() && now() !== text,
      `(w) ${args.slice(0, 2).join(" ")} did not leave each line of the file as it was: ${r.status} ${r.out}${r.err}\n${now()}`,
    );
  }
  const keys = Object.keys(parseYaml(now(), "w"));
  ok(
    keys.join() === "move_source,order,connections,shared_roles,role_tree,stretches,closing_note",
    `(w) the two added keys do not follow the RS part they belong to: ${keys}`,
  );
  const last = [
    run(["tree", "detach", "--plan", "6", "--child", "a:r_2"]),
    run(["tree", "remove", "--plan", "6", "--name", "host"]),
    run(["unshare", "--plan", "6", "--name", "reader"]),
  ];
  ok(
    last.every((r) => r.status === 0) && now() === text,
    `(w) with the added keys taken away the file is not as it was: ${last.map((r) => r.out + r.err)}\n${now()}`,
  );
}

// (x) A PLAN WITH NO RS PART IS WHOLE (kogaki#2134): `check` passes it, and each act over the RS part is refused naming
// `order`; a shared Role or a connection beside no `order` is refused.
{
  run(["create", "--label", "x"]);
  const xPath = join(plansDir, "007_x", "document-plan.yaml");
  const before = readFileSync(xPath, "utf8");
  const checked = run(["check", xPath]);
  ok(
    checked.status === 0 && checked.out.includes("007_x/document-plan.yaml\tlegs 1\tno `order`"),
    `(x) check does not pass the plan create made: ${checked.status} ${checked.out}`,
  );
  const linesFile = join(root, "x-lines.txt");
  writeFileSync(linesFile, "a: b\n");
  for (const args of [
    ["share", "--name", "n", "--member", "a:r_1", "--member", "b:r_1"],
    ["unshare", "--name", "n"],
    ["roles"],
    ["tree", "add", "--name", "n"],
    ["tree", "remove", "--name", "n"],
    ["tree", "attach", "--child", "n", "--parent", "m"],
    ["tree", "detach", "--child", "n"],
    ["edit", "--file", linesFile],
  ]) {
    const r = run([...args, "--plan", "7"]);
    ok(
      r.status === 1 &&
        r.out.startsWith("refused: ") &&
        r.out.includes("holds no `order`") &&
        readFileSync(xPath, "utf8") === before,
      `(x) ${args.slice(0, 2).join(" ")} over a plan with no order was not refused naming it: ${r.status} ${r.out}${r.err}`,
    );
  }
  const noOrder = planOf(CHAIN);
  delete noOrder.order;
  writeFileSync(xPath, stringifyYaml(noOrder));
  const half = run(["check", xPath]);
  ok(
    half.status === 1 && half.out.includes("carries `connections` and no `order`"),
    `(x) check passes a file with connections and no order: ${half.status} ${half.out}`,
  );
  writeFileSync(xPath, before);
}

// (y) A FOLDER IN THE FORM BEFORE kogaki#2134 is refused in one line naming both files, by an act over the plan, by
// `check` of its file and by `check` of every folder, where it holds no document-plan.yaml too.
{
  const at = join(root, "old", "plans");
  const folder = join(at, "001_o");
  mkdirSync(folder, { recursive: true });
  const old = join(folder, "reader-path.yaml");
  writeFileSync(old, stringifyYaml({ move_source: SOURCE, stretches: stretchOf(["a"]) }));
  const said = `refused: the keys of ${old} now stand in document-plan.yaml\n`;
  const file = join(folder, "document-plan.yaml");
  const alone = run(["check"], at);
  writePlan(folder, CHAIN);
  for (const [label, r] of [
    ["check of every folder, the old file alone", alone],
    ["check of every folder", run(["check"], at)],
    ["check of its file", run(["check", file], at)],
    ["roles", run(["roles", "--plan", "1"], at)],
  ])
    ok(r.status === 1 && r.out === said, `(y) ${label} did not refuse the old form in one line: ${r.status} ${r.out}`);
}

// (z) WHAT THE REPOSITORY HOLDS (kogaki#2134): of a MoveSource's folder git tracks `.gitkeep` and ignores a Passage file,
// and no file under src/ names reader-path.yaml but the one line refusing the old form.
{
  // The pattern of .gitignore that decides a path: one opening `!` keeps it. git before 2.26 exits 0 for both.
  const decides = (path) =>
    spawnSync("git", ["check-ignore", "-v", "--no-index", path], { encoding: "utf8" })
      .stdout.split("\t")[0]
      .replace(/^.*?:\d+:/, "");
  ok(
    decides("move-sources/geopolitics/x.md") === "/move-sources/*/*" &&
      decides("move-sources/geopolitics/.gitkeep") === "!/move-sources/*/.gitkeep",
    "(z) git does not ignore a Passage file of a MoveSource, or ignores the .gitkeep of its folder",
  );
  const naming = readdirSync("src", { recursive: true })
    .filter((f) => /\.(mjs|js|json)$/.test(f))
    .flatMap((f) =>
      readFileSync(join("src", f), "utf8")
        .split("\n")
        .filter((l) => l.includes("reader-path.yaml"))
        .map(() => f),
    );
  ok(
    naming.join() === "document-plan/place.mjs",
    `(z) reader-path.yaml stands in more than one line of src/: ${naming}`,
  );
}

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`document-plan: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`document-plan: ${cases} case(s) pass`);
