// The Dossier (kogaki#2069, kogaki#2085): the page of one plan under `plans/`, written as `dossier.html` in the plan's
// folder and drawn with no model call, its parts in a fixed order and every heading from one fixed list.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { STYLE } from "./dossier/style.mjs";
import {
  emptyRecord,
  recordApply,
  recordRedo,
  recordState,
  recordText,
  recordUndo,
  roleCountLine,
  roleGraphText,
  roleTreeView,
  startRoleEditor,
} from "./dossier/editor.mjs";
import { applyRoleLine, roleDataOf, roleNodesOf, roleStateOf } from "./document-plan/role-lines.mjs";
import { nucleusPath, readDocumentPlan } from "./document-plan/file.mjs";
import { roleTreeHeldRefusal } from "./document-plan/role-tree-file.mjs";
import { PAGE_FILE, PLAN_RS_DIR, planPathOf } from "./document-plan/place.mjs";
import { DISCARDED, nameOf, readRs, RESTS_ON } from "./rs/file.mjs";
import { unitTexts } from "./unit-address.mjs";
import {
  allStretches,
  passagePath,
  passageText,
  READER_PATH_FILE,
  readReaderPath,
  rootOf,
} from "./reader-path/file.mjs";
import { check as checkDocumentPlan } from "./document-plan.mjs";
import {
  draftDir,
  EARLIER,
  FIXED,
  legStates,
  proseOf,
  statementsText,
  TO_BE_WRITTEN,
  writingDir,
} from "./reader-path/writings.mjs";
import { draftStructure } from "./project/structure.mjs";

// THE PARTS OF A PLAN'S PAGE, in order (kogaki#1977, kogaki#2072, kogaki#2103, kogaki#2113); "Japanese" stands after
// "Draft" where the plan has a Japanese Draft, and the last holds the text of the Units the plan's RS files cite.
export const PLAN_PARTS = ["ReaderPath", "RoleTree", "Roles", "Legs", "Draft", "Units"];
// THE ONLY HEADINGS THE PAGE CARRIES: the parts, and these.
export const BRIEF_HEADINGS = [...PLAN_PARTS, "Relations", "Statement", "Passage", "Packet", "Prose", "Japanese"];
// THE SUMMARY OF THE FOLDED ELEMENT ON AN RS FILE'S CARD THAT HOLDS ITS DISCARDED TOP RELATIONS (kogaki#2110), and the
// line under it.
export const DISCARDED_SUMMARY = "Discarded top Relations";
export const DISCARDED_LINE =
  "The reading gave these top Relations too, and the file does not keep them. Each is a further thing the text it was read from says.";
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
  "structure",
  "Roles first used here",
  "leg",
  "rs",
  "stretch",
  "nucleus",
  "context",
  "shared",
  "words",
  "over",
  "Role",
  "attached under",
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
function heading(level, name) {
  if (!BRIEF_HEADINGS.includes(name)) throw new Error(`the Dossier has no heading ${JSON.stringify(name)}`);
  return `<h${level}>${esc(name)}</h${level}>`;
}
const part = (name, body) =>
  `<section class="card" id="${esc(sectionAnchor(name))}">${heading(2, name)}${body}</section>`;
const table = (head, rows) => {
  const stray = head.find((h) => !BRIEF_COLUMNS.includes(h));
  if (stray !== undefined) throw new Error(`the Dossier has no column heading ${JSON.stringify(stray)}`);
  return tableHtml(head, rows);
};
const tableHtml = (head, rows) =>
  `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
const row = (cells, cls = "") =>
  `<tr${cls ? ` class="${cls}"` : ""}>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;

// A NODE'S LABEL in a graph's text, its double quotes written as Mermaid reads them.
const quote = (s) => `"${String(s).replace(/"/g, "#quot;")}"`;

// ---- THE PAGE'S HEAD ----
const MERMAID_CDN = "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.esm.min.mjs";
const BRIEF_CSS = ".diagram .mermaid{margin:.5em 0}tr.unreached td{color:#e07070}";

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
  "mark{color:#111;border-radius:3px;padding:0 .15em}mark.plain{background:transparent;color:inherit;border:1px solid #889}" +
  // The inherited stylesheet holds a graph's box to 220px; a taller graph would run under the line below it (kogaki#1995).
  ".diagram .mermaid{max-height:none}.legend span{margin-right:1em;white-space:nowrap}td mark{line-height:1.9}" +
  ".unit{margin:0 0 1.4em}.unit-address{overflow-wrap:anywhere;font-weight:600}" +
  ".unit-text{white-space:pre-wrap;border-left:2px solid #445;padding-left:.7em;margin:.4em 0 .8em}" +
  ".role-table td{vertical-align:top}.role-table tr:target td{background:#4a3a12}";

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

// THE STATEMENT WITH EACH OCCURRENCE OF EACH ROLE'S WORDS MARKED, in its shared colour where it has one, the label of
// the Role's node in the RoleTree graph shown while the pointer rests on it (kogaki#2110): `labelOf(rs, role)` gives it.
// An occurrence overlapping one met earlier, or a longer one at the same place, is left unmarked.
export function markedStatement(rs, record, text, shared, labelOf) {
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
    const role = esc(`${rs}:${f.role.id}`);
    out += `${esc(text.slice(pos, f.at))}<mark${style} data-role="${role}" title="${esc(labelOf(rs, f.role))}">${esc(text.slice(f.at, f.end))}</mark>`;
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
    `<details class="discarded"><summary>${esc(DISCARDED_SUMMARY)}</summary>` +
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
    ) +
    "</details>"
  );
}

