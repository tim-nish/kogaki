// document-plan/role-tree — the verbs `tree add`, `tree remove`, `tree attach` and `tree detach` of src/document-plan.mjs
// and the tree's read of `check`: which Role of a DocumentPlan stands under which. No RS file is rewritten and no model
// is called; what is added and attached is passed by the Session.
import { documentPlanRefusal, readDocumentPlan, readerPathOf } from "./file.mjs";
import { ROLE_TREE, roleTreeHeldRefusal, sharedMentions, treeAttachments, treeRoles } from "./role-tree-file.mjs";
import { rsRecord, writePlan } from "./shared-roles.mjs";

const MENTION = /^([^:]+):(.+)$/;
const refused = (line) => ({ status: 1, lines: [`refused: ${line}`] });

// THE TREE'S READ OF `check` AND OF EACH VERB: the first thing the tree names that the RS files do not hold, or null.
export function treeHeldRefusal(plan, at, rsDir) {
  const records = new Map();
  const recordOf = (rs) => {
    if (!records.has(rs)) records.set(rs, rsRecord(rsDir, rs));
    return records.get(rs);
  };
  return roleTreeHeldRefusal(plan, at, recordOf);
}

// The plan with its tree's two lists replaced; an empty list leaves its key and an empty tree leaves `role_tree`.
function withTree(plan, roles, attachments) {
  const next = { ...plan };
  delete next[ROLE_TREE];
  const tree = { ...(roles.length ? { roles } : {}), ...(attachments.length ? { attachments } : {}) };
  if (Object.keys(tree).length) next[ROLE_TREE] = tree;
  return next;
}

// The plan is rewritten only where neither the plan's own refusal nor the RS files' meets the tree.
function written({ path, at, rsDir }, next, lines) {
  const refusal = documentPlanRefusal(next, at, readerPathOf(path, at).rp) ?? treeHeldRefusal(next, at, rsDir);
  if (refusal) return refused(refusal);
  writePlan(path, next);
  return { status: 0, lines };
}

// TREE ADD: a Role no RS file holds, with the places a statement mentions it; a second `add` of one name replaces its
// mentions. With no `--mention` the Role stands in no text. Under a shared Role's name it adds no Role: it records
// the places that mention the shared Role in RS files holding no member of it.
export function treeAdd({ path, at, name, mentions, rsDir }) {
  const read = readDocumentPlan(path, at);
  if (read.error) return refused(read.error);
  const { plan } = read;
  if (name === null) return refused("no --name is given");
  const given = [];
  for (const mention of mentions) {
    const m = MENTION.exec(mention);
    if (!m) return refused(`--mention ${JSON.stringify(mention)} is not <rs>:<words>`);
    given.push({ rs: m[1], words: m[2] });
  }
  const roles = treeRoles(plan).slice();
  const i = roles.findIndex((r) => r.name === name);
  if (i === -1) roles.push({ name, mentions: given });
  else roles[i] = { name, mentions: given };
  const lines = [`added: ${name}`, ...given.map((m) => `${m.rs}\t${m.words}`)];
  return written({ path, at, rsDir }, withTree(plan, roles, treeAttachments(plan)), lines);
}

// TREE REMOVE: refused while an attachment names the Role. Under a shared Role's name it removes that Role's mentions alone,
// whatever attachments name the shared Role.
export function treeRemove({ path, at, name, rsDir }) {
  const read = readDocumentPlan(path, at);
  if (read.error) return refused(read.error);
  const { plan } = read;
  if (name === null) return refused("no --name is given");
  if (!treeRoles(plan).some((r) => r.name === name))
    return refused(`${at} holds no Role ${name} under \`${ROLE_TREE}\``);
  const ofShared = sharedMentions(plan, name).length > 0;
  const named = ofShared ? null : treeAttachments(plan).find((j) => j.child === name || j.parent === name);
  if (named) return refused(`the Role ${name} is named by the attachment ${named.child} under ${named.parent}`);
  const roles = treeRoles(plan).filter((r) => r.name !== name);
  const said = ofShared ? `removed: the mentions of the shared Role ${name}` : `removed: ${name}`;
  return written({ path, at, rsDir }, withTree(plan, roles, treeAttachments(plan)), [said]);
}

// TREE ATTACH: one Role put under another with one line of prose; refused where the child stands under a Role already.
export function treeAttach({ path, at, child, parent, holds, rsDir }) {
  const read = readDocumentPlan(path, at);
  if (read.error) return refused(read.error);
  const { plan } = read;
  const missing = [
    ["--child", child],
    ["--parent", parent],
    ["--holds", holds],
  ].find(([, v]) => v === null || v === "");
  if (missing) return refused(`no ${missing[0]} is given`);
  const attachments = treeAttachments(plan).concat([{ child, parent, holds }]);
  return written({ path, at, rsDir }, withTree(plan, treeRoles(plan), attachments), [
    `attached: ${child} under ${parent}`,
  ]);
}

// TREE DETACH: the attachment that puts the child under its parent is removed.
export function treeDetach({ path, at, child, rsDir }) {
  const read = readDocumentPlan(path, at);
  if (read.error) return refused(read.error);
  const { plan } = read;
  if (child === null) return refused("no --child is given");
  const attachment = treeAttachments(plan).find((j) => j.child === child);
  if (!attachment) return refused(`${at} holds no attachment putting ${child} under a Role`);
  const attachments = treeAttachments(plan).filter((j) => j !== attachment);
  return written({ path, at, rsDir }, withTree(plan, treeRoles(plan), attachments), [
    `detach: ${child} from ${attachment.parent}`,
  ]);
}
