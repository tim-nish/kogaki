// unit-address — the Kinds of a served Unit's address that `node src/rs.mjs` and an RS file
// read (kogaki#1989), the headline read from a Unit's text, and the read of Units by their address through the
// kit's consult-query (kogaki#1999, kogaki#2013). A further Kind is one edit here.

import { readFileSync } from "node:fs";
import { consultQuery } from "./workflow/run-record.mjs";

// The Kinds whose text is read.
export const READ_KINDS = Object.freeze(["lesson", "decision", "statute"]);
// The Kinds a written statement rests on and an RS file cites: those read, and a Journey.
export const CITED_KINDS = Object.freeze([...READ_KINDS, "journey"]);
// The Kinds whose text may open with a headline between `**` marks.
const HEADLINED = new Set(["decision", "statute"]);

const pattern = (kinds) => new RegExp(`^([^\\s:/@]+)::(${kinds.join("|")})\\/([^\\s/@]+)$`);
// `<package>::<kind>/<local-name>`, capturing the three.
export const READ_ADDRESS = pattern(READ_KINDS);
export const CITED_ADDRESS = pattern(CITED_KINDS);
// `<package>::<kind>/<local-name>@<hash>`.
export const CITE = new RegExp(`^[^\\s:/@]+::(?:${CITED_KINDS.join("|")})\\/[^\\s/@]+@[0-9a-f]+$`);

// The accepted forms as a refusal names them: `<package>::lesson/<local-name>, … or <package>::statute/<local-name>`.
export function formsOf(kinds) {
  const forms = kinds.map((k) => `<package>::${k}/<local-name>`);
  return `${forms.slice(0, -1).join(", ")} or ${forms.at(-1)}`;
}

// A Decision's or a Statute's text that opens with `**`: the words up to the next `**`; otherwise null.
export function headlineOf(kind, text) {
  const t = String(text ?? "");
  if (!HEADLINED.has(kind) || !t.startsWith("**")) return null;
  const end = t.indexOf("**", 2);
  return end > 2 ? t.slice(2, end).trim() : null;
}

// The words a Lesson's whole read gives in plain words, on one line.
const PLAIN = "in plain words: ";

// The form a whole read prints: a Unit opens at its address at its hash, and the lines after its text are
// its plain words, its links, the Units annotating it and the Docket block.
const ADDRESS = "[^\\s:/@]+::[^\\s:/@]+\\/[^\\s/@]+";
const UNIT_LINE = new RegExp(`^(${ADDRESS})@([0-9a-f]+)$`);
const LINK_TYPES = ["supersedes", "rests-on", "defines", "confers", "regulates", "annotates", "composed-from"];
const LINK_LINE = new RegExp(`^(${LINK_TYPES.join("|")})  (${ADDRESS})(?:  .*)?$`);
// The Kinds the Package declares, the one word an annotating line opens with.
const PACKAGE_KINDS = ["lesson", "journey", "decision", "statute", "commentary", "rule", "term"];
const ANNOTATION_LINE = new RegExp(`^(${PACKAGE_KINDS.join("|")}) (${ADDRESS})(?:  .*)?$`);
const DOCKET_LINE = /^decided in the same Docket \(.*\):$/;
const DENOMINATOR = "denominator: ";

// The Units a whole read printed, by address: `{ cite, hash, text, gloss, links, annotations }`.
export function wholeReads(lines) {
  const units = new Map();
  let unit = null;
  let inText = false;
  for (const raw of lines || []) {
    const line = String(raw ?? "");
    const opened = UNIT_LINE.exec(line);
    if (opened) {
      unit = { cite: line, hash: opened[2], text: [], gloss: null, links: [], annotations: [] };
      units.set(opened[1], unit);
      inText = true;
      continue;
    }
    if (line.startsWith(DENOMINATOR)) {
      unit = null;
      continue;
    }
    if (!unit) continue;
    const link = LINK_LINE.exec(line);
    const annotation = link ? null : ANNOTATION_LINE.exec(line);
    if (line.startsWith(PLAIN)) unit.gloss = line.slice(PLAIN.length);
    else if (link) unit.links.push({ type: link[1], address: link[2] });
    else if (annotation) unit.annotations.push({ kind: annotation[1], address: annotation[2] });
    else if (!DOCKET_LINE.test(line)) {
      if (inText) unit.text.push(line);
      continue;
    }
    inText = false;
  }
  for (const u of units.values()) {
    while (u.text.length && u.text[0] === "") u.text.shift();
    while (u.text.length && u.text.at(-1) === "") u.text.pop();
  }
  return units;
}