// THE LINES OF THE ROLE TREE PART.
export const STATEMENT_ONLY = "in the statement, no Role";
export const IN_NO_TEXT = "in no text";
export const NOT_SHARED_LABEL = "not shared";
export { roleCountLine, roleGraphText };

// THE ANCHOR OF A ROLE'S ROW in the part Roles, the target of a double click on its node (kogaki#2110).
export const roleAnchor = (node) => `role-${node}`;

// THE MARKING A ROW OF THE LEGS TABLE GIVES A NODE (kogaki#2110): `rowNodes` is the row's `data-nodes`, every node of its
// Leg's Roles, and `rowColours` its `data-colours`, each shared node among them as `<node>=<colour>`. A shared node is
// filled with its colour, a node that is not shared made lighter, and any other node dimmed.
export function nodeMarking(node, rowNodes, rowColours) {
  const words = (s) =>
    String(s ?? "")
      .split(/\s+/)
      .filter(Boolean);
  const fill = words(rowColours)
    .map((w) => w.split("="))
    .find((w) => w[0] === node);
  if (fill) return { fill: fill[1] };
  return words(rowNodes).includes(node) ? { light: true } : { dim: true };
}

// THE ROWS A NODE KEEPS LIT (kogaki#2110): the indices of the rows whose `data-nodes` carries the node.
export function rowsCarrying(node, rowsNodes) {
  return rowsNodes
    .map((r, i) =>
      String(r ?? "")
        .split(/\s+/)
        .includes(node)
        ? i
        : -1,
    )
    .filter((i) => i >= 0);
}

// THE ONE KEPT STATE OF THE ROWS AND NODES (kogaki#2110): `{ row: <index> }`, `{ node: <id> }` or null. A click on what is
// kept lets it go; a click on another row or node keeps that one; a click outside both, `clicked` null, keeps nothing.
export function nextKept(kept, clicked) {
  if (!clicked) return null;
  const same = kept && (clicked.row !== undefined ? kept.row === clicked.row : kept.node === clicked.node);
  return same ? null : clicked;
}

// WHAT THE PAGE SHOWS FOR A STATE (kogaki#2110): for each row "on", "dim" or "", and for each node its marking. A row
// marks its nodes as `nodeMarking` gives them; a node dims the rows that do not carry it and the other nodes; no state
// marks and dims nothing. `rows` holds each row's `{ nodes, colours }`, `ids` the graph's nodes in its order.
export function markingView(state, rows, ids) {
  if (state && state.row !== undefined && rows[state.row]) {
    const r = rows[state.row];
    return {
      rows: rows.map((_, i) => (i === state.row ? "on" : "")),
      nodes: ids.map((id) => nodeMarking(id, r.nodes, r.colours)),
    };
  }
  if (state && state.node !== undefined) {
    const lit = rowsCarrying(
      state.node,
      rows.map((r) => r.nodes),
    );
    return {
      rows: rows.map((_, i) => (lit.includes(i) ? "" : "dim")),
      nodes: ids.map((id) => (id === state.node ? { hit: true } : { dim: true })),
    };
  }
  return { rows: rows.map(() => ""), nodes: ids.map(() => ({})) };
}

// A Leg's Statement with its Role words marked as its card marks them, where its RS file was read from those words.
function statementHtml(leg, record, shared, labelOf) {
  const same = record && Object.hasOwn(record, RESTS_ON) && record.sources[0].text.trim() === leg.statement;
  return same ? markedStatement(leg.id, record, leg.statement, shared, labelOf) : esc(leg.statement);
}

// THE NODES OF THE ROLETREE GRAPH as the parts Roles and RoleTree and the marked words name them (kogaki#2105,
// kogaki#2110), from `roleNodesOf` (kogaki#2114): every Role of the plan, its label, its colour where it is shared, the
// node a Role of an RS file stands as, and the nodes in the graph's order. A node's id is `t<index>`, and a shared
// Role's colour is taken in the order of `shared_roles`. `editor` is what the page's editor starts from.
function roleNodes(plan, rp, records, shared) {
  const data = roleDataOf(plan, rp, (rs) => records.get(rs)).data;
  const state = roleStateOf(plan);
  const drawn = roleNodesOf(state, data);
  const look = {
    ids: Object.fromEntries(drawn.nodes.map((n) => [n.name, `t${n.index}`])),
    colours: Object.fromEntries(
      drawn.nodes.filter((n) => n.kind === "shared").map((n, i) => [n.name, SHARED_COLOURS[i % SHARED_COLOURS.length]]),
    ),
    palette: SHARED_COLOURS,
    legs: rp.legs.map((l) => l.id),
  };
  const view = roleTreeView(state, data, look);
  const { nodes, byName, ordered } = view.tree;
  const short = (n) => n.label;
  const colourOf = (n) => view.colourOf[n.name] ?? null;
  const idOf = (n) => view.idOf[n.name];
  const nodeOfRole = (rs, id) => byName.get(shared.get(`${rs}:${id}`)?.name ?? `${rs}:${id}`);
  const labelOf = (rs, role) => {
    const n = nodeOfRole(rs, role.id);
    return n ? short(n) : (shared.get(`${rs}:${role.id}`)?.name ?? nameOf(role));
  };
  const legNumber = (rs) => data.number[rs];
  const digest = createHash("sha256")
    .update(JSON.stringify({ shared_roles: state.shared_roles, roles: state.roles, attachments: state.attachments }))
    .digest("hex")
    .slice(0, 16);
  return {
    nodes,
    byName,
    short,
    colourOf,
    idOf,
    ordered,
    labelOf,
    legNumber,
    view,
    editor: { state, data, look, digest },
  };
}

