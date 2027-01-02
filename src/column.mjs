// column — the two named Workflows of a column (kogaki#2141): `search-comments` finds comments posted online, and
// `generate-reader-path` plans the answer to one. Each act makes the run's folder, prints the Prompt of the next reply
// and checks the replies that exist; no act calls a model.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderPromptFile } from "./prompt-file.mjs";
import { unitTexts } from "./unit-address.mjs";
import { REPO, consultQuery, relFromRepo } from "./workflow/run-record.mjs";

// `KOGAKI_COLUMN_RUNS` replaces runs/columns/ and `KOGAKI_RS_UNITS` the gateway, FOR FIXTURES ONLY.
const runsRoot = () => resolve(process.env.KOGAKI_COLUMN_RUNS || join(REPO, "runs", "columns"));
const USAGE =
  "usage: node src/column.mjs search-comments --package <name>\n" +
  "       node src/column.mjs search-comments --run <folder>\n" +
  "       node src/column.mjs generate-reader-path --package <name> --comment <file>\n" +
  "       node src/column.mjs generate-reader-path --run <folder>";

const ANGLES = "angles.md";
const COMMENTS = [
  { file: "comments-1-5.md", angles: [1, 2, 3, 4, 5] },
  { file: "comments-6-10.md", angles: [6, 7, 8, 9, 10] },
];
const COMMENT = "comment.md";
const READER_PATH = "reader-path.md";
const ANGLE_COUNT = 10;
const ANGLE_LINES = ["Lesson", "Lesson says", "Speaker", "Feeling"];
// The gateway refuses a long list of whole Units in one call.
const UNITS_IN_ONE_READ = 5;

