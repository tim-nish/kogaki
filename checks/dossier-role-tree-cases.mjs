// Case (t) of checks/check-dossier.sh, kept from the BriefPlanPlayground's cases (kogaki#2085): the part "RoleTree" of a plan's page, drawn by
// `renderReaderPathPage` (kogaki#2103) over three RS files, each a Leg naming no Passage, and a plan whose `role_tree` holds two Roles, one mention of the shared Role and
// three attachments: the graph of the deepest tree and the two tables of Roles, and `show --plan` refused where an attachment names a Role its RS file does not hold. Run from the repository
// root; no model is called.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
const load = (p) => import(pathToFileURL(join(resolve("."), p)).href);
const sheet = await load("src/dossier.mjs");
const { stringifyYaml } = await load("src/yaml.mjs");

// THE RS FILES, in the engine's form: `a:r_2` and `b:r_3` carry the same words but for their case.
const role = (id, name, words) => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text: "S1", words: [words], attributes: [] }],
});
const pair = (between, holds, words) => ({
  id: "c_1",
  between,
  abstraction: { name: "meets", holds },
  target: [{ text: "S1", words: [words] }],
});
const rs = (text, roles, words) => ({
  sources: [{ id: "S1", text }],
  roles,
  relations: [pair(["r_1", "r_2"], "The {r_1} meets the {r_2}.", words)],
  considered: [],
  rests_on: [],
});
const FILES = {
  a: rs(
    "A walker skips a file a team owns.",
    [role("r_1", "traverser", "walker"), role("r_2", "document", "a file")],
    "skips",
  ),
  b: rs(
    "A check runs where it is told to look. A file stays green.",
    [
      role("r_1", "inspector", "A check"),
      role("r_2", "place", "where it is told to look"),
      role("r_3", "skipped", "A file"),
    ],
    "runs",
  ),
  c: rs(
    "A suite has a budget a walker set.",
    [role("r_1", "collection", "suite"), role("r_2", "allowance", "budget")],
    "has",
  ),
};
// `b:r_3` stands in no Relation of this fixture, which the page does not read for.
const records = new Map(Object.entries(FILES).map(([n, record]) => [n, { record, apex: record.relations[0] }]));
const HOLDS = "The reader works <inside> the host.";
const PLAN = {
  order: ["a", "b", "c"],
  connections: [
    { satellite: "b", relation: "evidence", nucleus: "a" },
    { satellite: "c", relation: "background", nucleus: "b" },
  ],
  shared_roles: [
    {
      name: "reader",
      members: [
        { rs: "a", role: "r_1" },
        { rs: "b", role: "r_1" },
      ],
    },
  ],
  role_tree: {
    roles: [
      { name: "host", mentions: [] },
      { name: "setting", mentions: [{ rs: "b", words: "told to look" }] },
      { name: "reader", mentions: [{ rs: "c", words: "a walker" }] },
    ],
    attachments: [
      { child: "reader", parent: "host", holds: HOLDS },
      { child: "c:r_1", parent: "reader", holds: "The suite is the reader's own." },
      { child: "setting", parent: "host", holds: "The setting is where the host looks." },
    ],
  },
};
// THE READERPATH the page is drawn over: one Stretch holding a Leg for each RS of the plan, none written yet
// (kogaki#2104).
const legs = ["a", "b", "c"].map((id, i) => ({
  kind: "leg",
  id,
  statement: FILES[id].sources[0].text,
  passage: null,
  number: i + 1,
  stretch: "1",
  top: 0,
}));
const RP = {
  stretches: [{ kind: "stretch", id: "only", label: "1", title: "Only", top: 0, depth: 0, members: legs }],
  legs,
  tops: [{ title: "Only", legs }],
};
const pageOver = (plan, recs) =>
  sheet.renderReaderPathPage({
    name: "001_p",
    plan,
    rp: RP,
    legs: legs.map((leg) => ({
      leg,
      state: "to be written",
      reason: "no Passage is chosen",
      chosen: null,
      passage: null,
    })),
    records: recs,
    missing: null,
    served: { ok: true, units: new Map() },
  });
const render = (plan) => pageOver(plan, records);
const partOf = (html) => {
  const at = html.indexOf("<h2>RoleTree</h2>");
  return at < 0 ? "" : html.slice(at, html.indexOf("<h2>Legs</h2>"));
};
// The graph's text as the part prints it, its quotes and arrows read back.
const graphOf = (html) =>
  (/<div class="mermaid">(.*?)<\/div>/s.exec(html)?.[1] ?? "").replace(/&quot;/g, '"').replace(/&gt;/g, ">");