// THE PART ROLES (kogaki#2110): one table, one row for each node of the RoleTree graph in the graph's order, anchored
// for the node's double click. A row is the Role as its node is labelled, a shared Role with its colour; the Role it is
// attached under; and every place it appears, as its words and the number and id of the Leg, words a statement carries
// where its RS file holds no such Role marked so. No Role id is printed.
function rolesPart(tree) {
  const { byName, short, colourOf, idOf, ordered, legNumber } = tree;
  const leg = (rs) => `${legNumber(rs)} · ${rs}`;
  const appears = (n) => {
    const held = n.kind === "tree" ? [] : n.stands;
    const said = n.kind === "tree" ? n.stands : n.mentioned;
    return (
      [
        ...held.map((s) => `“${esc(s.words.join(", "))}” <span class="muted">${esc(leg(s.rs))}</span>`),
        ...said.map(
          (s) => `“${esc(s.words.join(", "))}” <span class="muted">${esc(leg(s.rs))} · ${STATEMENT_ONLY}</span>`,
        ),
      ].join("<br>") || `<span class="muted">${IN_NO_TEXT}</span>`
    );
  };
  const rowOf = (n) =>
    `<tr id="${roleAnchor(idOf(n))}">` +
    [
      `${colourOf(n) ? swatch(colourOf(n)) : ""}${esc(short(n))}`,
      n.parent ? esc(short(byName.get(n.parent))) : "",
      appears(n),
    ]
      .map((c) => `<td>${c}</td>`)
      .join("") +
    "</tr>";
  return `<div class="role-table">${table(["Role", "attached under", "appears as"], ordered.map(rowOf))}</div>`;
}

// THE ROLETREE PART (kogaki#2105, kogaki#2110): one line of the number of trees and of the Roles that are not shared;
// then the graph of every Role beside a table of the Legs in reading order. Each row carries the nodes of its RS file's
// Roles, a member of a shared Role as that shared Role's node, and names its shared nodes with their colours apart.
function roleTreePart(rp, records, shared, tree) {
  const { view, labelOf } = tree;
  const legRow = (l, i) =>
    `<tr tabindex="0" data-nodes="${view.rows[i].nodes}" data-colours="${view.rows[i].colours}">` +
    [esc(l.number), esc(l.stretch), statementHtml(l, records.get(l.id)?.record, shared, labelOf)]
      .map((c) => `<td>${c}</td>`)
      .join("") +
    "</tr>";
  return (
    line(view.count) +
    `<div class="role-cols"><div class="role-graph">${graphDiv(view.text)}</div>` +
    `<div class="leg-rows">${table(["leg", "stretch", "statement"], rp.legs.map(legRow))}</div></div>`
  );
}

// ---- A PLAN'S PAGE OVER ITS READERPATH (kogaki#2064): the Legs in the ReaderPath's order, each Stretch under its
// title, each Leg's card carrying its Statement, Passage, Packet and Prose, then its RS file where it has one ----
export const ORDER_LINE = "document-plan.yaml orders the Legs otherwise; this page follows reader-path.yaml.";
export const OTHER_WORDING_LINE = "The RS file was read from another wording than the Statement.";
export const NO_RS_LINE = "No RS was read for this Leg.";
export const NO_WRITING_LINE = "No writing is chosen.";
export const NO_PASSAGE_LINE = "No Passage is chosen yet.";
export const FIXED_LINE = "Fixed text: the Draft holds this Statement as it stands.";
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
  "h3.section-title{font-size:1.2em;margin:1.4em 0 .5em}h4.stretch-title{font-size:1em;text-transform:none;letter-spacing:0;color:inherit}" +
  ".rs-card details{margin:.3em 0}tr.nucleus td{background:#21344f}" +
  ".unit-label{font-size:.8em;white-space:nowrap;margin-right:.5em}" +
  ".copy-line{text-align:right;margin:.3em 0}.copy{font-size:.75em;opacity:.7;cursor:pointer;background:none;color:inherit;border:1px solid #556;border-radius:4px}" +
  ".page-nav{position:fixed;right:1em;bottom:1em;z-index:10;font-size:.85em;background:#1d2128;border:1px solid #445;border-radius:6px;opacity:.85}" +
  ".page-nav summary{cursor:pointer;list-style:none;padding:.25em .6em}.page-nav summary::-webkit-details-marker{display:none}" +
  ".page-nav a{display:block;padding:.2em .9em}" +
  LINK_CSS +
  ".leg-mark{font-size:.75em;opacity:.7}" +
  // THE ROLETREE PART'S TWO COLUMNS (kogaki#2105), each scrolling by itself where it is taller than the window.
  ".role-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1em;align-items:start}" +
  ".role-cols>div{max-height:calc(100vh - 2em);overflow:auto}.leg-rows tr[data-nodes]{cursor:pointer}" +
  ".leg-rows tr.on td{background:#21344f}.leg-rows tr.dim td{opacity:.3}.leg-rows tr[data-nodes]:focus{outline:1px solid #8ab4f8}" +
  ".role-graph g.node{transition:opacity .15s;cursor:pointer}.role-graph g.node.dim{opacity:.2}" +
  ".role-graph g.node.hit rect{stroke:#ffffff!important;stroke-width:4px!important}" +
  ".role-graph g.node.light rect{fill:#6b7584!important;stroke:#ffffff!important}" +
  ".role-graph g.node.filled .nodeLabel,.role-graph g.node.filled text{color:#111111!important;fill:#111111!important}" +
  // THE EDITOR OF THE ROLES (kogaki#2114), at the lower left, the navigation control being at the lower right.
  ".role-editor-toggle{position:fixed;left:1em;bottom:1em;z-index:10;background:#1d2128;color:inherit;border:1px solid #445;border-radius:6px;padding:.25em .6em;cursor:pointer;opacity:.85}" +
  ".role-editor{position:fixed;left:1em;bottom:3.2em;z-index:10;width:min(28em,90vw);max-height:60vh;overflow:auto;background:#1d2128;border:1px solid #556;border-radius:6px;padding:.6em .8em;font-size:.9em}" +
  ".role-editor input{width:100%;box-sizing:border-box;font:inherit;background:#12151a;color:inherit;border:1px solid #556;border-radius:4px;padding:.3em .4em}" +
  ".role-editor button{font:inherit;font-size:.85em;background:none;color:inherit;border:1px solid #556;border-radius:4px;margin:0 .3em .4em 0;cursor:pointer}" +
  ".role-editor button:disabled{opacity:.4;cursor:default}.role-refusal{color:#e07070;margin:.3em 0;min-height:1em}" +
  ".role-record{margin:.3em 0;padding-left:1.6em;font-family:monospace}";
