// unit-address — the Kinds of a served Unit's address that `node src/rs.mjs`, `node src/satellite.mjs` and an RS
// file read (kogaki#1989), the headline read from a Unit's text, and the read of one Unit by its address (kogaki#1999).
// A further Kind is one edit here.

import { gatewayQuery } from "./workflow/run-record.mjs";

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

// THE SERVED LINE OF ONE ADDRESS (kogaki#1999): `{ cite, text }` or null, from the gateway's `recall_query` read of the
// Unit named by the address, standing or not. A Lesson's text is its plain-words line; another Kind's is the paragraph
// under its cite.
export function servedUnit(address, pkg) {
  const kind = address.slice(address.indexOf("::") + 2, address.indexOf("/"));
  const resp = gatewayQuery("recall_query", { kind, full: [address], include_exited: true, package: pkg });
  const cite = (resp.cites || []).find((c) => typeof c === "string" && c.startsWith(`${address}@`));
  if (cite === undefined) return null;
  const lines = (resp.lines || []).map((l) => String(l.text ?? ""));
  const plain = lines.find((t) => t.startsWith(PLAIN));
  if (kind === "lesson" && plain !== undefined) return { cite, text: plain.slice(PLAIN.length) };
  const at = lines.indexOf(cite);
  const end = lines.indexOf("", at + 1);
  return { cite, text: lines.slice(at + 1, end === -1 ? undefined : end).join("\n") };
}
