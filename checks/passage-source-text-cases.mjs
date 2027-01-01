// The cases of checks/check-passage-source-text.sh (kogaki#2066): `node src/passage-source-text.mjs` over the fixture
// folder checks/fixtures/passage-source-text/ and over copies of it changed for each refusal. Run from the repository
// root; no model is called.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

const FIXTURE = resolve("checks/fixtures/passage-source-text");
const MARKERS = "<!-- passage (\\d+) \\|";
const base = mkdtempSync(join(tmpdir(), "passage-source-text-"));
const run = (out, from = FIXTURE) =>
  spawnSync("node", ["src/passage-source-text.mjs", "--out", out, "--from", from], { encoding: "utf8" });
const textLines = (slug) => {
  const lines = readFileSync(join(FIXTURE, `${slug}.md`), "utf8").split("\n");
  const body = lines.slice(lines.indexOf("") + 1);
  while (body.at(-1) === "") body.pop();
  return body;
};

// THE WRITTEN FILE.
const out = join(base, "passages.md");
const first = run(out);
ok(first.status === 0, `the fixture run exits ${first.status}: ${first.stderr}`);
const written = readFileSync(out, "utf8");
const lines = written.split("\n");
const markerAt = lines.flatMap((line, i) => (line.startsWith("<!-- passage ") ? [i] : []));
const expected = [
  ["1", "open_with_a_question", "Why does the kettle sing?"],
  ["2", "turn_on_a_contrast", "Two kinds of quiet"],
  ["3", "close_on_a_small_example", "A rule in one cup"],
];
ok(markerAt.length === 3, `the written file holds ${markerAt.length} marker lines, not 3`);
expected.forEach(([n, slug, section], k) => {
  const want = `<!-- passage ${n} | ${slug} | ${section} -->`;
  ok(lines[markerAt[k]] === want, `marker line ${k + 1} reads ${lines[markerAt[k]]}, not ${want}`);
});
expected.forEach(([, slug], k) => {
  const between = lines.slice(markerAt[k] + 1, k + 1 < markerAt.length ? markerAt[k + 1] : lines.length);
  ok(between[0] === "", `the line after marker ${k + 1} is not blank`);
  const inner = between.slice(1);
  while (inner.at(-1) === "") inner.pop();
  ok(
    JSON.stringify(inner) === JSON.stringify(textLines(slug)),
    `the lines after marker ${k + 1} are not ${slug}'s text lines byte for byte`,
  );
});
ok(written.endsWith("\n\n") && !written.endsWith("\n\n\n"), "the written file does not end with one blank line");
const marker = new RegExp(MARKERS);
ok(
  JSON.stringify(lines.flatMap((line, i) => (marker.test(line) ? [i] : []))) === JSON.stringify(markerAt),
  "the marker expression matches a line other than the three marker lines",
);
ok(marker.exec(lines[markerAt[1]])?.[1] === "2", "the marker expression's group does not read the Passage's number");

// THE PRINTED BLOCK.
let block;
try {
  block = JSON.parse(first.stdout);
} catch {
  block = null;
}
ok(block !== null, `the printed block does not parse as JSON: ${first.stdout}`);
ok(
  JSON.stringify(Object.keys(block ?? {}).sort()) === JSON.stringify(["dir", "files", "markers"]),
  `the printed block holds keys ${Object.keys(block ?? {})}, not dir, files and markers`,
);
ok(block?.dir === "../text", `the printed block's dir is ${block?.dir}`);
ok(block?.files === "passages.md", `the printed block's files is ${block?.files}`);
ok(block?.markers === MARKERS, `the printed block's markers is ${block?.markers}`);

// A SECOND RUN.
const second = run(out);
ok(second.status === 0 && readFileSync(out, "utf8") === written, "a second run does not write the same bytes");
ok(
  readFileSync(join(FIXTURE, "open_with_a_question.md"), "utf8").startsWith("slug: open_with_a_question\n"),
  "the run changed a fixture Passage file",
);

// WITH NO --from the command ends with its usage line and writes nothing (kogaki#2126).
const bare = join(base, "no-from.md");
const noFrom = spawnSync("node", ["src/passage-source-text.mjs", "--out", bare], { encoding: "utf8" });
ok(
  noFrom.status === 2 &&
    noFrom.stderr === "usage: node src/passage-source-text.mjs --out <file> --from <folder>\n" &&
    !existsSync(bare),
  `a run with no --from did not end with its usage line and no file: ${noFrom.status} ${noFrom.stderr}`,
);

// THE REFUSALS, each over a copy of the fixture changed in one place.
const refusal = (label, change, reason, outPath = null) => {
  const from = join(base, label.replace(/\W+/g, "-"));
  cpSync(FIXTURE, from, { recursive: true });
  change(from);
  const target = outPath ?? join(base, `${label.replace(/\W+/g, "-")}.md`);
  const r = run(target, from);
  ok(r.status !== 0, `${label}: the run exits 0`);
  ok(reason.test(r.stderr), `${label}: the refusal does not say why: ${r.stderr}`);
  ok(!existsSync(target), `${label}: a file was left at --out`);
};
const edit = (from, slug, fn) => {
  const p = join(from, `${slug}.md`);
  writeFileSync(p, fn(readFileSync(p, "utf8")));
};
refusal("a slug of INDEX.md with no file", (from) => rmSync(join(from, "turn_on_a_contrast.md")), /has no file/);
refusal(
  "a header with no section line",
  (from) => edit(from, "turn_on_a_contrast", (t) => t.replace(/^section: .*\n/m, "")),
  /no `section:` line/,
);
refusal(
  "a slug line that differs from the file's name",
  (from) => edit(from, "turn_on_a_contrast", (t) => t.replace("slug: turn_on_a_contrast", "slug: turn_on_contrast")),
  /not its file's name/,
);
refusal(
  "a section holding a bar",
  (from) => edit(from, "turn_on_a_contrast", (t) => t.replace("Two kinds of quiet", "Two kinds | of quiet")),
  /section holds/,
);
refusal(
  "a text line the marker expression matches",
  (from) => edit(from, "turn_on_a_contrast", (t) => `${t}<!-- passage 9 | stray -->\n`),
  /marker expression matches/,
);
refusal(
  "an --out the repository does not ignore",
  () => {},
  /git does not ignore it/,
  resolve("passage-source-text-out.md"),
);
rmSync(base, { recursive: true, force: true });

if (fails.length > 0) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`passage-source-text: ${cases} case(s) pass`);