// THE ONE NAVIGATION CONTROL (kogaki#2072): fixed at the lower right, open when the page opens (kogaki#2113), then the
// top of the page and each part by its heading, in the page's order. The anchor of a part is the one `part` gives its
// section.
export const sectionAnchor = (name) => name.toLowerCase().replace(/[^a-z]+/g, "-");
export const TOP_LINK = "Top of the page";
const pageNav = (names) =>
  `<details class="page-nav" open><summary title="Go to a part of the page">☰</summary><nav>` +
  `<a href="#top">${esc(TOP_LINK)}</a>` +
  names.map((n) => `<a href="#${sectionAnchor(n)}">${esc(n)}</a>`).join("") +
  "</nav></details>";
// THE COPY CONTROL ON THE READERPATH TABLE: it copies the Statements as a Packet lists them.
export const COPY_LABEL = "Copy Statements";
const copyControl = (text) =>
  `<div class="copy-line"><button type="button" class="copy" data-copy="${esc(text)}">${esc(COPY_LABEL)}</button></div>`;
// The copy control writes its text to the clipboard, through the older route where the page's origin gives no
// clipboard.
const PAGE_SCRIPT =
  'document.querySelectorAll("button.copy").forEach((b)=>b.addEventListener("click",()=>{const t=b.dataset.copy;' +
  'const old=()=>{const a=document.createElement("textarea");a.value=t;document.body.append(a);a.select();document.execCommand("copy");a.remove();};' +
  '(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).catch(old).then(()=>{b.textContent="Copied";setTimeout(()=>{b.textContent=' +
  JSON.stringify(COPY_LABEL) +
  "},1500);});}));" +
  // THE MARKING BETWEEN THE LEGS TABLE AND THE ROLETREE GRAPH (kogaki#2105, kogaki#2110): pointing at a row or a node
  // shows its marking, a click keeps it in the one kept state, a click outside the rows and the nodes lets it go, and a
  // double click on a node goes to its row in the part Roles.
  `const nodeMarking=${nodeMarking.toString()};const rowsCarrying=${rowsCarrying.toString()};` +
  `const nextKept=${nextKept.toString()};const markingView=${markingView.toString()};const roleAnchor=${roleAnchor.toString()};` +
  'document.querySelectorAll(".role-cols").forEach((part)=>{const rows=[...part.querySelectorAll("tr[data-nodes]")];let kept=null;' +
  'const idOf=(g)=>(/flowchart-([tn]\\d+)-/.exec(g.id)||[])[1];const nodeAt=(t)=>{const g=t.closest&&t.closest(".role-graph g.node");return g&&part.contains(g)?g:null;};' +
  'const show=(state)=>{const els=[...part.querySelectorAll(".role-graph g.node")];' +
  "const v=markingView(state,rows.map((r)=>({nodes:r.dataset.nodes,colours:r.dataset.colours})),els.map(idOf));" +
  'rows.forEach((r,i)=>{r.classList.toggle("on",v.rows[i]==="on");r.classList.toggle("dim",v.rows[i]==="dim");});' +
  'els.forEach((e,i)=>{const m=v.nodes[i];["hit","dim","light"].forEach((k)=>e.classList.toggle(k,!!m[k]));e.classList.toggle("filled",!!m.fill);' +
  'e.querySelectorAll("rect,polygon,circle,path").forEach((x)=>m.fill?x.style.setProperty("fill",m.fill,"important"):x.style.removeProperty("fill"));});};' +
  "const point=(state)=>{if(!kept)show(state);};" +
  'rows.forEach((tr,i)=>{tr.addEventListener("mouseenter",()=>point({row:i}));tr.addEventListener("focus",()=>point({row:i}));' +
  'tr.addEventListener("mouseleave",()=>point(null));tr.addEventListener("blur",()=>point(null));' +
  'tr.addEventListener("keydown",(e)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();tr.click();}});});' +
  'part.addEventListener("mouseover",(e)=>{const g=nodeAt(e.target);if(g)point({node:idOf(g)});});' +
  'part.addEventListener("mouseout",(e)=>{const g=nodeAt(e.target);if(g&&!(e.relatedTarget&&g.contains(e.relatedTarget)))point(null);});' +
  'part.addEventListener("dblclick",(e)=>{const g=nodeAt(e.target);if(g&&document.getElementById(roleAnchor(idOf(g))))location.hash="#"+roleAnchor(idOf(g));});' +
  'document.addEventListener("click",(e)=>{const tr=e.target.closest&&e.target.closest("tr[data-nodes]");const g=nodeAt(e.target);' +
  "const clicked=tr&&rows.includes(tr)?{row:rows.indexOf(tr)}:g?{node:idOf(g)}:null;kept=nextKept(kept,clicked);show(kept||clicked);});});" +
  // THE EDITOR OF THE ROLES (kogaki#2114): the functions a line is applied and the RoleTree part drawn again with, as
  // their modules hold them.
  `const roleNodesOf=${roleNodesOf.toString()};const applyRoleLine=${applyRoleLine.toString()};` +
  `const roleCountLine=${roleCountLine.toString()};const roleGraphText=${roleGraphText.toString()};` +
  `const roleTreeView=${roleTreeView.toString()};const emptyRecord=${emptyRecord.toString()};` +
  `const recordState=${recordState.toString()};const recordApply=${recordApply.toString()};` +
  `const recordUndo=${recordUndo.toString()};const recordRedo=${recordRedo.toString()};` +
  `const recordText=${recordText.toString()};const startRoleEditor=${startRoleEditor.toString()};startRoleEditor();`;

