// Case (t) of checks/check-dossier.sh, kept from the BriefPlanPlayground's cases (kogaki#2085): the part "RoleTree" of a plan's page, drawn by
// `renderReaderPathPage` (kogaki#2103) over three RS files, each a Leg naming no Passage, and a plan whose `role_tree` holds two Roles, one mention of the shared Role and
// three attachments: the graph of every Role beside the Legs table and the one table of Roles (kogaki#2105), and `show --plan` refused where an attachment names a Role its RS file does not hold. Run from the repository
// root; no model is called.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
// THE GRAPH'S PARTS (kogaki#2105): the nodes standing outside the box "not shared", the nodes inside it, each by its
// label, and the arrows by their two labels.
const shapeOf = (html) => {
  const graph = graphOf(html);
  const at = graph.indexOf("  subgraph not_shared[");
  const box = at < 0 ? "" : graph.slice(at, graph.indexOf("\n  end", at));
  const top = at < 0 ? graph : graph.slice(0, at);
  const labels = (text) => [...text.matchAll(/^ +(t\d+)\["([^"]*)"\]$/gm)].map((m) => [m[1], m[2]]);
  const label = new Map(labels(graph));
  return {
    graph,
    label,
    top: labels(top).map((n) => n[1]),
    box: labels(box).map((n) => n[1]),
    boxNamed: box.startsWith(`  subgraph not_shared["${sheet.NOT_SHARED_LABEL}"]`),
    arrows: [...graph.matchAll(/^ +(t\d+) --> (t\d+)$/gm)].map((m) => `${label.get(m[1])}>${label.get(m[2])}`),
    line: /<h2>RoleTree<\/h2><p class="line">([^<]*)<\/p>/.exec(html)?.[1],
  };
};
// THE GRAPH OF EVERY ROLE: host over reader and setting, the Role of c under reader by its own name, the shared Role
// edged in its colour, and the four Roles no statement shares and no Attachment names in the box "not shared".
const shape = shapeOf(part);
ok(
  shape.graph.startsWith("flowchart TD\n") &&
    isDeepStrictEqual(shape.top, ["host", "reader", "collection", "setting"]) &&
    isDeepStrictEqual(shape.arrows, ["host>reader", "reader>collection", "host>setting"]) &&
    shape.boxNamed &&
    isDeepStrictEqual(shape.box, ["document", "place", "skipped", "allowance"]) &&
    shape.graph.includes(
      `style ${[...shape.label].find((n) => n[1] === "reader")[0]} stroke:${sheet.SHARED_COLOURS[0]}`,
    ),
  `(t) the graph is not host over reader and setting with collection under reader, reader in its colour, and the four Roles not shared in their box: ${shape.graph}`,
);
ok(
  shape.line === sheet.roleCountLine(1, 4) && shape.line === "1 tree and 4 Roles that are not shared.",
  `(t) the line above the columns does not give 1 tree and 4 Roles not shared: ${shape.line}`,
);
// THE ONE TABLE OF ROLES below the two columns, in the graph's order: the tree, then the Roles not shared.
const tables = tablesOf(part);
ok(
  isDeepStrictEqual(
    tables.map((t) => t.heading),
    ["Roles"],
  ) && isDeepStrictEqual(tables[0].rows[0], HEAD),
  `(t) the part does not hold one table Roles with the four columns: ${JSON.stringify(tables)}`,
);
ok(
  isDeepStrictEqual(tables[0].rows.slice(1), [
    ["host", "", "", sheet.IN_NO_TEXT],
    [
      "reader",
      "host",
      "The reader works &lt;inside&gt; the host.",
      `r_1“walker” 1 · a | r_1“A check” 2 · b | “a walker” 3 · c · ${sheet.STATEMENT_ONLY}`,
    ],
    ["collection", "reader", "The suite is the reader's own.", "r_1“suite” 3 · c"],
    ["setting", "host", "The setting is where the host looks.", `“told to look” 2 · b · ${sheet.STATEMENT_ONLY}`],
    ["document", "", "", "r_2“a file” 1 · a"],
    ["place", "", "", "r_2“where it is told to look” 2 · b"],
    ["skipped", "", "", "r_3“A file” 2 · b"],
    ["allowance", "", "", "r_2“budget” 3 · c"],
  ]),
  `(t) the Roles are not one row each with the Role above, the Attachment's sentence escaped and every place the Role appears, the shared Role once: ${JSON.stringify(tables[0].rows)}`,
);
ok(
  part.includes(`<span class="swatch" style="background:${sheet.SHARED_COLOURS[0]}"></span>reader</td>`),
  `(t) the shared Role's row does not carry its colour: ${part}`,
);

// THREE TREES (kogaki#2105): the tree of host, a second tree of two Roles of the plan's own, the shared Role `thing`
// with no Attachment as a tree of one node, and the two Roles left not shared in the box.
const three = structuredClone(PLAN);
three.shared_roles.push({
  name: "thing",
  members: [
    { rs: "a", role: "r_2" },
    { rs: "b", role: "r_3" },
  ],
});
three.role_tree.roles.push({ name: "ground", mentions: [] }, { name: "field", mentions: [] });
three.role_tree.attachments.push({ child: "field", parent: "ground", holds: "The field lies on the ground." });
const threeShape = shapeOf(partOf(render(three)));
ok(
  isDeepStrictEqual(threeShape.top, ["host", "reader", "collection", "setting", "ground", "field", "thing"]) &&
    isDeepStrictEqual(threeShape.arrows, ["host>reader", "reader>collection", "host>setting", "ground>field"]) &&
    threeShape.boxNamed &&
    isDeepStrictEqual(threeShape.box, ["place", "allowance"]) &&
    threeShape.line === "3 trees and 2 Roles that are not shared.",
  `(t) two trees, a shared Role with no Attachment and two Roles not shared are not each drawn, with the arrows of both trees, the box of two and the line of 3 trees and 2 Roles: ${threeShape.graph} ${threeShape.line}`,
);

// TWO ROLES OF ONE NAME each carry the position of their RS file after the name.
const named = structuredClone(FILES);
named.b.roles[2].abstraction.name = "document";
const namedPart = partOf(
  pageOver(PLAN, new Map(Object.entries(named).map(([n, record]) => [n, { record, apex: record.relations[0] }]))),
);
ok(
  isDeepStrictEqual(shapeOf(namedPart).box, ["document · 1", "place", "document · 2", "allowance"]),
  `(t) two Roles of one name do not each carry their RS file's position: ${shapeOf(namedPart).box}`,
);

// A PLAN WITH NO `role_tree`: the graph is drawn, one node for each Role, the shared Role once, and no line says no Role
// stands under another.
const bare = partOf(render({ ...PLAN, role_tree: undefined }));
const bareShape = shapeOf(bare);
ok(
  bare.includes('class="mermaid"') &&
    !bare.includes("The plan puts no Role under another.") &&
    isDeepStrictEqual(bareShape.top, ["reader"]) &&
    isDeepStrictEqual(bareShape.box, ["document", "place", "skipped", "collection", "allowance"]) &&
    bareShape.arrows.length === 0 &&
    bareShape.line === "1 tree and 5 Roles that are not shared.",
  `(t) a plan with no role_tree does not draw one node for each Role: ${bare}`,
);

// THE LEGS TABLE beside the graph: one row for each Leg in reading order, carrying the nodes of its RS file's Roles, a
// member of a shared Role as that shared Role's node.
const legRowsOf = (html, label) =>
  [...html.matchAll(/<tr tabindex="0" data-nodes="([^"]*)"><td>([^<]*)<\/td><td>([^<]*)<\/td>/g)].map((m) => ({
    number: m[2],
    stretch: m[3],
    nodes: m[1]
      .split(" ")
      .filter(Boolean)
      .map((n) => label.get(n)),
  }));
