// structure-mapping-playground/plan-trial-page — the page of a trial over a DocumentPlan (kogaki#2054): the fitting of
// each named Leg, then for each run one column per variant, its Paragraphs one under another in the plan's order. It
// reads what the run wrote in the trial's folder and makes no call.
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { CELL_FILES, LAST_RUN_FILE, cellDir, cellKey, readCell, sharedRun } from "./plan-trial-cell.mjs";

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const CSS = `:root{color-scheme:dark}body{background:#14171a;color:#dde3e8;font:15px/1.55 system-ui,sans-serif;margin:24px}
h1,h2{color:#6cc3d5}table{border-collapse:collapse;margin:6px 0}td,th{border:1px solid #33414a;padding:3px 7px;vertical-align:top;text-align:left}
.runs{display:grid;gap:16px;grid-template-columns:repeat(var(--n),minmax(320px,1fr))}.col{border:1px solid #33414a;padding:10px}
.head{font-size:13px;color:#9fb3bf;border-bottom:1px solid #33414a;padding-bottom:6px;margin-bottom:8px}
.para{margin:0 0 14px}.para p{margin:4px 0}mark{background:#5a4a12;color:inherit}.count{font-size:12px;color:#9fb3bf}
.none{color:#c98;font-style:italic}.warn{color:#e7a35b}details{font-size:13px;margin:4px 0}code{color:#c7d6df}`;

// The rows of the table a Packet carries, as `{ symbol, sentence }`, read from the Packet as written.
export function packetRows(packet) {
  return String(packet)
    .split("\n")
    .map((l) => /^\| (\{[^{}]+\}) \| .* \| ([^|]*(?:\\\|[^|]*)*) \|$/.exec(l))
    .filter(Boolean)
    .map((m) => ({ symbol: m[1], sentence: m[2].replace(/\\\|/g, "|") }));
}

const edgesText = (edges) =>
  (edges || [])
    .map((e) => `${e.sense ?? "(none)"}${e.hypophora ? `, ${e.hypophora}` : ""} to ${e.to.join(", ")}`)
    .join("; ") || "(none)";

function fitBlock(named, fit) {
  return named
    .map((l) => {
      const f = fit[l.id];
      if (!f) return `<h3>${esc(l.id)}</h3><p class="none">not fitted</p>`;
      const changed =
        f.rs_sha256 !== l.rsSha
          ? `<p class="warn">The RS file of ${esc(l.id)} has changed since this fitting.</p>`
          : "";
      const rows = (f.segments || [])
        .map((s, i) => `<tr><td>${i + 1}</td><td>${s.bind ?? "Neither"}</td><td>${esc(edgesText(s.edges))}</td></tr>`)
        .join("");
      return (
        `<h3>${esc(l.id)}</h3>${changed}<p>Move: <code>${esc(f.move ?? "none")}</code>` +
        `${f.move ? `, Edges met ${f.met} of ${f.compared} compared` : ""}${f.note ? ` — ${esc(f.note)}` : ""}</p>` +
        (rows ? `<table><tr><th>part</th><th>sentence</th><th>Edges</th></tr>${rows}</table>` : "")
      );
    })
    .join("");
}

function marked(paragraph, run) {
  if (!run.length) return esc(paragraph);
  return `${esc(paragraph.slice(0, run.from))}<mark>${esc(paragraph.slice(run.from, run.to))}</mark>${esc(paragraph.slice(run.to))}`;
}

function readbackTable(debug) {
  if (!debug) return '<p class="none">no debugging file</p>';
  const rb = debug.readback || {};
  const state =
    rb.state === "answered"
      ? ""
      : `<p>Readback ${esc(rb.state)}${rb.refusal || rb.why ? `: ${esc(rb.refusal || rb.why)}` : ""}</p>`;
  const rows = (debug.parts || [])
    .map(
      (p) =>
        `<tr><td>${p.part}</td><td>${esc(p.line)}</td><td>${esc(edgesText(p.edges))}</td><td>${esc(p.readback)}</td><td>${esc(p.sample)}</td></tr>`,
    )
    .join("");
  return `${state}<table><tr><th>part</th><th>line of the plan</th><th>Edges</th><th>Readback</th><th>Sample</th></tr>${rows}</table>`;
}

function cellBlock(folder, variant, run, leg, rewritten) {
  const dir = cellDir(folder, variant.id, run, leg.id);
  const cell = readCell(dir);
  if (!cell || cell.paragraph === null)
    return `<div class="para"><b>${esc(leg.id)}</b><p class="none">not written</p></div>`;
  const packet = readFileSync(join(dir, CELL_FILES.packet), "utf8");
  const shared = sharedRun(
    cell.paragraph.trim(),
    packetRows(packet).map((r) => r.sentence),
  );
  const rel = `cells/${variant.id}/run-${run}/${leg.id}/${CELL_FILES.packet}`;
  const former =
    rewritten.has(cellKey(variant.id, run, leg.id)) && cell.former !== null
      ? `<details><summary>the Paragraph before the last run</summary><p>${esc(cell.former)}</p></details>`
      : "";
  return (
    `<div class="para" data-cell="${esc(cellKey(variant.id, run, leg.id))}"><b>${esc(leg.id)}</b>` +
    `<p>${marked(cell.paragraph.trim(), shared)}</p>` +
    `<div class="count">longest run of words shared with a sentence of the table: ${shared.length}</div>` +
    `<details><summary>Readback and Sample</summary>${readbackTable(cell.debug)}</details>` +
    `<details><summary>Packet</summary><code>${esc(rel)}</code></details>${former}</div>`
  );
}

function columnHead(folder, variant, run, named) {
  return named
    .map((l) => {
      const p = join(cellDir(folder, variant.id, run, l.id), CELL_FILES.packet);
      const row = existsSync(p)
        ? packetRows(readFileSync(p, "utf8")).find((r) => r.symbol === `{${l.leg.relation}}`)
        : null;
      return `<div>${esc(l.id)}: ${row ? `<code>${esc(row.symbol)}</code> ${esc(row.sentence)}` : '<span class="none">no Packet yet</span>'}</div>`;
    })
    .join("");
}

/** @param {any} given */
export function trialPage(given) {
  const { folder, trial, read, named, fit } = given;
  let last = { rewritten: [] };
  if (existsSync(join(folder, LAST_RUN_FILE))) last = JSON.parse(readFileSync(join(folder, LAST_RUN_FILE), "utf8"));
  const rewritten = new Set(last.rewritten || []);
  const runs = [];
  for (let run = 1; run <= trial.runs; run++) {
    const cols = trial.variants
      .map(
        (v) =>
          `<div class="col" data-variant="${esc(v.id)}"><h3>${esc(v.id)}</h3><div class="head">${columnHead(folder, v, run, named)}</div>` +
          named.map((l) => cellBlock(folder, v, run, l, rewritten)).join("") +
          "</div>",
      )
      .join("");
    runs.push(`<h2>Run ${run}</h2><div class="runs" style="--n:${trial.variants.length}">${cols}</div>`);
  }
  return `<!DOCTYPE html>
<html data-theme="dark"><head><meta charset="utf-8"><title>Trial ${esc(basename(folder))}</title><style>${CSS}</style></head>
<body><h1>Trial ${esc(basename(folder))}</h1>
<p>Plan: <code>${esc(read.at)}</code>. Legs: ${named.map((l) => esc(l.id)).join(", ")}. Claims block: ${trial.claims_block ? "yes" : "no"}.</p>
<h2>The fitting</h2>${fitBlock(named, fit)}
${runs.join("\n")}
</body></html>
`;
}
