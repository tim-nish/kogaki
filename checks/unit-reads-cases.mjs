// The cases of checks/check-unit-reads.sh (kogaki#2013), each stated in that member's `contract` in checks/registry.json:
// (a) a whole read printed by the kit's consult-query is one entry per address at its hash; (b) link lines, the journey
// line and the Batch block after a Unit's text are not text; (c) a Lesson's Journey is the address on its journey line;
// (d) the served line of a Lesson and of a Decision; (e) the Brief's Strand set from the reads; (f) the citation check
// over the reads; (g) a Journey's facts for the Packet; (h) the three programs read through the named command. Pure
// calls over recorded output in the form a whole read takes after gukan#809, with no gateway call.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL, fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const repo = resolve(".");
const fails = [];
// Each assertion is one case; the member compares the count with its `case_floor` (kogaki#661).
let cases = 0;
const ok = (cond, msg) => {
  cases++;
  if (!cond) fails.push(msg);
};
const imp = (p) => import(pathToFileURL(join(repo, p)).href);
const U = await imp("src/unit-address.mjs");
const { strandsFromReads } = await imp("src/workflow/strands.mjs");
const { citedAddress, judgeCites, servedByAddress } = await imp("src/cite-check.mjs");
const { journeyTextFromSurvey, journeysServed } = await imp("src/draft/journeys.mjs");

// What `consult-query --kind <kind> --full <address>... --include-superseded-and-retired` prints, one read per Kind.
const LESSONS = [
  "denominator: Package holds 3 lessons (3 standing, 0 not standing); query '' matched 3 hits; returning 2",
  "",
  "coding::lesson/a-check-result@aa11aa11",
  "",
  "# A check result",
  "",
  "A test result is a fact about the tree it ran in.",
  "",
  "in plain words: A test result tells you about the copy it ran in.",
  "",
  "rests-on  coding::lesson/no-journey  2026-09-01  testing",
  "",
  "journey coding::journey/2026-09-09-the-red-suite  2026-09-09  testing",
  "",
  "decided in the same Batch (mondo/2026-09-09-the-red-suite):",
  "  coding::decision/testing-2026-09-09-the-red-suite-d1  A RESULT IS A FACT ABOUT ITS TREE.",
  "",
  "coding::lesson/no-journey@bb22bb22",
  "",
  "# No journey",
  "",
  "in plain words: A Lesson that names no Journey.",
];
const JOURNEYS = [
  "denominator: Package holds 1 journeys (1 standing, 0 not standing); query '' matched 1 hits; returning 1",
  "",
  "coding::journey/2026-09-09-the-red-suite@cc33cc33",
  "",
  "On 9 September two reviews reported the runner failing.",
  "The runner passed three times outside review.",
  "",
  "annotates  coding::lesson/a-check-result  2026-09-04  testing",
  "",
  "decided in the same Batch (mondo/2026-09-09-the-red-suite):",
  "  coding::decision/testing-2026-09-09-the-red-suite-d1  A RESULT IS A FACT ABOUT ITS TREE.",
];
const DECISIONS = [
  "denominator: Record holds 2 decisions (2 standing, 0 exited); query '' matched 2 hits; returning 1",
  "",
  "coding::decision/articles-d1@dd44dd44",
  "**A MOVE IS A SCHEMA.** It is read as one relation.",
  "",
  "rests-on  coding::decision/articles-d0  2026-11-01  articles  AN EARLIER ONE",
  "defines  coding::term/move",
];
const units = U.wholeReads([...LESSONS, ...JOURNEYS, ...DECISIONS]);
const lesson = units.get("coding::lesson/a-check-result");
const decision = units.get("coding::decision/articles-d1");

// (a) one entry per address at its hash, and the denominator line in none.
ok(
  units.size === 4 && lesson.cite === "coding::lesson/a-check-result@aa11aa11" && lesson.hash === "aa11aa11",
  `(a) a whole read does not give one entry per address at its hash: ${[...units.keys()].join(" ")}`,
);
ok(
  [...units.values()].every((u) => !u.text.some((t) => t.startsWith("denominator:"))),
  "(a) the denominator line was read as a Unit's text",
);

// (b) the lines after a Unit's text.
ok(
  isDeepStrictEqual(decision.links, [
    { type: "rests-on", address: "coding::decision/articles-d0" },
    { type: "defines", address: "coding::term/move" },
  ]) && isDeepStrictEqual(decision.text, ["**A MOVE IS A SCHEMA.** It is read as one relation."]),
  `(b) a link line after a Unit's text is not read as a link kept out of the text: ${JSON.stringify(decision)}`,
);
ok(
  isDeepStrictEqual(lesson.links, [{ type: "rests-on", address: "coding::lesson/no-journey" }]) &&
    isDeepStrictEqual(lesson.text, ["# A check result", "", "A test result is a fact about the tree it ran in."]),
  `(b) a Lesson's text runs past its plain words, links, journey line or Batch block: ${JSON.stringify(lesson)}`,
);

// (c) a Lesson's Journey.
ok(
  U.journeyOf(lesson) === "coding::journey/2026-09-09-the-red-suite",
  `(c) a Lesson's Journey is not the address on its journey line: ${U.journeyOf(lesson)}`,
);
ok(U.journeyOf(units.get("coding::lesson/no-journey")) === null, "(c) a Lesson with no journey line names a Journey");