// The Kind an address names, or null.
function kindOfAddress(address) {
  const m = /^[^\s:/@]+::([^\s:/@]+)\/[^\s/@]+$/.exec(String(address));
  return m ? m[1] : null;
}

// One whole read per Kind named in the addresses: `{ ok: true, units }`, or with `soft` `{ ok: false, reason }`.
/** @param {string[]} addresses @param {{ soft?: boolean, pkg?: string }} [opts] */
export function readUnits(addresses, { soft = false, pkg } = {}) {
  const byKind = new Map();
  for (const a of addresses || []) {
    const kind = kindOfAddress(a);
    if (kind === null) continue;
    if (!byKind.has(kind)) byKind.set(kind, []);
    if (!byKind.get(kind).includes(a)) byKind.get(kind).push(a);
  }
  const lines = [];
  for (const [kind, named] of byKind) {
    const args = ["--kind", kind, "--full", ...named, "--include-superseded-and-retired"];
    if (pkg) args.push("--package", pkg);
    const r = consultQuery(args, { soft });
    if (!r.ok) return { ok: false, reason: r.reason };
    lines.push(...r.lines);
  }
  return { ok: true, units: wholeReads(lines) };
}

// The address of the Journey annotating a Unit, or null.
export function journeyOf(unit) {
  const j = (unit?.annotations || []).find((a) => a.kind === "journey");
  return j ? j.address : null;
}

// A Unit's served line `{ cite, text }`: a Lesson's plain words, otherwise its text up to the first empty line.
export function servedLine(kind, unit) {
  if (kind === "lesson" && unit.gloss !== null) return { cite: unit.cite, text: unit.gloss };
  const end = unit.text.indexOf("");
  return { cite: unit.cite, text: unit.text.slice(0, end === -1 ? undefined : end).join("\n") };
}

// THE SERVED LINE OF ONE ADDRESS (kogaki#1999): `{ cite, text }` or null, standing or not.
export function servedUnit(address, pkg) {
  const r = readUnits([address], { pkg });
  const unit = r.units.get(address);
  return unit ? servedLine(kindOfAddress(address), unit) : null;
}

// THE WHOLE TEXT OF UNITS FOR A PERSON'S READING, each as the gateway serves it now (the DocumentPlan's page):
// `{ ok: true, units }`, `units` a Map from an address to `{ hash, gloss, text }` that holds no entry for an address
// the gateway does not serve, or `{ ok: false, reason }` where the read failed. `KOGAKI_RS_UNITS` names a file that
// replaces the gateway FOR FIXTURES ONLY: an object from an address to `{ cite, text }`, as src/rs.mjs reads it.
// `pkg` names the Package read where it is not the development Package (kogaki#2141).
/** @param {string[]} addresses @param {{ pkg?: string }} [opts] */
export function unitTexts(addresses, { pkg } = {}) {
  const file = process.env.KOGAKI_RS_UNITS;
  if (file) {
    let held;
    try {
      held = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      return { ok: false, reason: e.message };
    }
    const hashOf = (cite) => String(cite ?? "").split("@")[1] ?? null;
    return {
      ok: true,
      units: new Map(
        addresses
          .filter((a) => Object.hasOwn(held, a))
          .map((a) => [a, { hash: hashOf(held[a].cite), gloss: null, text: String(held[a].text ?? "") }]),
      ),
    };
  }
  const r = readUnits(addresses, { soft: true, pkg });
  if (!r.ok) return { ok: false, reason: r.reason };
  return {
    ok: true,
    units: new Map(
      addresses
        .filter((a) => r.units.has(a))
        .map((a) => {
          const unit = r.units.get(a);
          return [a, { hash: unit.hash, gloss: unit.gloss, text: unit.text.join("\n") }];
        }),
    ),
  };
}