const wantNodes = (plan, label) => {
  const sharedOf = new Map(
    (plan.shared_roles || []).flatMap((s) => s.members.map((m) => [`${m.rs}:${m.role}`, s.name])),
  );
  const nodeOf = new Map([...label].map(([id, l]) => [l, id]));
  const rsLabel = (rs, r) => {
    const own = r.abstraction.name;
    return nodeOf.has(own) ? own : `${own} · ${PLAN.order.indexOf(rs) + 1}`;
  };
  return legs.map((l) => ({
    number: String(l.number),
    stretch: "1",
    nodes: [...new Set(FILES[l.id].roles.map((r) => sharedOf.get(`${l.id}:${r.id}`) ?? rsLabel(l.id, r)))],
  }));
};
for (const [plan, name] of [
  [PLAN, "the plan"],
  [three, "the plan of three trees"],
]) {
  const html = partOf(render(plan));
  const got = legRowsOf(html, shapeOf(html).label);
  ok(
    isDeepStrictEqual(got, wantNodes(plan, shapeOf(html).label)),
    `(t) over ${name} the rows of the Legs table do not carry the nodes of their Leg's Roles: ${JSON.stringify(got)}`,
  );
}

// THE FUNCTION THE PAGE'S SCRIPT CALLS: the nodes a row names, in the graph's order, an id the graph lacks left out.
ok(
  isDeepStrictEqual(sheet.nodesToMark("t3 t1", ["t0", "t1", "t2", "t3"]), ["t1", "t3"]) &&
    isDeepStrictEqual(sheet.nodesToMark("  t2   t9 t2 ", ["t0", "t1", "t2"]), ["t2"]) &&
    isDeepStrictEqual(sheet.nodesToMark("", ["t0"]), []) &&
    isDeepStrictEqual(sheet.nodesToMark(undefined, ["t0"]), []) &&
    isDeepStrictEqual(sheet.nodesToMark("t0", []), []),
  "(t) nodesToMark does not give the nodes a row names in the graph's order, leaving out what the graph lacks",
);
ok(
  page.includes(`const nodesToMark=${sheet.nodesToMark.toString()};`) &&
    page.includes("nodesToMark(tr?tr.dataset.nodes:"),
  "(t) the page's script does not hold nodesToMark and call it with a row's nodes",
);
ok(!readFileSync("src/dossier.mjs", "utf8").includes("deepestTree"), "(t) src/dossier.mjs still holds deepestTree");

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