// THE EDITOR OF THE ROLES (kogaki#2114): a control fixed at the lower left opens a panel floating over the page, outside
// every part and with no heading: the three signs, the box for one line, the refusal of the last line, the record of
// the lines applied and the controls Undo, Redo, Restore and Copy. What it starts from is the JSON beside it.
export const EDITOR_CONTROLS = ["Undo", "Redo", "Restore", "Copy"];
const roleEditor = (name, editor) =>
  `<button type="button" class="role-editor-toggle" title="Change the Roles">✎</button>` +
  `<div class="role-editor" hidden><div class="role-signs">` +
  [": ", " = ", " x "].map((g) => `<button type="button" data-sign="${g}">${esc(g.trim())}</button>`).join("") +
  `</div><input type="text" class="role-line" spellcheck="false" placeholder="parent: child · A = B · parent x child">` +
  `<p class="role-refusal"></p><ol class="role-record"></ol><div class="role-controls">` +
  EDITOR_CONTROLS.map((c) => `<button type="button" data-act="${c.toLowerCase()}">${c}</button>`).join("") +
  `</div></div><script type="application/json" id="role-lines-data">` +
  JSON.stringify({ folder: name, digest: editor.digest, state: editor.state, data: editor.data, look: editor.look })
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e") +
  "</script>";

// THE READERPATH GRAPH (kogaki#2109): one graph, left to right. A Leg is a node, a link to its Leg's card; a Stretch is
// a box holding its members to any depth, its background one hue whose shade follows the depth it stands at. A
// connection is one arrow from Satellite to Nucleus, starting or ending at a box where that member is a Stretch. The
// Nucleus and the Stretches holding it carry an accented border.
const NUCLEUS_CLASS = "  classDef nucleus stroke:#e0a458,stroke-width:3px";
const NUCLEUS_STROKE = "stroke:#e0a458,stroke-width:3px";
// The background of a box at depth 1, 2, 3 and below: one hue, lighter as the depth grows.
export const STRETCH_SHADES = ["#1b2a3d", "#24384f", "#2e4662", "#385475"];
export const stretchShade = (depth) => STRETCH_SHADES[Math.min(depth, STRETCH_SHADES.length) - 1];
// The text a node or a box names a member by: a Leg by its number and at most LEG_NAME_LENGTH characters of its id,
// `…` marking a cut (kogaki#2113), a Stretch by its label and its whole title, or its id.
export const LEG_NAME_LENGTH = 15;
const legName = (id) => (id.length > LEG_NAME_LENGTH ? `${id.slice(0, LEG_NAME_LENGTH)}…` : id);
// What the page prints where a Stretch's title stands: its id where it has none (kogaki#2130).
const stretchName = (s) => s.title ?? s.id;
export const memberName = (m) =>
  m.kind === "leg" ? `${m.number} · ${legName(m.id)}` : `${m.label} · ${stretchName(m)}`;
