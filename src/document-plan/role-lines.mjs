// document-plan/role-lines — the three lines that change the Roles of a DocumentPlan (kogaki#2114): `parent: child`,
// `A = B` and `parent x child`, each naming a Role by the label of its node in the RoleTree graph. `applyRoleLine`
// gives the shared Roles and the RoleTree after one line, or a refusal; the command `edit` and the Dossier's editor
// both call it, the page carrying `roleNodesOf` and `applyRoleLine` as their text, so each refers to nothing but the
// other. No RS file is read here and no model is called.
import { nameOf } from "../rs/file.mjs";

// THE STATE A LINE CHANGES: `{ shared_roles, roles, attachments }`, the three lists of a plan, each present.
export function roleStateOf(plan) {
  const tree = plan.role_tree || {};
  return {
    shared_roles: plan.shared_roles || [],
    roles: tree.roles || [],
    attachments: (tree.attachments || []).map((j) => ({ child: j.child, parent: j.parent })),
  };
}

// The plan with the three lists of `state` in place of its own; an empty list leaves its key out.
export function planWithRoleState(plan, state) {
  const next = { ...plan };
  delete next.shared_roles;
  delete next.role_tree;
  if (state.shared_roles.length) next.shared_roles = state.shared_roles;
  const tree = {
    ...(state.roles.length ? { roles: state.roles } : {}),
    ...(state.attachments.length ? { attachments: state.attachments } : {}),
  };
  if (Object.keys(tree).length) next.role_tree = tree;
  return next;
}

// WHAT A LINE IS READ AGAINST, from the plan's RS files: `{ order, number, roles }`, `number` the Leg's number of each
// RS and `roles` each RS file's Roles as `{ id, name, words }`. `recordOf(rs)` answers `{ record }` or `{ error }`.
export function roleDataOf(plan, rp, recordOf) {
  const numberOf = new Map(rp.legs.map((l) => [l.id, l.number]));
  const number = {};
  const roles = {};
  for (const [i, rs] of plan.order.entries()) {
    number[rs] = numberOf.get(rs) ?? i + 1;
    const read = recordOf(rs);
    if (read.error) return { error: read.error };
    roles[rs] = read.record.roles.map((r) => ({ id: r.id, name: nameOf(r), words: r.target.flatMap((e) => e.words) }));
  }
  return { data: { order: plan.order, number, roles } };
}

