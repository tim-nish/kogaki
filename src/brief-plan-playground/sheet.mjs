// The BriefPlanPlayground (kogaki#1776, kogaki#1967): one page over one adopted Brief file, rendered with no model
// call, its parts in a fixed order and every heading from one fixed list.
//
// SPEC REFERENCES IN THIS FILE (kogaki#902). The rule these entries are written under lives in
// `src/SPEC-REFERENCES.md` and is not restated here.
//
// THE NAMES THIS FILE USES, and the spec each one names:
//   The BriefPlanPlayground
//       specs/spec-draft-pipeline/SPEC.md
//
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { strandClaims } from "../brief/run-state.mjs";
import { proofSheetCss } from "../structure-mapping-playground/sheet.mjs";
import { elementLabel, readHolds } from "../compose/structure.mjs";
import { readBriefFiles } from "../compose/brief-files.mjs";
import { readSatellites, rolesFirstUsed, wholeReaderPath } from "../compose/satellites.mjs";
import { relationsAmongRelations, relationsAmongRoles } from "../structure-mapping/structure.mjs";
import { undeclaredLegKeyRefusal } from "../compose/leg-schema.mjs";
import { readDocumentPlan } from "../document-plan/file.mjs";
import { roleTreeHeldRefusal, roleTreeOf } from "../document-plan/role-tree-file.mjs";
import { PAGE_FILE, PLAN_RS_DIR, planPathOf, planRsDir } from "../document-plan/place.mjs";
import { DISCARDED, nameOf, readRs, RESTS_ON } from "../rs/file.mjs";
import { unitTexts } from "../unit-address.mjs";
import { passagePath, passageText, readReaderPath } from "../reader-path/file.mjs";
import { EARLIER, legStates, proseOf, statementsText, TO_BE_WRITTEN, writingDir } from "../reader-path/writings.mjs";

// THE BRIEFPLANPLAYGROUND'S PARTS, in order (kogaki#1776, kogaki#1805).
export const BRIEF_PARTS = ["Thesis", "Claims", "Structure Mapping", "Legs"];
// THE PARTS OF A DOCUMENTPLAN'S PAGE, in order (kogaki#1977, kogaki#1982); the last holds the text of the Units the
// plan's RS files cite, below everything read first.
export const PLAN_PARTS = ["ReaderPath", "Shared Roles", "RoleTree", "RS files", "Units"];
// THE PART DRAWN BETWEEN STRUCTURE MAPPING AND LEGS where satellites.yaml holds an entry (kogaki#1964).
export const ADDED_PART = "Added structures";
// THE ONLY HEADINGS THE SHEET CARRIES: the parts, and these, and one per entry of satellites.yaml.
export const BRIEF_HEADINGS = [
  ...BRIEF_PARTS,
  ADDED_PART,
  ...PLAN_PARTS,
  "Read from",
  "Roles",
  "Relations",
  "Higher-order relations",
  "Not connected",
  "Roles not shared",
  "Roles in the graph",
  "Roles outside the graph",
  "Discarded top Relations",
  "Statement",
  "Passage",
  "Packet",
  "Prose",
  "Draft",
];
// THE LINE UNDER THAT HEADING ON AN RS FILE'S CARD.
export const DISCARDED_LINE =
  "The reading gave these top Relations too, and the file does not keep them. Each is a further thing the text it was read from says.";
// THE LINE ABOVE THE LEGS TABLE (kogaki#1964).
export const FIRST_USED_LINE = "A Role first used at a Leg is what a Background placed before that Leg would explain.";
// EVERY COLUMN HEADING THE SHEET'S TABLES CARRY.
export const BRIEF_COLUMNS = [
  "id",
  "name",
  "claim",
  "reached",
  "holds",
  "from",
  "relation",
  "text",
  "relations",
  "claims",
  "why",
  "cite",
  "structure",
  "Roles first used here",
  "position",
  "rs",
  "nucleus",
  "context",
  "read from",
  "shared",
  "words",
  "over",
  "Role",
  "attached under",
  "the Attachment in words",
  "appears as",
  "depth",
  "sentence",
  "Roles",
  "under it",
  "statement",
  "units",
];
// THE WORDS THE BRIEFPLANPLAYGROUND NEVER PRINTS: the owner was never given their meaning (kogaki#1776).
export const BRIEF_RETIRED_WORDS = ["Trial", "Move", "Round"];
const ACCENT =
  ':root[data-theme="dark"]{--accent:#e0a458}h1,h2{color:var(--accent)}tr.named td{background:#4a3a12}tr.unreached td{opacity:.6}' +
  ".refusal{white-space:pre-wrap}.line{margin:.15em 0}.cols{display:grid;grid-template-columns:1fr 1fr;gap:1em}" +
  "h3{font-size:1.05em;margin:1.2em 0 .3em}h4{font-size:.8em;text-transform:uppercase;letter-spacing:.05em;margin:.8em 0 .2em;color:#9aa}";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const line = (text, cls = "line") => `<p class="${cls}">${esc(text)}</p>`;
const none = (text) => `<p class="muted">${esc(text)}</p>`;
function heading(level, name) {
  if (!BRIEF_HEADINGS.includes(name)) throw new Error(`the BriefPlanPlayground has no heading ${JSON.stringify(name)}`);
  return `<h${level}>${esc(name)}</h${level}>`;
}
const part = (name, body) =>
  `<section class="card" id="${esc(sectionAnchor(name))}">${heading(2, name)}${body}</section>`;
const table = (head, rows) => {
  const stray = head.find((h) => !BRIEF_COLUMNS.includes(h));
  if (stray !== undefined) throw new Error(`the BriefPlanPlayground has no column heading ${JSON.stringify(stray)}`);
  return tableHtml(head, rows);
};
const tableHtml = (head, rows) =>
  `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
const row = (cells, cls = "") =>
  `<tr${cls ? ` class="${cls}"` : ""}>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
const UNREACHED = "unreached — the article leaves it";

// ---- THE BRIEFPLANPLAYGROUND (kogaki#1776) ----
const MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.esm.min.mjs";
const BRIEF_CSS = ".diagram .mermaid{margin:.5em 0}tr.unreached td{color:#e07070}";

// EACH STRAND'S CLAIM SENTENCE: the headline the newest Brief run that wrote this file resolved, else the proposition a
// Leg of the Brief carries for it, else none. The runs are read beside the `theses/` the Brief sits in.
export function briefClaims(brief, briefPath, root = resolve(briefPath, "..", "..", "..")) {
  const runsDir = join(root, "runs", "brief");
  const rel = relative(root, resolve(briefPath)).split("\\").join("/");
  const runs = existsSync(runsDir) ? readdirSync(runsDir).sort().reverse() : [];
  let served = [];
  for (const d of runs) {
    const f = join(runsDir, d, "run-record.json");
    if (!existsSync(f)) continue;
    let rec;
    try {
      rec = JSON.parse(readFileSync(f, "utf8"));
    } catch {
      continue;
    }
    if (!(rec.artifacts_written || []).some((a) => a.artifact === "brief" && a.path === rel)) continue;
    if (rec.brief_run_state && existsSync(rec.brief_run_state))
      served = strandClaims(JSON.parse(readFileSync(rec.brief_run_state, "utf8")));
    break;
  }
  const fromRun = new Map(served.map((c) => [c.id, c.claim]));
  const fromLegs = new Map();
  for (const leg of brief.reader_path || [])
    for (const c of leg.claims || [])
      if (c.strand && c.proposition && !fromLegs.has(c.strand)) fromLegs.set(c.strand, c.proposition);
  return (brief.strands || []).map((s) => ({ id: s.id, claim: fromRun.get(s.id) ?? fromLegs.get(s.id) ?? null }));
}