export function readerPathGraphText(stretches, connections, onPath) {
  const at = new Map();
  const lines = ["flowchart LR"];
  const boxes = [];
  const legs = [];
  const put = (m, depth, indent) => {
    if (m.kind === "leg") {
      at.set(m.id, `l${legs.length + 1}`);
      legs.push(m);
      lines.push(`${indent}${at.get(m.id)}[${quote(memberName(m))}]`);
      return;
    }
    at.set(m.id, `s${boxes.length + 1}`);
    boxes.push([m, depth]);
    lines.push(`${indent}subgraph ${at.get(m.id)} [${quote(memberName(m))}]`);
    for (const c of m.members) put(c, depth + 1, `${indent}  `);
    lines.push(`${indent}end`);
  };
  for (const s of stretches) put(s, 1, "  ");
  for (const l of legs) lines.push(`  click ${at.get(l.id)} href "#${legAnchor(l.id)}" _self`);
  for (const c of connections)
    if (at.has(c.satellite) && at.has(c.nucleus))
      lines.push(`  ${at.get(c.satellite)} -- ${quote(c.relation)} --> ${at.get(c.nucleus)}`);
  for (const [s, depth] of boxes)
    lines.push(
      `  style ${at.get(s.id)} fill:${stretchShade(depth)},${onPath.has(s.id) ? NUCLEUS_STROKE : "stroke:#556"}`,
    );
  const marked = legs.filter((l) => onPath.has(l.id));
  if (marked.length) lines.push(NUCLEUS_CLASS, `  class ${marked.map((l) => at.get(l.id)).join(",")} nucleus`);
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
function legCard(d, rs, join, shared, served, labelOf, bare = false) {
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
    : bare
      ? ""
      : line(NO_RS_LINE, "muted");
  return (
    `<article class="rs-card" id="${legAnchor(leg.id)}"><h3>${esc(cardName(leg.id, leg.number - 1))}</h3>` +
    (join ? line(`${join.relation} → ${join.nucleus}`) : "") +
    heading(4, "Statement") +
    `<p class="line">${statementHtml(leg, record, shared, labelOf)}</p>` +
    (unitLabels(rs, served) ? `<p class="line">${unitLabels(rs, served)}</p>` : "") +
    (leg.fixed
      ? line(FIXED_LINE)
      : heading(4, "Passage") +
        (leg.passage ? line(leg.passage) + folded("The Passage's text", d.passage) : line(NO_PASSAGE_LINE, "muted")) +
        heading(4, "Packet") +
        (d.chosen ? folded(d.packet.split("\n")[0], d.packet) : line(NO_WRITING_LINE, "muted")) +
        heading(4, "Prose") +
        prose) +
    rsParts +
    "</article>"
  );
}

// THE DRAFT PART (kogaki#2076): what the plan's Draft holds, in its order, as `draftText` builds it — each Stretch's
// title, then the prose of its Legs, a Leg that is not fixed and has no chosen writing adding nothing — each prose led
// by its Leg's number, a link to that Leg's card.
function draftPart(rp, byId) {
  return rp.tops
    .map(
      (s) =>
        `<h3 class="section-title">${esc(stretchName(s))}</h3>` +
        s.legs
          .map((l) => byId.get(l.id))
          .filter((d) => d.prose !== null)
          .map(
            (d) =>
              `<a class="leg-mark" href="#${legAnchor(d.leg.id)}">${esc(d.leg.number)}</a>` +
              `<div class="unit-text">${esc(d.prose)}</div>`,
          )
          .join(""),
    )
    .join("");
}

// THE JAPANESE PART (kogaki#2089): under each heading, the n-th paragraph of `draft/draft.md` beside the n-th of
// `draft/draft.ja.md`; where their numbers differ, a line giving both, then the English paragraphs and the Japanese.
export const paragraphsLine = (en, ja) =>
  `Here the English Draft has ${en} paragraph(s) and the Japanese Draft has ${ja}.`;
function japanesePart({ en, ja }) {
  const a = draftStructure(en).sections;
  const b = draftStructure(ja).sections;
  const cell = (text) => `<div class="unit-text">${esc(text)}</div>`;
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => {
    const x = a[i] ?? { heading: null, paragraphs: [] };
    const y = b[i] ?? { heading: null, paragraphs: [] };
    const title = [x.heading, y.heading].filter((h) => h !== null).join(" / ");
    const head = title ? `<h3 class="section-title">${esc(title)}</h3>` : "";
    if (x.paragraphs.length === y.paragraphs.length) {
      return head + x.paragraphs.map((p, n) => `<div class="cols">${cell(p)}${cell(y.paragraphs[n])}</div>`).join("");
    }
    return (
      head +
      line(paragraphsLine(x.paragraphs.length, y.paragraphs.length), "muted") +
      x.paragraphs.map(cell).join("") +
      y.paragraphs.map(cell).join("")
    );
  }).join("");
}

