// The workflow engine — the Brief's Strand set.
// Shared by every command that runs a workflow table, so it lives outside every command
// directory (kogaki#1259, kogaki#1302).
// SPEC REFERENCES IN THIS FILE (kogaki#902; one carrier, kogaki#982): see `src/SPEC-REFERENCES.md`.
import { journeyOf, readUnits } from "../unit-address.mjs";

// ---- THE BRIEF'S STRAND SET (kogaki#1116) ---------------------------------
// Resolves the Strand set Brief is started with by reading each address (kogaki#2013).
// Brief takes its set on its own command line and never reads a Terrain run.
// Records: kogaki#1108, kogaki#1090; product-lab#263 R1.

// The served address at its content hash — the cite every Brief output carries
// (kogaki#1116, acceptance item 6). THE COMMIT PIN IS DEPRECATED (hub decision
// staged 2026-09-14): the substrate pin dated a whole response, so two Strands
// cited at one pin were indistinguishable from two Strands that had both moved,
// and a reader holding the cite could not tell whether the material under it had
// changed. A content hash answers exactly that, per line, and the gateway
// already returns one — so the cite is the address the Package serves joined to
// the hash it serves beside it, and no kogaki artifact carries `@<commit>`.
function composeAddressCite(unitId, contentHash) {
  if (typeof unitId !== "string" || unitId === "") return null;
  if (typeof contentHash !== "string" || contentHash === "") return null;
  return `${unitId}@${contentHash}`;
}

// A Strand address: `<package>::<kind>/<local-name>`, a bare local name read as a Lesson's.
const STRAND_ADDRESS = /^[^\s:/@]+::([^\s:/@]+)\/([^\s/@]+)$/;
const addressOf = (entry) => (entry.includes("::") ? entry : `coding::lesson/${entry}`);

// Resolve a Brief run's addresses by reading them; returns `{ strands }` or `{ error }`, refusing BY NAME.
// The display id `L<n>` is minted by argument order; the identity in every cite stays the served address.
export function resolveStrandAddresses(entered) {
  const list = (Array.isArray(entered) ? entered : []).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length) {
    return {
      error:
        "no Strand address was given. A Brief is started with the served " +
        "Lesson addresses it composes from: `coding::lesson/<local-name>`, space-separated " +
        "(a bare local name resolves against the Lesson kind). Nothing was written.",
    };
  }
  const addresses = list.map(addressOf);
  // An address of another Kind is refused before any read.
  const otherKind = addresses.some((a) => {
    const m = STRAND_ADDRESS.exec(a);
    return m !== null && m[1] !== "lesson";
  });
  if (otherKind) return strandsFromReads(list, new Map());
  const lessons = readUnits(addresses).units;
  const journeys = readUnits([...lessons.values()].map(journeyOf).filter(Boolean)).units;
  return strandsFromReads(list, new Map([...lessons, ...journeys]));
}

// The Strand set from the Units the reads answered, by address. Pure.
export function strandsFromReads(entered, units) {
  const strands = [];
  const seen = new Set();
  const missing = [];
  const wrongKind = [];
  for (const entry of entered) {
    const address = addressOf(entry);
    const m = STRAND_ADDRESS.exec(address);
    if (m && m[1] !== "lesson") {
      wrongKind.push(`${address} (kind ${m[1]})`);
      continue;
    }
    const unit = m ? units.get(address) : undefined;
    if (!unit) {
      missing.push(address);
      continue;
    }
    // A repeat is kept once, in the entered order.
    if (seen.has(address)) continue;
    seen.add(address);
    const journeyAddress = journeyOf(unit);
    const journeyUnit = journeyAddress ? units.get(journeyAddress) : undefined;
    strands.push({
      id: `lesson:${m[2]}`,
      display_id: `L${strands.length + 1}`,
      slug: m[2],
      family: "lesson",
      address,
      cite: unit.cite,
      journey: journeyAddress
        ? {
            slug: journeyAddress.slice(journeyAddress.indexOf("/") + 1),
            cite: journeyUnit ? composeAddressCite(journeyAddress, journeyUnit.hash) : null,
          }
        : null,
    });
  }
  if (wrongKind.length) {
    return {
      error:
        `${wrongKind.join(", ")}: not a Lesson address. A Brief composes from Lessons; ` +
        "a Journey is a Lesson's own material and rides its Strand, and a Decision is not article " +
        "material at all. Nothing was written.",
    };
  }
  if (missing.length) {
    return {
      error:
        `${missing.join(", ")}: the Package serves no such address; each was read by its address through ` +
        "the kit's consult-query, and the read answered no Unit. An address is " +
        "`<package>::<kind>/<local-name>` as the Package serves it, or a bare local name read as " +
        "`coding::lesson/<local-name>`. Nothing was dropped silently — every entered address is placed or " +
        "named. Nothing was written.",
    };
  }
  return { strands };
}