// THE NODES OF THE ROLETREE GRAPH FOR A STATE: one for each shared Role, each Role of the tree's own and each Role of an
// RS file that is a member of no shared Role, in that order, `index` its place. A node is `{ name, kind, index, label,
// stands, mentioned, parent, children }`: `name` is what an attachment names it by, `label` the label its node carries,
// a Role not shared whose name another node carries too taking its Leg's number. `ordered` holds the nodes in the
// graph's order: each tree from its root down, the trees of one node, then the Roles that are not shared and stand in no
// tree, which are `loose`.
export function roleNodesOf(state, data) {
  const shared = state.shared_roles || [];
  const roles = state.roles || [];
  const sharedNames = new Set(shared.map((s) => s.name));
  const memberOf = new Map();
  shared.forEach((s) => s.members.forEach((m) => memberOf.set(`${m.rs}:${m.role}`, s.name)));
  const rolesOf = (rs) => data.roles[rs] || [];
  const places = (mentions) => mentions.map((m) => ({ rs: m.rs, words: [m.words] }));
  const nodes = [];
  const add = (name, kind, stands, mentioned, own) =>
    nodes.push({ name, kind, index: nodes.length, own, label: "", stands, mentioned, parent: null, children: [] });
  for (const s of shared) {
    const said = roles.find((r) => r.name === s.name);
    const stands = s.members.map((m) => ({
      rs: m.rs,
      words: (rolesOf(m.rs).find((r) => r.id === m.role) || { words: [] }).words,
    }));
    add(s.name, "shared", stands, said ? places(said.mentions) : [], null);
  }
  for (const r of roles) if (!sharedNames.has(r.name)) add(r.name, "tree", places(r.mentions), [], null);
  for (const rs of data.order)
    for (const r of rolesOf(rs))
      if (!memberOf.has(`${rs}:${r.id}`)) add(`${rs}:${r.id}`, "rs", [{ rs, words: r.words }], [], r.name);
  const byName = new Map(nodes.map((n) => [n.name, n]));
  for (const j of state.attachments || []) {
    const child = byName.get(j.child);
    const parent = byName.get(j.parent);
    if (!child || !parent) continue;
    child.parent = parent.name;
    parent.children.push(child);
  }
  const base = (n) => n.own || n.name;
  const seen = new Map();
  nodes.forEach((n) => seen.set(base(n), (seen.get(base(n)) || 0) + 1));
  for (const n of nodes)
    n.label = n.kind === "rs" && seen.get(base(n)) > 1 ? `${base(n)} · ${data.number[n.stands[0].rs]}` : base(n);
  const loose = (n) => n.kind === "rs" && !n.parent && !n.children.length;
  const walk = (n) => [n, ...n.children.flatMap(walk)];
  const roots = nodes.filter((n) => !n.parent && !loose(n));
  const ordered = [
    ...roots.filter((n) => n.children.length).flatMap(walk),
    ...roots.filter((n) => !n.children.length),
    ...nodes.filter(loose),
  ];
  return { nodes, byName, roots, ordered, loose: nodes.filter(loose) };
}