// Each table of the part under its heading: the head's cells, then each row's, with the tags taken out.
const tablesOf = (html) =>
  [...html.matchAll(/<h3>([^<]*)<\/h3><div class="role-tree-roles"><table>(.*?)<\/table>/gs)].map((m) => ({
    heading: m[1],
    rows: [...m[2].matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((r) =>
      [...r[1].matchAll(/<t[hd]>(.*?)<\/t[hd]>/gs)].map((c) => c[1].replace(/<br>/g, " | ").replace(/<[^>]+>/g, "")),
    ),
  }));
const HEAD = ["Role", "attached under", "the Attachment in words", "appears as"];

const page = render(PLAN);
const part = partOf(page);
const h2 = [...page.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
ok(
  isDeepStrictEqual(h2, ["ReaderPath", "Shared Roles", "RoleTree", "Legs", "Draft", "Units"]) && part !== "",
  `(t) the part RoleTree does not stand between Shared Roles and Legs: ${h2}`,
);
// THE GRAPH is the deepest tree alone: host over reader and setting, the Role of c under reader by its own name, the
// shared Role edged in its colour, and no Role that stands outside the tree.
const graph = graphOf(part);
const nodes = [...graph.matchAll(/^ {2}(t\d+)\["([^"]*)"\]$/gm)].map((m) => [m[2], m[1]]);
const idOf = new Map(nodes);
const arrows = [...graph.matchAll(/^ {2}(t\d+) --> (t\d+)$/gm)].map((m) => `${m[1]}>${m[2]}`);
ok(
  graph.startsWith("flowchart TD\n") &&
    isDeepStrictEqual(
      nodes.map((n) => n[0]),
      ["host", "reader", "collection", "setting"],
    ) &&
    isDeepStrictEqual(
      arrows,
      [
        ["host", "reader"],
        ["reader", "collection"],
        ["host", "setting"],
      ].map(([x, y]) => `${idOf.get(x)}>${idOf.get(y)}`),
    ) &&
    graph.includes(`style ${idOf.get("reader")} stroke:${sheet.SHARED_COLOURS[0]}`),
  `(t) the graph is not host over reader and setting with collection under reader, reader in its colour: ${graph}`,
);
// THE TWO TABLES: the Roles in the graph in the tree's order, then the Roles outside it, one row for each Role.
const tables = tablesOf(part);
ok(
  isDeepStrictEqual(
    tables.map((t) => t.heading),
    ["Roles in the graph", "Roles outside the graph"],
  ) && tables.every((t) => isDeepStrictEqual(t.rows[0], HEAD)),
  `(t) the part does not hold the two tables under their headings with the four columns: ${JSON.stringify(tables)}`,
);
const [inside, outside] = tables.map((t) => t.rows.slice(1));
ok(
  isDeepStrictEqual(inside, [
    ["host", "", "", sheet.IN_NO_TEXT],
    [
      "reader",
      "host",
      "The reader works &lt;inside&gt; the host.",
      `r_1“walker” 1 · a | r_1“A check” 2 · b | “a walker” 3 · c · ${sheet.STATEMENT_ONLY}`,
    ],
    ["collection", "reader", "The suite is the reader's own.", "r_1“suite” 3 · c"],
    ["setting", "host", "The setting is where the host looks.", `“told to look” 2 · b · ${sheet.STATEMENT_ONLY}`],
  ]),
  `(t) the Roles in the graph are not one row each with the Role above, the Attachment's sentence escaped and every place the Role appears, the shared Role once: ${JSON.stringify(inside)}`,
);
ok(
  isDeepStrictEqual(inside.length && outside, [
    ["document", "", "", "r_2“a file” 1 · a"],
    ["place", "", "", "r_2“where it is told to look” 2 · b"],
    ["skipped", "", "", "r_3“A file” 2 · b"],
    ["allowance", "", "", "r_2“budget” 3 · c"],
  ]),
  `(t) the Roles outside the graph are not the four Roles no Attachment names: ${JSON.stringify(outside)}`,
);
ok(
  part.includes(`<span class="swatch" style="background:${sheet.SHARED_COLOURS[0]}"></span>reader</td>`),
  `(t) the shared Role's row does not carry its colour: ${part}`,
);

// TWO TREES: the graph draws the one with the longer chain, and the other's Roles stand outside it with their Role
// above and their sentence.
const two = structuredClone(PLAN);
two.role_tree.attachments.push({ child: "a:r_2", parent: "b:r_2", holds: "A file lies in a place." });
const twoPart = partOf(render(two));
const twoOutside = tablesOf(twoPart)[1].rows.slice(1);
ok(
  !graphOf(twoPart).includes('"place"') &&
    isDeepStrictEqual(twoOutside.slice(0, 2), [
      ["place", "", "", "r_2“where it is told to look” 2 · b"],
      ["document", "place", "A file lies in a place.", "r_2“a file” 1 · a"],
    ]),
  `(t) with a second, shorter tree the graph does not leave it out, or its Roles are not outside with their Role above: ${graphOf(twoPart)} ${JSON.stringify(twoOutside)}`,
);
const picked = sheet.deepestTree([
  { name: "x", parent: null, children: [{ name: "x1", children: [] }] },
  { name: "y", parent: null, children: [{ name: "y1", children: [{ name: "y2", children: [] }] }] },
  { name: "z", parent: null, children: [] },
]);
ok(
  picked?.name === "y" && sheet.deepestTree([{ name: "z", parent: null, children: [] }]) === null,
  `(t) deepestTree does not pick the root with the longest chain, or picks one where no Role stands under another: ${picked?.name}`,
);
// TWO ROLES OF ONE NAME each carry the position of their RS file after the name.
const named = structuredClone(FILES);
named.b.roles[2].abstraction.name = "document";
const namedPart = partOf(
  pageOver(PLAN, new Map(Object.entries(named).map(([n, record]) => [n, { record, apex: record.relations[0] }]))),
);
const namedOutside = tablesOf(namedPart)[1]
  .rows.slice(1)
  .map((r) => r[0]);
ok(
  isDeepStrictEqual(namedOutside, ["document · 1", "place", "document · 2", "allowance"]),
  `(t) two Roles of one name do not each carry their RS file's position: ${namedOutside}`,
);

// A PLAN WITH NO `role_tree`: one line says no Role stands under another, no graph is drawn, and one table "Roles"
// holds every Role, the shared Role once.
const bare = partOf(render({ ...PLAN, role_tree: undefined }));
const bareTables = tablesOf(bare);
ok(
  bare.includes(sheet.NO_ATTACHMENT_LINE) &&
    !bare.includes('class="mermaid"') &&
    isDeepStrictEqual(
      bareTables.map((t) => t.heading),
      ["Roles"],
    ) &&
    isDeepStrictEqual(
      bareTables[0].rows.slice(1).map((r) => r[0]),
      ["reader", "document", "place", "skipped", "collection", "allowance"],
    ),
  `(t) a plan with no role_tree does not say so and list every Role once in one table: ${bare}`,
);

// `show --plan` REFUSED: an attachment naming a Role its RS file does not hold exits 1 naming it and writes no page.
const root = mkdtempSync(join(tmpdir(), "role-tree-page-"));
mkdirSync(join(root, "plans", "001_p", "rs"), { recursive: true });
const held = structuredClone(FILES);
held.b.roles.pop();
for (const [n, record] of Object.entries(held))
  writeFileSync(join(root, "plans", "001_p", "rs", `${n}.yaml`), stringifyYaml(record));
writeFileSync(
  join(root, "plans", "001_p", "reader-path.yaml"),
  stringifyYaml({
    stretches: [{ id: "only", title: "Only", holds: legs.map((l) => ({ id: l.id, statement: l.statement })) }],
  }),
);
const planFile = join(root, "plans", "001_p", "document-plan.yaml");
const show = (plan) => {
  writeFileSync(planFile, stringifyYaml(plan));
  return spawnSync(process.execPath, ["src/dossier.mjs", "show", "--plan", planFile], {
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env, KOGAKI_RS_UNITS: join(root, "no-units.json") },
  });
};
const unheld = structuredClone(PLAN);
unheld.role_tree.attachments[1].child = "c:r_9";
const refused = show(unheld);
ok(
  refused.status === 1 &&
    refused.stderr.includes("c:r_9 names a Role the RS c does not hold") &&
    !existsSync(join(root, "plans", "001_p", "dossier.html")),
  `(t) show --plan over an attachment naming c:r_9 does not exit 1 naming it with no page written: ${refused.status} ${refused.stdout}${refused.stderr}`,
);
const drawn = show(PLAN);
ok(
  drawn.status === 0 && existsSync(join(root, "plans", "001_p", "dossier.html")),
  `(t) show --plan over the plan with its RoleTree does not write the page: ${drawn.status} ${drawn.stdout}${drawn.stderr}`,
);
rmSync(root, { recursive: true, force: true });

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`dossier role tree: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`dossier role tree: ok, ${cases} case(s)`);
