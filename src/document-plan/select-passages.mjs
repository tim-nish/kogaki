// document-plan/select-passages — the step that selects a plan's Passages (kogaki#2140): one call of the selector with
// every Passage of the plan's MoveSource in its Prompt, the reply checked, each `passage:` set in `document-plan.yaml`
// and the selection recorded beside it in `passage-selection.yaml`. The maintainer may set one Leg's Passage by name,
// and the step keeps it. `selectionFaults` and `usesFaults` are what `check` names and `write` acts on.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderPromptFile } from "../prompt-file.mjs";
import { callModel, modelBinary } from "../reader-path/call.mjs";
import { indexPath, indexRows, passagePath, passageText, rootOf } from "../reader-path/file.mjs";
import { NO_MOVE_SOURCE, NO_STATEMENT } from "../reader-path/writings.mjs";
import { parseYaml, stringifyYaml } from "../yaml.mjs";
import { withPassages } from "./passage-lines.mjs";
import { DOCUMENT_PLAN_FILE } from "./place.mjs";

const SETTINGS = JSON.parse(readFileSync(new URL("../reader-path-workflow.json", import.meta.url), "utf8")).selector;
const SELECTOR_PROMPT = "document-plan/select-passages";
export const SELECTION_FILE = "passage-selection.yaml";
const SELECTOR = "selector";
const MAINTAINER = "maintainer";

const refused = (line) => ({ status: 1, lines: [`refused: ${line}`] });
const sha = (text) => createHash("sha256").update(text).digest("hex");
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nameOf = (leg) => `Leg ${leg.number} ${leg.id}`;
// The Legs that take a Passage: every one that is not fixed.
const takersOf = (rp) => rp.legs.filter((l) => !l.fixed);

// The recorded selection, its `legs` empty where no file stands; or `{ error }`.
function readSelection(folder) {
  const path = join(folder, SELECTION_FILE);
  if (!existsSync(path)) return { absent: true, legs: [] };
  try {
    const doc = parseYaml(readFileSync(path, "utf8"), SELECTION_FILE);
    if (isMap(doc) && Array.isArray(doc.legs) && doc.legs.every(isMap)) return doc;
  } catch (e) {
    return { error: e.message };
  }
  return { error: `${SELECTION_FILE} holds no list \`legs\`` };
}

// WHERE THE PLAN'S PASSAGES ARE NOT THE RECORDED SELECTION, one line for each Leg, or one where nothing is recorded.
export function selectionFaults(rp, folder) {
  const legs = takersOf(rp);
  if (!legs.length) return [];
  const was = readSelection(folder);
  if (was.error) return [was.error];
  if (was.absent)
    return [`no selection of Passages is recorded: ${SELECTION_FILE} does not stand in the plan's folder`];
  return legs.flatMap((l) => {
    const row = was.legs.find((r) => r.id === l.id);
    if (!row) return [`${nameOf(l)}: ${SELECTION_FILE} does not hold it`];
    const changed = [
      ...(row.passage === l.passage ? [] : ["Passage"]),
      ...(row.statement === sha(l.statement) ? [] : ["Statement"]),
    ];
    return changed.length ? [`${nameOf(l)}: its ${changed.join(" and its ")} is not the one in ${SELECTION_FILE}`] : [];
  });
}

// Each Passage `slugs` names more often than `uses` allows, as `[slug, times]`.
function beyondUses(slugs, uses) {
  const times = new Map();
  for (const s of slugs) times.set(s, (times.get(s) ?? 0) + 1);
  return [...times].filter(([, n]) => n > uses);
}

// EACH PASSAGE MORE LEGS USE THAN THE PLAN ALLOWS, one line each.
export const usesFaults = (rp) =>
  beyondUses(
    takersOf(rp).flatMap((l) => (l.passage ? [l.passage] : [])),
    rp.passage_uses,
  ).map(([slug, n]) => beyondLine(slug, n, rp));
const beyondLine = (slug, n, rp) =>
  `the Passage ${slug} is used by ${n} Legs, and \`passage_uses\` is ${rp.passage_uses}`;

// The slugs the MoveSource's INDEX.md lists, `{ slugs }`, or `{ error }`.
function listedSlugs(folder, rp) {
  const path = indexPath(rootOf(folder), rp.move_source);
  if (!existsSync(path)) return { error: `${path} does not exist` };
  const slugs = indexRows(readFileSync(path, "utf8")).map((r) => r.slug);
  if (!slugs.length) return { error: `${path} lists no Passage` };
  const lost = slugs.find((s) => !existsSync(passagePath(rootOf(folder), rp.move_source, s)));
  return lost ? { error: `${path} lists the Passage ${lost}, which has no file` } : { slugs };
}

// The reply read against what was asked: a map of Leg ids to their rows, `{ rows }`, or `{ error }`.
function readReply(text, asked, slugs) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    return { error: "the reply is not one JSON object" };
  }
  if (!isMap(doc) || !Array.isArray(doc.passages)) return { error: "the reply holds no list `passages`" };
  const rows = new Map();
  for (const [i, p] of doc.passages.entries()) {
    const lacks = ["leg", "passage", "does", "why"].find((k) => !isText(p?.[k]));
    if (lacks) return { error: `row ${i + 1} of the reply has no text under \`${lacks}\`` };
    if (!asked.some((l) => l.id === p.leg))
      return { error: `the reply names the Leg ${p.leg}, which was not asked for` };
    if (rows.has(p.leg)) return { error: `the reply names the Leg ${p.leg} twice` };
    if (!slugs.includes(p.passage))
      return { error: `the reply gives the Leg ${p.leg} the Passage ${p.passage}, which INDEX.md does not list` };
    rows.set(p.leg, p);
  }
  const left = asked.find((l) => !rows.has(l.id));
  return left ? { error: `the reply leaves out the Leg ${left.id}` } : { rows };
}