// ONE LINE APPLIED: `{ state }`, the three lists after it, or `{ refusal }`, one sentence, the state left as it was.
// `parent: child` puts the child under the parent; `A = B` makes the two Roles one; `parent x child` takes the child
// from under the parent. A Role stands under at most one Role, and a name no node carries makes a Role of the tree's
// own, standing in no RS file.
export function applyRoleLine(state, data, line) {
  const text = String(line || "").trim();
  let sign = null;
  let m = /^(.+?)\s*=\s*(.+)$/.exec(text);
  if (m) sign = "=";
  else if ((m = /^(.+?)\s+x\s+(.+)$/.exec(text))) sign = "x";
  else if ((m = /^(.+?)\s*:\s*(.+)$/.exec(text))) sign = ":";
  if (!sign) return { refusal: `"${text}" is none of "parent: child", "A = B" and "parent x child".` };
  const left = m[1].trim();
  const right = m[2].trim();
  if (left === right) return { refusal: `"${text}" names the Role ${left} on both sides.` };
  const shared = state.shared_roles.map((s) => ({ name: s.name, members: s.members.slice() }));
  let roles = state.roles.map((r) => ({ name: r.name, mentions: r.mentions.slice() }));
  let attachments = state.attachments.map((j) => ({ child: j.child, parent: j.parent }));
  const { nodes } = roleNodesOf(state, data);
  const snake = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
  // The node a label names: `{ node }`, `{ fresh }` for a name no node carries, or `{ refusal }`.
  const find = (label, mayMake) => {
    const found = nodes.filter((n) => n.label === label);
    if (found.length > 1) return { refusal: `The label ${label} is carried by ${found.length} Roles.` };
    if (found.length) return { node: found[0] };
    if (!mayMake) return { refusal: `No Role carries the label ${label}.` };
    if (!snake.test(label))
      return { refusal: `No Role carries the label ${label}, and a new Role's name is one snake_case word.` };
    return { fresh: label };
  };
  const done = () => ({ state: { shared_roles: shared, roles, attachments } });
  const parentOf = (name) => (attachments.find((j) => j.child === name) || {}).parent || null;
  const labelOf = (name) => (nodes.find((n) => n.name === name) || { label: name }).label;
  if (sign === ":" || sign === "x") {
    const p = find(left, sign === ":");
    if (p.refusal) return p;
    const c = find(right, sign === ":");
    if (c.refusal) return c;
    const parent = p.node ? p.node.name : p.fresh;
    const child = c.node ? c.node.name : c.fresh;
    if (sign === "x") {
      const i = attachments.findIndex((j) => j.child === child && j.parent === parent);
      if (i < 0) return { refusal: `${right} does not stand under ${left}.` };
      attachments.splice(i, 1);
      return done();
    }
    if (parentOf(child)) return { refusal: `${right} stands under ${labelOf(parentOf(child))} already.` };
    for (let up = parent; up; up = parentOf(up))
      if (up === child) return { refusal: `${left} stands under ${right}, so ${right} cannot stand under ${left}.` };
    for (const name of [p.fresh, c.fresh]) if (name) roles.push({ name, mentions: [] });
    attachments.push({ child, parent });
    return done();
  }
  const a = find(left, false);
  if (a.refusal) return a;
  const b = find(right, false);
  if (b.refusal) return b;
  const [x, y] = [a.node, b.node];
  // The Role that remains, the names that leave and, where both are Roles of RS files, the new shared Role made.
  let keep;
  let gone;
  if (x.kind === "shared" || y.kind === "shared") {
    const [s, o] = x.kind === "shared" ? [x, y] : [y, x];
    keep = s.name;
    gone = [o.name];
    const into = shared.find((e) => e.name === keep);
    if (o.kind === "shared") {
      into.members.push(...shared.find((e) => e.name === o.name).members);
      shared.splice(
        shared.findIndex((e) => e.name === o.name),
        1,
      );
    } else if (o.kind === "rs") {
      const [rs, role] = o.name.split(":");
      into.members.push({ rs, role });
    }
    const said = [];
    for (const name of [keep, o.name]) {
      const r = roles.find((e) => e.name === name);
      if (r) said.push(...r.mentions);
    }
    const heldIn = new Set(into.members.map((e) => e.rs));
    const kept = said.filter(
      (e, i) => !heldIn.has(e.rs) && said.findIndex((f) => f.rs === e.rs && f.words === e.words) === i,
    );
    roles = roles.filter((e) => e.name !== keep && e.name !== o.name);
    if (kept.length) roles.push({ name: keep, mentions: kept });
  } else if (x.kind === "rs" && y.kind === "rs") {
    keep = x.own;
    if (!snake.test(keep)) return { refusal: `A shared Role is named by one snake_case word, and ${keep} is not one.` };
    if (nodes.some((n) => n.kind !== "rs" && n.name === keep))
      return { refusal: `The name ${keep} is a Role's already, so no new shared Role takes it.` };
    gone = [x.name, y.name];
    shared.push({
      name: keep,
      members: [x, y].map((n) => ({ rs: n.name.split(":")[0], role: n.name.split(":")[1] })),
    });
  } else {
    return { refusal: `A Role that stands in no RS file is made one only with a shared Role.` };
  }
  // The Roles under a Role that leaves stand under the one that remains, which keeps the Role it stands under or, where
  // it stands under none, takes the place of the first that leaves.
  const moved = new Set([keep, ...gone]);
  const above = [keep, ...gone].map(parentOf).find((p) => p && !moved.has(p)) || null;
  const out = [];
  for (const j of attachments) {
    if (moved.has(j.child)) {
      if (above && !out.some((k) => k.child === keep)) out.push({ child: keep, parent: above });
      continue;
    }
    out.push({ child: j.child, parent: moved.has(j.parent) ? keep : j.parent });
  }
  attachments = out;
  const up = new Map(attachments.map((j) => [j.child, j.parent]));
  for (let at = up.get(keep), steps = 0; at; at = up.get(at), steps++)
    if (at === keep || steps > attachments.length)
      return { refusal: `${left} = ${right} would put ${keep} under a Role that stands under it.` };
  return done();
}