// THE STRUCTURE GRAPH: each element a node labelled by its name and claim ids, a relation joined to its Roles, a higher-order
// relation joined by a thick edge to what it relates, the apex blue and every unreached element red. Each entry of
// satellites.yaml (kogaki#1964) is a subgraph whose node ids are prefixed `<entry id>__`, as `r_1` repeats across
// structures.
const quote = (s) => `"${String(s).replace(/"/g, "#quot;")}"`;
function elementLines(structure, claims, id = (x) => x, pad = "  ") {
  const lines = [];
  for (const x of [...structure.roles, ...relationsAmongRoles(structure), ...relationsAmongRelations(structure)])
    lines.push(`${pad}${id(x.id)}[${quote(elementLabel(structure, x.id, claims))}]`);
  for (const r of relationsAmongRoles(structure))
    for (const role of r.between) lines.push(`${pad}${id(r.id)} --- ${id(role)}`);
  for (const h of relationsAmongRelations(structure))
    for (const x of h.relates) lines.push(`${pad}${id(h.id)} ==> ${id(x)}`);
  return lines;
}

export function structureGraphText(structure, claims, satellites = []) {
  const left = unreachedIds(structure);
  const apex = structure.attains_thesis ? [structure.attains_thesis] : [];
  const lines = ["flowchart TB"];
  if (!satellites.length) lines.push(...elementLines(structure, claims));
  else {
    lines.push(`  subgraph nucleus[${quote("Brief")}]`, ...elementLines(structure, claims, (x) => x, "    "), "  end");
    for (const e of satellites) {
      const id = (x) => `${e.id}__${x}`;
      lines.push(
        `  subgraph ${e.id}[${quote(`${e.id} · ${e.rst_relation} · before ${e.before}`)}]`,
        ...elementLines(e.structure, e.sources || [], id, "    "),
        "  end",
      );
      for (const x of unreachedIds(e.structure)) left.add(id(x));
    }
    for (const e of satellites)
      lines.push(
        `  ${e.id}__${e.structure.attains_thesis} -. ${quote(e.rst_relation)} .-> ${structure.attains_thesis}`,
      );
    apex.push(...satellites.map((e) => `${e.id}__${e.structure.attains_thesis}`));
  }
  lines.push(
    "  classDef apex fill:#2b5fa8,stroke:#9cc2ff,color:#ffffff",
    "  classDef unreached fill:#8a2626,stroke:#ff9a9a,color:#ffffff",
  );
  if (apex.length) lines.push(`  class ${apex.join(",")} apex`);
  if (left.size) lines.push(`  class ${[...left].join(",")} unreached`);
  return lines.join("\n");
}

function structureGraph(structure, claims, satellites) {
  const text = structureGraphText(structure, claims, satellites);
  return `<div class="diagram"><div class="mermaid">${esc(text)}</div><details><summary>Graph as text</summary><pre>${esc(text)}</pre></details></div>`;
}

function unreachedIds(structure) {
  const u = structure.unreached || {};
  const left = new Set((u.relations || []).map((x) => x.id));
  const among = relationsAmongRoles(structure);
  for (const r of among)
    if (left.has(r.id))
      for (const role of r.between) {
        if (!among.some((o) => !left.has(o.id) && o.between.includes(role))) left.add(role);
      }
  return left;
}

// THE ROLES, RELATIONS AND HIGHER-ORDER RELATIONS TABLES of one structure, at heading `level`, every element a row and
// an unreached one marked; `whyOf`, where given, fills a `why` column of the higher-order relations.
function structureTables(structure, claims, level, whyOf = null) {
  const left = unreachedIds(structure);
  const cls = (id) => (left.has(id) ? "unreached" : "");
  const holds = (h) => esc(readHolds(structure, h));
  const elements = (list, holdsOf, fromOf, why = null) =>
    table(
      ["id", "name", "holds", "from", ...(why ? ["why"] : [])],
      list.map((x) => row([esc(x.id), esc(x.name ?? ""), holdsOf(x), fromOf(x), ...(why ? [why(x)] : [])], cls(x.id))),
    );
  return (
    heading(level, "Roles") +
    elements(
      structure.roles,
      (r) => esc(r.context ?? ""),
      (r) => esc((r.claims || []).join(", ")),
    ) +
    heading(level, "Relations") +
    elements(
      relationsAmongRoles(structure),
      (r) => holds(r.holds),
      (r) => esc(r.from ?? ""),
    ) +
    heading(level, "Higher-order relations") +
    elements(
      relationsAmongRelations(structure),
      (h) => holds(h.holds),
      (h) => (h.id === structure.attains_thesis ? "" : esc([].concat(h.from ?? []).join(", "))),
      whyOf,
    )
  );
}

// THE ADDED STRUCTURES PART (kogaki#1964): per entry of satellites.yaml, in the order of the file, its heading, its
// sources and its three tables.
function addedStructures(satellites) {
  return satellites
    .map(
      (e) =>
        `<h3>${esc(`${e.id}: ${e.rst_relation}, before ${e.before}`)}</h3>` +
        table(
          ["id", "cite", "claim"],
          (e.sources || []).map((u) => row([esc(u.id), esc(u.cite), esc(u.claim)])),
        ) +
        structureTables(e.structure, e.sources || [], 4),
    )
    .join("");
}

// THE LEGS PART (kogaki#1964): the whole Reader Path in order, the `structure` column drawn only with entries, and for each
// Leg of the Brief the names of the Roles it is the first to use.
function legsPart(brief, claims, satellites) {
  const structure = brief.structure;
  const first = rolesFirstUsed(structure, brief.reader_path || []);
  const roleName = new Map(structure.roles.map((r) => [r.id, r.name ?? r.id]));
  const byId = new Map(satellites.map((e) => [e.id, e]));
  const rows = wholeReaderPath(brief, { satellites }).map((l) => {
    const e = l.satellite ? byId.get(l.satellite) : null;
    const label = e
      ? elementLabel(e.structure, l.relation, e.sources || [])
      : elementLabel(structure, l.relation, claims);
    return row([
      esc(l.leg_id),
      ...(satellites.length ? [esc(e ? `${e.id} (${e.rst_relation})` : "Brief")] : []),
      esc(label),
      esc(l.text),
      esc(e ? "" : (first.get(l.leg_id) || []).map((id) => roleName.get(id)).join(", ")),
    ]);
  });
  return (
    line(FIRST_USED_LINE) +
    table(["id", ...(satellites.length ? ["structure"] : []), "relation", "text", "Roles first used here"], rows)
  );
}