// `legs` holds, for each Leg in the ReaderPath's order, the Leg and what `legCard` draws; `records` maps a Leg's id,
// and each RS the DocumentPlan orders, to what readRs returned where its file exists; `missing` names the first RS
// the DocumentPlan orders that has no file, or null. A null `plan` draws the page of a plan with no DocumentPlan
// (kogaki#2123): from the ReaderPath and the Draft alone, with no part and no line that reads an RS file.
export function renderReaderPathPage({ name, plan: given, rp, legs, records, missing, served, japanese = null }) {
  const bare = !given;
  const plan = given ?? { order: rp.legs.map((l) => l.id), connections: [], shared_roles: [] };
  const shared = missing || bare ? new Map() : sharedOfPlan(plan);
  const tree = missing || bare ? null : roleNodes(plan, rp, records, shared);
  // The label a marked word of a Statement shows: its node's, or where no graph is drawn its shared Role's or its own.
  const labelOf = tree ? tree.labelOf : (rs, role) => shared.get(`${rs}:${role.id}`)?.name ?? nameOf(role);
  const stretchOf = new Map(allStretches(rp.stretches).map((s) => [s.id, s]));
  // A connection's Nucleus as the table and a card name it: a Leg by its id, a Stretch by its label.
  const joinOf = new Map(
    plan.connections.map((c) => [c.satellite, { ...c, nucleus: stretchOf.get(c.nucleus)?.label ?? c.nucleus }]),
  );
  const onPath = new Set(nucleusPath(plan, rp));
  const ids = rp.legs.map((l) => l.id);
  const otherOrder = plan.order.join(" ") !== ids.join(" ");
  const readerPath = bare
    ? table(
        ["leg", "stretch", "statement"],
        rp.legs.map((l) => row([esc(l.number), esc(l.stretch), esc(l.statement)])),
      )
    : table(
        ["leg", "rs", "stretch", "statement", "relation", "nucleus", "units"],
        rp.legs.map((l) => {
          const c = joinOf.get(l.id);
          return row(
            [
              esc(l.number),
              esc(l.id),
              esc(l.stretch),
              esc(l.statement),
              esc(c ? c.relation : ""),
              esc(c ? c.nucleus : ""),
              unitLabels(records.get(l.id) ?? null, served),
            ],
            onPath.has(l.id) ? "nucleus" : "",
          );
        }),
      );
  const byId = new Map(legs.map((d) => [d.leg.id, d]));
  const card = (l) =>
    legCard(byId.get(l.id), records.get(l.id) ?? null, joinOf.get(l.id), shared, served, labelOf, bare);
  // The cards of a Stretch's members in reading order, a held Stretch's under its title as a smaller heading.
  const cardsOf = (s) => {
    const out = [];
    let run = [];
    const close = () => {
      if (run.length) out.push(`<div class="cards">${run.join("")}</div>`);
      run = [];
    };
    for (const m of s.members) {
      if (m.kind === "leg") {
        run.push(card(m));
        continue;
      }
      close();
      out.push(`<h4 class="stretch-title">${esc(stretchName(m))}</h4>`, cardsOf(m));
    }
    close();
    return out.join("");
  };
  const sections = rp.stretches
    .map((s) => `<h3 class="section-title">${esc(stretchName(s))}</h3>` + cardsOf(s))
    .join("");
  const parts = [
    part(
      "ReaderPath",
      (otherOrder ? line(ORDER_LINE, "muted") : "") +
        graphDiv(readerPathGraphText(rp.stretches, plan.connections, onPath)) +
        copyControl(statementsText(rp)) +
        readerPath,
    ),
    ...(bare
      ? []
      : [
          part("RoleTree", tree ? roleTreePart(rp, records, shared, tree) : line(planPartsLine(missing), "muted")),
          part("Roles", tree ? rolesPart(tree) : line(planPartsLine(missing), "muted")),
        ]),
    part("Legs", sections),
    part("Draft", draftPart(rp, byId)),
    ...(japanese ? [part("Japanese", japanesePart(japanese))] : []),
    ...(bare ? [] : [part("Units", unitsPart({ order: ids }, records, served, true))]),
  ];
  const navParts = bare
    ? ["ReaderPath", "Legs", "Draft", ...(japanese ? ["Japanese"] : [])]
    : [...PLAN_PARTS.slice(0, -1), ...(japanese ? ["Japanese"] : []), "Units"];
  return (
    `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>Dossier ${esc(name)}</title><style>${STYLE}\n${ACCENT}${BRIEF_CSS}${PLAN_CSS}${RP_CSS}</style>` +
    `<script type="module">import mermaid from "${MERMAID_CDN}"; mermaid.initialize({ startOnLoad: false, theme: "dark" }); window.mermaid = mermaid; mermaid.run().catch((e) => console.error(e)).finally(() => document.dispatchEvent(new Event("mermaid-ready")));</script></head><body>` +
    `<h1 id="top">Dossier — ${esc(name)}</h1>` +
    parts.join("") +
    pageNav(navParts) +
    (tree ? roleEditor(name, tree.editor) : "") +
    `<script>${PAGE_SCRIPT}</script></body></html>\n`
  );
}

// WHAT A READERPATH PLAN'S PAGE IS DRAWN FROM, read from the files with no call: `{ html }` or `{ error }`.
function readerPathPage({ name, plan, rp, folder, root, at }) {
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
  const legs = legsOf(rp, folder, root);
  const addresses = [
    ...new Set(
      rp.legs.filter((l) => records.has(l.id)).flatMap((l) => citesOf(records.get(l.id).record).map(addressOf)),
    ),
  ];
  const served = addresses.length ? unitTexts(addresses) : { ok: true, units: new Map() };
  const japanese = japaneseOf(folder);
  return { html: renderReaderPathPage({ name, plan, rp, legs, records, missing, served, japanese }) };
}

// WHAT EACH LEG'S CARD DRAWS, in the ReaderPath's order, read from the plan's `draft/` with no call.
function legsOf(rp, folder, root) {
  return legStates(rp, folder).map((s) => {
    const dir = s.chosen ? writingDir(folder, s.leg.id, s.chosen) : null;
    return {
      leg: s.leg,
      state: s.state,
      reason: s.reason,
      chosen: s.chosen,
      passage: s.leg.passage ? passageText(passagePath(root, rp.move_source, s.leg.passage)) : null,
      packet: dir ? readFileSync(join(dir, "packet.md"), "utf8") : null,
      prose: s.state === FIXED ? s.leg.statement : dir ? proseOf(folder, s.leg.id, s.chosen) : null,
    };
  });
}

