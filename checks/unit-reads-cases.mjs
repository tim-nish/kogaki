// The cases of checks/check-unit-reads.sh (kogaki#2013), each stated in that member's `contract` in checks/registry.json:
// (a) a whole read printed by the kit's consult-query is one entry per address at its hash; (b) link lines, the journey
// line and the Docket block after a Unit's text are not text; (c) a Lesson's Journey is the address on its journey line;
// (d) the served line of a Lesson and of a Decision; (h) the address reader reads through the named command. Cases (e),
// (f) and (g) left with the programs they read (kogaki#2085). Pure calls over recorded output in the form a whole read
// takes, with no gateway call.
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
  "decided in the same Docket (mondo/2026-09-09-the-red-suite):",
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
  "decided in the same Docket (mondo/2026-09-09-the-red-suite):",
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

// A Unit with no plain words and no link: the Docket block comes straight after its text.
const BARE = [
  "coding::journey/2026-09-10-no-links@ee55ee55",
  "",
  "On 10 September the runner passed.",
  "",
  "decided in the same Docket (mondo/2026-09-10-no-links):",
  "  coding::decision/testing-2026-09-10-no-links-d1  A PASS IS RECORDED.",
];
const bare = U.wholeReads(BARE).get("coding::journey/2026-09-10-no-links");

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
    isDeepStrictEqual(lesson.text, ["# A check result", "", "A test result is a fact about the tree it ran in."]) &&
    isDeepStrictEqual(bare.text, ["On 10 September the runner passed."]),
  `(b) a Unit's text runs past its plain words, links, journey line or Docket block: ${JSON.stringify([lesson, bare])}`,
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

// (h) the address reader reads through the named command.
const SOURCES = ["src/unit-address.mjs"];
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
