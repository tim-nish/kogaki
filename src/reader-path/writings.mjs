// reader-path/writings — the writings of a ReaderPath's Legs under `draft/` in the plan's folder (kogaki#2064): the
// Packet each writing was built from, the prose it got back, the hashes of its inputs, which writing of each Leg is
// chosen, and whether a Leg is to be written. Everything here is read from the files each time; no model call is made.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promptFileSource, renderPromptFile } from "../prompt-file.mjs";
import { parseYaml, stringifyYaml } from "../yaml.mjs";
import { passagePath, passageText, rootOf } from "./file.mjs";

export const WRITER_PROMPT = "reader-path/write-leg";
export const DRAFT_DIR = "draft";
export const NO_PROSE = "None.";
export const WRITTEN = "written";
export const TO_BE_WRITTEN = "to be written";
export const EARLIER = "written under an earlier ReaderPath";
// A fixed Leg's state (kogaki#2128): its Statement is its prose, and no writing of it is made or read.
export const FIXED = "fixed";
// THE INPUTS A WRITING IS BUILT FROM, by the key `call.yaml` holds each hash under, and the reason a change in it gives.
export const INPUTS = [
  ["statement", "its Statement changed"],
  ["passage", "its Passage's text changed"],
  ["prompt", "the prompt file changed"],
  ["section_prose", "the prose before it in its Stretch changed"],
  ["character_share", "its share of the character limit changed"],
];
export const NOT_CHOSEN = "no writing is chosen";
export const BEFORE_IT = "a Leg before it in its Stretch is to be written";
// A Leg whose Passage is not chosen yet (kogaki#2103): it is to be written, and no writing of it can be made.
export const NO_PASSAGE = "no Passage is chosen";
// A plan whose MoveSource is not named yet (kogaki#2134): no Passage of it can be read.
export const NO_MOVE_SOURCE = "the plan names no MoveSource";
export const NO_STATEMENT = "no Statement is written";

// WHAT A WRITING OF `legs` LACKS (kogaki#2134), one line for each thing, none where the plan is finished for them;
// with `passages: false` a Leg with no Passage is left out, as `write` has one selected (kogaki#2140).
export function missingOf(rp, legs = rp.legs, { passages = true } = {}) {
  const out = rp.move_source ? [] : [`${NO_MOVE_SOURCE}; name one under \`move_source\``];
  for (const l of legs) {
    const at = `Leg ${l.number} ${l.id}`;
    if (!l.statement) out.push(`${at}: ${NO_STATEMENT}; write one under \`statement\``);
    if (passages && !l.fixed && !l.passage) out.push(`${at}: ${NO_PASSAGE}; \`write\` has one selected`);
  }
  return out;
}

const sha = (text) => createHash("sha256").update(text).digest("hex");
export const draftDir = (folder) => join(folder, DRAFT_DIR);
export const legDir = (folder, id) => join(draftDir(folder), "legs", id);
export const writingDir = (folder, id, k) => join(legDir(folder, id), String(k));

// The writing numbers a Leg has, lowest first.
export function writingsOf(folder, id) {
  const dir = legDir(folder, id);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /^[1-9]\d*$/.test(n) && existsSync(join(dir, n, "prose.md")))
    .map(Number)
    .sort((a, b) => a - b);
}

// Which writing of each Leg is chosen, read from `state.yaml`.
export function readChosen(folder) {
  const path = join(draftDir(folder), "state.yaml");
  if (!existsSync(path)) return {};
  const doc = parseYaml(readFileSync(path, "utf8"), "state.yaml");
  return Object.fromEntries(Object.entries(doc?.chosen ?? {}).map(([id, k]) => [id, Number(k)]));
}

export const stateText = (chosen) => stringifyYaml({ chosen });

// A writing's prose, whole as the Writer gave it.
export const proseOf = (folder, id, k) => readFileSync(join(writingDir(folder, id, k), "prose.md"), "utf8");

// The heading line of a top-level Stretch, none where it has no title (kogaki#2130).
const headingOf = (s) => (s.title === null ? [] : [`## ${s.title}`]);

// THE STATEMENTS PART OF EVERY PACKET: each top-level Stretch's heading, then the Statements of its Legs at any depth,
// numbered through the whole file (kogaki#2104).
export function statementsText(rp) {
  return rp.tops
    .map((s) => [...headingOf(s), ...s.legs.map((l) => `${l.number}. ${l.statement}`)].join("\n"))
    .join("\n\n");
}

// A text's length in characters, a character outside the basic plane counted once.
export const lengthOf = (text) => [...text].length;

// The Draft's text with no blank line at its end: each top-level Stretch's heading, then the texts `textsOf` gives for
// its Legs in order, then the closing note between asterisks where the ReaderPath holds one (kogaki#2119).
const assembled = (rp, textsOf) =>
  rp.tops
    .flatMap((s) => [...headingOf(s), ...textsOf(s.legs)])
    .concat(rp.closing_note ? [`*${rp.closing_note}*`] : [])
    .join("\n\n");

