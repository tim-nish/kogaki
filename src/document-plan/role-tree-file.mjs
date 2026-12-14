// document-plan/role-tree-file — the RoleTree a DocumentPlan may carry under `role_tree`: `roles`, the Roles of the
// tree that no RS file holds as a Role, each with the places a statement mentions it, and `attachments`, each putting one
// Role under another; an older file's sentence `holds` on one is read and not written again (kogaki#2114). An entry of
// `roles` under a shared Role's name is no second Role: it holds the places that mention the shared Role in RS files
// holding no member of it. Its nodes read from a plan; what a plan's tree may hold is stated in
// schema/document-plan.schema.json and the rules beside it. No RS file is opened here and no model is called.
export const ROLE_TREE = "role_tree";
const SHARED = "shared_roles";
const RS_ROLE = /^([^:\s]+):([^:\s]+)$/;

const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
const sharedOfMember = (plan) =>
  new Map((plan[SHARED] || []).flatMap((s) => s.members.map((m) => [`${m.rs}:${m.role}`, s.name])));

export const sharedNamed = (plan, name) => (plan[SHARED] || []).find((s) => s.name === name);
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
