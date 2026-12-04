// The short Trial's sheet (kogaki#1673), with one Segments table per paragraph binding (kogaki#1681), the proposition
// in place of the Strand's rendering (kogaki#1685), each binding's `takes` and `leaves` (kogaki#1700), and one Mapping Table per
// paragraph (kogaki#1709), the Base Paragraph's case and the leaves the last binding leaves unmet (kogaki#1719).
//
// SPEC REFERENCES IN THIS FILE (kogaki#902). The rule these entries are written under lives in
// `src/SPEC-REFERENCES.md` and is not restated here.
//
// THE NAMES THIS FILE USES, and the spec each one names:
//   The short Trial
//       specs/spec-draft-pipeline/SPEC.md
//
import { readFileSync, existsSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { REPO } from "../workflow/run-record.mjs";
import { stringifyYaml, parseYaml } from "../yaml.mjs";
import { CALLS_FILE } from "../move-extraction-playground/leg-run.mjs";
import { moveContract, loadMoveContracts, readMoveRecord } from "../compose.mjs";
import { higherOrderOf } from "./structure.mjs";
import { relationsAmongRelations, relationsAmongRoles } from "../structure-mapping/structure.mjs";
import { callRows, callRecordsOf } from "../workflow/call-record.mjs";
import { legSensesSection } from "./leg-senses-section.mjs";

const LEG_SHEET = join(REPO, "src", "move-extraction-playground", "leg-sheet.mjs");
// The Move-Extraction Playground's stylesheet is its renderer's `CSS` constant, read from the source rather than copied.
const CSS_DECLARATION = /^const CSS = `([\s\S]*?)`;$/m;
const MERMAID_DECLARATION = /^const MERMAID_CDN = "([^"]+)";$/m;
const ACCENT_COLOUR = "#6cc3d5";
// The Playground's own accent, so its sheet is told from a Move-Extraction Playground at a glance.
const ACCENT =
  `:root[data-theme="dark"]{--accent:${ACCENT_COLOUR};--off:#163a42}h1,h2{color:var(--accent)}` +
  ".prose{white-space:pre-wrap}.diagram .mermaid{max-height:none}";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pre = (t) => `<pre>${esc(t)}</pre>`;
const targetHtml = (t) => (typeof t === "string" ? esc(t) : pre(stringifyYaml(t)));
const part = (id, title, body) => `<section class="card" id="${id}"><h2>${esc(title)}</h2>${body}</section>`;
const none = (what) => `<p class="muted">${esc(what)}</p>`;

export function proofSheetCss() {
  const m = CSS_DECLARATION.exec(readFileSync(LEG_SHEET, "utf8"));
  if (!m) throw new Error(`${LEG_SHEET} declares no \`const CSS\` stylesheet for the short Trial's sheet to reuse`);
  return m[1];
}

function mermaidScript() {
  const m = MERMAID_DECLARATION.exec(readFileSync(LEG_SHEET, "utf8"));
  if (!m)
    throw new Error(`${LEG_SHEET} declares no \`const MERMAID_CDN\` for the short Trial's sheet to load Mermaid from`);
  return `<script type="module">import mermaid from "${m[1]}"; mermaid.initialize({ startOnLoad: true, theme: "dark" });</script>`;
}

function readCalls(outDir, stages) {
  return stages.flatMap((s) => {
    const p = join(outDir, s.stage, CALLS_FILE);
    if (!existsSync(p)) return [];
    return readFileSync(p, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l, i) => ({ stage: s.stage, n: i + 1, ...JSON.parse(l) }));
  });
}

// The higher-order relations of a proposition's structure, in its own `higher_order`, or of a Leg's structure, in the
// one list `relations` (kogaki#1937).
const higherOrderOfEither = (structure) => higherOrderOf(structure) || relationsAmongRelations(structure);

function elementsOf(structure) {
  if (!structure) return [];
  const roles = (structure.roles || []).map((r) => ({
    id: r.id,
    what: r.context,
    attributes: r.attributes || [],
    role: true,
  }));
  const relations = relationsAmongRoles(structure).map((r) => ({ id: r.id, what: r.holds, role: false }));
  const higher = higherOrderOfEither(structure).map((h) => ({ id: h.id, what: h.holds, role: false }));
  return [...roles, ...relations, ...higher];
}

