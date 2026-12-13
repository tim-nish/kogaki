// record-schema/document-plan — the function under each name of schema/document-plan.rules.json. Each reads a plan
// its schema has passed, and one a rule listed before it has passed, and answers one refusal or null. The rules over
// the connections read the plan's ReaderPath, handed in as `context.rp` (kogaki#2104).
import { nodeOf, ROLE_TREE, sharedNamed, treeAttachments, treeRoles } from "../document-plan/role-tree-file.mjs";

const SHARED_ROLES = "shared_roles";
const shared = (plan) => plan[SHARED_ROLES] || [];
const connection = (at, c) => `${at}: the connection ${c.satellite}:${c.relation}:${c.nucleus}`;
const sharedRole = (at, s) => `${at}: the shared Role ${s.name}`;
const tree = (at) => `${at}: \`${ROLE_TREE}\``;
const attachment = (at, j) => `${tree(at)}: the attachment ${j.child} under ${j.parent}`;

// THE GROUPS A CONNECTION STANDS IN (kogaki#2104): the top-level Stretches, then each Stretch, each with what it is
// called in a refusal and the ids of its members.
const TOP_LEVEL = "the top level";
export function groupsOf(rp) {
  const out = [{ name: TOP_LEVEL, members: rp.stretches.map((s) => s.id) }];
  const walk = (s) => {
    out.push({ name: `Stretch ${s.label} (${s.id})`, members: s.members.map((m) => m.id) });
    for (const m of s.members) if (m.kind === "stretch") walk(m);
  };
  rp.stretches.forEach(walk);
  return out;
}

// The group each member of the ReaderPath stands in, by its id.
const placesOf = (rp) => new Map(groupsOf(rp).flatMap((g) => g.members.map((id) => [id, g.name])));

// The members of a group that are the Satellite of no connection.
const topsIn = (group, connections) => {
  const satellites = new Set(connections.map((c) => c.satellite));
  return group.members.filter((id) => !satellites.has(id));
};

// THE NUCLEUS OF THE ARTICLE (kogaki#2104) and the Stretches holding it: the ids met from the top level down by taking,
// in each group on the way, the member that is the Satellite of no connection, the Nucleus's Leg last; empty where a
// group on the way has not exactly one such member.
export function nucleusPath(plan, rp) {
  const satellites = new Set(plan.connections.map((c) => c.satellite));
  const out = [];
  for (let members = rp.stretches; ;) {
    const free = members.filter((m) => !satellites.has(m.id));
    if (free.length !== 1) return [];
    out.push(free[0].id);
    if (free[0].kind === "leg") return out;
    members = free[0].members;
  }
}

// The id of the Nucleus's Leg, or null.
export const nucleusOf = (plan, rp) => nucleusPath(plan, rp).at(-1) ?? null;

// The first refusal a function gives over a list, or null.
const first = (list, refusalOf) => {
  for (const entry of list) {
    const refusal = refusalOf(entry);
    if (refusal) return refusal;
  }
  return null;
};

// A walk from each key of `upOf` to what it stands under that returns to its start, as the names walked, or null.
function returning(upOf) {
  for (const start of upOf.keys()) {
    const seen = [start];
    for (let n = upOf.get(start); n !== undefined; n = upOf.get(n)) {
      if (n === start) return seen.concat(start);
      if (seen.includes(n)) break;
      seen.push(n);
    }
  }
  return null;
}

