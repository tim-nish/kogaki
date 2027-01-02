// document-plan/passage-lines — the text of a plan's file with the `passage:` of its Legs set and every other line byte
// for byte as it stands (kogaki#2140). No file is read or written here.
import { isDeepStrictEqual } from "node:util";
import { parseYaml } from "../yaml.mjs";

const indentOf = (line) => line.length - line.trimStart().length;
// The column a line's first key stands at, after the dashes of the list items that open on it.
const keyColumn = (line) => /^ *(?:- +)*/.exec(line)[0].length;

// The plan `doc` with the Passage of the Leg `id` set, at any depth.
function docWith(doc, id, slug) {
  const inMember = (m) => {
    if (m !== null && typeof m === "object" && Array.isArray(m.holds)) return { ...m, holds: m.holds.map(inMember) };
    return m?.id === id ? { ...m, passage: slug } : m;
  };
  return { ...doc, stretches: doc.stretches.map(inMember) };
}

// The lines of the map that holds the key on line `i` at column `col`, as `[first, end)`.
function mapAround(lines, i, col) {
  const inside = (l) => l.trim() === "" || indentOf(l) >= col;
  let first = i;
  while (first > 0 && indentOf(lines[first]) >= col && inside(lines[first - 1])) first--;
  if (first > 0 && indentOf(lines[first]) >= col) first--;
  let end = i + 1;
  while (end < lines.length && inside(lines[end])) end++;
  while (lines[end - 1].trim() === "") end--;
  return [first, end];
}

// The text with the map around line `i` naming `slug`: its `passage:` line written again, or one added at its end.
function textWith(lines, i, slug) {
  const col = keyColumn(lines[i]);
  const [first, end] = mapAround(lines, i, col);
  let at = -1;
  for (let j = first; j < end && at < 0; j++)
    if (keyColumn(lines[j]) === col && lines[j].slice(col).startsWith("passage:")) at = j;
  if (at < 0) return [...lines.slice(0, end), `${" ".repeat(col)}passage: ${slug}`, ...lines.slice(end)].join("\n");
  const note = /\s+#.*$/.exec(lines[at])?.[0] ?? "";
  let after = at + 1;
  while (after < end && lines[after].trim() !== "" && indentOf(lines[after]) > col) after++;
  return [...lines.slice(0, at), `${lines[at].slice(0, col)}passage: ${slug}${note}`, ...lines.slice(after)].join("\n");
}

// THE PLAN'S TEXT WITH EACH LEG OF `slugs`, a map of Leg ids to slugs, naming its slug. A line that reads like a Leg's
// `id:` may stand in a Statement, so an edit is taken only where the text reads back as the plan meant.
export function withPassages(text, slugs) {
  let now = text;
  for (const [id, slug] of slugs) {
    const doc = parseYaml(now);
    const meant = docWith(doc, id, slug);
    if (isDeepStrictEqual(doc, meant)) continue;
    const lines = now.split("\n");
    const readsAsMeant = (t) => {
      try {
        return isDeepStrictEqual(parseYaml(t), meant);
      } catch {
        return false;
      }
    };
    const next = lines
      .map((l, i) => (/^id\s*:/.test(l.slice(keyColumn(l))) && l.includes(id) ? textWith(lines, i, slug) : null))
      .find((t) => t !== null && readsAsMeant(t));
    if (next === undefined) throw new Error(`the plan's text gives no place for the Passage of the Leg ${id}`);
    now = next;
  }
  return now;
}