const ADDRESS = /([^\s:/@`]+)::([^\s:/@`]+)\/([^\s/@`,;]+)/g;

const refused = (why) => ({ status: 1, lines: [`refused: ${String(why).replace(/\s+/g, " ").trim()}`] });
const printed = (...lines) => ({ status: 0, lines });
const at = (path) => relFromRepo(path, REPO);
const queryOf = (pkg) => `node ~/.claude/gukan-client/bin/consult-query.mjs --package ${pkg}`;
const textOf = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

// The addresses a line holds, each `{ address, pkg, kind }`, its hash left out.
const addressesIn = (line) =>
  [...line.matchAll(ADDRESS)].map(([, pkg, kind, name]) => {
    const local = name.replace(/[.)\]>]+$/, "");
    return { address: `${pkg}::${kind}/${local}`, pkg, kind };
  });

// Why the gateway does not serve the Package to this repository, or null.
function packageRefusal(pkg) {
  const file = process.env.KOGAKI_RS_UNITS;
  if (file) {
    const served = Object.keys(JSON.parse(readFileSync(file, "utf8")));
    return served.some((a) => a.startsWith(`${pkg}::`)) ? null : `the fixture serves no Package ${JSON.stringify(pkg)}`;
  }
  const r = consultQuery(["--package", pkg, "--kind", "lesson", "--count"], { soft: true });
  return r.ok ? null : r.reason;
}

// The run's folder, one above the highest number the Package's runs carry.
function newRun(pkg) {
  const dir = join(runsRoot(), pkg);
  mkdirSync(dir, { recursive: true });
  const numbers = readdirSync(dir).filter((f) => /^[0-9]+$/.test(f));
  const folder = join(dir, String(Math.max(0, ...numbers.map(Number)) + 1));
  mkdirSync(folder);
  return folder;
}

// The run `--run` names: `{ folder, pkg }`, or `{ refusal }`. A run that plans an answer holds its comment.
function runOf(given, { plansAnAnswer }) {
  const folder = resolve(REPO, given);
  const pkg = basename(dirname(folder));
  if (!/^[0-9]+$/.test(basename(folder)) || dirname(dirname(folder)) !== runsRoot() || !existsSync(folder))
    return { refusal: `${given} is not the folder of a run, ${at(runsRoot())}/<package>/<n>` };
  if (existsSync(join(folder, COMMENT)) !== plansAnAnswer)
    return {
      refusal: plansAnAnswer
        ? `${at(folder)} holds no ${COMMENT}; it is not a run of generate-reader-path`
        : `${at(folder)} holds ${COMMENT}; it is a run of generate-reader-path`,
    };
  return { folder, pkg };
}

// The parts of a text under each `<mark> <heading>` line, in order: `{ heading, lines }`, a part ending where the next
// one begins or at a heading of a higher level.
function partsUnder(lines, mark) {
  const parts = [];
  let part = null;
  for (const line of lines) {
    const level = /^(#+) /.exec(line)?.[1].length ?? Infinity;
    if (level === mark.length) {
      part = { heading: line.slice(mark.length + 1).trim(), lines: [] };
      parts.push(part);
    } else if (level < mark.length) part = null;
    else part?.lines.push(line);
  }
  return parts;
}
const sectionsOf = (text) => partsUnder(text.split("\n"), "##");
const anglesOf = (text) => sectionsOf(text).filter((s) => /^Angle\b/.test(s.heading));

// Why `angles.md` is not in form, or null.
export function anglesFault(text, pkg) {
  const angles = anglesOf(text);
  if (angles.length !== ANGLE_COUNT) return `it holds ${angles.length} angles and not ${ANGLE_COUNT}`;
  const seen = new Map();
  for (const [i, angle] of angles.entries()) {
    const name = `Angle ${i + 1}`;
    if (angle.heading !== name) return `the heading "## ${angle.heading}" stands where "## ${name}" is due`;
    for (const key of ANGLE_LINES)
      if (!angle.lines.some((l) => l.startsWith(`${key}: `) && l.slice(key.length + 2).trim()))
        return `${name} has no line "${key}:"`;
    const named = addressesIn(angle.lines.find((l) => l.startsWith("Lesson: ")));
    if (named.length !== 1 || named[0].kind !== "lesson") return `${name} does not name one Lesson by its address`;
    const { address } = named[0];
    if (named[0].pkg !== pkg) return `${name} names ${address}, which is not of the Package ${pkg}`;
    if (seen.has(address)) return `${seen.get(address)} and ${name} name the same Lesson, ${address}`;
    seen.set(address, name);
  }
  return null;
}

// Why a file of comments is not in form for its angles, or null.
export function commentsFault(text, angles) {
  const sections = sectionsOf(text);
  for (const n of angles) {
    const section = sections.find((s) => s.heading === `Angle ${n}`);
    if (!section) return `it holds no heading "## Angle ${n}"`;
    const comments = partsUnder(section.lines, "###").filter((c) => /^Comment\b/.test(c.heading));
    if (!comments.length && !section.lines.some((l) => l.startsWith("Nothing found.")))
      return `Angle ${n} holds neither a comment nor the line "Nothing found."`;
    for (const c of comments) {
      if (!new RegExp(`^Comment ${n}\\.[0-9]+$`).test(c.heading))
        return `the heading "### ${c.heading}" under Angle ${n} is not "### Comment ${n}.<k>"`;
      if (!c.lines.some((l) => /^- Address:\s*http/.test(l)))
        return `${c.heading} has no line "- Address:" that begins with http`;
    }
  }
  return null;
}

// Why `reader-path.md` is not in form, or null.
export function readerPathFault(text, pkg) {
  const sections = sectionsOf(text);
  const linesUnder = (heading) => sections.find((s) => s.heading === heading)?.lines ?? null;
  const sources = linesUnder("Sources");
  if (!sources) return `it holds no heading "## Sources"`;
  const isTheme = (l) => l.startsWith("- Central theme:");
  const themes = sources.filter(isTheme);
  if (themes.length !== 1) return `"## Sources" holds ${themes.length} lines "- Central theme:" and not one`;
  const central = addressesIn(themes[0]);
  if (central.length !== 1) return `the central theme is ${central.length} addresses and not one`;
  if (central[0].kind !== "lesson") return `the central theme ${central[0].address} is not a Lesson`;
  const beside = sources.filter((l) => !isTheme(l)).flatMap(addressesIn);
  const stray = beside.find((u) => !["maxim", "decision"].includes(u.kind));
  if (stray) return `${stray.address} stands beside the central theme and is neither a Maxim nor a Decision`;
  const all = [...central, ...beside];
  const foreign = all.find((u) => u.pkg !== pkg);
  if (foreign) return `${foreign.address} is not of the Package ${pkg}`;
  if (!linesUnder("Statements")?.some((l) => /^\s*[0-9]+[.)]\s+\S/.test(l)))
    return `"## Statements" holds no numbered line`;
  const addresses = [...new Set(all.map((u) => u.address))];
  for (let i = 0; i < addresses.length; i += UNITS_IN_ONE_READ) {
    const asked = addresses.slice(i, i + UNITS_IN_ONE_READ);
    const r = unitTexts(asked, { pkg });
    if (!r.ok) return `its addresses could not be read: ${r.reason}`;
    const absent = asked.find((a) => !r.units.has(a));
    if (absent) return `the gateway does not serve ${absent}`;
  }
  return null;
}

const anglesPrompt = ({ folder, pkg }) =>
  renderPromptFile("column/search-angles", {
    package: pkg,
    query: queryOf(pkg),
    reply_file: at(join(folder, ANGLES)),
  });

function commentsPrompt({ folder }, { file, angles }) {
  const held = anglesOf(textOf(join(folder, ANGLES)));
  const copied = angles.map((n) => `## ${held[n - 1].heading}\n${held[n - 1].lines.join("\n").trim()}`);
  return renderPromptFile("column/collect-comments", {
    angles: copied.join("\n\n"),
    reply_file: at(join(folder, file)),
  });
}

const readerPathPrompt = ({ folder, pkg }) =>
  renderPromptFile("column/generate-reader-path", {
    package: pkg,
    query: queryOf(pkg),
    comment: textOf(join(folder, COMMENT)).trim(),
    reply_file: at(join(folder, READER_PATH)),
  });

// THE REPLIES OF A RUN IN ORDER: the Prompt of the first that is missing, the fault of the first not in form, or done.
function nextOf(run, replies) {
  for (const { file, prompt, fault } of replies) {
    const path = join(run.folder, file);
    if (!existsSync(path)) return printed(prompt());
    const why = fault(textOf(path));
    if (why) return refused(`${at(path)}: ${why}`);
  }
  return printed("complete:", ...replies.map(({ file }) => at(join(run.folder, file))));
}

const WORKFLOWS = {
  "search-comments": {
    plansAnAnswer: false,
    replies: (run) => [
      { file: ANGLES, prompt: () => anglesPrompt(run), fault: (t) => anglesFault(t, run.pkg) },
      ...COMMENTS.map((c) => ({
        file: c.file,
        prompt: () => commentsPrompt(run, c),
        fault: (t) => commentsFault(t, c.angles),
      })),
    ],
  },
  "generate-reader-path": {
    plansAnAnswer: true,
    replies: (run) => [
      { file: READER_PATH, prompt: () => readerPathPrompt(run), fault: (t) => readerPathFault(t, run.pkg) },
    ],
  },
};

// Why the file `--comment` names is not one to answer, or null.
function commentRefusal(file) {
  if (!existsSync(file)) return `the comment file ${file} does not exist`;
  let text;
  try {
    text = textOf(file);
  } catch (e) {
    return `the comment file ${file} could not be read: ${e.message}`;
  }
  return text.trim() ? null : `the comment file ${file} is empty`;
}

// A new run of a Workflow: its folder, then the Prompt of its first reply.
function start(workflow, pkg, comment) {
  const why = packageRefusal(pkg) ?? (workflow.plansAnAnswer ? commentRefusal(comment) : null);
  if (why) return refused(why);
  const run = { folder: newRun(pkg), pkg };
  if (workflow.plansAnAnswer) copyFileSync(comment, join(run.folder, COMMENT));
  const next = nextOf(run, workflow.replies(run));
  return { ...next, lines: [`run: ${at(run.folder)}`, "", ...next.lines] };
}

function resume(workflow, given) {
  const run = runOf(given, workflow);
  return run.refusal ? refused(run.refusal) : nextOf(run, workflow.replies(run));
}

function usage() {
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}

function main(argv) {
  const [verb, ...rest] = argv;
  const workflow = Object.hasOwn(WORKFLOWS, verb ?? "") ? WORKFLOWS[verb] : usage();
  const given = {};
  for (let i = 0; i < rest.length; i += 2) {
    if (!["--package", "--comment", "--run"].includes(rest[i]) || !rest[i + 1] || rest[i] in given) usage();
    given[rest[i]] = rest[i + 1];
  }
  const names = Object.keys(given).sort().join(" ");
  const starts = workflow.plansAnAnswer ? "--comment --package" : "--package";
  if (names !== "--run" && names !== starts) usage();
  const r =
    names === "--run" ? resume(workflow, given["--run"]) : start(workflow, given["--package"], given["--comment"]);
  process.stdout.write(`${r.lines.join("\n")}\n`);
  process.exitCode = r.status;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
