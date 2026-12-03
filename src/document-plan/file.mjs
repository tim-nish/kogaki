// document-plan/file — the one reader of a DocumentPlan, plans/<number>_<label>/document-plan.yaml (kogaki#1976): RS
// names in reading order and the connections attaching each Satellite to its Nucleus, the shared Roles where the file
// carries them (kogaki#1981), and the RoleTree where it carries one (src/document-plan/role-tree-file.mjs). The top
// Nucleus is derived, never stored.
import { readFileSync } from "node:fs";
import { parseYaml } from "../yaml.mjs";
import { refusalOf, schemaOf, shapeRefusal } from "../record-schema.mjs";
import { RULES, topsOf } from "../record-schema/document-plan.mjs";
import { ROLE_TREE } from "./role-tree-file.mjs";

export const FILE_KEYS = Object.freeze(["order", "connections"]);
export const SHARED_ROLES = "shared_roles";
export const CONNECTION_KEYS = Object.freeze(["satellite", "relation", "nucleus"]);
const RECORD = "document-plan";
// The relations a connection may carry, as the schema lists them.
export const RELATIONS = Object.freeze(schemaOf(RECORD).$defs.relation.enum);

export { topsOf };

// The refusal of an order alone, or null.
export const orderRefusal = (order, at) => shapeRefusal(RECORD, order, at, { part: "order", named: "`order`" });

// The refusal of one connection alone against the order, or null.
export function connectionRefusal(c, order, at) {
  const shape = shapeRefusal(RECORD, c, at, { part: "connection", named: "a connection" });
  if (shape) return shape;
  const plan = { order, connections: [c] };
  return RULES["a-connection-joins-two-rss"](plan, at) ?? RULES["a-connection-names-rss-of-the-order"](plan, at);
}

// THE REFUSAL OF A PLAN (kogaki#1976), the first one met, or null: its schema, then the rules listed beside it.
export const documentPlanRefusal = (plan, at) => refusalOf(RECORD, plan, at);

// A plan's keys in the order its file holds them: the order, the connections, the shared Roles, the RoleTree, then
// any other key the plan holds, in the order it holds them. Every key is carried: a list of the keys to keep would
// drop, at the next write, each key added to a plan after it.
export function planInFileOrder(plan) {
  const out = {};
  for (const k of [...FILE_KEYS, SHARED_ROLES, ROLE_TREE]) if (Object.hasOwn(plan, k)) out[k] = plan[k];
  for (const k of Object.keys(plan)) if (!Object.hasOwn(out, k)) out[k] = plan[k];
  return out;
}

// READ ONE DOCUMENTPLAN FILE: `{ plan, top }` or `{ error }`, the error naming the file and the entry.
export function readDocumentPlan(path, at = path) {
  let plan;
  try {
    plan = parseYaml(readFileSync(path, "utf8"), at);
  } catch (e) {
    return { error: `${at}: ${e.message}` };
  }
  const refusal = documentPlanRefusal(plan, at);
  if (refusal) return { error: refusal };
  return { plan, top: topsOf(plan)[0] };
}
