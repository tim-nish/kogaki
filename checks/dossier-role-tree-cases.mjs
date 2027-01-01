// Case (t) of checks/check-dossier.sh, kept from the BriefPlanPlayground's cases (kogaki#2085): the part "RoleTree" of a plan's page, drawn by
// `renderReaderPathPage` (kogaki#2103) over three RS files, each a Leg naming no Passage, and a plan whose `role_tree` holds two Roles, one mention of the shared Role and
// three attachments: the graph of every Role beside the Legs table (kogaki#2105), the one table of Roles in the part
// Roles, the marking between the rows and the nodes and the marked words (kogaki#2110), and `show --plan` refused where
// an attachment names a Role its RS file does not hold. Run from the repository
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
  return at < 0 ? "" : html.slice(at, html.indexOf("<h2>Roles</h2>"));
};
// The graph's text as the part prints it, its quotes and arrows read back.
const graphOf = (html) =>
  (/<div class="mermaid">(.*?)<\/div>/s.exec(html)?.[1] ?? "").replace(/&quot;/g, '"').replace(/&gt;/g, ">");
// The part Roles (kogaki#2110).
const rolesPartOf = (html) => {
  const at = html.indexOf('<section class="card" id="roles">');
  return at < 0 ? "" : html.slice(at, html.indexOf("</section>", at));
};
// Each table of a part: the head's cells, then each row's with its id, the tags taken out.
const tablesOf = (html) =>
  [...html.matchAll(/<table>(.*?)<\/table>/gs)].map((m) => ({
    rows: [...m[1].matchAll(/<tr([^>]*)>(.*?)<\/tr>/gs)].map((r) => ({
      id: /id="([^"]*)"/.exec(r[1])?.[1] ?? null,
      cells: [...r[2].matchAll(/<t[hd]>(.*?)<\/t[hd]>/gs)].map((c) =>
        c[1].replace(/<br>/g, " | ").replace(/<[^>]+>/g, ""),
      ),
    })),
  }));
const HEAD = ["Role", "attached under", "appears as"];