// A Mapping Table (kogaki#1693), captioned with its paragraph and Move (kogaki#1709), or `no table`.
export function mappingTable(structure, table, number) {
  const roles = elementsOf(structure).filter((e) => e.role);
  const correspondences = table ? table.correspondences : [];
  const rows = roles.map((e) => ({
    id: e.id,
    what: e.what,
    attributes: e.attributes,
    correspondences: correspondences.filter((c) => c.role === e.id),
  }));
  for (const c of correspondences.filter((x) => !roles.some((e) => e.id === x.role))) {
    rows.push({ id: c.role, what: null, attributes: [], correspondences: [c] });
  }
  const domain =
    table && table.base && table.base.domain !== null && table.base.domain !== undefined ? table.base.domain : "none";
  const abstract = (r) => (r.what === null ? "" : targetHtml(r.what));
  const expression = (cs) => cs.map((c) => targetHtml(c.expression)).join("<br>");
  const caption = table ? `Paragraph ${number} <span class="meta">${esc(table.move)}</span>` : "no table";
  return (
    `<p class="meta">Base: ${esc(domain)}</p>` +
    `<table><caption>${caption}</caption><thead><tr><th>Role</th><th>Abstract</th><th>Attribute</th><th>Correspondence</th></tr></thead><tbody>` +
    rows
      .map(
        (r) =>
          `<tr><td>${esc(r.id)}</td><td>${abstract(r)}</td><td>${esc(r.attributes.join(", "))}</td><td>${expression(r.correspondences)}</td></tr>`,
      )
      .join("") +
    "</tbody></table>"
  );
}

function labelledRow(label, values) {
  const vs = values.length ? values : [""];
  return (
    `<tr><th rowspan="${vs.length}">${esc(label)}</th><td>${vs[0]}</td></tr>` +
    vs
      .slice(1)
      .map((v) => `<tr><td>${v}</td></tr>`)
      .join("")
  );
}

// THE MOVE'S CONSTRAINTS (kogaki#1699): `before` and `after` are retired, so the Binding table
// renders the Move's `takes` and `leaves`, one `kind: what` row per entry.
function constraintRows(entries) {
  const list = Array.isArray(entries) ? entries : [];
  return list.length ? list.map((e) => esc(`${e.kind}: ${e.what}`)) : [esc("none")];
}

// kogaki#1719: an entry is taken up only where `kind` and `what` both match, as in standsToBeTakenUp (kogaki#1701).
export function leftUnmet(paragraphs, i, contracts) {
  const taken = new Set(
    paragraphs
      .slice(i + 1)
      .flatMap((p) => ((contracts.get(p.move) || {}).takes || []).map((x) => `${x.kind}\u0000${x.what}`)),
  );
  return (paragraphs[i].leaves || []).filter((x) => !taken.has(`${x.kind}\u0000${x.what}`));
}

function bindingTable(record, paragraphs, i, contracts) {
  const entry = paragraphs[i];
  const c = contracts.get(entry.move);
  const absent = [esc("not in the library")];
  const rationale =
    entry.binding_rationale === null || entry.binding_rationale === undefined ? "none" : entry.binding_rationale;
  const told = record.bind.case === null || record.bind.case === undefined ? "none" : record.bind.case;
  return (
    `<table><caption>Binding ${i + 1}</caption><tbody>` +
    labelledRow("Move", [esc(entry.move)]) +
    labelledRow("Bound by", [esc(record.bind.author)]) +
    (i === 0 ? labelledRow("Case", [esc(told)]) : "") +
    labelledRow("Takes", c ? constraintRows(c.takes) : absent) +
    labelledRow("Leaves", c ? constraintRows(c.leaves) : absent) +
    labelledRow("Rationale", [esc(rationale)]) +
    (i === paragraphs.length - 1
      ? labelledRow("Left unmet", constraintRows(leftUnmet(paragraphs, i, contracts)))
      : "") +
    "</tbody></table>"
  );
}

// A bound Move's Segments (kogaki#1922): per Segment its number, its Bind target and its Edges, as the Move file holds them.
export function segmentsTable(record, entry, number) {
  const c = moveContract(entry.move, resolve(REPO, record.library));
  const segments = c.error ? [] : c.segments;
  const edges = (sg) => (sg.edges || []).map((e) => esc(edgeText(e))).join("<br>");
  return (
    (c.error ? `<p class="stop">${esc(c.error)}</p>` : "") +
    `<table><caption>Paragraph ${number} <span class="meta">${esc(entry.move)}</span></caption><thead><tr><th>#</th><th>bind</th><th>Edges</th></tr></thead><tbody>` +
    segments
      .map((sg, i) => `<tr><td>${i + 1}</td><td>${esc(sg.bind ?? "none")}</td><td>${edges(sg) || "none"}</td></tr>`)
      .join("") +
    "</tbody></table>"
  );
}

