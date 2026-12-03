// document-plan/role-tree-file — the RoleTree a DocumentPlan may carry under `role_tree`: `roles`, the Roles of the
// tree that no RS file holds as a Role, each with the places a statement mentions it, and `attachments`, each putting one
// Role under another with one line of prose. An entry of `roles` under a shared Role's name is no second Role: it
// holds the places that mention the shared Role in RS files holding no member of it. Its refusals, its nodes and the
// whole tree read from a plan. No RS file is opened here and no model is called.
import { SNAKE_WORD } from "../rs/file.mjs";

export const ROLE_TREE = "role_tree";
const SHARED = "shared_roles";
const TREE_KEYS = ["roles", "attachments"];
const ROLE_KEYS = ["name", "mentions"];
const MENTION_KEYS = ["rs", "words"];
const ATTACHMENT_KEYS = ["child", "parent", "holds"];
const RS_ROLE = /^([^:\s]+):([^:\s]+)$/;

const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
const isLine = (v) => typeof v === "string" && v.trim() !== "" && !v.includes("\n");
const strayKey = (v, keys) => Object.keys(v).find((k) => !keys.includes(k));
const sharedOfMember = (plan) =>
  new Map((plan[SHARED] || []).flatMap((s) => s.members.map((m) => [`${m.rs}:${m.role}`, s.name])));

const sharedNamed = (plan, name) => (plan[SHARED] || []).find((s) => s.name === name);
// Every entry of `roles`; those that are Roles of their own; and the mentions held under one shared Role's name.
export const treeRoles = (plan) => plan[ROLE_TREE]?.roles || [];
export const treeOwnRoles = (plan) => treeRoles(plan).filter((r) => !sharedNamed(plan, r.name));
export const sharedMentions = (plan, name) =>
  (sharedNamed(plan, name) && treeRoles(plan).find((r) => r.name === name)?.mentions) || [];
export const treeAttachments = (plan) => plan[ROLE_TREE]?.attachments || [];

// A NODE AS AN ATTACHMENT NAMES IT: a shared Role's name, a name under `roles`, or `<rs>:<role id>` for a Role of an RS file
// that is a member of no shared Role. `{ kind }`, with `rs` and `role` for the third, or `{ error }`.
export function nodeOf(plan, name) {
  if (typeof name !== "string" || name === "") return { error: "a node carries no name" };
  if ((plan[SHARED] || []).some((s) => s.name === name)) return { kind: "shared" };
  if (treeRoles(plan).some((r) => isMap(r) && r.name === name)) return { kind: "tree" };
  const m = RS_ROLE.exec(name);
  if (!m) return { error: `${name} is no shared Role, no Role under \`${ROLE_TREE}\` and no <rs>:<role id>` };
  if (!plan.order.includes(m[1])) return { error: `${name} names the RS ${m[1]}, which is not in the order` };
  const shared = sharedOfMember(plan).get(name);
  if (shared) return { error: `${name} is a member of the shared Role ${shared} and is named by that name` };
  return { kind: "rs", rs: m[1], role: m[2] };
}

function roleRefusal(r, plan, names, where) {
  if (!isMap(r)) return `${where}: a Role is not a record of ${ROLE_KEYS.join(", ")}`;
  const stray = strayKey(r, ROLE_KEYS);
  if (stray !== undefined) return `${where}: a Role carries the key \`${stray}\`, which it does not declare`;
  if (typeof r.name !== "string" || !SNAKE_WORD.test(r.name))
    return `${where}: the Role ${JSON.stringify(r.name)} is not one snake_case word`;
  const at = `${where}: the Role ${r.name}`;
  if (names.has(r.name)) return `${at} is repeated`;
  if (!Array.isArray(r.mentions)) return `${at} carries no list \`mentions\``;
  const shared = sharedNamed(plan, r.name);
  if (shared && !r.mentions.length) return `${at} is a shared Role and carries no mention`;
  for (const m of r.mentions) {
    if (!isMap(m) || strayKey(m, MENTION_KEYS) !== undefined || !MENTION_KEYS.every((k) => isLine(m[k])))
      return `${at}: a mention is not a record of ${MENTION_KEYS.join(", ")}, each one line`;
    if (!plan.order.includes(m.rs)) return `${at}: a mention names the RS ${m.rs}, which is not in the order`;
    const held = shared?.members.find((x) => x.rs === m.rs);
    if (held) return `${at}: a mention names the RS ${m.rs}, which holds the shared Role as ${held.rs}:${held.role}`;
  }
  return null;
}

