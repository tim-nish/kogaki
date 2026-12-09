import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const REPO = process.cwd();
const imp = (p) => import(pathToFileURL(join(REPO, p)).href);
const fails = [];
let cases = 0;
const walk = (dir, keep) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name), keep) : keep(e.name) ? [join(dir, e.name)] : [],
  );
const posix = (p) => p.split(sep).join("/");

const { renderPromptFile, sentenceRefusal } = await imp("src/prompt-file.mjs");
const files = walk(join(REPO, "prompts"), (n) => n.endsWith(".prompt")).map((f) => {
  const rel = posix(relative(join(REPO, "prompts"), f)).slice(0, -".prompt".length);
  const at = rel.lastIndexOf("/") + 1;
  const passage = rel[at] === "_" ? rel.slice(0, at) + rel.slice(at + 1) : null;
  return { path: `prompts/${rel}.prompt`, name: rel, passage, text: readFileSync(f, "utf8") };
});
if (!files.length) fails.push("prompts/ holds no prompt file");

for (const f of files) {
  cases++;
  try {
    renderPromptFile(f.name, {});
  } catch (e) {
    const parsedAndMarked = e.message.startsWith(`${f.path}: `);
    if (!parsedAndMarked) fails.push(`(a) ${f.path} does not render with the six marks: ${e.message}`);
  }
}

const srcFiles = walk(join(REPO, "src"), () => true).map((f) => ({
  path: posix(relative(REPO, f)),
  text: readFileSync(f, "utf8"),
}));
// A Python tool names its prompt file as a program does (kogaki#1863).
const programs = [
  ...srcFiles.filter((s) => /\.(mjs|json)$/.test(s.path)),
  ...walk(join(REPO, "tools"), (n) => n.endsWith(".py")).map((f) => ({ text: readFileSync(f, "utf8") })),
];
for (const f of files) {
  cases++;
  const byProgram = programs.some((s) => s.text.includes(`"${f.name}"`) || s.text.includes(`"prompts/${f.name}"`));
  const byPrompt = f.passage !== null && files.some((o) => o.text.includes(`{{> ${f.passage}}}`));
  if (!byProgram && !byPrompt) fails.push(`(b) ${f.path} is named by no row, no prompt file and no program`);
}

const MIN_LINE = 40;
for (const f of files) {
  cases++;
  const lines = f.text
    .replace(/\{\{!--[\s\S]*?--\}\}/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length >= MIN_LINE);
  for (const line of new Set(lines)) {
    const at = srcFiles.find((s) => s.text.includes(line));
    if (at) fails.push(`(c) a line of ${f.path} also stands in ${at.path}: ${JSON.stringify(line.slice(0, 100))}`);
  }
}

// (e) ONE SENTENCE, ONE JOB (kogaki#1858): every sentence line of each listed prompt file passes `sentenceRefusal` (src/prompt-file.mjs).
// A file joins the list when an Issue rewrites it, and the list is empty since kogaki#1876.
const ONE_SENTENCE_FILES = [];
const LABEL = /^(JUDGMENT POINT|REQUIRED RECORD SHAPE|WHAT IS REFUSED): /;
for (const path of ONE_SENTENCE_FILES) {
  cases++;
  const lines = readFileSync(path, "utf8").split("\n");
  const end = lines.findIndex((l) => l.startsWith("----- INPUT"));
  for (const [i, raw] of lines.slice(0, end < 0 ? lines.length : end).entries()) {
    const line = raw.trim();
    const mark = /^\{\{[^{}]*\}\}$/.test(line);
    const heading = /^[A-Z ]+$/.test(line);
    if (!line || mark || heading) continue;
    const why = sentenceRefusal(line.replace(LABEL, ""));
    if (why) fails.push(`(e) ${path} line ${i + 1} ${why}: ${JSON.stringify(line)}`);
  }
}

if (fails.length) {
  for (const f of fails) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log(`prompt-files: ${cases} case(s) pass, over ${files.length} prompt files`);