function segmentsSection(record, paragraphs) {
  if (!paragraphs || !paragraphs.length) return none("No Move was bound.");
  return paragraphs.map((p, i) => segmentsTable(record, p, i + 1)).join("");
}

function bindingsSection(record, paragraphs) {
  if (!paragraphs || !paragraphs.length) return none("No Move was bound.");
  const library = loadMoveContracts(join(REPO, record.library));
  const contracts = new Map((library.error ? [] : library.moves).map((m) => [m.id, m]));
  return (
    (library.error ? `<p class="stop">${esc(library.error)}</p>` : "") +
    paragraphs.map((p, i) => bindingTable(record, paragraphs, i, contracts)).join("")
  );
}

// A Mermaid node id: the element's own id, else `n<i>`; an authored `n<digits>` takes the fallback, so none collide.
const MERMAID_WORDS = new Set([
  "end",
  "graph",
  "flowchart",
  "subgraph",
  "style",
  "class",
  "classDef",
  "click",
  "linkStyle",
  "direction",
  "higher",
  "relations",
  "roles",
]);
const nodeId = (id, i) =>
  /^[A-Za-z][A-Za-z0-9_]*$/.test(id) && !/^n\d+$/.test(id) && !MERMAID_WORDS.has(id) ? id : `n${i}`;

function structureSection(structure) {
  const roles = structure.roles || [];
  const relations = relationsAmongRoles(structure);
  const higher = higherOrderOfEither(structure);
  const inRelation = new Set(relations.flatMap((r) => r.between || []));
  const inHigher = new Set(higher.flatMap((h) => h.relates || []));
  const unreached = (yes) => (yes ? ' <span class="stop">unreached</span>' : "");
  const row = (id, category, args, holds) =>
    `<tr><td>${esc(id)}</td><td>${category}</td><td>${args}</td><td>${holds}</td></tr>`;
  const table =
    `<table><thead><tr><th>id</th><th>category</th><th>arguments</th><th>holds</th></tr></thead><tbody>` +
    roles.map((r) => row(r.id, `Role${unreached(!inRelation.has(r.id))}`, esc(r.context), "")).join("") +
    relations
      .map((r) =>
        row(r.id, `relation${unreached(!inHigher.has(r.id))}`, esc((r.between || []).join(", ")), esc(r.holds)),
      )
      .join("") +
    higher.map((h) => row(h.id, "higher-order", esc((h.relates || []).join(", ")), esc(h.holds))).join("") +
    "</tbody></table>";
  const node = new Map([...roles, ...relations, ...higher].map((e, i) => [e.id, nodeId(String(e.id), i)]));
  const label = (id) => `${node.get(id)}["${String(id).replace(/"/g, "#quot;")}"]`;
  const edges = [];
  for (const r of relations) for (const x of r.between || []) edges.push([node.get(x), node.get(r.id), false]);
  for (const h of higher) for (const x of h.relates || []) edges.push([node.get(x), node.get(h.id), true]);
  const accented = edges.map((e, i) => (e[2] ? i : -1)).filter((i) => i >= 0);
  const graph = [
    '%%{init: {"flowchart": {"curve": "linear"}}}%%',
    "graph BT",
    '  subgraph higher["Higher-order relations"]',
    ...higher.map((h) => `    ${label(h.id)}`),
    "  end",
    '  subgraph relations["Relations"]',
    ...relations.map((r) => `    ${label(r.id)}`),
    "  end",
    '  subgraph roles["Roles"]',
    ...roles.map((r) => `    ${label(r.id)}`),
    "  end",
    ...edges.map(([a, b]) => `  ${a} --> ${b}`),
    ...(accented.length ? [`  linkStyle ${accented.join(",")} stroke:${ACCENT_COLOUR},stroke-width:2px`] : []),
  ].join("\n");
  return (
    table +
    `<div class="diagram"><div class="mermaid">${esc(graph)}</div></div>` +
    `<details class="part"><summary>the structure the Trial read</summary>${pre(stringifyYaml(structure))}</details>`
  );
}

const paragraphHtml = (path, record) =>
  existsSync(path)
    ? `<div class="prose">${esc(readFileSync(path, "utf8"))}</div>`
    : record.stopped
      ? `<p class="stop">stopped — ${esc(record.stopped)}</p>`
      : none(NO_PARAGRAPH);