// THE REFUSAL OF A PLAN'S ROLE TREE against its order and its shared Roles, the first one met, or null.
export function roleTreeRefusal(plan, at) {
  const tree = plan[ROLE_TREE];
  const where = `${at}: \`${ROLE_TREE}\``;
  if (!isMap(tree) || !Object.keys(tree).length) return `${where} is not a record of ${TREE_KEYS.join(", ")}`;
  const stray = strayKey(tree, TREE_KEYS);
  if (stray !== undefined) return `${where} carries the key \`${stray}\`, which it does not declare`;
  const empty = TREE_KEYS.find((k) => Object.hasOwn(tree, k) && (!Array.isArray(tree[k]) || !tree[k].length));
  if (empty !== undefined) return `${where}: \`${empty}\` is not a list holding an entry`;
  const names = new Set();
  for (const r of tree.roles || []) {
    const bad = roleRefusal(r, plan, names, where);
    if (bad) return bad;
    names.add(r.name);
  }
  const parentOf = new Map();
  for (const j of tree.attachments || []) {
    if (!isMap(j) || strayKey(j, ATTACHMENT_KEYS) !== undefined || !ATTACHMENT_KEYS.every((k) => isLine(j[k])))
      return `${where}: an attachment is not a record of ${ATTACHMENT_KEYS.join(", ")}, each one line`;
    const attachment = `${where}: the attachment ${j.child} under ${j.parent}`;
    if (j.child === j.parent) return `${attachment} puts a Role under itself`;
    for (const name of [j.child, j.parent]) {
      const node = nodeOf(plan, name);
      if (node.error) return `${attachment}: ${node.error}`;
    }
    if (parentOf.has(j.child)) return `${attachment}: ${j.child} stands under ${parentOf.get(j.child)} already`;
    parentOf.set(j.child, j.parent);
  }
  for (const start of parentOf.keys()) {
    const seen = [start];
    for (let n = parentOf.get(start); n !== undefined; n = parentOf.get(n)) {
      if (n === start) return `${where}: the attachments ${seen.concat(start).join(" -> ")} return to ${start}`;
      if (seen.includes(n)) break;
      seen.push(n);
    }
  }
  return null;
}

// WHAT THE RS FILES MUST HOLD FOR THE TREE: each `<rs>:<role id>` an attachment names is a Role of that RS file, and each
// mention's words stand in a source text of its RS file. `recordOf(rs)` answers `{ record }` or `{ error }`. The first
// refusal, or null.
export function roleTreeHeldRefusal(plan, at, recordOf) {
  const where = `${at}: \`${ROLE_TREE}\``;
  for (const r of treeRoles(plan))
    for (const m of r.mentions) {
      const read = recordOf(m.rs);
      if (read.error) return `${where}: the Role ${r.name}: ${read.error}`;
      if (!read.record.sources.some((s) => typeof s.text === "string" && s.text.includes(m.words)))
        return `${where}: the Role ${r.name}: no text of the RS ${m.rs} holds the words ${JSON.stringify(m.words)}`;
    }
  for (const j of treeAttachments(plan))
    for (const name of [j.child, j.parent]) {
      const node = nodeOf(plan, name);
      if (node.kind !== "rs") continue;
      const read = recordOf(node.rs);
      const attachment = `${where}: the attachment ${j.child} under ${j.parent}`;
      if (read.error) return `${attachment}: ${read.error}`;
      if (!read.record.roles.some((x) => x.id === node.role))
        return `${attachment}: ${name} names a Role the RS ${node.rs} does not hold`;
    }
  return null;
}

// THE WHOLE TREE OF A PLAN: one node for each shared Role, each Role of the tree's own under `roles` and each Role of
// an RS file that is a member of no shared Role, in that order. A node is `{ name, kind, index, label, stands,
// mentioned, parent, holds, children }`: `name` is what an attachment names it by, `stands` one `{ rs, words }` for each place
// it stands, `mentioned` the same for each place that mentions a shared Role without holding it, and `label` the
// Role's own name for a Role of an RS file. `rolesOf(rs)` gives an RS file's Roles as `{ id, name, words }`.
export function roleTreeOf(plan, rolesOf) {
  const member = sharedOfMember(plan);
  /** @type {{ name: string, kind: string, index: number, label: string | null, stands: { rs: string, words: string[] }[], mentioned: { rs: string, words: string[] }[], parent: string | null, holds: string | null, children: any[] }[]} */
  const nodes = [];
  const places = (mentions) => mentions.map((m) => ({ rs: m.rs, words: [m.words] }));
  const node = (name, kind, stands, label = null) =>
    nodes.push({
      name,
      kind,
      index: nodes.length,
      label,
      stands,
      mentioned: kind === "shared" ? places(sharedMentions(plan, name)) : [],
      parent: null,
      holds: null,
      children: [],
    });
  for (const s of plan[SHARED] || [])
    node(
      s.name,
      "shared",
      s.members.map((m) => ({ rs: m.rs, words: rolesOf(m.rs).find((r) => r.id === m.role)?.words ?? [] })),
    );
  for (const r of treeOwnRoles(plan)) node(r.name, "tree", places(r.mentions));
  for (const rs of plan.order)
    for (const r of rolesOf(rs))
      if (!member.has(`${rs}:${r.id}`)) node(`${rs}:${r.id}`, "rs", [{ rs, words: r.words }], r.name);
  const byName = new Map(nodes.map((n) => [n.name, n]));
  for (const j of treeAttachments(plan)) {
    const child = byName.get(j.child);
    const parent = byName.get(j.parent);
    if (!child || !parent) continue;
    child.parent = parent.name;
    child.holds = j.holds;
    parent.children.push(child);
  }
  return nodes;
}