export function renderBriefPlanPlayground({ brief, claims, satellites = [] }) {
  for (const leg of brief.reader_path || []) {
    const bad = undeclaredLegKeyRefusal(leg, `Leg ${leg.leg_id}`);
    if (bad) throw new Error(bad);
    if (typeof leg.text !== "string")
      throw new Error(
        `Leg ${leg.leg_id} carries no \`text\`: this Brief predates kogaki#1775; regenerate it with /brief`,
      );
  }
  const structure = brief.structure;
  if (!structure) throw new Error("the Brief carries no `structure` to render");
  const leftClaims = new Set(((structure.unreached || {}).claims || []).map((c) => c.id));
  const nameOf = (id) => esc(elementLabel(structure, id, claims));
  // THE CONNECTIONS THE READ WEIGHED (kogaki#1817): a Brief read before it carries none, and its sheet is unchanged.
  const considered = Array.isArray(structure.considered) ? structure.considered : null;
  const claimText = new Map(claims.map((c) => [c.id, c.claim]));
  const criterion = (c) =>
    c.criterion.map((id) => esc(`${id}: ${claimText.get(id) ?? "no claim sentence recorded"}`)).join("<br>");
  const connectedWhy = (h) => {
    const c = (considered || []).find(
      (x) =>
        x.verdict === "connected" &&
        x.relations.length === h.relates.length &&
        x.relations.every((id) => h.relates.includes(id)),
    );
    return c ? esc(c.why) : "";
  };
  const notConnected = considered
    ? heading(3, "Not connected") +
      table(
        ["relations", "claims", "why"],
        considered
          .filter((c) => c.verdict === "not_connected")
          .map((c) => row([c.relations.map(nameOf).join(", "), criterion(c), esc(c.why)])),
      )
    : "";
  const parts = [
    part("Thesis", line(brief.thesis)),
    part(
      "Claims",
      table(
        ["id", "claim", "reached"],
        claims.map((c) =>
          row(
            [
              esc(c.id),
              c.claim === null ? none("no claim sentence recorded") : esc(c.claim),
              esc(leftClaims.has(c.id) ? UNREACHED : "reached"),
            ],
            leftClaims.has(c.id) ? "unreached" : "",
          ),
        ),
      ),
    ),
    part(
      "Structure Mapping",
      structureGraph(structure, claims, satellites) +
        structureTables(structure, claims, 3, considered ? connectedWhy : null) +
        notConnected,
    ),
    ...(satellites.length ? [part(ADDED_PART, addedStructures(satellites))] : []),
    part("Legs", legsPart(brief, claims, satellites)),
  ];
  return (
    `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>BriefPlanPlayground ${esc(brief.slug)}</title><style>${proofSheetCss()}\n${ACCENT}${BRIEF_CSS}</style>` +
    `<script type="module">import mermaid from "${MERMAID_CDN}"; mermaid.initialize({ startOnLoad: true, theme: "dark" });</script></head><body>` +
    `<h1>BriefPlanPlayground — ${esc(brief.slug)}</h1>` +
    parts.join("") +
    "</body></html>\n"
  );
}

// ---- A DOCUMENTPLAN'S PAGE (kogaki#1977, kogaki#1982): a graph of its RS files, its shared Roles, and one card per RS ----
// THE MARK ON THE TOP NUCLEUS.
export const TOP_NUCLEUS = "top Nucleus";
// THE COLOURS OF THE SHARED ROLES, taken in the order of `shared_roles` and begun again after the twelfth (kogaki#1982).
export const SHARED_COLOURS = [
  "#8dd3c7",
  "#ffffb3",
  "#bebada",
  "#fb8072",
  "#80b1d3",
  "#fdb462",
  "#b3de69",
  "#fccde5",
  "#d9d9d9",
  "#bc80bd",
  "#ccebc5",
  "#ffed6f",
];
const PLAN_CSS =
  ".cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,34em),1fr));gap:1em}" +
  ".rs-card{border:1px solid #445;border-radius:6px;padding:.4em .9em;min-width:0;overflow-x:auto}" +
  ".mermaid svg{max-width:100%;height:auto}.swatch{display:inline-block;width:.8em;height:.8em;border-radius:2px;margin-right:.35em;vertical-align:middle}" +
  "mark{color:#111;border-radius:3px;padding:0 .15em}mark.plain{background:transparent;color:inherit;border:1px solid #889}mark sub{font-size:.7em;margin-left:.15em}" +
  // The inherited stylesheet holds a graph's box to 220px; a taller graph would run under the line below it (kogaki#1995).
  ".diagram .mermaid{max-height:none}.legend span{margin-right:1em;white-space:nowrap}td mark{line-height:1.9}" +
  ".unit{margin:0 0 1.4em}.unit-address{overflow-wrap:anywhere;font-weight:600}" +
  ".unit-text{white-space:pre-wrap;border-left:2px solid #445;padding-left:.7em;margin:.4em 0 .8em}" +
  ".role-tree-roles td{vertical-align:top}.role-tree-roles code{margin-right:.4em}";

// A Role's words in each source, as the engine's Target holds them (kogaki#1991).
const wordsOf = (role) => role.target.map((e) => e.words.join(", ")).join("; ");
const graphDiv = (text) =>
  `<div class="diagram"><div class="mermaid">${esc(text)}</div><details><summary>Graph as text</summary><pre>${esc(text)}</pre></details></div>`;
const swatch = (colour) => `<span class="swatch" style="background:${colour}"></span>`;
const sharedCell = (s) => (s ? `${swatch(s.colour)}${esc(s.name)}` : "");

// THE SHARED ROLE OF EACH MEMBER, keyed `<rs>:<role id>`, with its colour.
export function sharedOfPlan(plan) {
  const out = new Map();
  (plan.shared_roles || []).forEach((s, i) => {
    const colour = SHARED_COLOURS[i % SHARED_COLOURS.length];
    for (const m of s.members) out.set(`${m.rs}:${m.role}`, { name: s.name, colour });
  });
  return out;
}

// THE FIRST SHARED ROLE MEMBER WHOSE RS FILE DOES NOT HOLD ITS ROLE, as the one stderr line, or null.
export function unheldMemberRefusal(plan, records) {
  for (const s of plan.shared_roles || [])
    for (const m of s.members)
      if (!records.get(m.rs).record.roles.some((r) => r.id === m.role))
        return `the shared Role ${s.name}: the member ${m.rs}:${m.role} names a Role the RS ${m.rs} does not hold`;
  return null;
}

// THE READERPATH GRAPH: one node per RS labelled with its position and name, one arrow per connection from its
// Satellite to its Nucleus labelled with the relation, left to right, the top Nucleus marked.
export function readerPathGraphText(plan, top) {
  const node = (rs) => `p${plan.order.indexOf(rs) + 1}`;
  const lines = ["flowchart LR"];
  plan.order.forEach((rs, i) => lines.push(`  ${node(rs)}[${quote(`${i + 1} · ${rs}`)}]`));
  for (const c of plan.connections) lines.push(`  ${node(c.satellite)} -- ${quote(c.relation)} --> ${node(c.nucleus)}`);
  lines.push("  classDef apex fill:#2b5fa8,stroke:#9cc2ff,color:#ffffff", `  class ${node(top)} apex`);
  return lines.join("\n");
}

// ONE RS'S GRAPH: a Role node labelled with its id, name and words, a Relation node with its id and name, a Relation
// between Roles joined to its two Roles, a Relation between Relations joined by a thick arrow to the two it relates,
// the ApexRelation marked and each shared Role's node in its colour.
export function rsGraphText(rs, record, apex, shared) {
  const lines = ["flowchart TB"];
  for (const r of record.roles) lines.push(`  ${r.id}[${quote(`${r.id} · ${nameOf(r)}<br/>“${wordsOf(r)}”`)}]`);
  for (const c of record.relations) lines.push(`  ${c.id}([${quote(`${c.id} · ${nameOf(c)}`)}])`);
  for (const c of record.relations)
    if (c.between) for (const r of c.between) lines.push(`  ${c.id} --- ${r}`);
    else for (const x of c.relates) lines.push(`  ${c.id} ==> ${x}`);
  lines.push("  classDef apex fill:#2b5fa8,stroke:#9cc2ff,color:#ffffff", `  class ${apex.id} apex`);
  const colours = [];
  for (const r of record.roles) {
    const s = shared.get(`${rs}:${r.id}`);
    if (!s) continue;
    let k = colours.indexOf(s.colour);
    if (k < 0) {
      k = colours.push(s.colour) - 1;
      lines.push(`  classDef shared${k} fill:${s.colour},stroke:#ffffff,color:#111111`);
    }
    lines.push(`  class ${r.id} shared${k}`);
  }
  return lines.join("\n");
}