// (d) the served line of a Lesson and of a Decision.
const lessonLine = U.servedLine("lesson", lesson);
ok(
  isDeepStrictEqual(lessonLine, {
    cite: "coding::lesson/a-check-result@aa11aa11",
    text: "A test result tells you about the copy it ran in.",
  }),
  `(d) a Lesson's served line is not its plain-words line: ${JSON.stringify(lessonLine)}`,
);
const decisionLine = U.servedLine("decision", decision);
ok(
  isDeepStrictEqual(decisionLine, {
    cite: "coding::decision/articles-d1@dd44dd44",
    text: "**A MOVE IS A SCHEMA.** It is read as one relation.",
  }),
  `(d) a Decision's served line is not the paragraph under its cite without its links: ${JSON.stringify(decisionLine)}`,
);

// (e) the Brief's Strand set.
const set = strandsFromReads(["coding::lesson/a-check-result", "no-journey"], units);
ok(
  isDeepStrictEqual(
    (set.strands || []).map((s) => s.cite),
    ["coding::lesson/a-check-result@aa11aa11", "coding::lesson/no-journey@bb22bb22"],
  ),
  `(e) a Lesson address and a bare local name do not resolve to two Strands at their hashes: ${JSON.stringify(set)}`,
);
ok(
  isDeepStrictEqual(set.strands?.[0]?.journey, {
    slug: "2026-09-09-the-red-suite",
    cite: "coding::journey/2026-09-09-the-red-suite@cc33cc33",
  }) && set.strands?.[1]?.journey === null,
  `(e) a Strand does not carry its Journey at the Journey's hash: ${JSON.stringify(set.strands)}`,
);
const other = strandsFromReads(["coding::decision/articles-d1"], units);
ok(
  String(other.error).startsWith("coding::decision/articles-d1 (kind decision): not a Lesson address."),
  `(e) an address of another Kind is not refused as not a Lesson address: ${other.error}`,
);
const absent = strandsFromReads(["coding::lesson/not-served"], units);
ok(
  String(absent.error).startsWith("coding::lesson/not-served: the Package serves no such address;"),
  `(e) an address no read answered is not refused naming it: ${absent.error}`,
);

// (f) the citation check over the reads.
ok(
  citedAddress("gloss/ELEMENTS.jsonl slug=a-check-result kind=lesson @aa11aa11") === "coding::lesson/a-check-result" &&
    citedAddress("other::journey/x@cc33cc33") === "other::journey/x",
  "(f) a cite is not read at its address, the identity form at the coding Package",
);
const verdicts = judgeCites(
  [
    { strand: "L1", cite: "coding::lesson/a-check-result@aa11aa11" },
    { strand: "L2", cite: "coding::lesson/no-journey@ffffffff" },
    { strand: "L3", cite: "coding::lesson/not-served@aa11aa11" },
    { strand: "L4", cite: "gloss/ELEMENTS.jsonl slug=a-check-result kind=lesson @aa11aa11" },
  ],
  servedByAddress(units),
);
ok(
  verdicts[0].verdict === "verified",
  `(f) an address cite at the served hash is not verified: ${verdicts[0].verdict}`,
);
ok(
  verdicts[1].verdict === "verified-at-current-pin",
  `(f) an address cite at another hash is not verified at the current content: ${verdicts[1].verdict}`,
);
ok(
  verdicts[2].verdict === "resolves-nowhere" && verdicts[2].detail.includes("coding::lesson/not-served"),
  `(f) a cite no read answered does not resolve nowhere naming its address: ${verdicts[2].detail}`,
);
ok(
  verdicts[3].verdict === "verified-at-current-pin" && verdicts[3].detail.includes("serves no pin"),
  `(f) an identity cite is not verified at the current content naming that no pin is served: ${verdicts[3].detail}`,
);

// (g) a Journey's facts for the Packet.
const journeyText = journeyTextFromSurvey("coding::journey/2026-09-09-the-red-suite@cc33cc33", journeysServed(units));
ok(
  journeyText.text ===
    "On 9 September two reviews reported the runner failing.\nThe runner passed three times outside review.",
  `(g) a Journey's text for the Packet is not its facts alone: ${JSON.stringify(journeyText)}`,
);

// (h) the three programs and the address reader read through the named command.
const SOURCES = ["src/workflow/strands.mjs", "src/cite-check.mjs", "src/draft/journeys.mjs", "src/unit-address.mjs"];
for (const p of SOURCES) {
  const text = readFileSync(join(repo, p), "utf8");
  ok(
    !text.includes("element_survey") && !text.includes("gateway-query.mjs"),
    `(h) ${p} still names element_survey or the transport gateway-query.mjs`,
  );
}
const runRecord = readFileSync(join(repo, "src/workflow/run-record.mjs"), "utf8");
ok(
  runRecord.includes('".claude/gukan-client/bin/consult-query.mjs"'),
  "(h) consultQuery does not run the client's named command .claude/gukan-client/bin/consult-query.mjs",
);
// The client reads `--consumer` without using it (kogaki#2058).
ok(!runRecord.includes('"--consumer"'), '(h) src/workflow/run-record.mjs still passes "--consumer" to the client');

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`unit-reads: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`unit-reads: ${cases} case(s) pass`);
