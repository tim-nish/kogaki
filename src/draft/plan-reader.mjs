// draft/plan-reader — a DocumentPlan and the ParagraphPlan made from it, read as the record /draft reads a Brief as:
// one Leg for each RS in the plan's order, the article's title what the top Nucleus was read from. No Base is read.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  planSlug,
  readMovesOfPlan,
  readParagraphPlanOfPlan,
  readPlanLegs,
  structureOfRs,
} from "../document-plan/legs.mjs";
import { draftFile } from "../document-plan/place.mjs";
import { nameOf } from "../rs/file.mjs";
import { NO_SURVEY_PIN, sha256 } from "./brief-reader.mjs";

const oneLine = (s) => String(s).replace(/\s+/g, " ").trim();
const wordsOf = (role) => role.target.flatMap((e) => e.words).join(", ");

// THE STRUCTURE A LEG'S PACKET IS RENDERED FROM: the RS file's, as /paragraph-plan read it, each Role's sentence opening
// with the words its sources have for the Role, and each Relation under its name.
export function draftStructureOfRs(record) {
  const structure = structureOfRs(record);
  return {
    ...structure,
    roles: structure.roles.map((r, i) => ({ ...r, context: `${wordsOf(record.roles[i])}: ${r.context}` })),
    relations: structure.relations.map((c, i) => ({ ...c, name: nameOf(record.relations[i]) })),
  };
}

// `{ error }` naming what cannot be read, or, with `error` null, the record: a Leg carries the text of each source of its RS as a claim, the structure its Packet is
// rendered from, and the Segments the ParagraphPlan file gives it. The ParagraphPlan is the one numbered
// `paragraphPlan` or, with no number, the highest in the plan's folder; `draftPath(lang)` is `draft-<n>.md` in that
// folder, `n` the ParagraphPlan's number, and the run's workspace is `draft-<n>/` in the plan's folder under `runs/`
// (src/document-plan/runs.mjs); `slug` names it under a `--workspace` a caller hands in.
// `moveOf(legId)` reads the Move file beside the ParagraphPlan when it is called, for the debugging file of a Leg's
// Packet alone (src/draft/packet-debug.mjs): `{ move }`, the Move's id, or `{ move: null, why }`. No Packet is
// rendered from it, and a Move file that is absent or cannot be read stops nothing.
export function readPlanAsBrief(planPath, paragraphPlan = null) {
  const read = readPlanLegs(planPath);
  if (read.error) return { error: read.error };
  const made = readParagraphPlanOfPlan(read, paragraphPlan);
  if (made.absent)
    return {
      error: `${read.at} has no ParagraphPlan file ${made.absent} — run /paragraph-plan on this DocumentPlan first`,
    };
  if (made.error) return { error: made.error };
  const texts = (i) => read.records[i].sources.map((x) => oneLine(x.text));
  const legs = read.legs.map((leg, i) => {
    const segments = made.segments.get(leg.leg_id);
    return {
      ...leg,
      claims: texts(i).map((proposition) => ({ proposition })),
      structure: draftStructureOfRs(read.records[i]),
      ...(segments ? { segments } : {}),
    };
  });
  return {
    error: null,
    slug: `${planSlug(read)}-${made.number}`,
    documentPlan: { name: read.name, at: read.at, paragraphPlan: made.number },
    path: read.path,
    text: read.text,
    thesis: texts(read.plan.order.indexOf(read.top)).join(" "),
    surveyPin: NO_SURVEY_PIN,
    strands: [],
    legs,
    refusals: [],
    record: {},
    paragraphPlan: { path: made.path, sha256: sha256(readFileSync(made.path, "utf8")) },
    draftPath: (lang) => join(read.folder, draftFile(made.number, lang)),
    moveOf: (legId) => {
      let fitted;
      try {
        fitted = readMovesOfPlan(read, made.number);
      } catch (e) {
        return { move: null, why: `the Move file cannot be read (${e.message})` };
      }
      if (fitted.absent) return { move: null, why: `${fitted.absent} does not exist` };
      if (fitted.error) return { move: null, why: fitted.error };
      const m = fitted.moves.get(legId);
      return m ? { move: m.move } : { move: null, why: "the Move file names no Move for this Leg" };
    },
  };
}