// THE STATEMENT WITH EACH OCCURRENCE OF EACH ROLE'S WORDS MARKED by that Role's id, in its shared colour where it has
// one; an occurrence overlapping one met earlier, or a longer one at the same place, is left unmarked.
export function markedStatement(rs, record, text, shared) {
  const found = [];
  const lower = text.toLowerCase();
  for (const r of record.roles)
    for (const w of r.target.flatMap((e) => e.words).map((x) => x.toLowerCase()))
      for (let at = lower.indexOf(w); w && at >= 0; at = lower.indexOf(w, at + 1))
        found.push({ at, end: at + w.length, role: r });
  found.sort((x, y) => x.at - y.at || y.end - x.end);
  let out = "";
  let pos = 0;
  for (const f of found) {
    if (f.at < pos) continue;
    const s = shared.get(`${rs}:${f.role.id}`);
    const style = s ? ` style="background:${s.colour}"` : ' class="plain"';
    out += `${esc(text.slice(pos, f.at))}<mark${style} title="${esc(f.role.id)}">${esc(text.slice(f.at, f.end))}<sub>${esc(f.role.id)}</sub></mark>`;
    pos = f.end;
  }
  return out + esc(text.slice(pos));
}

// THE LINES OF THE UNITS PART.
export const NO_PLAN_UNITS_LINE = "The RS files of this plan cite no Unit.";
export const UNIT_AS_CITED_LINE = "The gateway serves this Unit at the hash cited.";
export const UNIT_NOT_SERVED_LINE = "Its text could not be read: the gateway serves no Unit at this address.";
export const unitMovedLine = (hash) =>
  `The gateway now serves this Unit at the hash ${hash}, which is not the hash cited; the text below is the one served now.`;
export const unitsNotReadLine = (reason) =>
  `Its text could not be read: the read through the gateway failed (${reason}).`;
// The RS files citing a Unit, each as its card's heading prints it.
export const unitCitedByLine = (cards) => `Cited by ${cards.join(", ")}`;

// The cites of the Units an RS file rests on: those under `rests_on`, or each source's where the file was read from
// Units.
const citesOf = (record) =>
  Object.hasOwn(record, RESTS_ON) ? record[RESTS_ON] : record.sources.map((s) => s.cite).filter(Boolean);