// THE CALL RECORDS (kogaki#1718): per stage, one row per Call Record, linking its files and each replay's result.
function callRecordsSection(outDir, record) {
  const link = (path, text) => `<a href="${esc(relative(outDir, path).split("\\").join("/"))}">${esc(text)}</a>`;
  const stages = record.stages
    .map((s) => ({ stage: s.stage, rows: (callRecordsOf(s) || []).flatMap((p) => callRows(resolve(REPO, p))) }))
    .filter((s) => s.rows.length);
  if (!stages.length) return none("No Call Record was written.");
  return stages
    .map(
      ({ stage, rows }) =>
        `<table><caption>${esc(stage)}</caption><thead><tr><th>unit</th><th>call</th><th>group</th>` +
        "<th>reach</th><th>refusal</th><th>files</th><th>replays</th></tr></thead><tbody>" +
        rows
          .map(
            (r) =>
              `<tr><td>${esc(r.unit)}</td><td>${r.n}</td><td>${esc(r.group ?? "")}</td><td>${esc(r.reach ?? "")}</td>` +
              `<td>${r.refusal === null ? "passed" : esc(r.refusal)}</td><td>${r.files.map((f) => link(join(r.dir, f), f)).join(" ")}</td>` +
              `<td>${r.replays.map((x) => link(join(x.dir, "result.json"), `${x.mode}: ${x.verdict}`)).join(" ")}</td></tr>`,
          )
          .join("") +
        "</tbody></table>",
    )
    .join("");
}