// Both files written: the `passage:` of each Leg of `slugs`, `[id, slug]` each, and the record holding `rows`.
function save(folder, slugs, rows, { model, prompt }) {
  const path = join(folder, DOCUMENT_PLAN_FILE);
  writeFileSync(path, withPassages(readFileSync(path, "utf8"), slugs));
  const record = { ...(model ? { model } : {}), ...(prompt ? { prompt } : {}), legs: rows };
  writeFileSync(join(folder, SELECTION_FILE), stringifyYaml(record));
}

// SELECT THE PASSAGES of the plan `rp` in `folder`: `{ status, lines }`, one line for each Leg that takes a Passage, or
// one `refused:` line with both files as they were. Where the maintainer set every Leg's Passage no call is made.
export async function selectPassages(folder, rp) {
  const legs = takersOf(rp);
  if (!rp.move_source) return refused(NO_MOVE_SOURCE);
  if (!legs.length) return refused("no Leg of the plan takes a Passage");
  const bare = legs.find((l) => !l.statement);
  if (bare) return refused(`${nameOf(bare)}: ${NO_STATEMENT}`);
  const listed = listedSlugs(folder, rp);
  if (listed.error) return refused(listed.error);
  const was = readSelection(folder);
  if (was.error) return refused(was.error);
  const keptOf = (l) => was.legs.find((r) => r.id === l.id && r.chosen_by === MAINTAINER);
  const taken = legs.flatMap((l) => keptOf(l)?.passage ?? []);
  const gone = taken.find((s) => !listed.slugs.includes(s));
  if (gone) return refused(`the maintainer set the Passage ${gone}, which INDEX.md does not list`);
  const asked = legs.filter((l) => !keptOf(l));
  const over = (slugs) => beyondUses(slugs, rp.passage_uses).map(([s, n]) => beyondLine(s, n, rp))[0];
  if (over(taken)) return refused(over(taken));

  let call = was;
  let rows = new Map();
  if (asked.length) {
    const textOf = (slug) => passageText(passagePath(rootOf(folder), rp.move_source, slug));
    const prompt = renderPromptFile(SELECTOR_PROMPT, {
      legs: asked.map((l) => `- ${l.id}: ${l.statement}`).join("\n"),
      passage_uses: rp.passage_uses,
      taken: taken.join(", "),
      passages: listed.slugs.map((s) => `## ${s}\n\n${textOf(s)}`).join("\n\n"),
    });
    const got = await callModel(modelBinary(), SETTINGS, prompt);
    if (got.died) return refused(`the Passages were not selected: ${got.died}`);
    const reply = readReply(got.text, asked, listed.slugs);
    if (reply.error) return refused(reply.error);
    rows = reply.rows;
    const beyond = over([...taken, ...[...rows.values()].map((r) => r.passage)]);
    if (beyond) return refused(beyond);
    call = { model: SETTINGS.model, prompt: sha(prompt) };
  }
  const recorded = legs.map((l) => {
    const at = { id: l.id, statement: sha(l.statement) };
    const r = rows.get(l.id);
    return r
      ? { ...at, passage: r.passage, chosen_by: SELECTOR, does: r.does, why: r.why }
      : { ...at, passage: keptOf(l).passage, chosen_by: MAINTAINER };
  });
  save(
    folder,
    recorded.map((r) => [r.id, r.passage]),
    recorded,
    call,
  );
  return { status: 0, lines: recorded.map((r) => `${r.id}: ${r.passage}`) };
}

// SET ONE LEG'S PASSAGE by the maintainer's word: `{ status, lines }`, with no call, every other Leg's record kept.
export function setPassage(folder, rp, id, slug) {
  const leg = rp.legs.find((l) => l.id === id);
  if (!leg) return refused(`the plan holds no Leg ${id}`);
  if (leg.fixed) return refused(`${nameOf(leg)} is fixed and takes no Passage`);
  if (!rp.move_source) return refused(NO_MOVE_SOURCE);
  const listed = listedSlugs(folder, rp);
  if (listed.error) return refused(listed.error);
  if (!listed.slugs.includes(slug)) return refused(`INDEX.md lists no Passage ${slug}`);
  const users = takersOf(rp).filter((l) => l.id === id || l.passage === slug).length;
  if (users > rp.passage_uses) return refused(beyondLine(slug, users, rp));
  const was = readSelection(folder);
  if (was.error) return refused(was.error);
  const row = { id, statement: sha(leg.statement), passage: slug, chosen_by: MAINTAINER };
  const rows = takersOf(rp).flatMap((l) => (l.id === id ? [row] : was.legs.filter((r) => r.id === l.id)));
  save(folder, [[id, slug]], rows, was);
  return { status: 0, lines: [`${id}: ${slug}`] };
}