const addressOf = (cite) => String(cite).split("@")[0];
// THE ANCHOR OF A UNIT'S ENTRY IN THE UNITS PART, and of a Leg's card, made from the address or the id (kogaki#2072).
export const unitAnchor = (address) => `unit-${String(address).replace(/[^A-Za-z0-9_-]/g, "-")}`;
export const legAnchor = (id) => `leg-${String(id).replace(/[^A-Za-z0-9_-]/g, "-")}`;
// THE LABEL OF A UNIT A LEG CITES (kogaki#2072): `kind:title`, the title the first 24 characters of the first line
// of the Unit's text after its leading marks, `…` ending a longer line, or of the address's local name where the text
// was not read. The page gives a Unit no number.
export const UNIT_LABEL_CHARS = 24;
export function unitLabel(address, text) {
  const [, rest = ""] = String(address).split("::");
  const [kind, local = ""] = rest.split("/");
  if (text === null || text === undefined) return `${kind}:${[...local].slice(0, UNIT_LABEL_CHARS).join("")}`;
  const first = [
    ...(
      String(text)
        .split("\n")
        .find((l) => l.trim()) ?? ""
    )
      .replace(/^[#*\s]+/, "")
      .trimEnd(),
  ];
  return `${kind}:${first.slice(0, UNIT_LABEL_CHARS).join("")}${first.length > UNIT_LABEL_CHARS ? "…" : ""}`;
}
// An RS file's card as its heading names it.
const cardName = (rs, i) => `${i + 1} · ${rs}`;

// THE UNITS PART: each Unit the plan's RS files cite, once, in the order first cited down the plan's order. Under each
// cite of its address stand the RS files citing it and, where the Unit was read, whether the hash cited is the one
// served now; then the Unit's plain words where it has them and its text as the gateway serves it now, not folded. A
// Unit whose text was not read stands with the reason. `served` is what `unitTexts` returned. `anchored` gives each
// entry its anchor, on the page of a plan that has a ReaderPath (kogaki#2072).
function unitsPart(plan, records, served, anchored = false) {
  const byAddress = new Map();
  plan.order.forEach((rs, i) => {
    if (!records.has(rs)) return;
    for (const cite of citesOf(records.get(rs).record)) {
      const address = addressOf(cite);
      if (!byAddress.has(address)) byAddress.set(address, new Map());
      const cites = byAddress.get(address);
      if (!cites.has(cite)) cites.set(cite, []);
      if (!cites.get(cite).includes(cardName(rs, i))) cites.get(cite).push(cardName(rs, i));
    }
  });
  if (!byAddress.size) return line(NO_PLAN_UNITS_LINE);
  return [...byAddress]
    .map(([address, cites]) => {
      const unit = served.ok ? served.units.get(address) : null;
      const why = served.ok
        ? UNIT_NOT_SERVED_LINE
        : unitsNotReadLine(String(served.reason).split("\n")[0].slice(0, 300));
      const cited = [...cites]
        .map(
          ([cite, cards]) =>
            `<p class="line unit-address">${esc(cite)}</p>` +
            line(unitCitedByLine(cards)) +
            line(
              !unit
                ? why
                : unit.hash === (String(cite).split("@")[1] ?? "")
                  ? UNIT_AS_CITED_LINE
                  : unitMovedLine(unit.hash),
              "muted",
            ),
        )
        .join("");
      return (
        `<div class="unit"${anchored ? ` id="${unitAnchor(address)}"` : ""}>${cited}` +
        (unit
          ? (unit.gloss ? line(`In plain words: ${unit.gloss}`) : "") + `<div class="unit-text">${esc(unit.text)}</div>`
          : "") +
        "</div>"
      );
    })
    .join("");
}

// THE TOP RELATIONS AN RS FILE'S READING GAVE AND THE FILE DOES NOT KEEP, under the card's Relations; nothing where
// the file names none.
function discardedTable(list) {
  if (!Array.isArray(list) || !list.length) return "";
  const quoted = (words) => words.map((w) => `“${esc(w)}”`).join(" · ");
  return (
    heading(4, "Discarded top Relations") +
    line(DISCARDED_LINE, "muted") +
    table(
      ["name", "depth", "sentence", "Roles", "words", "under it", "why"],
      list.map((d) =>
        row([
          esc(d.name),
          esc(d.depth),
          esc(d.sentence),
          d.roles.map((r) => `${esc(r.name)} ${quoted(r.words)}`).join("<br/>"),
          quoted(d.words),
          (d.under || []).map((u) => `${esc(u.name)}: ${esc(u.sentence)} ${quoted(u.words)}`).join("<br/>"),
          esc(d.why ?? ""),
        ]),
      ),
    )
  );
}

// ONE RS FILE'S CARD: its heading and join, what it was read from, its graph, its Roles and its Relations. A file read
// from a statement shows the statement alone; the Units it rests on stand in the Units part, named by this card.
function rsCard(rs, i, { record, apex }, join, shared) {
  const statement = Object.hasOwn(record, RESTS_ON);
  const readFrom = statement
    ? `<p class="line">${markedStatement(rs, record, record.sources[0].text, shared)}</p>`
    : table(
        ["id", "cite"],
        record.sources.map((s) => row([esc(s.id), esc(s.cite)])),
      );
  return (
    `<article class="rs-card"><h3>${esc(cardName(rs, i))}</h3>` +
    line(join ? `${join.relation} → ${join.nucleus}` : TOP_NUCLEUS) +
    heading(4, "Read from") +
    readFrom +
    graphDiv(rsGraphText(rs, record, apex, shared)) +
    heading(4, "Roles") +
    table(
      ["id", "name", "shared", "words", "context"],
      record.roles.map((r) =>
        row([
          esc(r.id),
          esc(nameOf(r)),
          sharedCell(shared.get(`${rs}:${r.id}`)),
          esc(wordsOf(r)),
          esc(r.abstraction.context),
        ]),
      ),
    ) +
    heading(4, "Relations") +
    table(
      ["id", "name", "over", "holds"],
      record.relations.map((c) =>
        row([esc(c.id), esc(nameOf(c)), esc((c.between || c.relates).join(", ")), esc(c.abstraction.holds)]),
      ),
    ) +
    discardedTable(record[DISCARDED]) +
    "</article>"
  );
}

// THE SHARED ROLES PART: one row per member of each shared Role in the plan's order, then every other Role.
function sharedRolesPart(plan, records, shared) {
  const roleOf = (rs, id) => records.get(rs).record.roles.find((r) => r.id === id);
  const members = (plan.shared_roles || []).flatMap((s) =>
    s.members.map((m) => {
      const r = roleOf(m.rs, m.role);
      return row([sharedCell(shared.get(`${m.rs}:${m.role}`)), esc(m.rs), esc(r.id), esc(nameOf(r)), esc(wordsOf(r))]);
    }),
  );
  const rest = plan.order.flatMap((rs) =>
    records
      .get(rs)
      .record.roles.filter((r) => !shared.has(`${rs}:${r.id}`))
      .map((r) => row([esc(rs), esc(r.id), esc(nameOf(r)), esc(wordsOf(r))])),
  );
  return (
    table(["shared", "rs", "id", "name", "words"], members) +
    heading(3, "Roles not shared") +
    table(["rs", "id", "name", "words"], rest)
  );
}

// THE LINES OF THE ROLE TREE PART.
export const NO_ATTACHMENT_LINE = "The plan puts no Role under another.";
export const STATEMENT_ONLY = "in the statement, no Role";
export const IN_NO_TEXT = "in no text";

// THE DEEPEST TREE OF A PLAN'S ROLETREE: the root with the longest chain of Attachments under it, and of two as long
// the one holding more Roles; null where no Role stands under another.
export function deepestTree(nodes) {
  const depth = (n) => 1 + Math.max(0, ...n.children.map(depth));
  const size = (n) => 1 + n.children.reduce((s, c) => s + size(c), 0);
  const roots = nodes.filter((n) => !n.parent && n.children.length);
  return roots.reduce((best, r) => {
    if (!best) return r;
    const d = depth(r) - depth(best);
    return d > 0 || (d === 0 && size(r) > size(best)) ? r : best;
  }, null);
}

// THE DEEPEST TREE'S GRAPH: one node for each Role of the tree labelled with its short name, one arrow from a Role to
// each Role attached under it, top down, a shared Role's node edged in its colour.
export function roleTreeGraphText(root, short, colourOf) {
  const id = (n) => `t${n.index}`;
  const lines = ["flowchart TD"];
  const walk = (n) => {
    lines.push(`  ${id(n)}[${quote(short(n))}]`);
    if (colourOf(n)) lines.push(`  style ${id(n)} stroke:${colourOf(n)},stroke-width:3px`);
    for (const c of n.children) {
      lines.push(`  ${id(n)} --> ${id(c)}`);
      walk(c);
    }
  };
  walk(root);
  return lines.join("\n");
}

// THE ROLETREE PART: the deepest tree drawn as a graph of short names, then two tables of the same columns, the Roles
// in the graph and the Roles outside it. A row is one Role: its short name, the Role it is attached under, the
// Attachment's sentence, and every place it appears -- a Role of an RS file by its id and words, and words a statement
// carries where its RS file holds no such Role. A shared Role is one row.
function roleTreePart(plan, records) {
  const heads = new Map(plan.order.map((rs, i) => [rs, `${i + 1} · ${rs}`]));
  const rolesOf = (rs) =>
    records.get(rs).record.roles.map((r) => ({ id: r.id, name: nameOf(r), words: r.target.flatMap((e) => e.words) }));
  const nodes = roleTreeOf(plan, rolesOf);
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const base = (n) => n.label || n.name;
  const twice = new Set(nodes.map(base).filter((b, i, all) => all.indexOf(b) !== i));
  const short = (n) =>
    n.kind === "rs" && twice.has(base(n)) ? `${base(n)} · ${plan.order.indexOf(n.stands[0].rs) + 1}` : base(n);
  const colourOf = (n) => (n.kind === "shared" ? SHARED_COLOURS[n.index % SHARED_COLOURS.length] : null);
  const idsOf = (n) =>
    n.kind === "shared"
      ? plan.shared_roles.find((s) => s.name === n.name).members.map((m) => m.role)
      : n.kind === "rs"
        ? [n.name.split(":")[1]]
        : [];
  const appears = (n) => {
    const ids = idsOf(n);
    const held = n.stands.map((s, i) =>
      ids[i]
        ? `<code>${esc(ids[i])}</code>“${esc(s.words.join(", "))}” <span class="muted">${esc(heads.get(s.rs))}</span>`
        : `“${esc(s.words.join(", "))}” <span class="muted">${esc(heads.get(s.rs))} · ${STATEMENT_ONLY}</span>`,
    );
    const said = n.mentioned.map(
      (s) => `“${esc(s.words.join(", "))}” <span class="muted">${esc(heads.get(s.rs))} · ${STATEMENT_ONLY}</span>`,
    );
    return [...held, ...said].join("<br>") || `<span class="muted">${IN_NO_TEXT}</span>`;
  };
  const under = (n) => (n.parent ? esc(short(byName.get(n.parent))) : "");
  const rowOf = (n) =>
    row([`${colourOf(n) ? swatch(colourOf(n)) : ""}${esc(short(n))}`, under(n), esc(n.holds || ""), appears(n)]);
  const walk = (n) => [n, ...n.children.flatMap(walk)];
  const root = deepestTree(nodes);
  const inside = root ? walk(root) : [];
  const outside = [
    ...nodes.filter((n) => !n.parent && n.children.length && n !== root).flatMap(walk),
    ...nodes.filter((n) => !n.parent && !n.children.length),
  ];
  const roles = (ns) =>
    `<div class="role-tree-roles">${table(["Role", "attached under", "the Attachment in words", "appears as"], ns.map(rowOf))}</div>`;
  return (
    (root
      ? graphDiv(roleTreeGraphText(root, short, colourOf)) + heading(3, "Roles in the graph") + roles(inside)
      : line(NO_ATTACHMENT_LINE, "muted")) +
    heading(3, root ? "Roles outside the graph" : "Roles") +
    roles(outside)
  );
}

// `records` maps each RS of the plan to what readRs returned for it; `served` is what `unitTexts` returned for the
// Units the RS files cite.
export function renderPlanPage({ name, plan, top, records, served }) {
  const joinOf = new Map(plan.connections.map((c) => [c.satellite, c]));
  const shared = sharedOfPlan(plan);
  // A statement is marked as its card marks it, so each shared Role's words carry one colour down the whole ReaderPath.
  const readFromCell = (rs, { record }) =>
    Object.hasOwn(record, RESTS_ON)
      ? markedStatement(rs, record, record.sources[0].text, shared)
      : record.sources.map((s) => esc(s.cite)).join("<br>");
  const legend = (plan.shared_roles || []).length
    ? `<p class="line legend">${plan.shared_roles.map((s, i) => `<span>${swatch(SHARED_COLOURS[i % SHARED_COLOURS.length])}${esc(s.name)}</span>`).join(" ")}</p>`
    : "";
  const readerPath = table(
    ["position", "rs", "read from", "relation", "nucleus"],
    plan.order.map((rs, i) => {
      const c = joinOf.get(rs);
      return row(
        [
          esc(i + 1),
          esc(rs) + (rs === top ? ` <span class="muted">${esc(TOP_NUCLEUS)}</span>` : ""),
          readFromCell(rs, records.get(rs)),
          esc(c ? c.relation : ""),
          esc(c ? c.nucleus : ""),
        ],
        rs === top ? "named top" : "",
      );
    }),
  );
  const parts = [
    part("ReaderPath", graphDiv(readerPathGraphText(plan, top)) + legend + readerPath),
    part("Shared Roles", sharedRolesPart(plan, records, shared)),
    part("RoleTree", roleTreePart(plan, records)),
    part(
      "RS files",
      `<div class="cards">${plan.order.map((rs, i) => rsCard(rs, i, records.get(rs), joinOf.get(rs), shared)).join("")}</div>`,
    ),
    part("Units", unitsPart(plan, records, served)),
  ];
  return (
    `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>BriefPlanPlayground ${esc(name)}</title><style>${proofSheetCss()}\n${ACCENT}${BRIEF_CSS}${PLAN_CSS}</style>` +
    `<script type="module">import mermaid from "${MERMAID_CDN}"; mermaid.initialize({ startOnLoad: true, theme: "dark" });</script></head><body>` +
    `<h1>BriefPlanPlayground — ${esc(name)}</h1>` +
    parts.join("") +
    "</body></html>\n"
  );
}

// ---- A PLAN'S PAGE OVER ITS READERPATH (kogaki#2064): the Legs in the ReaderPath's order, each Section under its
// title, each Leg's card carrying its Statement, Passage, Packet and Prose, then its RS file where it has one ----
export const ORDER_LINE = "document-plan.yaml orders the Legs otherwise; this page follows reader-path.yaml.";
export const OTHER_WORDING_LINE = "The RS file was read from another wording than the Statement.";
export const NO_RS_LINE = "No RS was read for this Leg.";
export const NO_WRITING_LINE = "No writing is chosen.";
export const WRITTEN_LINE = "Written.";
export const EARLIER_LINE = "Written under an earlier ReaderPath.";
export const toBeWrittenLine = (reason) => `To be written: ${reason}.`;
export const planPartsLine = (rs) =>
  `Drawn only where every RS file the DocumentPlan orders exists; the RS ${rs} has no file.`;
// LINKS READABLE ON THE DARK PAGE (kogaki#2076), each colour above 7 to 1 against the page and the navigation control;
// a link in a graph keeps the colour the graph gives its node.
export const LINK_COLOUR = "#8ab4f8";
export const VISITED_COLOUR = "#c4a7f5";
const LINK_CSS =
  `a{color:${LINK_COLOUR}}a:visited{color:${VISITED_COLOUR}}` + ".mermaid a,.mermaid a:visited{color:inherit}";
const RP_CSS =
  "h3.section-title{font-size:1.2em;margin:1.4em 0 .5em}.rs-card details{margin:.3em 0}" +
  ".unit-label{font-size:.8em;white-space:nowrap;margin-right:.5em}" +
  ".copy-line{text-align:right;margin:.3em 0}.copy{font-size:.75em;opacity:.7;cursor:pointer;background:none;color:inherit;border:1px solid #556;border-radius:4px}" +
  ".page-nav{position:fixed;right:1em;bottom:1em;z-index:10;font-size:.85em;background:#1d2128;border:1px solid #445;border-radius:6px;opacity:.85}" +
  ".page-nav summary{cursor:pointer;list-style:none;padding:.25em .6em}.page-nav summary::-webkit-details-marker{display:none}" +
  ".page-nav a{display:block;padding:.2em .9em}" +
  LINK_CSS +
  ".leg-mark{font-size:.75em;opacity:.7}";
// THE ONE NAVIGATION CONTROL (kogaki#2072): fixed at the lower right, closed until used, then the top of the page and
// each part by its heading, in the page's order. The anchor of a part is the one `part` gives its section.
export const sectionAnchor = (name) => name.toLowerCase().replace(/[^a-z]+/g, "-");
export const TOP_LINK = "Top of the page";
const pageNav = (names) =>
  `<details class="page-nav"><summary title="Go to a part of the page">☰</summary><nav>` +
  `<a href="#top">${esc(TOP_LINK)}</a>` +
  names.map((n) => `<a href="#${sectionAnchor(n)}">${esc(n)}</a>`).join("") +
  "</nav></details>";
// THE COPY CONTROL ON THE READERPATH TABLE: it copies the Statements as a Packet lists them.
export const COPY_LABEL = "Copy Statements";
const copyControl = (text) =>
  `<div class="copy-line"><button type="button" class="copy" data-copy="${esc(text)}">${esc(COPY_LABEL)}</button></div>`;
// Choosing a link of the navigation control closes it; the copy control writes its text to the clipboard, through
// the older route where the page's origin gives no clipboard.
const PAGE_SCRIPT =
  'document.querySelector(".page-nav").addEventListener("click",(e)=>{if(e.target.closest("a"))e.currentTarget.open=false;});' +
  'document.querySelectorAll("button.copy").forEach((b)=>b.addEventListener("click",()=>{const t=b.dataset.copy;' +
  'const old=()=>{const a=document.createElement("textarea");a.value=t;document.body.append(a);a.select();document.execCommand("copy");a.remove();};' +
  '(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).catch(old).then(()=>{b.textContent="Copied";setTimeout(()=>{b.textContent=' +
  JSON.stringify(COPY_LABEL) +
  "},1500);});}));";

// THE READERPATH GRAPH OVER LEGS: one node per Leg labelled with its number and id, one arrow per connection of the
// DocumentPlan joining two Legs, the top Nucleus marked where it is a Leg, each node a link to its Leg's card.
export function legsGraphText(legs, connections, top) {
  const at = new Map(legs.map((l) => [l.id, l.number]));
  const lines = ["flowchart LR"];
  for (const l of legs) lines.push(`  p${l.number}[${quote(`${l.number} · ${l.id}`)}]`);
  for (const l of legs) lines.push(`  click p${l.number} href "#${legAnchor(l.id)}" _self`);
  for (const c of connections)
    if (at.has(c.satellite) && at.has(c.nucleus))
      lines.push(`  p${at.get(c.satellite)} -- ${quote(c.relation)} --> p${at.get(c.nucleus)}`);
  if (at.has(top))
    lines.push("  classDef apex fill:#2b5fa8,stroke:#9cc2ff,color:#ffffff", `  class p${at.get(top)} apex`);
  return lines.join("\n");
}

// THE LABELS OF THE UNITS A LEG'S RS FILE CITES, each a link to the Unit's entry in the Units part, its whole
// address shown when the pointer rests on it; nothing where it cites none.
function unitLabels(rs, served) {
  const addresses = rs ? [...new Set(citesOf(rs.record).map(addressOf))] : [];
  return addresses
    .map((a) => {
      const text = served.ok ? served.units.get(a)?.text : undefined;
      return `<a class="unit-label" href="#${unitAnchor(a)}" title="${esc(a)}">${esc(unitLabel(a, text))}</a>`;
    })
    .join(" ");
}

const folded = (summary, text) =>
  `<details><summary>${esc(summary)}</summary><div class="unit-text">${esc(text)}</div></details>`;

// ONE LEG'S CARD. `d` is the Leg with its Passage's text and its writing's state; `rs` what readRs returned, or null.
function legCard(d, rs, join, shared, served) {
  const { leg } = d;
  const record = rs?.record;
  const sameWords = record && Object.hasOwn(record, RESTS_ON) && record.sources[0].text.trim() === leg.statement;
  const state =
    d.state === TO_BE_WRITTEN ? toBeWrittenLine(d.reason) : d.state === EARLIER ? EARLIER_LINE : WRITTEN_LINE;
  const prose = d.chosen
    ? line(state) + `<div class="unit-text">${esc(d.prose)}</div>`
    : line(NO_WRITING_LINE, "muted") + line(state);
  const rsParts = record
    ? (sameWords ? "" : line(OTHER_WORDING_LINE, "muted")) +
      graphDiv(rsGraphText(leg.id, record, rs.apex, shared)) +
      heading(4, "Roles") +
      table(
        ["id", "name", "shared", "words", "context"],
        record.roles.map((r) =>
          row([
            esc(r.id),
            esc(nameOf(r)),
            sharedCell(shared.get(`${leg.id}:${r.id}`)),
            esc(wordsOf(r)),
            esc(r.abstraction.context),
          ]),
        ),
      ) +
      heading(4, "Relations") +
      table(
        ["id", "name", "over", "holds"],
        record.relations.map((c) =>
          row([esc(c.id), esc(nameOf(c)), esc((c.between || c.relates).join(", ")), esc(c.abstraction.holds)]),
        ),
      ) +
      discardedTable(record[DISCARDED])
    : line(NO_RS_LINE, "muted");
  return (
    `<article class="rs-card" id="${legAnchor(leg.id)}"><h3>${esc(cardName(leg.id, leg.number - 1))}</h3>` +
    (join ? line(`${join.relation} → ${join.nucleus}`) : "") +
    heading(4, "Statement") +
    `<p class="line">${sameWords ? markedStatement(leg.id, record, leg.statement, shared) : esc(leg.statement)}</p>` +
    (unitLabels(rs, served) ? `<p class="line">${unitLabels(rs, served)}</p>` : "") +
    heading(4, "Passage") +
    line(leg.passage) +
    folded("The Passage's text", d.passage) +
    heading(4, "Packet") +
    (d.chosen ? folded(d.packet.split("\n")[0], d.packet) : line(NO_WRITING_LINE, "muted")) +
    heading(4, "Prose") +
    prose +
    rsParts +
    "</article>"
  );
}

// THE DRAFT PART (kogaki#2076): what the plan's Draft holds, in its order, as `draftText` builds it — each Section's
// title, then the chosen prose of its Legs, a Leg with no chosen writing adding nothing — each prose led by its Leg's
// number, a link to that Leg's card.
function draftPart(rp, byId) {
  return rp.sections
    .map(
      (s) =>
        `<h3 class="section-title">${esc(s.title)}</h3>` +
        s.legs
          .map((l) => byId.get(l.id))
          .filter((d) => d.chosen)
          .map(
            (d) =>
              `<a class="leg-mark" href="#${legAnchor(d.leg.id)}">${esc(d.leg.number)}</a>` +
              `<div class="unit-text">${esc(d.prose)}</div>`,
          )
          .join(""),
    )
    .join("");
}

// `legs` holds, for each Leg in the ReaderPath's order, the Leg and what `legCard` draws; `records` maps a Leg's id,
// and each RS the DocumentPlan orders, to what readRs returned where its file exists; `missing` names the first RS
// the DocumentPlan orders that has no file, or null.
export function renderReaderPathPage({ name, plan, top, rp, legs, records, missing, served }) {
  const shared = missing ? new Map() : sharedOfPlan(plan);
  const joinOf = new Map(plan.connections.map((c) => [c.satellite, c]));
  const ids = rp.legs.map((l) => l.id);
  const otherOrder = plan.order.join(" ") !== ids.join(" ");
  const readerPath = table(
    ["position", "rs", "statement", "relation", "nucleus", "units"],
    rp.legs.map((l) => {
      const c = joinOf.get(l.id);
      return row([
        esc(l.number),
        esc(l.id),
        esc(l.statement),
        esc(c ? c.relation : ""),
        esc(c ? c.nucleus : ""),
        unitLabels(records.get(l.id) ?? null, served),
      ]);
    }),
  );
  const byId = new Map(legs.map((d) => [d.leg.id, d]));
  const sections = rp.sections
    .map(
      (s) =>
        `<h3 class="section-title">${esc(s.title)}</h3><div class="cards">` +
        s.legs
          .map((l) => legCard(byId.get(l.id), records.get(l.id) ?? null, joinOf.get(l.id), shared, served))
          .join("") +
        "</div>",
    )
    .join("");
  const parts = [
    part(
      "ReaderPath",
      (otherOrder ? line(ORDER_LINE, "muted") : "") +
        graphDiv(legsGraphText(rp.legs, plan.connections, top)) +
        copyControl(statementsText(rp)) +
        readerPath,
    ),
    part("Shared Roles", missing ? line(planPartsLine(missing), "muted") : sharedRolesPart(plan, records, shared)),
    part("RoleTree", missing ? line(planPartsLine(missing), "muted") : roleTreePart(plan, records)),
    part("Legs", sections),
    part("Draft", draftPart(rp, byId)),
    part("Units", unitsPart({ order: ids }, records, served, true)),
  ];
  return (
    `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>BriefPlanPlayground ${esc(name)}</title><style>${proofSheetCss()}\n${ACCENT}${BRIEF_CSS}${PLAN_CSS}${RP_CSS}</style>` +
    `<script type="module">import mermaid from "${MERMAID_CDN}"; mermaid.initialize({ startOnLoad: true, theme: "dark" });</script></head><body>` +
    `<h1 id="top">BriefPlanPlayground — ${esc(name)}</h1>` +
    parts.join("") +
    pageNav(["ReaderPath", "Shared Roles", "RoleTree", "Legs", "Draft", "Units"]) +
    `<script>${PAGE_SCRIPT}</script></body></html>\n`
  );
}

// WHAT A READERPATH PLAN'S PAGE IS DRAWN FROM, read from the files with no call: `{ html }` or `{ error }`.
function readerPathPage({ name, plan, top, rp, folder, root, at }) {
  const records = new Map();
  let missing = null;
  for (const rs of [...plan.order, ...rp.legs.map((l) => l.id)]) {
    if (records.has(rs)) continue;
    const file = join(folder, PLAN_RS_DIR, `${rs}.yaml`);
    if (!existsSync(file)) {
      if (plan.order.includes(rs) && !missing) missing = rs;
      continue;
    }
    const r = readRs(file, at(file));
    if (r.error) return { error: `the RS ${rs}: ${r.error}` };
    records.set(rs, r);
  }
  if (!missing) {
    const unheld =
      unheldMemberRefusal(plan, records) ?? roleTreeHeldRefusal(plan, "document-plan.yaml", (rs) => records.get(rs));
    if (unheld) return { error: unheld };
  }
  const legs = legStates(rp, folder).map((s) => {
    const dir = s.chosen ? writingDir(folder, s.leg.id, s.chosen) : null;
    return {
      leg: s.leg,
      state: s.state,
      reason: s.reason,
      chosen: s.chosen,
      passage: passageText(passagePath(root, s.leg.passage)),
      packet: dir ? readFileSync(join(dir, "packet.md"), "utf8") : null,
      prose: dir ? proseOf(folder, s.leg.id, s.chosen) : null,
    };
  });
  const addresses = [
    ...new Set(
      rp.legs.filter((l) => records.has(l.id)).flatMap((l) => citesOf(records.get(l.id).record).map(addressOf)),
    ),
  ];
  const served = addresses.length ? unitTexts(addresses) : { ok: true, units: new Map() };
  return { html: renderReaderPathPage({ name, plan, top, rp, legs, records, missing, served }) };
}

// `show --plan` (kogaki#1977): the plan at `<root>/plans/<number>_<label>/document-plan.yaml`, named by its number or by
// that path, and its RS files in the `rs/` of the plan's folder, the page written as `dossier.html` in the plan's
// folder (kogaki#2069) and titled by the folder's name. A refusal exits 1 before anything is written. The Units the RS files cite are read
// through the gateway for the Units part; no model is called.
function showPlanMain(planPath) {
  const named = planPathOf(planPath);
  if (named.error) {
    process.stderr.write(`sheet: ${named.error}\n`);
    process.exit(2);
  }
  const abs = named.path;
  const root = dirname(dirname(dirname(abs)));
  const at = (p) => relative(root, p).split("\\").join("/");
  const name = basename(dirname(abs));
  const read = existsSync(abs) ? readDocumentPlan(abs, at(abs)) : { error: `${at(abs)} does not exist` };
  if (read.error) {
    process.stderr.write(`sheet: ${read.error}\n`);
    process.exit(1);
  }
  // A FOLDER HOLDING reader-path.yaml draws its page over the ReaderPath (kogaki#2064).
  const rp = readReaderPath(dirname(abs));
  if (rp.refusals) {
    process.stderr.write(`sheet: reader-path.yaml: ${rp.refusals.join("; ")}\n`);
    process.exit(1);
  }
  if (!rp.absent) {
    const page = readerPathPage({ name, plan: read.plan, top: read.top, rp, folder: dirname(abs), root, at });
    if (page.error) {
      process.stderr.write(`sheet: ${page.error}\n`);
      process.exit(1);
    }
    return writePlanPage(abs, page.html);
  }
  const records = new Map();
  for (const rs of read.plan.order) {
    const file = join(planRsDir(abs), `${rs}.yaml`);
    const r = existsSync(file) ? readRs(file, at(file)) : { error: `the RS ${rs} has no file ${at(file)}` };
    if (r.error) {
      process.stderr.write(`sheet: ${r.error.startsWith("the RS") ? r.error : `the RS ${rs}: ${r.error}`}\n`);
      process.exit(1);
    }
    records.set(rs, r);
  }
  const unheld =
    unheldMemberRefusal(read.plan, records) ?? roleTreeHeldRefusal(read.plan, at(abs), (rs) => records.get(rs));
  if (unheld) {
    process.stderr.write(`sheet: ${unheld}\n`);
    process.exit(1);
  }
  // THE UNITS THE RS FILES CITE, read whole in one read for each Kind; a failed read is drawn on the page, never a stop.
  const addresses = [...new Set(read.plan.order.flatMap((rs) => citesOf(records.get(rs).record).map(addressOf)))];
  const served = addresses.length ? unitTexts(addresses) : { ok: true, units: new Map() };
  writePlanPage(abs, renderPlanPage({ name, plan: read.plan, top: read.top, records, served }));
}

// The page of the plan whose file is `abs`, written beside it (kogaki#2069).
function writePlanPage(abs, html) {
  const out = join(dirname(abs), PAGE_FILE);
  writeFileSync(out, html);
  process.stdout.write(`${pathToFileURL(out).href}\n`);
}

const BRIEF_USAGE =
  "usage: node src/brief-plan-playground/sheet.mjs brief --brief <theses/<slug>/brief.yaml> --out <dir>\n" +
  "       node src/brief-plan-playground/sheet.mjs show --brief <theses/<slug>/brief.yaml>\n" +
  "       node src/brief-plan-playground/sheet.mjs show --plan <number | plans/<number>_<label>/document-plan.yaml>";

// Reads and renders the Brief at `briefPath`; a refusal exits 1 before anything is written.
function renderOrExit(briefPath) {
  if (!existsSync(briefPath)) {
    process.stderr.write(`sheet: ${briefPath} does not exist\n`);
    process.exit(1);
  }
  // THE BRIEF'S THREE FILES, read through their one reader and hashed as one (kogaki#1955).
  const read = readBriefFiles(briefPath);
  if (read.error) {
    process.stderr.write(`sheet: ${read.error}\n`);
    process.exit(1);
  }
  const brief = read.record;
  // THE STRUCTURES ADDED BESIDE THE BRIEF (kogaki#1964), outside its hash.
  const added = readSatellites(briefPath, brief);
  if (added.error) {
    process.stderr.write(`sheet: ${added.error}\n`);
    process.exit(1);
  }
  const satellites = added.absent ? [] : added.record.satellites;
  try {
    return {
      sha256: read.sha256,
      html: renderBriefPlanPlayground({ brief, claims: briefClaims(brief, briefPath), satellites }),
    };
  } catch (e) {
    process.stderr.write(`sheet: ${briefPath}: ${e.message}\n`);
    process.exit(1);
  }
}

// The BriefPlanPlayground's `show` (kogaki#1788), run by adoption and `src/satellite.mjs add` (kogaki#1967): its home
// is read from the Brief's path, so
// `<root>/theses/<slug>/brief.yaml` writes under `<root>/runs/brief-plan-playground/<slug>/`.
function showMain(briefPath) {
  const abs = resolve(briefPath);
  const slug = basename(dirname(abs));
  if (basename(abs) !== "brief.yaml" || basename(dirname(dirname(abs))) !== "theses") {
    process.stderr.write(`sheet: ${briefPath} is not a theses/<slug>/brief.yaml\n`);
    process.exit(2);
  }
  const { sha256, html } = renderOrExit(abs);
  const root = dirname(dirname(dirname(abs)));
  const home = join(root, "runs", "brief-plan-playground", slug);
  mkdirSync(home, { recursive: true });
  const out = join(home, "sheet.html");
  writeFileSync(out, html);
  writeFileSync(join(home, "brief.sha256"), `${sha256}  ${relative(root, abs)}\n`);
  process.stdout.write(`${pathToFileURL(out).href}\n`);
}

function briefMain(argv) {
  const arg = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const briefPath = arg("brief");
  if (argv[0] === "show" && briefPath) return showMain(briefPath);
  if (argv[0] === "show" && arg("plan")) return showPlanMain(arg("plan"));
  const outDir = arg("out");
  if (argv[0] !== "brief" || !briefPath || !outDir) {
    process.stderr.write(`${BRIEF_USAGE}\n`);
    process.exit(2);
  }
  const { html } = renderOrExit(briefPath);
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, "sheet.html");
  writeFileSync(out, html);
  process.stdout.write(`${out}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  briefMain(process.argv.slice(2));