export const RULES = Object.freeze({
  "a-connection-joins-two-rss": (plan, at) =>
    first(plan.connections, (c) =>
      c.satellite === c.nucleus ? `${connection(at, c)}: its Satellite is its own Nucleus` : null,
    ),

  "a-connection-joins-two-members-of-one-stretch": (plan, at, { rp }) => {
    const places = placesOf(rp);
    return first(plan.connections, (c) => {
      const unknown = [c.satellite, c.nucleus].find((id) => !places.has(id));
      if (unknown !== undefined) return `${connection(at, c)}: ${unknown} is no Leg and no Stretch of the ReaderPath`;
      const [s, n] = [places.get(c.satellite), places.get(c.nucleus)];
      return s === n
        ? null
        : `${connection(at, c)}: ${c.satellite} stands in ${s} and ${c.nucleus} in ${n}; both ends stand in one`;
    });
  },

  "a-member-is-the-satellite-of-one-connection": (plan, at) => {
    const seen = new Set();
    return first(plan.connections, (c) => {
      if (seen.has(c.satellite)) return `${at}: ${c.satellite} is the Satellite of two connections`;
      seen.add(c.satellite);
      return null;
    });
  },

  "the-connections-return-to-no-member": (plan, at) => {
    const walked = returning(new Map(plan.connections.map((c) => [c.satellite, c.nucleus])));
    return walked ? `${at}: the connections ${walked.join(" -> ")} return to ${walked[0]}` : null;
  },

  "one-member-of-a-group-is-the-satellite-of-none": (plan, at, { rp }) =>
    first(
      groupsOf(rp).filter((g) => g.members.length > 1),
      (g) => {
        const tops = topsIn(g, plan.connections);
        if (tops.length === 1) return null;
        return tops.length
          ? `${at}: in ${g.name} the members ${tops.join(", ")} are each the Satellite of no connection; one is`
          : `${at}: in ${g.name} every member is the Satellite of a connection; one is not`;
      },
    ),

  "a-shared-role-stands-once": (plan, at) => {
    const names = new Set();
    return first(shared(plan), (s) => {
      if (names.has(s.name)) return `${sharedRole(at, s)} is repeated`;
      names.add(s.name);
      return null;
    });
  },

  "a-member-names-an-rs-of-the-order": (plan, at) =>
    first(shared(plan), (s) =>
      first(s.members, (m) =>
        plan.order.includes(m.rs)
          ? null
          : `${sharedRole(at, s)}: the member ${m.rs}:${m.role} names the RS ${m.rs}, which is not in the order`,
      ),
    ),

  "a-shared-role-holds-one-role-of-an-rs": (plan, at) =>
    first(shared(plan), (s) => {
      const seen = new Set();
      return first(s.members, (m) => {
        if (seen.has(m.rs)) return `${sharedRole(at, s)}: two members are Roles of the RS ${m.rs}`;
        seen.add(m.rs);
        return null;
      });
    }),

  "a-role-is-a-member-of-one-shared-role": (plan, at) => {
    const held = new Map();
    return first(shared(plan), (s) =>
      first(s.members, (m) => {
        const member = `${m.rs}:${m.role}`;
        if (held.has(member))
          return `${sharedRole(at, s)}: the member ${member} is a member of ${held.get(member)} too`;
        held.set(member, s.name);
        return null;
      }),
    );
  },

  "a-tree-role-stands-once": (plan, at) => {
    const names = new Set();
    return first(treeRoles(plan), (r) => {
      if (names.has(r.name)) return `${tree(at)}: the Role ${r.name} is repeated`;
      names.add(r.name);
      return null;
    });
  },

  "a-shared-role-under-roles-carries-a-mention": (plan, at) =>
    first(treeRoles(plan), (r) =>
      sharedNamed(plan, r.name) && !r.mentions.length
        ? `${tree(at)}: the Role ${r.name} is a shared Role and carries no mention`
        : null,
    ),

  "a-mention-names-an-rs-of-the-order": (plan, at) =>
    first(treeRoles(plan), (r) =>
      first(r.mentions, (m) =>
        plan.order.includes(m.rs)
          ? null
          : `${tree(at)}: the Role ${r.name}: a mention names the RS ${m.rs}, which is not in the order`,
      ),
    ),

  "a-mention-names-an-rs-holding-no-member": (plan, at) =>
    first(treeRoles(plan), (r) =>
      first(r.mentions, (m) => {
        const held = sharedNamed(plan, r.name)?.members.find((x) => x.rs === m.rs);
        return held
          ? `${tree(at)}: the Role ${r.name}: a mention names the RS ${m.rs}, which holds the shared Role as ${held.rs}:${held.role}`
          : null;
      }),
    ),

  "an-attachment-joins-two-roles": (plan, at) =>
    first(treeAttachments(plan), (j) =>
      j.child === j.parent ? `${attachment(at, j)} puts a Role under itself` : null,
    ),

  "an-attachment-names-roles-of-the-plan": (plan, at) =>
    first(treeAttachments(plan), (j) =>
      first([j.child, j.parent], (name) => {
        const node = nodeOf(plan, name);
        return node.error ? `${attachment(at, j)}: ${node.error}` : null;
      }),
    ),

  "a-role-stands-under-one-role": (plan, at) => {
    const parentOf = new Map();
    return first(treeAttachments(plan), (j) => {
      if (parentOf.has(j.child))
        return `${attachment(at, j)}: ${j.child} stands under ${parentOf.get(j.child)} already`;
      parentOf.set(j.child, j.parent);
      return null;
    });
  },

  "the-attachments-return-to-no-role": (plan, at) => {
    const walked = returning(new Map(treeAttachments(plan).map((j) => [j.child, j.parent])));
    return walked ? `${tree(at)}: the attachments ${walked.join(" -> ")} return to ${walked[0]}` : null;
  },
});