// THE TRIAL'S ANALOGY MAPPING (kogaki#1784), as the run wrote it before the Leg: the base domain and each counterpart, or
// the reason there is none.
function analogySection(record) {
  const path = record.analogy && record.analogy.path ? resolve(REPO, record.analogy.path) : null;
  if (!path || !existsSync(path)) return none("No Analogy Mapping was written.");
  const a = (parseYaml(readFileSync(path, "utf8"), record.analogy.path) || {}).analogy || {};
  if (Object.hasOwn(a, "none")) return `<p>none — ${esc(a.none)}</p>`;
  return (
    `<p>${esc(a.base_domain.name)} — ${esc(a.base_domain.description)}</p>` +
    "<table><thead><tr><th>element</th><th>counterpart</th></tr></thead><tbody>" +
    [...a.roles.map((x) => [x.role, x.counterpart]), ...a.relations.map((x) => [x.relation, x.counterpart])]
      .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`)
      .join("") +
    "</tbody></table>"
  );
}

// THE BRIEF-LEG ROUTE'S PARTS (kogaki#1880, kogaki#1913, kogaki#1921, kogaki#1922, kogaki#1953): the move structure is a
// count of Bind targets, and the Segments section is the Move's Segments as its Move file holds them, under the Move's
// description and how the Move was taken.
function edgesStructureSection(ms) {
  if (!ms) return none("The Move's Bind targets were not read.");
  return `<p>${esc(ms.binds)} Bind targets</p>`;
}

const edgeText = (e) =>
  `${[e.sense, e.hypophora ? `Hypophora (${e.hypophora})` : null].filter(Boolean).join(" · ")} → ${e.to.join(", ")}`;

// How the Move was taken and its Bind targets given their sentences (kogaki#1953), from the Trial's `move_choice`.
function choiceLine(choice) {
  if (!choice) return "";
  const fit =
    choice.compared === null
      ? ""
      : ` Under it the Leg meets ${choice.met} of the Move's ${choice.compared} compared Edges.`;
  const how =
    choice.by === "chosen"
      ? "The Move was chosen from the reading of the Leg's Senses, as /paragraph-plan chooses it."
      : choice.compared === null
        ? "The Move was named by --move, and its last Bind target is given the CentralClaim and the others the Leg's first sentences in order."
        : "The Move was named by --move, and its Bind targets are given the sentences that meet the most of its compared Edges.";
  return `<p class="meta">${esc(how + fit)}</p>`;
}

export const SEGMENT_COLUMNS = ["#", "Bind target", "given", "domain", "points to", "Sense", "Hypophora"];

function edgesSegmentsSection(record, route) {
  const { move, pairing, choice = null, sentences = [] } = route;
  if (!pairing) return none("The Move's Bind targets were not paired, so no Segment is shown.");
  const library = resolve(REPO, record.library);
  const c = moveContract(move, library);
  if (c.error) return `<p class="stop">${esc(c.error)}</p>`;
  const read = readMoveRecord(move, library);
  const given = new Map(pairing.binds.map((p) => [p.bind, p]));
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const named = (kind, id) => `${esc(kind)} ${esc(id)}${byId.has(id) ? `: ${esc(byId.get(id).sentence)}` : ""}`;
  const lines = (list) => (list.length ? list.map(esc).join("<br>") : "none");
  const rows = c.segments.map((sg, i) => {
    const bound = sg.bind !== null && sg.bind !== undefined;
    const g = bound ? given.get(sg.bind) : null;
    const edges = sg.edges || [];
    return (
      `<tr><td>${i + 1}</td><td>${bound ? esc(sg.bind) : "none"}</td><td>${g ? named(g.kind, g.leg) : "none"}</td>` +
      `<td>${esc(sg.domain ?? "none")}</td>` +
      `<td>${lines(edges.map((e) => `Segment ${e.to.join(", ")}`))}</td>` +
      `<td>${lines(edges.map((e) => e.sense ?? "no Sense"))}</td>` +
      `<td>${lines(edges.map((e) => e.hypophora ?? "none"))}</td></tr>`
    );
  });
  const taken = new Set(pairing.binds.map((p) => p.leg));
  const left = sentences.filter((s) => !taken.has(s.id));
  return (
    `<p>${esc(read.record.description || "")}</p>` +
    choiceLine(choice) +
    `<table><caption>${esc(move)}</caption><thead><tr>${SEGMENT_COLUMNS.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>` +
    rows.join("") +
    "</tbody></table>" +
    (left.length ? `<p>Given to no Segment: ${left.map((s) => named(s.kind, s.id)).join("<br>")}</p>` : "") +
    baseTaken(record.base)
  );
}

// THE BASE THE TRIAL TOOK (kogaki#1959): its id, name and description, and each thing and sentence it gives; none for a
// Leg whose Segments hold no domain `apart` or `both`.
function baseTaken(base) {
  if (!base) return "<p>Base taken: none, since no Segment is of domain apart or both.</p>";
  const rows = [...Object.entries(base.roles || {}), ...Object.entries(base.relations || {})].map(
    ([id, text]) => `<tr><td>${esc(id)}</td><td>${esc(text)}</td></tr>`,
  );
  return (
    `<p>Base taken: ${esc(base.id)}, ${esc(base.name)} — ${esc(base.description)}</p>` +
    `<table><caption>${esc(base.id)}</caption><thead><tr><th>id</th><th>in the situation</th></tr></thead><tbody>` +
    rows.join("") +
    "</tbody></table>"
  );
}

// THE READBACK AND SAMPLE (kogaki#1882): per Segment its Edges (kogaki#1905), its line of the plan, its Readback and its
// Sample, read from the debugging file; a refused answer shows the refusal and the answer as given.
function readbackSection(rb) {
  if (!rb) return none("The plan was not read back.");
  if (rb.refusal)
    return `<p class="stop">refused — ${esc(rb.refusal)}</p>` + (rb.answer === null ? "" : pre(rb.answer));
  const at = resolve(REPO, rb.path);
  const debug = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : { move: "", parts: [] };
  const cell = (v) => (v === null || v === undefined ? "" : esc(v));
  const rows = rb.plan.map((line, i) => {
    const p = debug.parts[i] || {};
    const edges = (p.edges || []).map((e) => esc(edgeText(e))).join("<br>");
    return (
      `<tr><td>${i + 1}</td><td>${edges || "none"}</td><td>${esc(line)}</td>` +
      `<td>${cell(p.readback)}</td><td>${cell(p.sample)}</td></tr>`
    );
  });
  return (
    `<table><caption>${esc(debug.move)}</caption>` +
    "<thead><tr><th>#</th><th>Edges</th><th>plan</th><th>Readback</th><th>Sample</th></tr></thead><tbody>" +
    rows.join("") +
    "</tbody></table>"
  );
}

// THE PACKET (kogaki#1897): the file the stage `write` recorded under `packet`, whole, in one fold that is not open.
function packetSection(record) {
  const w = record.stages.find((s) => s.stage === "write");
  const path = w && w.packet ? resolve(REPO, w.packet) : null;
  if (!path || !existsSync(path)) return none("No Packet was written.");
  return `<details class="part"><summary>the Packet the Writer was handed</summary>${pre(readFileSync(path, "utf8"))}</details>`;
}

// THE LEG'S SENSES (kogaki#1875), directly after the Move's Segments on the Brief-Leg route.
const legSensesSectionOf = (ls) => (ls ? legSensesSection(ls.reading, ls.edges) : legSensesSection(null, []));

// THE MODEL CALLS (kogaki#2056): one fold per call, its prompt and its answer; a call whose prompt was not kept says so,
// and one with no `exit` carries no exit line.
export const PROMPT_NOT_KEPT = "The prompt of this call was not kept.";
export function callsSection(calls) {
  if (!calls.length) return none("No model call was made.");
  return calls
    .map(
      (c) =>
        `<details class="part"><summary>${esc(c.stage)} call ${c.n}` +
        (c.exit === undefined ? "" : ` <span class="meta">exit ${esc(c.exit)} · ${esc(c.at)}</span>`) +
        "</summary>" +
        (c.stdin === null
          ? none(PROMPT_NOT_KEPT)
          : `<details class="sub"><summary>prompt</summary>${pre(c.stdin)}</details>`) +
        `<details class="sub" open><summary>answer</summary>${pre(c.stdout)}</details></details>`,
    )
    .join("");
}

export const NO_PARAGRAPH = "No paragraph was written.";
export const noneHtml = none;

// THE PAGE (kogaki#2056): the Playground's stylesheet and heading around the parts it is given.
export function sheetPage({ title, heading, top, body }) {
  return (
    `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(title)}</title><style>${proofSheetCss()}\n${ACCENT}</style>${mermaidScript()}</head><body>` +
    `<h1>${esc(heading)}</h1>${top}` +
    body +
    "</body></html>\n"
  );
}

// THE PARTS OF ONE LEG, in the Playground's order. `idPrefix` keeps the parts' ids apart where a page holds several Legs;
// `propositionParagraph` and `calls`, where given, stand for the ones read from the record (kogaki#2056).
export function legParts({
  outDir,
  record,
  proposition,
  structure,
  tables,
  paragraphs,
  paragraphPath,
  moveRoute = null,
  idPrefix = "",
  propositionParagraph = null,
  calls = null,
}) {
  const id = (x) => `${idPrefix}${x}`;
  const propositionHtml =
    propositionParagraph ??
    `<p>${esc(proposition.proposition)}</p><p class="meta">cite: ${esc(proposition.cite)}</p>` +
      paragraphHtml(paragraphPath, record);
  const mapping =
    tables && tables.length
      ? tables.map((t, i) => mappingTable(structure, t, i + 1)).join("")
      : structure
        ? mappingTable(structure, null)
        : none("Neither a structure nor a table was read.");
  const structureHtml = structure ? structureSection(structure) : none("No structure was read.");
  const callsHtml = callsSection(calls ?? readCalls(outDir, record.stages));
  return (
    (moveRoute
      ? part(id("move-structure"), "Move structure", edgesStructureSection(moveRoute.moveStructure)) +
        part(id("segments"), "Segments", edgesSegmentsSection(record, moveRoute)) +
        part(id("leg-senses"), "The Leg's Senses", legSensesSectionOf(moveRoute.legSenses)) +
        part(id("readback"), "Readback and Sample", readbackSection(record.readback))
      : "") +
    part(id("packet"), "Packet", packetSection(record)) +
    part(id("proposition-paragraph"), "Proposition and Paragraph", propositionHtml) +
    (moveRoute ? "" : part(id("segments"), "Segments", segmentsSection(record, paragraphs))) +
    part(id("bindings"), "Bindings", bindingsSection(record, paragraphs)) +
    part(id("mapping"), "Mapping", mapping) +
    part(id("analogy"), "Analogy Mapping", analogySection(record)) +
    part(id("structure"), "Structure", structureHtml) +
    part(id("call-records"), "Call Records", callRecordsSection(outDir, record)) +
    part(id("calls"), "Model calls", callsHtml)
  );
}

export function renderShortSheet({
  outDir,
  record,
  proposition,
  structure,
  tables,
  paragraphs,
  paragraphPath,
  moveRoute = null,
}) {
  const stages =
    `<p class="meta">${record.stages.map((s) => `${esc(s.stage)}: ${esc(s.state)}`).join(" · ")}</p>` +
    (record.stopped ? `<p class="stop">stopped — ${esc(record.stopped)}</p>` : "");
  return sheetPage({
    title: `Playground short Trial ${record.trial}`,
    heading: `Structure-Mapping Playground — short Trial ${record.trial}`,
    top: stages,
    body: legParts({ outDir, record, proposition, structure, tables, paragraphs, paragraphPath, moveRoute }),
  });
}