// The length the Draft has with every written Leg left out: the fixed Legs, the headings and the closing note.
export const unwrittenLength = (rp) =>
  lengthOf(assembled(rp, (legs) => legs.filter((l) => l.fixed && l.statement).map((l) => l.statement)));

// THE SHARE OF THE CHARACTER LIMIT each Leg the Writer writes is given (kogaki#2135), from the plan's file alone: below 1
// where the limit leaves no room, null where the plan names no limit or the Writer writes none of its Legs.
export function characterShare(rp) {
  const written = rp.legs.filter((l) => !l.fixed).length;
  if (rp.character_limit === null || !written) return null;
  return Math.floor((rp.character_limit - unwrittenLength(rp)) / written) - "\n\n".length;
}

// The prose of each of `legs` that has one, in order: a fixed Leg's Statement, or the chosen writing's prose.
const prosesOf = (folder, chosen, legs) =>
  legs
    .filter((l) => (l.fixed && l.statement) || writingsOf(folder, l.id).includes(chosen[l.id]))
    .map((l) => (l.fixed ? l.statement : proseOf(folder, l.id, chosen[l.id]).trim()));

// The prose of the Legs before `leg` in its top-level Stretch, in order, or NO_PROSE.
export function sectionProse(rp, folder, chosen, leg) {
  const before = rp.tops[leg.top].legs.filter((l) => l.number < leg.number);
  const texts = prosesOf(folder, chosen, before);
  return texts.length ? texts.join("\n\n") : NO_PROSE;
}

// THE PACKET OF ONE WRITING OF `leg` and the hashes of what it was built from.
export function packetOf(rp, folder, chosen, leg) {
  const passage = passageText(passagePath(rootOf(folder), rp.move_source, leg.passage));
  const statements = statementsText(rp);
  const prose = sectionProse(rp, folder, chosen, leg);
  const share = characterShare(rp);
  const packet = renderPromptFile(WRITER_PROMPT, {
    number: leg.number,
    passage,
    statements,
    section_prose: prose,
    character_share: share,
  });
  const hashes = {
    statement: sha(leg.statement),
    passage: sha(passage),
    prompt: sha(promptFileSource(WRITER_PROMPT)),
    section_prose: sha(prose),
    reader_path: sha(statements),
    ...(share === null ? {} : { character_share: sha(String(share)) }),
  };
  return { packet, hashes };
}

// The hashes a writing was built from, as its `call.yaml` holds them.
export function callOf(folder, id, k) {
  const path = join(writingDir(folder, id, k), "call.yaml");
  return parseYaml(readFileSync(path, "utf8"), "call.yaml");
}

// THE STATE OF EVERY LEG, in the ReaderPath's order: `{ leg, state, reason, chosen, writings }`. A Leg is to be
// written where it has no Passage, its plan no MoveSource, no chosen writing, or a writing built from other inputs; every Leg after it in its
// top-level Stretch is to be written with it. A fixed Leg is never to be written. A Leg whose own
// inputs stand while the Statements part changed is written under an earlier ReaderPath.
export function legStates(rp, folder) {
  const chosen = readChosen(folder);
  const statements = sha(statementsText(rp));
  const out = [];
  for (const s of rp.tops) {
    let cascade = false;
    for (const leg of s.legs) {
      const writings = writingsOf(folder, leg.id);
      if (leg.fixed) {
        out.push({ leg, chosen: null, writings, state: FIXED, reason: null });
        continue;
      }
      const k = writings.includes(chosen[leg.id]) ? chosen[leg.id] : null;
      const at = { leg, chosen: k, writings };
      if (!leg.passage || !rp.move_source) {
        out.push({ ...at, state: TO_BE_WRITTEN, reason: leg.passage ? NO_MOVE_SOURCE : NO_PASSAGE });
        cascade = true;
        continue;
      }
      if (cascade) {
        out.push({ ...at, state: TO_BE_WRITTEN, reason: BEFORE_IT });
        continue;
      }
      if (k === null) {
        out.push({ ...at, state: TO_BE_WRITTEN, reason: NOT_CHOSEN });
        cascade = true;
        continue;
      }
      const was = callOf(folder, leg.id, k).hashes || {};
      const now = packetOf(rp, folder, chosen, leg).hashes;
      const changed = INPUTS.find(([key]) => was[key] !== now[key]);
      if (changed) {
        out.push({ ...at, state: TO_BE_WRITTEN, reason: changed[1] });
        cascade = true;
      } else out.push({ ...at, state: was.reader_path === statements ? WRITTEN : EARLIER, reason: null });
    }
  }
  return out;
}

// THE DRAFT, as `assembled` puts it together from the prose each Leg has.
export function draftText(rp, folder) {
  const chosen = readChosen(folder);
  return `${assembled(rp, (legs) => prosesOf(folder, chosen, legs))}\n`;
}
