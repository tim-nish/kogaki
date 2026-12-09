// The cases of checks/check-dossier.sh over a DocumentPlan's page with no ReaderPath (kogaki#1977, kogaki#1982,
// kogaki#2069), drawn by `dossier.mjs show --plan` with no model call. They stood in checks/brief-plan-playground-cases.mjs
// until kogaki#2085 and keep the letters they had there. Run from the repository root.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
const repo = resolve(".");
const load = (p) => import(pathToFileURL(join(repo, p)).href);
const { stringifyYaml } = await load("src/yaml.mjs");
const root = mkdtempSync(join(tmpdir(), "dossier-plan-page-"));

// (o) a DocumentPlan's page (kogaki#1977, kogaki#1982): `show --plan` over three RS files, `b` as evidence to `a` and `c`
// as background to `b`, `b` read from a statement and `a` and `c` from Units, one shared Role `reader` holding `a:r_1`
// and `b:r_1`, with a model binary that fails and the gateway replaced by a file of Units (case (q)). `b` rests on four
// Units: two no other file cites, one `a` was read from at the same hash, and one `a` was read from at another hash.
const { PLAN_PARTS, TOP_NUCLEUS, SHARED_COLOURS, BRIEF_RETIRED_WORDS } = await load("src/dossier.mjs");
const oRoot = join(root, "plan");
mkdirSync(join(oRoot, "plans", "001_p", "rs"), { recursive: true });
const oCite = (n) => `coding::lesson/${n}@${"b".repeat(64)}`;
const oOtherCite = (n) => `coding::lesson/${n}@${"d".repeat(64)}`;
// The RS files are in the engine's form (kogaki#1991), each Role's name apart from its words.
const oRole = (id, name, words, text = "S1") => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text, words: [words], attributes: [] }],
});
const oPair = (id, name, between, holds, text, words) => ({
  id,
  between,
  abstraction: { name, holds },
  target: [{ text, words: [words] }],
});
const oJoined = (why) => [{ relations: ["c_1", "c_2"], verdict: "connected", why }];
const oA = {
  sources: [
    { id: "S1", cite: oCite("walker_skips"), text: "A walker skips a file." },
    { id: "S2", cite: oCite("team_reads_green"), text: "A team reads green as whole." },
  ],
  roles: [oRole("r_1", "traverser", "walker"), oRole("r_2", "document", "file"), oRole("r_3", "crew", "team", "S2")],
  relations: [
    oPair("c_1", "skips", ["r_1", "r_2"], "The {r_1} skips a {r_2}.", "S1", "skips"),
    oPair("c_2", "reads", ["r_3", "r_1"], "The {r_3} reads the {r_1}.", "S2", "reads green"),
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
  considered: oJoined("The two Lessons state one misreading."),
};
const oStatement = "A check runs only where it is told to look, so a skipped file stays green.";
const oB = {
  sources: [{ id: "S1", text: oStatement }],
  roles: [
    oRole("r_1", "inspector", "A check"),
    oRole("r_2", "place", "where it is told to look"),
    oRole("r_3", "skipped", "a skipped file"),
  ],
  relations: [
    oPair("c_1", "looks", ["r_1", "r_2"], "The {r_1} looks only at a {r_2}.", "S1", "runs only"),
    oPair("c_2", "misses", ["r_1", "r_3"], "The {r_1} never sees the {r_3}.", "S1", "stays green"),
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
  considered: oJoined("The statement joins the two by so."),
  rests_on: [oCite("scope_lesson"), oCite("walk_lesson"), oCite("walker_skips"), oOtherCite("team_reads_green")],
};
const oC = {
  sources: [{ id: "S1", cite: oCite("suite_budget"), text: "A suite has a budget." }],
  roles: [oRole("r_1", "collection", "suite"), oRole("r_2", "allowance", "budget")],
  relations: [oPair("c_1", "bounded", ["r_1", "r_2"], "The {r_1} stays under its {r_2}.", "S1", "has")],
  considered: [],
};
for (const [n, r] of [
  ["a", oA],
  ["b", oB],
  ["c", oC],
])
  writeFileSync(join(oRoot, "plans", "001_p", "rs", `${n}.yaml`), stringifyYaml(r));
const oPlan = join(oRoot, "plans", "001_p", "document-plan.yaml");
const oReader = {
  name: "reader",
  members: [
    { rs: "a", role: "r_1" },
    { rs: "b", role: "r_1" },
  ],
};
const oPlanOf = (order, shared) =>
  stringifyYaml({
    order,
    connections: [
      { satellite: "b", relation: "evidence", nucleus: "a" },
      { satellite: order[2], relation: "background", nucleus: "b" },
    ],
    ...(shared ? { shared_roles: shared } : {}),
  });
const oFailing = join(root, "failing.sh");
writeFileSync(oFailing, "#!/bin/sh\necho called >&2\nexit 3\n", { mode: 0o755 });
// The Units the gateway is replaced by: both Units `a` was read from and the one `c` was, the last at another hash than
// its file cites, and the first of the Units `b` rests on; `walk_lesson` is served by none.
const oUnitText = "# Scope\n\nA check <b>looks</b> where it is told & nowhere else.";
const oMovedHash = "c".repeat(64);
const oUnits = join(root, "plan-units.json");
writeFileSync(
  oUnits,
  JSON.stringify({
    "coding::lesson/walker_skips": { cite: oCite("walker_skips"), text: "A walker skips a file. It says nothing." },
    "coding::lesson/team_reads_green": { cite: oCite("team_reads_green"), text: "A team reads green as whole." },
    "coding::lesson/suite_budget": { cite: `coding::lesson/suite_budget@${oMovedHash}`, text: "A suite has a budget." },
    "coding::lesson/scope_lesson": { cite: oCite("scope_lesson"), text: oUnitText },
  }),
);
const oRun = (args, env = {}) =>
  spawnSync(process.execPath, ["src/dossier.mjs", ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      KOGAKI_JUDGE_CLI: oFailing,
      KOGAKI_PLANS_DIR: join(oRoot, "plans"),
      KOGAKI_RS_UNITS: oUnits,
      ...env,
    },
    timeout: 60000,
  });
const oHome = join(oRoot, "plans", "001_p", "dossier.html");
const oShow = (shared, env = {}) => {
  rmSync(oHome, { force: true });
  writeFileSync(oPlan, oPlanOf(["a", "b", "c"], shared));
  const r = oRun(["show", "--plan", oPlan], env);
  const page = existsSync(oHome) ? readFileSync(oHome, "utf8") : "";
  return { r, page };
};
const { r: o, page: oPage } = oShow([oReader]);
ok(
  o.status === 0 && o.stdout === `${pathToFileURL(oHome).href}\n` && o.stderr === "",
  `(o) show --plan did not exit 0 printing the page's file:// URL as its one line: ${o.status} ${o.stdout} ${o.stderr}`,
);
// The plan named by its number draws the same page, titled by the folder's name.
{
  const byNumber = oRun(["show", "--plan", "1"]);
  const again = existsSync(oHome) ? readFileSync(oHome, "utf8") : "";
  ok(
    byNumber.status === 0 &&
      byNumber.stdout === o.stdout &&
      again === oPage &&
      oPage.includes("<h1>BriefPlanPlayground — 001_p</h1>"),
    `(o) show --plan 1 did not draw the page of the plan numbered 1 under its folder's name: ${byNumber.status} ${byNumber.stdout} ${byNumber.stderr}`,
  );
}
const oH2 = [...oPage.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
ok(
  isDeepStrictEqual(oH2, ["ReaderPath", "Shared Roles", "RoleTree", "RS files", "Units"]) &&
    isDeepStrictEqual(PLAN_PARTS, oH2) &&
    !oPage.includes("Connections"),
  `(o) the page's parts are not ReaderPath, Shared Roles, RoleTree, RS files, Units in order with no Connections: ${oH2}`,
);
const oPartOf = (page, name) => {
  const at = page.indexOf(`<h2>${name}</h2>`);
  const next = PLAN_PARTS[PLAN_PARTS.indexOf(name) + 1];
  return at < 0 ? "" : page.slice(at, next ? page.indexOf(`<h2>${next}</h2>`) : undefined);
};
const oPart = (name) => oPartOf(oPage, name);
const oUnesc = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
const oGraphs = (html) => [...html.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((m) => oUnesc(m[1]));
const oPathGraph = oGraphs(oPart("ReaderPath"))[0] || "";
const oNodes = [...oPathGraph.matchAll(/^ {2}(p\d+)\["(\d+) · ([^"]*)"\]$/gm)].map((m) => ({ id: m[1], rs: m[3] }));
const oNode = (rs) => (oNodes.find((n) => n.rs === rs) || {}).id;
const oArrows = [...oPathGraph.matchAll(/^ {2}(p\d+) -- "([^"]*)" --> (p\d+)$/gm)].map((m) => m.slice(1).join(" "));
const oMarked = [...oPathGraph.matchAll(/^ {2}class (\S+) apex$/gm)].map((m) => m[1]);
ok(
  /^flowchart LR\n/.test(oPathGraph) &&
    isDeepStrictEqual(
      oNodes.map((n) => n.rs),
      ["a", "b", "c"],
    ) &&
    isDeepStrictEqual(
      oArrows.sort(),
      [`${oNode("b")} evidence ${oNode("a")}`, `${oNode("c")} background ${oNode("b")}`].sort(),
    ) &&
    isDeepStrictEqual(oMarked, [oNode("a")]),
  `(o) the ReaderPath graph is not three nodes, b evidence to a and c background to b, a alone marked: ${oPathGraph}`,
);
const oCells = (tr) => [...tr.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
const oRowsOf = (html) =>
  [...html.matchAll(/<tr( class="([^"]*)")?>(?!<th)([\s\S]*?)<\/tr>/g)].map((m) => ({
    cls: m[2] || "",
    cells: oCells(m[3]),
  }));
const oTables = (html) =>
  html
    .split("<table>")
    .slice(1)
    .map((t) => t.slice(0, t.indexOf("</table>")));
const oHeadOf = (t) => [...t.matchAll(/<th>([^<]*)<\/th>/g)].map((m) => m[1]);
const oPathTable = oTables(oPart("ReaderPath"))[0] || "";
const oRows = oRowsOf(oPathTable);
const oUnmarked = (cell) => cell.replace(/<sub>[^<]*<\/sub>/g, "").replace(/<\/?mark[^>]*>/g, "");
const oMarksOf = (html) =>
  [...html.matchAll(/<mark( style="background:([^"]*)"| class="plain") title="([^"]*)">([^<]*)<sub>/g)].map((m) => ({
    colour: m[2] || null,
    id: m[3],
    words: m[4],
  }));
const oByRs = (n) => oRows.find((r) => r.cells[1].replace(/ <span[\s\S]*$/, "") === n) || { cls: "", cells: [] };
ok(
  isDeepStrictEqual(oHeadOf(oPathTable), ["position", "rs", "read from", "relation", "nucleus"]) &&
    !oPage.includes("<th>apex</th>"),
  `(o) the ReaderPath table's columns are not position, rs, read from, relation, nucleus: ${oHeadOf(oPathTable)}`,
);
ok(
  oRows.length === 3 &&
    oUnmarked(oByRs("b").cells[2]) === oStatement &&
    oByRs("b").cells[3] === "evidence" &&
    oByRs("b").cells[4] === "a" &&
    oByRs("a").cells[2] === oA.sources.map((s) => s.cite).join("<br>") &&
    oByRs("a").cls.split(" ").includes("top") &&
    oByRs("a").cells[1].includes(TOP_NUCLEUS),
  `(o) the ReaderPath table does not hold three rows, b's the statement, evidence and a: ${JSON.stringify(oRows)}`,
);
const [oSharedTable, oRestTable] = oTables(oPart("Shared Roles"));
const oColour = SHARED_COLOURS[0];
const oSharedRows = oRowsOf(oSharedTable || "");
ok(
  isDeepStrictEqual(oHeadOf(oSharedTable || ""), ["shared", "rs", "id", "name", "words"]) &&
    oSharedRows.length === 2 &&
    oSharedRows.every((r) => r.cells[0].includes("reader") && r.cells[0].includes(`background:${oColour}`)) &&
    isDeepStrictEqual(
      oSharedRows.map((r) => r.cells.slice(1)),
      [
        ["a", "r_1", "traverser", "walker"],
        ["b", "r_1", "inspector", "A check"],
      ],
    ),
  `(o) the Shared Roles table is not two rows of reader in its colour: ${JSON.stringify(oSharedRows)}`,
);
const oRest = oRowsOf(oRestTable || "").map((r) => r.cells.slice(0, 2).join(":"));
ok(
  oPart("Shared Roles").includes("<h3>Roles not shared</h3>") &&
    isDeepStrictEqual(oRest, ["a:r_2", "a:r_3", "b:r_2", "b:r_3", "c:r_1", "c:r_2"]),
  `(o) the Roles not shared table does not hold every other Role and neither member: ${oRest}`,
);
const oCard = (page, n) => {
  const files = oPartOf(page, "RS files");
  const i = ["a", "b", "c"].indexOf(n);
  const at = files.indexOf(`<h3>${i + 1} · ${n}</h3>`);
  const end = files.indexOf("</article>", at);
  return at < 0 ? "" : files.slice(at, end);
};
const oCardB = oCard(oPage, "b");
const oMarks = oMarksOf(oCardB);
ok(
  isDeepStrictEqual(
    oMarks.map((m) => `${m.id}=${m.words}`),
    ["r_1=A check", "r_2=where it is told to look", "r_3=a skipped file"],
  ) &&
    oMarks.find((m) => m.id === "r_1").colour === oColour &&
    oMarks.filter((m) => m.colour).length === 1,
  `(o) the card of b does not mark each Role's words with its id, r_1 in reader's colour: ${JSON.stringify(oMarks)}`,
);
const oBGraph = oGraphs(oCardB)[0] || "";
const oBNodes = [...oBGraph.matchAll(/^ {2}(\w+)(\[|\(\[)"/gm)].map((m) => m[1]);
const oBShared = [...oBGraph.matchAll(/^ {2}classDef (shared\d+) fill:([^,]+),/gm)];
ok(
  isDeepStrictEqual(oBNodes, ["r_1", "r_2", "r_3", "c_1", "c_2", "c_3"]) &&
    isDeepStrictEqual(
      [...oBGraph.matchAll(/^ {2}class (\S+) apex$/gm)].map((m) => m[1]),
      ["c_3"],
    ) &&
    oBShared.length === 1 &&
    oBShared[0][2] === oColour &&
    oBGraph.includes(`  class r_1 ${oBShared[0][1]}`),
  `(o) the graph of b's card is not one node per Role and Relation, c_3 marked and r_1 in reader's colour: ${oBGraph}`,
);
const oBRelations = oTables(oCardB).find((t) => oHeadOf(t).includes("over")) || "";
ok(
  isDeepStrictEqual(oHeadOf(oBRelations), ["id", "name", "over", "holds"]) &&
    oRowsOf(oBRelations)[0].cells[2] === "r_1, r_2" &&
    oRowsOf(oBRelations)[0].cells[3] === "The {r_1} looks only at a {r_2}.",
  `(o) in the card of b, the holds of a Relation between Roles is not the file's sentence with braces: ${oBRelations}`,
);
// (o) A RELATION BETWEEN RELATIONS HOLDS ONE SENTENCE, over the two it relates, in the same column as the others.
ok(
  oRowsOf(oBRelations)[2]?.cells[2] === "c_1, c_2" &&
    oRowsOf(oBRelations)[2]?.cells[3] === "The {c_1} is why the {c_2}." &&
    oRowsOf(oBRelations).every((r) => r.cells.length === 4),
  `(o) in the card of b, the holds of the Relation between Relations is not the file's sentence with both ids: ${oBRelations}`,
);
// (o) A GRAPH'S BOX HAS NO HEIGHT LIMIT (kogaki#1995): the page's last rule on it lifts the inherited 220px.
const oLimits = [...oPage.matchAll(/\.diagram \.mermaid\{max-height:([^}]*)\}/g)].map((m) => m[1]);
ok(
  oLimits.length >= 2 && oLimits[0] === "220px" && oLimits.at(-1) === "none",
  `(o) the page's style does not end its height limits on a graph's box with none after the inherited 220px: ${JSON.stringify(oLimits)}`,
);
const oWord = BRIEF_RETIRED_WORDS.find((w) => new RegExp(`\\b${w}`).test(oPage));
ok(oWord === undefined, `(o) the page carries the word ${oWord}`);
const { r: oNone, page: oNonePage } = oShow(null);
ok(
  oNone.status === 0 &&
    oRowsOf(oTables(oPartOf(oNonePage, "Shared Roles"))[0] || "").length === 0 &&
    oRowsOf(oTables(oPartOf(oNonePage, "Shared Roles"))[1] || "").length === 8 &&
    !/classDef shared/.test(oNonePage) &&
    !SHARED_COLOURS.some((c) => oNonePage.includes(c)),
  `(o) with no shared_roles the Shared Roles table holds a row or a card carries a shared colour: ${oNone.stderr}`,
);
const oUnheld = oShow([
  {
    name: "reader",
    members: [
      { rs: "a", role: "r_1" },
      { rs: "b", role: "r_9" },
    ],
  },
]).r;
ok(
  oUnheld.status === 1 &&
    oUnheld.stdout === "" &&
    oUnheld.stderr.split("\n").filter(Boolean).length === 1 &&
    oUnheld.stderr.includes("reader") &&
    oUnheld.stderr.includes("b:r_9") &&
    !existsSync(oHome),
  `(o) a shared Role naming b:r_9 did not exit 1 naming reader and b:r_9 with no page: ${oUnheld.status} ${oUnheld.stderr}`,
);
rmSync(oHome, { force: true });
writeFileSync(oPlan, oPlanOf(["a", "b", "d"]));
const oMissing = oRun(["show", "--plan", oPlan]);
ok(
  oMissing.status === 1 &&
    oMissing.stdout === "" &&
    oMissing.stderr.split("\n").filter(Boolean).length === 1 &&
    oMissing.stderr.includes("the RS d") &&
    !existsSync(oHome),
  `(o) a plan naming an RS with no file did not exit 1 naming it with no page: ${oMissing.status} ${oMissing.stderr}`,
);

// (p) THE STATEMENTS OF THE READERPATH TABLE CARRY THE SHARED ROLES' COLOURS: the read from cell of b marks each Role's
// words as its card does, a line above the table names each shared Role beside its colour, and a plan with no shared
// Role carries no such line.
{
  const pMarks = oMarksOf(oByRs("b").cells[2]);
  ok(
    isDeepStrictEqual(
      pMarks.map((m) => `${m.id}=${m.words}`),
      ["r_1=A check", "r_2=where it is told to look", "r_3=a skipped file"],
    ) &&
      pMarks.find((m) => m.id === "r_1").colour === oColour &&
      pMarks.filter((m) => m.colour).length === 1,
    `(p) the read from cell of b does not mark each Role's words with its id, r_1 in reader's colour: ${JSON.stringify(pMarks)}`,
  );
  const pLegend = (page) => (oPartOf(page, "ReaderPath").match(/<p class="line legend">([\s\S]*?)<\/p>/) || [])[1];
  ok(
    pLegend(oPage) === `<span><span class="swatch" style="background:${oColour}"></span>reader</span>` &&
      pLegend(oNonePage) === undefined,
    `(p) the line above the ReaderPath table does not name reader beside its colour, or a plan with no shared Role carries one: ${pLegend(oPage)} / ${pLegend(oNonePage)}`,
  );
}

// (q) THE UNITS PART, THE LAST OF THE PAGE: each Unit the plan's RS files cite stands there once, in the order first
// cited, under its cite the cards citing it and whether the hash cited is the one served, then its text as the gateway
// serves it now, not folded. A Unit two files cite at two hashes is one entry saying so against each. A cite the
// gateway serves no Unit for and a read that failed leave the page drawn and say so. No card holds a Unit, and a card
// read from a statement holds under "Read from" the statement alone.
{
  const qSheet = await load("src/dossier.mjs");
  const { NO_PLAN_UNITS_LINE, UNIT_AS_CITED_LINE, UNIT_NOT_SERVED_LINE, renderPlanPage } = qSheet;
  const { unitCitedByLine, unitMovedLine, unitsNotReadLine } = qSheet;
  const qEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const qH4 = (card) => [...card.matchAll(/<h4>([^<]*)<\/h4>/g)].map((m) => m[1]);
  // The entries of a Units part: each its cites, every cite with the cards citing it and its line, and its text.
  const qCited = /<p class="line unit-address">([^<]*)<\/p><p class="line">([^<]*)<\/p><p class="muted">([^<]*)<\/p>/g;
  const qEntries = (part) =>
    part
      .split('<div class="unit">')
      .slice(1)
      .map((e) => ({
        cites: [...e.matchAll(qCited)].map((m) => ({ cite: m[1], by: m[2], note: oUnesc(m[3]) })),
        text: (e.match(/<div class="unit-text">([\s\S]*?)<\/div>/) || [])[1] ?? null,
      }));
  const qPart = oPart("Units");
  const qCite = (cite, note, ...cards) => ({ cite, by: unitCitedByLine(cards), note });
  const qWant = [
    {
      cites: [qCite(oCite("walker_skips"), UNIT_AS_CITED_LINE, "1 · a", "2 · b")],
      text: "A walker skips a file. It says nothing.",
    },
    {
      cites: [
        qCite(oCite("team_reads_green"), UNIT_AS_CITED_LINE, "1 · a"),
        qCite(oOtherCite("team_reads_green"), unitMovedLine("b".repeat(64)), "2 · b"),
      ],
      text: "A team reads green as whole.",
    },
    { cites: [qCite(oCite("scope_lesson"), UNIT_AS_CITED_LINE, "2 · b")], text: qEsc(oUnitText) },
    { cites: [qCite(oCite("walk_lesson"), UNIT_NOT_SERVED_LINE, "2 · b")], text: null },
    { cites: [qCite(oCite("suite_budget"), unitMovedLine(oMovedHash), "3 · c")], text: "A suite has a budget." },
  ];
  ok(
    oPage.indexOf("<h2>Units</h2>") > oPage.lastIndexOf("</article>") && isDeepStrictEqual(qEntries(qPart), qWant),
    `(q) the Units part does not stand below the last card holding each Unit once in the order first cited, every card citing it named under each cite beside the hash served, a Unit not served with no text: ${JSON.stringify(qEntries(qPart))}`,
  );
  ok(
    qPart.includes(`<div class="unit-text">${qEsc(oUnitText)}</div>`) &&
      !qPart.includes("<pre>") &&
      !qPart.includes("<details"),
    `(q) a Unit's text does not stand escaped and unfolded, outside any pre: ${qPart}`,
  );
  // The cards hold no Unit, the statement's card no table of cites, and a card read from Units its table as before.
  const qAboveGraph = (card) => card.slice(0, card.indexOf('<div class="diagram">'));
  const qCards = ["a", "b", "c"].map((n) => oCard(oPage, n));
  ok(
    qCards.every((card) => qH4(card).join() === "Read from,Roles,Relations" && !card.includes('class="unit')) &&
      oTables(qAboveGraph(oCardB)).length === 0 &&
      oB.rests_on.every((c) => !oCardB.includes(c)) &&
      oUnmarked((qAboveGraph(oCardB).match(/<h4>Read from<\/h4><p class="line">([\s\S]*?)<\/p>/) || [])[1] ?? "") ===
        oStatement,
    `(q) a card holds a Units heading or a Unit, or the card of b holds under Read from more than its statement: ${qAboveGraph(oCardB)}`,
  );
  ok(
    isDeepStrictEqual(
      oRowsOf(oTables(qAboveGraph(qCards[0]))[0] || "").map((r) => r.cells),
      oA.sources.map((s) => [s.id, s.cite]),
    ),
    `(q) the card of a file read from Units does not keep its table of id and cite: ${qAboveGraph(qCards[0])}`,
  );
  // A file resting on no Unit is named under none, and its card is what it was.
  writeFileSync(join(oRoot, "plans", "001_p", "rs", "b.yaml"), stringifyYaml({ ...oB, rests_on: [] }));
  const { r: qNone, page: qNonePage } = oShow([oReader]);
  ok(
    qNone.status === 0 &&
      oCard(qNonePage, "b") === oCardB &&
      isDeepStrictEqual(
        qEntries(oPartOf(qNonePage, "Units")).map((e) => e.cites.map((c) => c.by)),
        [[unitCitedByLine(["1 · a"])], [unitCitedByLine(["1 · a"])], [unitCitedByLine(["3 · c"])]],
      ),
    `(q) with b resting on no Unit its card changed or the Units part still names it: ${qNone.stderr} ${oPartOf(qNonePage, "Units")}`,
  );
  writeFileSync(join(oRoot, "plans", "001_p", "rs", "b.yaml"), stringifyYaml(oB));
  // A plan whose RS files cite no Unit says so in one line.
  const { readRs } = await load("src/rs/file.mjs");
  writeFileSync(join(root, "lone.yaml"), stringifyYaml({ ...oB, rests_on: [] }));
  const qLone = { order: ["lone"], connections: [] };
  const qRecords = new Map([["lone", readRs(join(root, "lone.yaml"), "lone.yaml")]]);
  const qNoUnits = { ok: true, units: new Map() };
  const qLonePage = renderPlanPage({ name: "001_lone", plan: qLone, top: "lone", records: qRecords, served: qNoUnits });
  const qLoneUnits = qLonePage.slice(qLonePage.indexOf("<h2>Units</h2>"));
  ok(
    qLoneUnits.startsWith(`<h2>Units</h2><p class="line">${NO_PLAN_UNITS_LINE}</p>`),
    `(q) the page of a plan whose RS files cite no Unit does not say so in one line under Units: ${qLoneUnits.slice(0, 300)}`,
  );
  // A read that failed: the page is drawn, every cite says why, and the three parts above are what they were.
  const { r: qDown, page: qDownPage } = oShow([oReader], { KOGAKI_RS_UNITS: join(root, "no-such-units.json") });
  const qWhy = oUnesc(
    (qDownPage.match(/<p class="muted">(Its text could not be read: the read[^<]*)<\/p>/) || [])[1] || "",
  );
  const qDownEntries = qEntries(oPartOf(qDownPage, "Units"));
  ok(
    qDown.status === 0 &&
      qDown.stderr === "" &&
      qWhy.startsWith(unitsNotReadLine("").slice(0, -2)) &&
      qWhy.includes("no-such-units.json") &&
      isDeepStrictEqual(
        qDownEntries.map((e) => e.cites.map((c) => [c.cite, c.by])),
        qEntries(qPart).map((e) => e.cites.map((c) => [c.cite, c.by])),
      ) &&
      qDownEntries.every((e) => e.text === null && e.cites.every((c) => c.note === qWhy)) &&
      ["ReaderPath", "Shared Roles", "RS files"].every((n) => oPartOf(qDownPage, n) === oPart(n)),
    `(q) with the read of the Units failing the page is not drawn with each cite saying why: ${qDown.status} ${qDown.stderr} ${qWhy}`,
  );
  // (s) THE DISCARDED TOP RELATIONS: a card whose file carries `discarded` holds, under its Relations, that heading, one
  // line and one row for each entry; a card whose file carries none holds no such heading.
  const sEntry = { name: "limits", depth: 2, sentence: "The <allowance> meets the span.", words: ["limits", "caps"] };
  sEntry.roles = [{ name: "allowance", words: ["budget"] }];
  sEntry.under = [{ name: "cuts", sentence: "The group cuts.", words: ["cuts"] }];
  sEntry.why = "No word joins them.";
  writeFileSync(join(root, "lone.yaml"), stringifyYaml({ ...oB, rests_on: [], discarded: [sEntry] }));
  const sRecords = new Map([["lone", readRs(join(root, "lone.yaml"), "lone.yaml")]]);
  const sPage = renderPlanPage({ name: "001_lone", plan: qLone, top: "lone", records: sRecords, served: qNoUnits });
  const sAt = sPage.indexOf("<h4>Discarded top Relations</h4>");
  const sCard = sPage.slice(sAt, sPage.indexOf("</article>", sAt));
  const sRow =
    "limits|2|The <allowance> meets the span.|allowance “budget”|“limits” · “caps”|cuts: The group cuts. “cuts”|No word joins them.";
  ok(
    sAt > sPage.indexOf("<h4>Relations</h4>") &&
      sCard.includes(`<p class="muted">${qSheet.DISCARDED_LINE}</p>`) &&
      oHeadOf(oTables(sCard)[0] || "").join("|") === "name|depth|sentence|Roles|words|under it|why" &&
      oRowsOf(oTables(sCard)[0] || "").every((r) => r.cells.map(oUnesc).join("|") === sRow) &&
      oRowsOf(oTables(sCard)[0] || "").length === 1 &&
      !qLonePage.includes("Discarded top Relations"),
    `(s) the card does not hold the discarded top Relation under its Relations, or a card with none names them: ${sCard}`,
  );
}

// (r) THE PAGE STANDS AS dossier.html IN THE PLAN'S OWN FOLDER (kogaki#2069): nothing is written under runs/, a
// folder under runs/ carrying the plan's number included.
{
  ok(
    existsSync(oHome) && !existsSync(join(oRoot, "runs")),
    "(r) the plan's page is not plans/001_p/dossier.html, or a folder under runs/ was made for the plan",
  );
  mkdirSync(join(oRoot, "runs", "001_p"), { recursive: true });
  const q = oRun(["show", "--plan", "1"]);
  ok(
    q.status === 0 &&
      q.stdout === `${pathToFileURL(oHome).href}\n` &&
      readdirSync(join(oRoot, "runs", "001_p")).length === 0,
    `(r) the page was written outside the plan's folder: ${q.status} ${q.stdout} ${q.stderr}`,
  );
}

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`dossier plan page: ${cases} case(s) pass`);
