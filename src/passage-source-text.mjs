// passage-source-text — writes the Passage files of one folder into one Markdown file, a marker line before each
// Passage, as the source text of the Move Package, and prints the manifest's `source_text` block that reads it
// (kogaki#2066). It calls no model and changes nothing under the folder it reads.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MARKERS = "<!-- passage (\\d+) \\|";
const USAGE = "usage: node src/passage-source-text.mjs --out <file> [--from <folder>]";

function refuse(reason) {
  console.error(`refused: ${reason}; nothing was written`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { from: join(ROOT, "corpus", "passages"), out: null };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined || !["--out", "--from"].includes(flag)) {
      console.error(USAGE);
      process.exit(2);
    }
    args[flag.slice(2)] = resolve(value);
  }
  if (!args.out) {
    console.error(USAGE);
    process.exit(2);
  }
  return args;
}

// INDEX.md's table rows: `| <number> | <slug> | ... |`.
function readIndex(folder) {
  const path = join(folder, "INDEX.md");
  if (!existsSync(path)) refuse(`${path} does not exist`);
  const rows = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^\|\s*(\d+)\s*\|\s*([^|\s]+)\s*\|/.exec(line);
    if (m) rows.push({ number: Number(m[1]), slug: m[2] });
  }
  if (rows.length === 0) refuse(`${path} holds no Passage row`);
  return rows.sort((a, b) => a.number - b.number);
}

function readPassage(folder, { number, slug }) {
  const path = join(folder, `${slug}.md`);
  if (!existsSync(path)) refuse(`Passage ${number} of INDEX.md, ${slug}, has no file ${path}`);
  const lines = readFileSync(path, "utf8").split("\n");
  const end = lines.indexOf("");
  const header = {};
  for (const line of lines.slice(0, end === -1 ? lines.length : end)) {
    const m = /^([a-z]+):\s?(.*)$/.exec(line);
    if (m) header[m[1]] = m[2];
  }
  for (const key of ["slug", "section"]) {
    if (!(key in header)) refuse(`${path} has no \`${key}:\` line in its header`);
  }
  if (header.slug !== slug) refuse(`${path} says \`slug: ${header.slug}\`, which is not its file's name`);
  if (header.section.includes("|") || header.section.includes("-->")) {
    refuse(`${path}'s section holds \`|\` or \`-->\`, which a marker line cannot carry`);
  }
  const body = end === -1 ? [] : lines.slice(end + 1);
  while (body.length > 0 && body[body.length - 1].trim() === "") body.pop();
  const marker = new RegExp(MARKERS);
  const hit = body.find((line) => marker.test(line));
  if (hit !== undefined) refuse(`${path} holds a text line the marker expression matches: ${hit}`);
  return { number, slug, section: header.section, body };
}

// An --out inside this repository is written only where git ignores it: the Passages are a published book's text.
function checkOut(out) {
  const rel = relative(ROOT, out);
  if (!out.startsWith(ROOT + sep)) return;
  const r = spawnSync("git", ["-C", ROOT, "check-ignore", "-q", "--", rel]);
  if (r.status === 0) return;
  if (r.status === 1) refuse(`${out} is inside Kogaki's repository and git does not ignore it`);
  refuse(`whether git ignores ${out} could not be read (git check-ignore exited ${r.status})`);
}

const { from, out } = parseArgs(process.argv.slice(2));
checkOut(out);
const passages = readIndex(from).map((row) => readPassage(from, row));
const text = passages
  .map((p) => [`<!-- passage ${p.number} | ${p.slug} | ${p.section} -->`, "", ...p.body, "", ""].join("\n"))
  .join("");
writeFileSync(out, text);
console.log(JSON.stringify({ dir: "../text", files: basename(out), markers: MARKERS }));