// The English and Japanese Drafts where both stand in the plan's `draft/`, or null.
function japaneseOf(folder) {
  const jaPath = join(draftDir(folder), "draft.ja.md");
  const enPath = join(draftDir(folder), "draft.md");
  return existsSync(jaPath) && existsSync(enPath)
    ? { en: readFileSync(enPath, "utf8"), ja: readFileSync(jaPath, "utf8") }
    : null;
}

// THE OPENING WORDS OF EACH LINE NAMING A PART THE PLAN'S INITIAL STATE LACKS (kogaki#2103).
export const NOT_DRAWN = "dossier: not drawn:";

// WHAT THE PLAN'S INITIAL STATE LACKS (kogaki#2103), one line for each missing part, none where it is whole: the plan's
// file passing `document-plan.mjs check`, its ReaderPath passing its reader, an RS file for every Leg, and a shared
// Role. No Passage and no Draft is asked for.
function initialStateGaps(abs, at) {
  const folder = dirname(abs);
  const gaps = [];
  const rp = readReaderPath(folder);
  // The plan's file is read against its ReaderPath (kogaki#2104), so it is checked only beside a whole one.
  const plan = !existsSync(abs)
    ? { status: 1, lines: [`${at(abs)} does not exist`] }
    : rp.absent || rp.refusals
      ? { status: 0, lines: [], unread: true }
      : checkDocumentPlan([abs]);
  if (plan.status !== 0) gaps.push(...plan.lines.map((l) => l.replace(/^refused: /, "")));
  else if (!plan.unread && !(readDocumentPlan(abs, at(abs)).plan.shared_roles || []).length)
    gaps.push(`${at(abs)} holds no shared Role; \`node src/document-plan.mjs share\` adds one`);
  if (rp.absent) gaps.push(`${at(join(folder, READER_PATH_FILE))} does not exist`);
  else if (rp.refusals) gaps.push(...rp.refusals.map((r) => `${READER_PATH_FILE}: ${r}`));
  else
    for (const leg of rp.legs) {
      const file = join(folder, PLAN_RS_DIR, `${leg.id}.yaml`);
      if (!existsSync(file)) gaps.push(`the Leg ${leg.number} ${leg.id} has no RS file ${at(file)}`);
    }
  return gaps;
}

// `show --plan` (kogaki#1977): the plan at `<root>/plans/<number>_<label>/document-plan.yaml`, named by its number, by
// `<series>/<number>` in a series (kogaki#2131) or by that path, its ReaderPath and its RS files in the `rs/` of the
// plan's folder, the page written as `dossier.html` in the plan's folder (kogaki#2069) and titled by the folder's name.
// A plan whose initial state is not whole gets no page and one line for each part it lacks (kogaki#2103); that and
// every other refusal exit 1 before anything is written. The Units the RS files cite are read through the gateway for
// the Units part; no model is called.
function showPlanMain(planPath) {
  const named = planPathOf(planPath);
  if (named.error) {
    process.stderr.write(`dossier: ${named.error}\n`);
    process.exit(2);
  }
  const abs = named.path;
  const root = rootOf(dirname(abs));
  const at = (p) => relative(root, p).split("\\").join("/");
  // A plan with a whole ReaderPath and no DocumentPlan gets the page drawn from them alone (kogaki#2123).
  const bareRp = existsSync(abs) ? null : readReaderPath(dirname(abs));
  if (bareRp && !bareRp.absent && !bareRp.refusals) {
    const folder = dirname(abs);
    const legs = legsOf(bareRp, folder, root);
    const html = renderReaderPathPage({
      name: basename(folder),
      plan: null,
      rp: bareRp,
      legs,
      records: new Map(),
      missing: null,
      served: { ok: true, units: new Map() },
      japanese: japaneseOf(folder),
    });
    return writePlanPage(abs, html);
  }
  const gaps = initialStateGaps(abs, at);
  if (gaps.length) {
    for (const g of gaps) process.stderr.write(`${NOT_DRAWN} ${g}\n`);
    process.exit(1);
  }
  const read = readDocumentPlan(abs, at(abs));
  const rp = readReaderPath(dirname(abs));
  const name = basename(dirname(abs));
  const page = readerPathPage({ name, plan: read.plan, rp, folder: dirname(abs), root, at });
  if (page.error) {
    process.stderr.write(`dossier: ${page.error}\n`);
    process.exit(1);
  }
  writePlanPage(abs, page.html);
}

// The page of the plan whose file is `abs`, written beside it (kogaki#2069).
function writePlanPage(abs, html) {
  const out = join(dirname(abs), PAGE_FILE);
  writeFileSync(out, html);
  process.stdout.write(`${pathToFileURL(out).href}\n`);
}
const USAGE =
  "usage: node src/dossier.mjs show --plan <number | series/number | plans/<number>_<label>/document-plan.yaml>";
// THE FORMS OF THE BRIEF PAGE, removed with it (kogaki#2085): a line naming one is refused with the form that stays.
const BRIEF_FORM_REFUSAL =
  "dossier: the page of a Brief is no longer drawn; draw a plan's page with `node src/dossier.mjs show --plan <number>`";

function main(argv) {
  const arg = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (argv[0] === "brief" || argv.includes("--brief")) {
    process.stderr.write(`${BRIEF_FORM_REFUSAL}\n`);
    process.exit(2);
  }
  if (argv[0] === "show" && arg("plan")) return showPlanMain(arg("plan"));
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2));