const page = render(PLAN);
const part = partOf(page);
const h2 = [...page.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
ok(
  isDeepStrictEqual(h2, ["ReaderPath", "RoleTree", "Roles", "Legs", "Draft", "Units"]) && part !== "",
  `(t) the part RoleTree does not stand between ReaderPath and Roles: ${h2}`,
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
// THE ONE TABLE OF ROLES (kogaki#2110), in the part Roles: one row for each node of the graph in the graph's order, the
// Role, the Role above and every place it appears with the Leg's number and id; no Role id and no Attachment's sentence.
const tables = tablesOf(rolesPartOf(page));
ok(
  tables.length === 1 && isDeepStrictEqual(tables[0].rows[0].cells, HEAD),
  `(t) the part Roles does not hold one table with the three columns: ${JSON.stringify(tables)}`,
);
ok(
  isDeepStrictEqual(
    tables[0]?.rows.slice(1).map((r) => r.cells),
    [
      ["host", "", sheet.IN_NO_TEXT],
      ["reader", "host", `“walker” 1 · a | “A check” 2 · b | “a walker” 3 · c · ${sheet.STATEMENT_ONLY}`],
      ["collection", "reader", "“suite” 3 · c"],
      ["setting", "host", `“told to look” 2 · b · ${sheet.STATEMENT_ONLY}`],
      ["document", "", "“a file” 1 · a"],
      ["place", "", "“where it is told to look” 2 · b"],
      ["skipped", "", "“A file” 2 · b"],
      ["allowance", "", "“budget” 3 · c"],
    ],
  ),
  `(t) the Roles are not one row each with the Role above and every place the Role appears, the shared Role once: ${JSON.stringify(tables[0]?.rows)}`,
);
ok(
  rolesPartOf(page).includes(`<span class="swatch" style="background:${sheet.SHARED_COLOURS[0]}"></span>reader</td>`),
  `(t) the shared Role's row does not carry its colour: ${rolesPartOf(page)}`,
);
ok(
  !/<table>/.test(part.replace(/<div class="leg-rows">.*?<\/table>/s, "")) &&
    ![
      HOLDS,
      "The reader works &lt;inside&gt; the host.",
      "The suite is the reader's own.",
      "The setting is where",
    ].some((t) => page.includes(t)),
  "(t) the part RoleTree holds a table of Roles, or the page prints the sentence of an Attachment",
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
// OVER THE PLAN OF THREE TREES (kogaki#2110): the rows of the part Roles are the graph's nodes, each once, in the graph's
// order -- the shared Role with no Attachment, the Roles standing only in the tree and the two not shared among them --
// and the page holds no heading "Shared Roles" and no heading "Roles not shared".
const threePage = render(three);
const graphOrder = [...threeShape.graph.matchAll(/^ +(t\d+)\["[^"]*"\]$/gm)].map((m) => m[1]);
const threeRows = tablesOf(rolesPartOf(threePage))[0]?.rows.slice(1) ?? [];
ok(
  isDeepStrictEqual(
    threeRows.map((r) => r.id),
    graphOrder.map(sheet.roleAnchor),
  ) &&
    isDeepStrictEqual(
      threeRows.map((r) => r.cells[0]),
      graphOrder.map((id) => threeShape.label.get(id)),
    ) &&
    new Set(graphOrder).size === graphOrder.length &&
    ["thing", "ground", "field", "place", "allowance"].every((n) => threeRows.some((r) => r.cells[0] === n)) &&
    !threePage.includes(">Shared Roles<") &&
    !threePage.includes(">Roles not shared<"),
  `(t) the rows of the part Roles are not the graph's nodes once each in its order: ${JSON.stringify(threeRows)} ${graphOrder}`,
);
// EVERY NODE'S DOUBLE CLICK goes to its row: the anchor `roleAnchor` gives each node of the graph stands once on the
// page, and the page's script sends a double click on a node there.
ok(
  graphOrder.every((id) => threePage.split(`id="${sheet.roleAnchor(id)}"`).length === 2) &&
    threePage.includes(`const roleAnchor=${sheet.roleAnchor.toString()};`) &&
    threePage.includes('addEventListener("dblclick",') &&
    threePage.includes('location.hash="#"+roleAnchor(idOf(g))'),
  "(t) not every node of the graph names the anchor of one row of the part Roles as the target of its double click",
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

// THE MARKED WORDS (kogaki#2110): a shared Role's words carry its name as their pointer text, a Role not shared the
// label of its node, two of one name telling their Leg apart; none carries a subscript.
const marksOf = (html) =>
  [...html.matchAll(/<mark[^>]*title="([^"]*)"[^>]*>([^<]*)<\/mark>/g)].map((m) => `${m[2]}=${m[1]}`);
const namedPage = pageOver(
  PLAN,
  new Map(Object.entries(named).map(([n, record]) => [n, { record, apex: record.relations[0] }])),
);
const legRowsHtml = (html) => /<div class="leg-rows">(.*?)<\/table>/s.exec(html)?.[1] ?? "";
ok(
  isDeepStrictEqual(marksOf(legRowsHtml(namedPage)), [
    "walker=reader",
    "a file=document · 1",
    "A check=reader",
    "where it is told to look=place",
    "A file=document · 2",
    "suite=collection",
    "budget=allowance",
  ]) && !namedPage.includes("<sub>"),
  `(t) the marked words do not carry the shared Role's name or their node's label, with no subscript: ${marksOf(namedPage)}`,
);

// THE DISCARDED TOP RELATIONS FOLDED (kogaki#2110): a card whose RS file names some holds them inside a folded element
// whose summary is "Discarded top Relations", and under no heading.
{
  const withDiscarded = structuredClone(FILES);
  withDiscarded.a.discarded = [
    { name: "owns", depth: 1, sentence: "A team owns a file.", roles: [], words: ["owns"], under: [], why: "Aside." },
  ];
  const card = (
    /<article class="rs-card" id="leg-a">(.*?)<\/article>/s.exec(
      pageOver(
        PLAN,
        new Map(Object.entries(withDiscarded).map(([n, record]) => [n, { record, apex: record.relations[0] }])),
      ),
    )?.[1] ?? ""
  ).replace(/\n/g, " ");
  ok(
    /<details class="discarded"><summary>Discarded top Relations<\/summary>.*A team owns a file\..*<\/table><\/details>/.test(
      card,
    ) &&
      !card.includes("<h4>Discarded top Relations</h4>") &&
      !card.includes("<details open"),
    `(t) a card's discarded top Relations do not stand in a folded element summed up "Discarded top Relations": ${card}`,
  );
}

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
  [
    ...html.matchAll(/<tr tabindex="0" data-nodes="([^"]*)" data-colours="[^"]*"><td>([^<]*)<\/td><td>([^<]*)<\/td>/g),
  ].map((m) => ({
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

// EACH ROW NAMES ITS SHARED NODES WITH THEIR COLOURS (kogaki#2110), apart from the nodes that are not shared.
{
  const html = partOf(render(three));
  const label = shapeOf(html).label;
  const got = [...html.matchAll(/data-nodes="([^"]*)" data-colours="([^"]*)"/g)].map((m) => [
    m[1]
      .split(" ")
      .filter(Boolean)
      .map((n) => label.get(n)),
    m[2]
      .split(" ")
      .filter(Boolean)
      .map((p) => `${label.get(p.split("=")[0])}=${p.split("=")[1]}`),
  ]);
  const [c0, c1] = sheet.SHARED_COLOURS;
  ok(
    isDeepStrictEqual(got, [
      [
        ["reader", "thing"],
        [`reader=${c0}`, `thing=${c1}`],
      ],
      [
        ["reader", "place", "thing"],
        [`reader=${c0}`, `thing=${c1}`],
      ],
      [["collection", "allowance"], []],
    ]),
    `(t) the rows of the Legs table do not name their shared nodes with their colours apart: ${JSON.stringify(got)}`,
  );
}

// THE FUNCTION THE PAGE'S SCRIPT CALLS TO CHOOSE A NODE'S MARKING from a row (kogaki#2110): a shared node its colour, a
// node not shared the lighter marking, any other node dimmed.
ok(
  isDeepStrictEqual(sheet.nodeMarking("t0", "t0 t3", "t0=#8dd3c7"), { fill: "#8dd3c7" }) &&
    isDeepStrictEqual(sheet.nodeMarking("t3", "t0 t3", "t0=#8dd3c7"), { light: true }) &&
    isDeepStrictEqual(sheet.nodeMarking("t1", "t0 t3", "t0=#8dd3c7"), { dim: true }) &&
    isDeepStrictEqual(sheet.nodeMarking("t1", "", ""), { dim: true }) &&
    isDeepStrictEqual(sheet.nodeMarking("t1", undefined, undefined), { dim: true }),
  "(t) nodeMarking does not fill a shared node with its colour, make a node not shared lighter and dim any other",
);
// THE ROWS A NODE KEEPS LIT: the rows that carry it, and none for a node no row carries.
ok(
  isDeepStrictEqual(sheet.rowsCarrying("t1", ["t0 t1", "t2", "t1 t3", ""]), [0, 2]) &&
    isDeepStrictEqual(sheet.rowsCarrying("t9", ["t0 t1", "t2"]), []) &&
    isDeepStrictEqual(sheet.rowsCarrying("t1", ["t11", "t10 t1"]), [1]),
  "(t) rowsCarrying does not give the rows carrying a node, and none for a node no row carries",
);
// THE ONE KEPT STATE FOR ROWS AND NODES: a click on a node after a row replaces the row's marking, and the reverse; a
// click outside both keeps nothing, dims no row and marks or dims no node.
{
  const rows = [
    { nodes: "t0 t1", colours: "t0=#8dd3c7" },
    { nodes: "t2", colours: "" },
  ];
  const ids = ["t0", "t1", "t2"];
  const onRow = sheet.nextKept(null, { row: 0 });
  const onNode = sheet.nextKept(onRow, { node: "t2" });
  const backToRow = sheet.nextKept(onNode, { row: 0 });
  const cleared = sheet.nextKept(backToRow, null);
  ok(
    isDeepStrictEqual(onNode, { node: "t2" }) &&
      isDeepStrictEqual(sheet.markingView(onNode, rows, ids), {
        rows: ["dim", ""],
        nodes: [{ dim: true }, { dim: true }, { hit: true }],
      }),
    "(t) a click on a node after a click on a row does not replace the row's marking with the node's",
  );
  ok(
    isDeepStrictEqual(backToRow, { row: 0 }) &&
      isDeepStrictEqual(sheet.markingView(backToRow, rows, ids), {
        rows: ["on", ""],
        nodes: [{ fill: "#8dd3c7" }, { light: true }, { dim: true }],
      }),
    "(t) a click on a row after a click on a node does not replace the node's marking with the row's",
  );
  ok(
    cleared === null &&
      sheet.nextKept({ node: "t1" }, null) === null &&
      isDeepStrictEqual(sheet.markingView(cleared, rows, ids), { rows: ["", ""], nodes: [{}, {}, {}] }) &&
      sheet.nextKept({ node: "t1" }, { node: "t1" }) === null &&
      sheet.nextKept({ row: 1 }, { row: 1 }) === null,
    "(t) a click outside the rows and the nodes leaves a state kept, a row dimmed or a node marked or dimmed",
  );
}
ok(
  ["nodeMarking", "rowsCarrying", "nextKept", "markingView"].every((f) =>
    page.includes(`const ${f}=${sheet[f].toString()};`),
  ) &&
    page.includes("markingView(state,rows.map(") &&
    page.includes("kept=nextKept(kept,clicked)"),
  "(t) the page's script does not hold the marking functions and keep one state through nextKept",
);
ok(!readFileSync("src/dossier.mjs", "utf8").includes("deepestTree"), "(t) src/dossier.mjs still holds deepestTree");

// `show --plan` REFUSED: an attachment naming a Role its RS file does not hold exits 1 naming it and writes no page.
const root = mkdtempSync(join(tmpdir(), "role-tree-page-"));
mkdirSync(join(root, "plans", "001_p", "rs"), { recursive: true });
mkdirSync(join(root, "move-sources", "fixture_source"), { recursive: true });
const held = structuredClone(FILES);
held.b.roles.pop();
for (const [n, record] of Object.entries(held))
  writeFileSync(join(root, "plans", "001_p", "rs", `${n}.yaml`), stringifyYaml(record));
writeFileSync(
  join(root, "plans", "001_p", "reader-path.yaml"),
  stringifyYaml({
    move_source: "fixture_source",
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

// THE EDITOR OF THE ROLES (kogaki#2114), over the page drawn for PLAN: the functions its script calls, the panel, the
// record, what the RoleTree part shows for a state, and the lines Copy writes given to `edit`.
{
  const editor = await load("src/dossier/editor.mjs");
  const lines = await load("src/document-plan/role-lines.mjs");
  ok(
    page.includes(`const applyRoleLine=${lines.applyRoleLine.toString()};`) &&
      page.includes(`const roleNodesOf=${lines.roleNodesOf.toString()};`) &&
      page.includes(`const recordApply=${editor.recordApply.toString()};`),
    "(t) the page's script does not hold the function a line is applied with as its module holds it",
  );
  const panelAt = page.indexOf('<div class="role-editor"');
  const panel = page.slice(panelAt, page.indexOf('<script type="application/json"', panelAt));
  const sections = [...page.matchAll(/<section[\s\S]*?<\/section>/g)].map((m) => [m.index, m.index + m[0].length]);
  ok(
    panelAt > 0 && sections.every(([from, to]) => panelAt < from || panelAt > to) && !/<h\d/.test(panel),
    `(t) the panel stands inside a part or holds a heading: ${panel}`,
  );
  const nav = /<details class="page-nav"[\s\S]*?<\/details>/.exec(page)?.[0] ?? "";
  const hrefs = [...nav.matchAll(/href="#([^"]*)"/g)].map((m) => m[1]);
  ok(
    hrefs.length > 1 &&
      isDeepStrictEqual(hrefs, ["top", ...sheet.PLAN_PARTS.map(sheet.sectionAnchor)]) &&
      !nav.includes("role-editor"),
    `(t) the control that jumps to a part holds a link to the panel: ${hrefs}`,
  );
  const d = JSON.parse(/<script type="application\/json" id="role-lines-data">(.*?)<\/script>/s.exec(page)[1]);
  // The record's own functions.
  const once = editor.recordApply(editor.emptyRecord(), d.state, d.data, "host: document");
  const no = editor.recordApply(once.record, d.state, d.data, "ghost = host");
  ok(
    isDeepStrictEqual(once.record, { lines: ["host: document"], undone: [] }) &&
      no.refusal &&
      !no.record &&
      isDeepStrictEqual(once.record.lines, ["host: document"]),
    `(t) an applied line is not recorded, or a refused one is: ${JSON.stringify(once)} ${JSON.stringify(no)}`,
  );
  const twice = editor.recordApply(once.record, d.state, d.data, "reader = allowance").record;
  const back = editor.recordRedo(editor.recordUndo(twice));
  ok(
    isDeepStrictEqual(back, twice) &&
      isDeepStrictEqual(editor.recordState(back, d.state, d.data), editor.recordState(twice, d.state, d.data)),
    `(t) Undo then Redo does not give the state before the Undo: ${JSON.stringify(back)}`,
  );
  const branched = editor.recordApply(editor.recordUndo(twice), d.state, d.data, "host x setting").record;
  ok(
    isDeepStrictEqual(branched.undone, []) && isDeepStrictEqual(editor.recordRedo(branched), branched),
    `(t) a new line after an Undo leaves something to Redo: ${JSON.stringify(branched)}`,
  );
  const restored = editor.emptyRecord();
  ok(
    isDeepStrictEqual(restored, { lines: [], undone: [] }) &&
      isDeepStrictEqual(editor.recordState(restored, d.state, d.data), d.state),
    "(t) Restore does not leave an empty record and the state the page was drawn with",
  );
  // What the RoleTree part shows for a state.
  const drawnView = editor.roleTreeView(d.state, d.data, d.look);
  const arrows = (t) => (t.match(/-->/g) || []).length;
  const connected = editor.roleTreeView(editor.recordState(once.record, d.state, d.data), d.data, d.look);
  ok(
    drawnView.text === graphOf(partOf(page)) && arrows(connected.text) === arrows(drawnView.text) + 1,
    `(t) the view's graph text is not the page's for the state drawn, or a connect line does not add one arrow: ${connected.text}`,
  );
  const merged = editor.roleTreeView(editor.recordState(twice, d.state, d.data), d.data, d.look);
  const readerId = d.look.ids.reader;
  ok(
    !drawnView.rows[2].nodes.split(" ").includes(readerId) &&
      merged.rows[2].nodes.split(" ").includes(readerId) &&
      merged.rows[2].colours.split(" ").includes(`${readerId}=${d.look.colours.reader}`),
    `(t) after "reader = allowance" the row of the Leg c does not carry reader's node and colour: ${JSON.stringify(merged.rows)}`,
  );
  // The lines Copy writes, given to `edit`, give the plan file the state the page showed.
  const record = editor.recordApply(twice, d.state, d.data, "host x setting").record;
  const copied = editor.recordText(record);
  const linesFile = join(root, "lines.txt");
  writeFileSync(linesFile, copied);
  const edited = spawnSync(process.execPath, ["src/document-plan.mjs", "edit", "--plan", "1", "--file", linesFile], {
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env, KOGAKI_PLANS_DIR: join(root, "plans"), KOGAKI_RS_UNITS: join(root, "no-units.json") },
  });
  const { parseYaml } = await load("src/yaml.mjs");
  const after = parseYaml(readFileSync(planFile, "utf8"), "plan");
  const shown = editor.recordState(record, d.state, d.data);
  ok(
    edited.status === 0 &&
      copied === "host: document\nreader = allowance\nhost x setting\n" &&
      isDeepStrictEqual(after.shared_roles, shown.shared_roles) &&
      isDeepStrictEqual(after.role_tree, { roles: shown.roles, attachments: shown.attachments }),
    `(t) the lines Copy writes, given to edit, do not give the plan the state the page showed: ${edited.status} ${edited.stdout}${edited.stderr}`,
  );
}
rmSync(root, { recursive: true, force: true });

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`dossier role tree: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`dossier role tree: ok, ${cases} case(s)`);
