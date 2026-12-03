// record-schema/document-plan — the function under each name of schema/document-plan.rules.json. Each reads a plan
// its schema has passed, and one a rule listed before it has passed, and answers one refusal or null.
import { nodeOf, ROLE_TREE, sharedNamed, treeAttachments, treeRoles } from "../document-plan/role-tree-file.mjs";

const SHARED_ROLES = "shared_roles";
const shared = (plan) => plan[SHARED_ROLES] || [];
const connection = (at, c) => `${at}: the connection ${c.satellite}:${c.relation}:${c.nucleus}`;
const sharedRole = (at, s) => `${at}: the shared Role ${s.name}`;
const tree = (at) => `${at}: \`${ROLE_TREE}\``;
const attachment = (at, j) => `${tree(at)}: the attachment ${j.child} under ${j.parent}`;

// The RSs that are the Satellite of no connection.
export const topsOf = (plan) => {
  const satellites = new Set(plan.connections.map((c) => c.satellite));
  return plan.order.filter((rs) => !satellites.has(rs));
};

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

  "a-connection-names-rss-of-the-order": (plan, at) =>
    first(plan.connections, (c) => {
      const outside = [c.satellite, c.nucleus].find((rs) => !plan.order.includes(rs));
      return outside === undefined ? null : `${connection(at, c)}: the RS ${outside} is not in the order`;
    }),

  "an-rs-is-the-satellite-of-one-connection": (plan, at) => {
    const seen = new Set();
    return first(plan.connections, (c) => {
      if (seen.has(c.satellite)) return `${at}: the RS ${c.satellite} is the Satellite of two connections`;
      seen.add(c.satellite);
      return null;
    });
  },

  "the-connections-return-to-no-rs": (plan, at) => {
    const walked = returning(new Map(plan.connections.map((c) => [c.satellite, c.nucleus])));
    return walked ? `${at}: the connections ${walked.join(" -> ")} return to ${walked[0]}` : null;
  },

  "one-rs-is-the-satellite-of-none": (plan, at) => {
    const tops = topsOf(plan);
    if (tops.length === 1) return null;
    return tops.length
      ? `${at}: the RSs ${tops.join(", ")} are each the Satellite of no connection; one is`
      : `${at}: every RS is the Satellite of a connection; one is not`;
  },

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
