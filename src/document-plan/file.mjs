// document-plan/file — the one reader of a DocumentPlan, plans/<number>_<label>/document-plan.yaml (kogaki#1976,
// kogaki#2134): the plan's ReaderPath, read by src/reader-path/file.mjs, and the RS part where the file holds one, RS
// names in reading order and the connections attaching each Satellite to its Nucleus, the shared Roles where the file
// carries them (kogaki#1981), and the RoleTree where it carries one (src/document-plan/role-tree-file.mjs). Each end
// of a connection is a Leg or a Stretch of the ReaderPath (kogaki#2104). The Nucleus is derived, never stored.
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parseYaml, stringifyYaml } from "../yaml.mjs";
import { refusalOf, schemaOf, shapeRefusal } from "../record-schema.mjs";
import { nucleusOf, nucleusPath } from "../record-schema/document-plan.mjs";
import { readerPathFrom, RS_KEYS } from "../reader-path/file.mjs";

export const SHARED_ROLES = "shared_roles";
export const CONNECTION_KEYS = Object.freeze(["satellite", "relation", "nucleus"]);
const RECORD = "document-plan";
// The relations a connection may carry, as the schema lists them.
export const RELATIONS = Object.freeze(schemaOf(RECORD).$defs.relation.enum);

export { nucleusOf, nucleusPath };

// THE REFUSAL OF A PLAN (kogaki#1976), the first one met, or null: its schema, then the rules listed beside it, the
// connections read against the plan's ReaderPath `rp` (kogaki#2104). Every rule is over the RS part.
export const documentPlanRefusal = (plan, at, rp) =>
  plan.order === undefined ? shapeRefusal(RECORD, plan, at) : refusalOf(RECORD, plan, at, { rp });

// READ ONE DOCUMENTPLAN FILE: `{ plan, rp, top }`, `rp` its ReaderPath and `top` the Nucleus's Leg, null where the file
// holds no RS part, or `{ error }`, the error naming the file and the entry.
export function readDocumentPlan(path, at = path) {
  let plan;
  try {
    plan = parseYaml(readFileSync(path, "utf8"), at);
  } catch (e) {
    return { error: `${at}: ${e.message}` };
  }
  const rp = readerPathFrom(plan, dirname(path));
  if (rp.refusals) return { error: `${at}: ${rp.refusals[0]}` };
  const refusal = documentPlanRefusal(plan, at, rp);
  if (refusal) return { error: refusal };
  return { plan, rp, top: plan.order ? nucleusOf(plan, rp) : null };
}

// READ A PLAN FOR AN ACT OVER ITS RS PART (kogaki#2134): as `readDocumentPlan`, refusing a file with no `order`.
export function readRsPart(path, at = path) {
  const read = readDocumentPlan(path, at);
  if (read.error || read.plan.order) return read;
  return { error: `${at} holds no \`order\`, the names of the plan's RS files in reading order` };
}

// The index of the last item `test` passes, or -1.
const lastOf = (items, test) => items.reduce((at, item, i) => (test(item) ? i : at), -1);

// A plan's text cut into its top-level keys, each `{ key, lines }`, and the comments and blank lines between them, whose
// key is null.
const KEY_LINE = /^(?:([^\s#"'-][^:]*?)|"([^"]*)"|'([^']*)')\s*:(?:\s|$)/;
function piecesOf(text) {
  const found = [{ key: null, lines: [] }];
  for (const line of text.split("\n")) {
    const m = KEY_LINE.exec(line);
    if (m) found.push({ key: m[1] ?? m[2] ?? m[3], lines: [line] });
    else found.at(-1).lines.push(line);
  }
  return found.flatMap(({ key, lines }) => {
    const end = key === null ? 0 : lastOf(lines, (l) => l.trim() !== "" && !l.startsWith("#")) + 1;
    return [
      { key, lines: lines.slice(0, end) },
      { key: null, lines: lines.slice(end) },
    ];
  });
}

// THE TEXT OF A PLAN FILE WITH THE RS PART OF `plan` (kogaki#2134): each key of it that differs is written again in its
// place, one the file lacks after the keys of the RS part before it, and every other line stays byte for byte.
export function planText(text, plan) {
  const held = parseYaml(text);
  const pieces = piecesOf(text);
  for (const [i, key] of RS_KEYS.entries()) {
    if (isDeepStrictEqual(held[key], plan[key])) continue;
    const at = pieces.findIndex((p) => p.key === key);
    const lines =
      plan[key] === undefined
        ? []
        : stringifyYaml({ [key]: plan[key] })
            .trimEnd()
            .split("\n");
    if (at >= 0) pieces[at] = { key, lines };
    else pieces.splice(lastOf(pieces, (p) => RS_KEYS.slice(0, i).includes(p.key)) + 1, 0, { key, lines });
  }
  const next = pieces.flatMap((p) => p.lines).join("\n");
  if (!isDeepStrictEqual(parseYaml(next), plan))
    throw new Error("the plan's text does not read back as the plan given");
  return next;
}
