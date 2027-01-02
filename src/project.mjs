#!/usr/bin/env node
// project — Projection: theses/<slug>/draft.reviewed.md, or a plan's `draft/draft.md` named by `--plan <number | series/number>`
// (kogaki#2068), -> a platform Article (kogaki#1149; owner decision 2026-09-06, amended 2026-09-18).
//
// THE BOUNDARY, in the owner's words: "Projection is a content-neutral
// transformation; editing based on reader personas or style is outside its
// boundary." This file selects and maps fields and applies only DECLARED,
// REVERSIBLE converters — it writes no prose and rewrites none. The one
// exception is `propose`, which is the sole act that asks a model for
// anything (a Title and a Description), and even there the Harness owns only
// that the two fields EXIST and FIT their caps — nothing about their content.
//
// RECOVERABILITY IS THE ACCEPTANCE INSTRUMENT (the owner's general mission for
// every transformation in this pipeline). `verify` strips the Article's
// frontmatter, reverses the profile's converters in reverse order, and must
// recover the reviewed Draft's body byte for byte. A converter this file
// cannot reverse is not admitted to a profile.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, rmSync } from "node:fs";
import { resolve, dirname, basename, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DOCUMENT_PLAN_FILE, planPathOf } from "./document-plan/place.mjs";
import { planRunsDir } from "./document-plan/runs.mjs";
import { readReaderPath } from "./reader-path/file.mjs";
import { draftDir } from "./reader-path/writings.mjs";
import { DevtoRefusal, articleFields, isDevtoRecordLine, upload, publish } from "./project/devto.mjs";
import { readingReport } from "./project/reading.mjs";
import { SiteRefusal, isSiteRecordLine, readSettings, slugOf, toWebsite } from "./project/site.mjs";
import { structureDifference } from "./project/structure.mjs";
import {
  SUBSTACK_ARTICLE,
  SUBSTACK_COVER,
  SUBSTACK_FIELD_FILE,
  SUBSTACK_PAGE,
  SubstackRefusal,
  columnParts,
  cutCover,
  draftFrom,
  fieldTitle,
  recordedParts,
  repliedTitle,
  substackArticle,
  substackPage,
  substackRecord,
  workTitle,
} from "./project/substack.mjs";
import {
  ZENN_ARTICLE,
  ZENN_DRAFT,
  ZENN_FIELD_FILE,
  ZENN_FIELDS,
  ZennRefusal,
  isZennRecordLine,
  recordValue,
  zennArticle,
  zennFields,
  zennPublish,
} from "./project/zenn.mjs";

function fail(msg) {
  process.stderr.write(`project: ${msg}\n`);
  process.exit(1);
}

// THE PROJECT LANE'S OWN RETENTION, SELF-CONTAINED rather than routed through
// `src/runs.mjs`'s shared lane machinery. `src/runs.json` still carries the
// bound under a `project` key — the one config `runs/README.md` already
// documents every lane against — but this file reads it directly rather than
// widening `runs.mjs`'s `LANES` closed set, which this issue does not license.
// The prune-oldest-beyond-K arithmetic below is a smaller copy of
// `runs.mjs`'s `pruneWithin`/`entriesByAge`, kept local for the same reason.
const HERE_DIR = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE_DIR, "..");
const PROJECT_LANE_ROOT = join(REPO, "runs", "project");
const RUNS_CONFIG = join(REPO, "src", "runs.json");

function projectKeepLast() {
  let cfg;
  try {
    cfg = JSON.parse(readFileSync(RUNS_CONFIG, "utf8"));
  } catch (e) {
    fail(`${RUNS_CONFIG} cannot be read (${e.message}) — it carries the project lane's keep-last bound`);
  }
  const k = cfg && cfg.lanes && cfg.lanes.project && cfg.lanes.project.keep_last;
  if (!Number.isInteger(k) || k < 1) {
    fail(`${RUNS_CONFIG} declares no positive integer \`lanes.project.keep_last\``);
  }
  return k;
}

function entriesByAge(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      let mtime = 0;
      try {
        mtime = statSync(join(dir, d.name)).mtimeMs;
      } catch {
        mtime = 0;
      }
      return { name: d.name, mtime };
    })
    .sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
}

// Prune the lane back to keep-last, exempting the slug this run is about to
// write, then create and return its destination — the same order `runs.mjs`'s
// `enterRun` states: pruning is the run's first act, before anything is
// written.
function enterProjectWorkspace(slug, root = PROJECT_LANE_ROOT) {
  const keep = projectKeepLast();
  const candidates = entriesByAge(root).filter((e) => e.name !== slug);
  const doomed = candidates.slice(Math.max(keep - 1, 0));
  for (const e of doomed) {
    const target = resolve(join(root, e.name));
    if (!target.startsWith(resolve(root) + sep)) continue; // never reached from readdirSync names
    rmSync(target, { recursive: true, force: true });
  }
  if (doomed.length) {
    process.stderr.write(
      `project: pruned ${doomed.length} run(s) beyond keep-last from ${root} ` +
        `(${doomed.map((e) => e.name).join(", ")})\n`,
    );
  }
  const dest = join(root, slug);
  mkdirSync(dest, { recursive: true });
  return dest;
}

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function argString(args, key, usage) {
  const v = args[key];
  if (typeof v !== "string" || v === "") fail(usage);
  return v;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) args[key] = true;
      else {
        args[key] = next;
        i++;
      }
    } else if (!args._cmd) args._cmd = a;
  }
  return args;
}

// AN ABSENT REPLY IS THE EMPTY STRING, NEVER A BLOCKED READ: a terminal
// leaves fd 0 open, so a two-phase act typed by hand must not wait forever on
// a reply nobody is piping.
function readReply() {
  if (process.stdin.isTTY) return "";
  try {
    return readFileSync(0, "utf8");
  } catch (e) {
    if (e.code === "EOF") return "";
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Frontmatter — read as a line scan, never as general YAML: the writer here controls the
// grammar, and a general parser would be a second grammar that can disagree
// with it about what was written.

// Splits `---\n...\n---\n\n<body>` and returns the frontmatter lines (between
// the two `---` markers) and the body (everything after, minus the join's
// trailing blank line). Used for both the reviewed Draft (frontmatter
// discarded entirely — Projection carries none of the kogaki record forward)
// and the Article (frontmatter discarded to recover the body at `verify`).
function splitFrontmatter(text, path) {
  const lines = text.split("\n");
  if (lines[0] !== "---") {
    fail(`${path} opens with no frontmatter — every kogaki and Article record carries one`);
  }
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) fail(`${path} has an unterminated frontmatter block`);
  const bodyLines = lines.slice(end + 2);
  if (bodyLines.length && bodyLines[bodyLines.length - 1] === "") bodyLines.pop();
  return { fmLines: lines.slice(1, end), body: bodyLines.join("\n") };
}

// The owner-supplied field file is FRONTMATTER ONLY (the issue's own words),
// and every value is written as JSON on its line — the same convention
// `draft.mjs` uses for `generated_by:` and `cites:` entries, chosen so a field
// file this tool writes (`propose`) and one an owner hand-edits parse under
// one grammar with no ambiguity about whether a bare word is a string.
function parseFieldFile(text, path) {
  const lines = text.split("\n");
  if (lines[0] !== "---") fail(`${path} opens with no frontmatter — it is a frontmatter-only field file`);
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) fail(`${path} has an unterminated frontmatter block`);
  const fields = {};
  for (let i = 1; i < end; i++) {
    const l = lines[i];
    if (l.trim() === "") continue;
    const m = l.match(/^([a-z_]+): (.*)$/);
    if (!m)
      fail(
        `${path}: line ${i + 1} is not \`key: <json>\` — every field file line is a ` +
          `frontmatter key followed by its value AS JSON: ${JSON.stringify(l)}`,
      );
    const [, key, raw] = m;
    let value;
    try {
      value = JSON.parse(raw);
    } catch (e) {
      fail(
        `${path}: field \`${key}\` is not readable as JSON (${e.message}) — every field file ` +
          `value is written as JSON, so a bare word or an unquoted sentence is malformed here`,
      );
    }
    fields[key] = value;
  }
  // Anything after the closing `---` is the Harness's own `## Record` — owner
  // prose never lives in this file (the issue's own "frontmatter only"), so
  // it is carried through verbatim by callers that preserve it and is never
  // read as a field.
  const recordBody = lines
    .slice(end + 2)
    .join("\n")
    .replace(/\n+$/, "");
  return { fields, recordBody };
}

function readFieldFile(path) {
  if (!existsSync(path)) return { fields: {}, recordBody: "" };
  return parseFieldFile(readFileSync(path, "utf8"), path);
}

function writeFieldFile(path, fields, order, recordBody) {
  const lines = ["---"];
  for (const key of order) {
    if (fields[key] === undefined) continue;
    lines.push(`${key}: ${JSON.stringify(fields[key])}`);
  }
  lines.push("---");
  let out = lines.join("\n") + "\n";
  if (recordBody && recordBody.trim() !== "") out += "\n" + recordBody.trim() + "\n";
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, out);
}

// ---------------------------------------------------------------------------
// The reviewed Draft — the one input that closes the refusal surface named in
// the issue: a `draft.md` is refused by name, and so is a reviewed Draft with
// no `review.md` beside it (an unreviewed Draft is not projected).
const REVIEWED_BASENAME = "draft.reviewed.md";

function readReviewedDraft(draftPath) {
  const resolved = resolve(draftPath);
  if (!existsSync(resolved)) fail(`no Draft at ${resolved}`);
  if (basename(resolved) === "draft.md") {
    fail(
      `${resolved} is \`draft.md\` — Projection reads only \`${REVIEWED_BASENAME}\`, ReviewDraft's ` +
        "output. A CanonicalDraft that has not been through ReviewDraft is not projected.",
    );
  }
  if (basename(resolved) !== REVIEWED_BASENAME) {
    fail(
      `${resolved} is not named \`${REVIEWED_BASENAME}\` — Projection reads exactly that basename, ` +
        "the reviewed Draft ReviewDraft's `close` writes beside its Draft",
    );
  }
  const dir = dirname(resolved);
  const reviewPath = join(dir, "review.md");
  if (!existsSync(reviewPath)) {
    fail(
      `no review.md beside ${resolved} — Projection refuses a reviewed Draft with no review record: ` +
        "an unreviewed Draft is not projected",
    );
  }
  const text = readFileSync(resolved, "utf8");
  const { body } = splitFrontmatter(text, resolved);
  return { path: resolved, dir, slug: basename(dir), body, body_sha: sha256(body) };
}

// A PLAN'S DRAFT (kogaki#2068): `draft/draft.md` in the plan's folder, its whole text the body, with no frontmatter
// and no review record. The field file and the Article stand in the plan's folder.
function readPlanDraft(given) {
  const named = planPathOf(String(given));
  if (named.error) fail(named.error);
  const dir = dirname(named.path);
  const path = join(draftDir(dir), "draft.md");
  if (!existsSync(path)) {
    fail(`no Draft at ${path} — \`node src/reader-path.mjs write --plan ${given}\` writes it`);
  }
  const body = readFileSync(path, "utf8");
  refuseRelativeImage(body, path);
  return { path, dir, slug: basename(dir), body, body_sha: sha256(body), plan: named.path };
}

// A PLAN WHOSE READERPATH NAMES NO CLOSING NOTE is refused by `run` and `upload` (kogaki#2119).
function refuseNoClosingNote(dir) {
  const path = join(dir, DOCUMENT_PLAN_FILE);
  const rp = readReaderPath(dir);
  if (rp.absent) fail(`${path} does not exist, so the plan names no \`closing_note\`; nothing was written`);
  if (rp.refusals) fail(`${path} is refused: ${rp.refusals.join("; ")}; nothing was written`);
  if (!rp.closing_note) {
    fail(`${path} holds no \`closing_note\`, the line the Draft ends with; nothing was written`);
  }
}

function refuseRelativeImage(body, path) {
  const link = body.match(/!\[[^\]]*\]\((?![a-z][a-z0-9+.-]*:)[^)]*\)/i);
  if (link) {
    fail(
      `${path} holds the image link ${link[0]}, which opens with no scheme — a plan's folder is published at no address`,
    );
  }
}

// THE DRAFT AN ACT IS GIVEN: `--plan <number | series/number>` or `--draft <file>`, exactly one.
function readSource(args, usage) {
  const hasPlan = args.plan !== undefined;
  const hasDraft = args.draft !== undefined;
  if (hasPlan && hasDraft) fail(`give --plan or --draft, not both\n${usage}`);
  if (!hasPlan && !hasDraft) fail(`give --plan <number> or --draft <file>\n${usage}`);
  if (hasPlan) return readPlanDraft(argString(args, "plan", usage));
  return readReviewedDraft(argString(args, "draft", usage));
}

// ---------------------------------------------------------------------------
// Converters — declared per profile, each one a forward/reverse pair over the
// body text, applied only where the body carries the construct (`applies`).
// EVERY CONVERTER ADMITTED HERE IS PROVEN REVERSIBLE BY THE SELF-TEST — a
// converter that cannot be reversed is not admitted to a profile (the issue's
// own rule).
//
// `image-absolute-url` is the first of the three the issue names ("figure
// images to absolute URLs, callout and fence dialects, footnotes"). The other
// two are not implemented: today's Drafts carry plain prose with no callouts,
// fences beyond the ones the Reader Path itself never emits at Projection's
// boundary, and no footnotes, so there is no live case to build a reversible
// converter against yet — adding one on spec rather than against a case is
// exactly the invention this Harness refuses everywhere else.
// `fence-plaintext` (kogaki#2082): Dev.to stores an opening fence of exactly three backticks with the label
// `plaintext`, so the Article holds that label and its read-back compares equal.
const FENCE_RE = /^(`{3,}|~{3,})(.*)$/;

// Each line of `body` with whether it opens a code block; a line inside a block or closing one opens nothing.
function fenceLines(body) {
  const lines = body.split("\n");
  let open = null;
  return lines.map((line) => {
    const m = line.match(FENCE_RE);
    if (open === null) {
      if (m) open = m[1];
      return { line, opens: Boolean(m) };
    }
    if (m && m[1][0] === open[0] && m[1].length >= open.length && m[2].trim() === "") open = null;
    return { line, opens: false };
  });
}

function fencePlaintextConverter() {
  const swap = (body, from, to) => {
    let count = 0;
    const out = fenceLines(body).map(({ line, opens }) => {
      if (!opens || line !== from) return line;
      count++;
      return to;
    });
    return { body: out.join("\n"), count };
  };
  return {
    name: "fence-plaintext",
    plan: true,
    refusal(body) {
      const at = fenceLines(body).findIndex(({ line, opens }) => opens && line === "```plaintext");
      if (at === -1) return null;
      return (
        `the Draft's line ${at + 1} opens a code block labelled \`plaintext\` — write that fence with no label; ` +
        "Projection adds the label for Dev.to and must be able to take it away again"
      );
    },
    applies(body) {
      return swap(body, "```", "```plaintext").count > 0;
    },
    forward(body) {
      return swap(body, "```", "```plaintext");
    },
    reverse(body) {
      return swap(body, "```plaintext", "```").body;
    },
  };
}

function imageAbsoluteUrlConverter(ctx) {
  const prefix = `https://raw.githubusercontent.com/tim-nish/kogaki/master/theses/${ctx.slug}/`;
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const FORWARD_RE = /!\[([^\]]*)\]\((?!https?:\/\/)([^)]+)\)/g;
  const REVERSE_RE = new RegExp(`!\\[([^\\]]*)\\]\\(${escapedPrefix}([^)]+)\\)`, "g");
  return {
    name: "image-absolute-url",
    plan: false,
    applies(body) {
      return new RegExp(FORWARD_RE).test(body);
    },
    forward(body) {
      let count = 0;
      const out = body.replace(new RegExp(FORWARD_RE), (m, alt, path) => {
        count++;
        return `![${alt}](${prefix}${path})`;
      });
      return { body: out, count };
    },
    reverse(body) {
      return body.replace(new RegExp(REVERSE_RE), (m, alt, path) => `![${alt}](${path})`);
    },
  };
}

// ---------------------------------------------------------------------------
// Profiles — the frontmatter keys a platform reads, their caps, and the
// converter list. A profile is DATA; a second platform is a profile, never a
// redesign (the issue's own words).
const PROFILES = {
  "dev.to": {
    id: "dev.to",
    requiredFields: ["title", "description"],
    optionalFields: ["tags", "cover_image", "series", "canonical_url"],
    // `description`'s cap is PROVISIONAL (owner amendment 2026-09-18) —
    // revisited after the first manual publish; `title`'s 128 is Dev.to's own
    // hard cap and is not revisited on the same schedule.
    caps: { title: 128, description: 160 },
    frontmatterOrder: ["title", "description", "tags", "cover_image", "series", "canonical_url", "published"],
    converters: [imageAbsoluteUrlConverter, fencePlaintextConverter],
  },
  // THE PROFILE `zenn` (kogaki#2089): the Japanese Draft, no converter; its acts are `zennRun`, `zennVerify` and
  // `zennPublishAct`.
  zenn: { id: "zenn" },
  // THE PROFILE `substack` (kogaki#2142): a column's Draft; its acts are `SUBSTACK_ACTS`.
  substack: { id: "substack" },
};

// `--workspace` REDIRECTS THE LANE'S RUN, exactly the split `draft.mjs`'s
// `workspaceFor`/`enterWorkspace` makes: a caller naming a directory prunes
// nothing and holds it themselves, so the self-test can drive this runtime
// end to end under a scratch root without touching this repository's own
// `runs/project/`.
function enterWorkspace(args, slug) {
  if (typeof args.workspace === "string" && args.workspace !== "") {
    const ws = join(args.workspace, slug);
    mkdirSync(ws, { recursive: true });
    return ws;
  }
  return enterProjectWorkspace(slug);
}

// A PLAN'S RUN RECORD stands in the plan's own folder under runs/ (kogaki#2068), written over at each run.
function planWorkspace(planPath) {
  const runs = planRunsDir(planPath);
  if (runs.error) fail(runs.error);
  const ws = join(runs.dir, "project");
  mkdirSync(ws, { recursive: true });
  return ws;
}

function profileFor(args) {
  const name = argString(args, "profile", "a --profile is required");
  const profile = PROFILES[name];
  if (!profile) {
    fail(`no such profile \`${name}\` — declared profiles are ${Object.keys(PROFILES).join(", ")}`);
  }
  return profile;
}

// ---------------------------------------------------------------------------
// Field validation — the Harness's whole obligation over `projection.md`: that
// the required fields exist and fit their caps, and that the optional ones,
// where present, are shaped as declared. It invents no value anywhere here.
const TAG_RE = /^[A-Za-z0-9]+$/;

function validateFields(fields, profile, fieldFilePath) {
  const out = {};
  for (const key of profile.requiredFields) {
    const v = fields[key];
    if (typeof v !== "string" || v.trim() === "") {
      fail(
        `${fieldFilePath} carries no non-empty \`${key}\` — ${profile.id} requires it, and the ` +
          "Harness invents no value for a field it owns only the presence and cap of",
      );
    }
    const cap = profile.caps[key];
    if (cap && v.length > cap) {
      fail(`${fieldFilePath}'s \`${key}\` is ${v.length} character(s), over ${profile.id}'s cap of ` + `${cap}`);
    }
    out[key] = v;
  }
  if (fields.tags !== undefined) {
    const tags = fields.tags;
    if (!Array.isArray(tags)) fail(`${fieldFilePath}'s \`tags\` is not an array`);
    if (tags.length > 4) {
      fail(`${fieldFilePath} carries ${tags.length} tags — ${profile.id} allows at most 4`);
    }
    for (const t of tags) {
      if (typeof t !== "string" || !TAG_RE.test(t)) {
        fail(
          `${fieldFilePath}'s tag ${JSON.stringify(t)} is not alphanumeric — ${profile.id} tags ` +
            "carry no punctuation or spaces",
        );
      }
    }
    out.tags = tags;
  }
  for (const key of ["cover_image", "series", "canonical_url"]) {
    if (fields[key] === undefined) continue;
    if (typeof fields[key] !== "string" || fields[key].trim() === "") {
      fail(`${fieldFilePath}'s \`${key}\` is present and not a non-empty string`);
    }
    out[key] = fields[key];
  }
  return out;
}

// ---------------------------------------------------------------------------
// The Article — built once, forward, in `run`; recovered once, backward, in
// `verify`. Both read the SAME profile converter list, in opposite order,
// which is the whole of what "reverses the profile's converters" means.
// A plan's Draft takes only the converters marked `plan`: `image-absolute-url` rewrites to an address under `theses/`.
const convertersOf = (profile, ctx) => profile.converters.map((mk) => mk(ctx)).filter((c) => !ctx.plan || c.plan);

function articleText(profile, fields, body, ctx) {
  const converters = convertersOf(profile, ctx);
  let out = body;
  const fired = [];
  for (const c of converters) {
    if (!c.applies(out)) continue;
    const { body: next, count } = c.forward(out);
    out = next;
    if (count > 0) fired.push({ name: c.name, count });
  }
  const fm = ["---"];
  for (const key of profile.frontmatterOrder) {
    if (key === "published") {
      fm.push("published: false");
      continue;
    }
    if (fields[key] === undefined) continue;
    fm.push(`${key}: ${JSON.stringify(fields[key])}`);
  }
  fm.push("---");
  return { text: fm.join("\n") + "\n\n" + out + (ctx.plan ? "" : "\n"), fired };
}

function articlePath(dir, profile) {
  return join(dir, `article.${profile.id}.md`);
}

// The text below an Article's frontmatter and the blank line after it, every byte kept.
function bodyBelowFrontmatter(text, path) {
  const end = text.startsWith("---\n") ? text.indexOf("\n---\n\n", 3) : -1;
  if (end === -1) fail(`${path} opens with no frontmatter followed by a blank line`);
  return text.slice(end + "\n---\n\n".length);
}

function reverseArticleBody(profile, articleRaw, path, ctx) {
  let out = ctx.plan ? bodyBelowFrontmatter(articleRaw, path) : splitFrontmatter(articleRaw, path).body;
  const converters = convertersOf(profile, ctx);
  for (let i = converters.length - 1; i >= 0; i--) {
    out = converters[i].reverse(out);
  }
  return out;
}

// ---------------------------------------------------------------------------
function cmdRun(args) {
  const usage = "usage: project.mjs run --plan <number | series/number> | --draft <draft.reviewed.md> --profile <name>";
  const profile = profileFor(args);
  if (profile.id === "zenn") return zennRun(args);
  if (profile.id === "substack") return substackAct(args, "run");
  const draft = readSource(args, usage);
  if (draft.plan) refuseNoClosingNote(draft.dir);

  const fieldPath = join(draft.dir, "projection.md");
  const prior = readFieldFile(fieldPath);
  if (!existsSync(fieldPath)) {
    fail(
      `no field file at ${fieldPath}, beside ${draft.path} — the owner-supplied field file \`run\` reads. ` +
        "The model may draft it (see `propose`); the Harness validates it and invents nothing in " +
        "the Article from it.",
    );
  }
  const fields = validateFields(prior.fields, profile, fieldPath);

  const ctx = { slug: draft.slug, plan: draft.plan };
  for (const c of convertersOf(profile, ctx)) {
    const why = c.refusal ? c.refusal(draft.body) : null;
    if (why) fail(`${draft.path}: ${why}; no Article was written`);
  }
  const { text, fired } = articleText(profile, fields, draft.body, ctx);
  const outPath = articlePath(draft.dir, profile);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, text);

  // RECOVERABILITY, checked in the same act it is produced (the issue's own
  // acceptance instrument) — never asserted and left for a separate `verify`
  // call to discover it broken.
  const recovered = reverseArticleBody(profile, text, outPath, ctx);
  const verifyOk = recovered === draft.body;

  // Staleness is REPORTED, never marked silently (the issue's own words): the
  // prior record's source sha, if any, is what tells a re-run over a moved
  // Draft from an ordinary re-run over the same one.
  const priorShaMatch = (prior.recordBody || "").match(/\*\*Source body sha\.\*\* `([0-9a-f]{64})`/);
  const priorSha = priorShaMatch ? priorShaMatch[1] : null;
  const moved = priorSha !== null && priorSha !== draft.body_sha;

  const recordLines = [
    "## Record",
    "",
    "Rewritten by `project.mjs run` on every run — machine state, not owner prose.",
    "",
    `- **Source body sha.** \`${draft.body_sha}\``,
    `- **Profile.** \`${profile.id}\``,
    `- **Converters fired.** ${fired.length ? fired.map((f) => `\`${f.name}\` (${f.count})`).join(", ") : "none"}`,
    `- **Verify.** ${verifyOk ? "recovers the Draft body byte for byte" : "DOES NOT recover the Draft body — the run wrote an unreversible Article"}`,
    ...(prior.recordBody || "").split("\n").filter((l) => isDevtoRecordLine(l) || isSiteRecordLine(l)),
  ];
  writeFieldFile(
    fieldPath,
    fields,
    profile.frontmatterOrder.filter((k) => k !== "published"),
    recordLines.join("\n"),
  );

  // THE WORKSPACE, machine state with the review lane's own lifetime rule
  // (`runs/review/<slug>/`'s own convention): overwritten in place, keyed on
  // the slug, pruned by `src/runs.json`'s `project` lane on entry.
  const ws = draft.plan && !args.workspace ? planWorkspace(draft.plan) : enterWorkspace(args, draft.slug);
  writeFileSync(
    join(ws, "run.json"),
    JSON.stringify(
      {
        draft: draft.path,
        profile: profile.id,
        article: outPath,
        source_body_sha: draft.body_sha,
        converters_fired: fired,
        verify_ok: verifyOk,
        at: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
  );

  if (!verifyOk) {
    fail(
      `the Article at ${outPath} does not recover ${draft.path}'s body through ${profile.id}'s ` +
        "converters, reversed — a converter admitted to this profile must be reversible, and this " +
        "run found one that is not. The Article was written; do not publish it.",
    );
  }
  process.stdout.write(
    `Article: ${outPath}\n` +
      `  profile     ${profile.id}\n` +
      `  converters  ${fired.length ? fired.map((f) => `${f.name}(${f.count})`).join(", ") : "none fired"}\n` +
      `  verify      ok — recovers ${draft.path}'s body byte for byte\n` +
      (moved
        ? `  NOTE        the source Draft moved (was ${priorSha.slice(0, 16)}, now ` +
          `${draft.body_sha.slice(0, 16)}) — this run OVERWROTE the Article at ${outPath}\n`
        : ""),
  );
}

function cmdVerify(args) {
  const usage =
    "usage: project.mjs verify --plan <number | series/number> | --draft <draft.reviewed.md> --profile <name>";
  const profile = profileFor(args);
  if (profile.id === "zenn") return zennVerify(args);
  if (profile.id === "substack") return substackAct(args, "verify");
  const draft = readSource(args, usage);
  const given = draft.plan ? `--plan ${args.plan}` : `--draft ${args.draft}`;

  const outPath = articlePath(draft.dir, profile);
  if (!existsSync(outPath)) {
    fail(`no Article at ${outPath} — run \`run ${given} --profile ${profile.id}\` first`);
  }
  const raw = readFileSync(outPath, "utf8");
  const ctx = { slug: draft.slug, plan: draft.plan };
  const recovered = reverseArticleBody(profile, raw, outPath, ctx);
  if (recovered !== draft.body) {
    const draftLines = draft.body.split("\n");
    const recLines = recovered.split("\n");
    let at = 0;
    while (at < draftLines.length && at < recLines.length && draftLines[at] === recLines[at]) at++;
    fail(
      `${outPath} does not recover ${draft.path}'s body byte for byte — they first differ at ` +
        `body line ${at + 1}:\n  draft     ${JSON.stringify(draftLines[at] ?? "(end of file)")}\n` +
        `  recovered ${JSON.stringify(recLines[at] ?? "(end of file)")}`,
    );
  }
  process.stdout.write(
    `ok: ${outPath} recovers ${draft.path}'s body byte for byte, through ` + `${profile.id}'s converters reversed\n`,
  );
}

// ---------------------------------------------------------------------------
// `propose` — the one act that asks a model for anything (owner amendment
// 2026-09-18, item 2). It renders the schema and the reviewed Draft's body
// when nothing is piped in, and records a reply when one is; it validates
// presence and cap and nothing about content, exactly as `run`'s field
// validation does, because they are the same rule applied at two doors.
function cmdPropose(args) {
  const usage =
    "usage: <reply JSON on stdin> | project.mjs propose --plan <number | series/number> | --draft <draft.reviewed.md> --profile <name>";
  const profile = profileFor(args);
  if (profile.id === "substack") return substackAct(args, "propose");
  if (profile.id !== "dev.to") fail(`propose is declared for the profiles dev.to and substack\n${usage}`);
  const draft = readSource(args, usage);
  const fieldPath = join(draft.dir, "projection.md");

  const reply = readReply();
  if (reply.trim() === "") {
    process.stdout.write(
      `project.mjs propose (${profile.id}): write a Title and a Description for the Draft ` +
        `below, and reply on standard input as JSON: {"title": "...", "description": "..."}\n\n` +
        "The Harness owns only that both exist and fit their caps; their wording is yours, and " +
        "the Audience's persona and register are settled at the Brief boundary, not here.\n\n" +
        `  title        non-empty string, at most ${profile.caps.title} characters\n` +
        `  description  non-empty string, at most ${profile.caps.description} characters ` +
        "(profile-declared, provisional)\n\n" +
        `--- Draft body (${draft.slug}) ---\n${draft.body}\n`,
    );
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(reply);
  } catch (e) {
    fail(`the reply on standard input is not readable JSON (${e.message})`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    fail("the reply on standard input is not a JSON object carrying `title` and `description`");
  }
  for (const key of ["title", "description"]) {
    const v = parsed[key];
    if (typeof v !== "string" || v.trim() === "") {
      fail(
        `the reply carries no non-empty \`${key}\` — propose refuses a reply missing it and ` + "never invents a value",
      );
    }
    const cap = profile.caps[key];
    if (cap && v.length > cap) {
      fail(`the reply's \`${key}\` is ${v.length} character(s), over ${profile.id}'s cap of ${cap}`);
    }
  }
  const prior = readFieldFile(fieldPath);
  const fields = { ...prior.fields, title: parsed.title, description: parsed.description };
  writeFieldFile(
    fieldPath,
    fields,
    PROFILES[profile.id].frontmatterOrder.filter((k) => k !== "published"),
    prior.recordBody,
  );
  process.stdout.write(`projection.md: wrote title and description to ${fieldPath}\n`);
}

// ---------------------------------------------------------------------------
// `upload` and `publish` (kogaki#2078): a plan's Article on Dev.to. Each first passes `verify` over the Article as
// it stands, so what is sent is what `run` wrote from the Draft.
async function cmdDevto(args, act) {
  const usage = `usage: project.mjs ${act} --plan <number | series/number> --profile dev.to`;
  if (args.profile === "substack") refused(`${act} does not take the profile substack, which posts nothing`);
  if (args.draft !== undefined) fail(`${act} takes --plan only\n${usage}`);
  const profile = profileFor(args);
  if (act === "publish" && profile.id === "zenn") return zennPublishAct(args);
  if (profile.id !== "dev.to") fail(`${act} is declared for the profile dev.to only\n${usage}`);
  const draft = readPlanDraft(argString(args, "plan", usage));
  if (act === "upload") refuseNoClosingNote(draft.dir);
  const outPath = articlePath(draft.dir, profile);
  if (!existsSync(outPath)) fail(`no Article at ${outPath} — run \`run --plan ${args.plan} --profile dev.to\` first`);
  const raw = readFileSync(outPath, "utf8");
  if (reverseArticleBody(profile, raw, outPath, { slug: draft.slug, plan: draft.plan }) !== draft.body) {
    fail(`\`verify --plan ${args.plan} --profile dev.to\` refuses ${outPath}; nothing was sent`);
  }
  const fieldPath = join(draft.dir, "projection.md");
  const prior = readFieldFile(fieldPath);
  const article = articleFields(raw, outPath);
  const save = (recordBody) => writeFieldFile(fieldPath, prior.fields, Object.keys(prior.fields), recordBody);
  try {
    // THE WEBSITE (kogaki#2080): with a settings file, the draft names the website's page from the start, and
    // `publish` puts the article there before anything is made public.
    const settings = readSettings();
    if (settings) slugOf(settings, prior.fields.canonical_url);
    const before = async ({ isPublic }) => {
      if (!settings) return prior.recordBody;
      let recordBody = prior.recordBody;
      await toWebsite(settings, {
        planDir: draft.dir,
        files: { draft: draft.body, article: raw, fieldFile: readFileSync(fieldPath, "utf8"), recordBody },
        title: prior.fields.title,
        body: draft.body,
        canonicalUrl: prior.fields.canonical_url,
        kogakiHead: kogakiHead(),
        wait: !isPublic,
        record: (next) => {
          recordBody = next;
          save(next);
        },
      });
      return recordBody;
    };
    const out =
      act === "upload"
        ? await upload(article, prior.recordBody, save)
        : await publish(article, prior.recordBody, args.plan, before);
    save(out.recordBody);
    const what = act === "upload" ? "draft" : out.corrected ? "corrected public article" : "public article";
    process.stdout.write(`${act}: the ${what} on Dev.to is ${out.url}\n`);
  } catch (e) {
    if (e instanceof DevtoRefusal || e instanceof SiteRefusal) fail(`${act}: ${e.message}`);
    throw e;
  }
  // THE READING of the other public plans (kogaki#2088), after the publication and never undoing it.
  if (act === "publish") await readingReport(draft.dir, (text) => process.stdout.write(text));
}

// ---------------------------------------------------------------------------
// THE PROFILE `zenn` (kogaki#2089). Its source is the plan's Japanese Draft, whose structure is matched against the
// English Draft; the Article is the front matter and the Japanese Draft byte for byte.
function zennSource(args, act) {
  const usage = `usage: project.mjs ${act} --plan <number | series/number> --profile zenn`;
  if (args.draft !== undefined) fail(`${act} with the profile zenn takes --plan only\n${usage}`);
  const en = readPlanDraft(argString(args, "plan", usage));
  const jaPath = join(dirname(en.path), ZENN_DRAFT);
  if (!existsSync(jaPath)) fail(`no Japanese Draft at ${jaPath}; the maintainer or a Session writes it`);
  const ja = readFileSync(jaPath, "utf8");
  const fieldPath = join(en.dir, ZENN_FIELD_FILE);
  if (!existsSync(fieldPath)) fail(`no field file at ${fieldPath}; it holds ${ZENN_FIELDS.join(", ")}`);
  const prior = readFieldFile(fieldPath);
  return { en, ja, jaPath, fieldPath, prior, outPath: join(en.dir, ZENN_ARTICLE) };
}

function zennRun(args) {
  const src = zennSource(args, "run");
  refuseNoClosingNote(src.en.dir);
  let fields;
  try {
    fields = zennFields(src.prior.fields, src.fieldPath);
  } catch (e) {
    if (e instanceof ZennRefusal) fail(`${e.message}; nothing was written`);
    throw e;
  }
  const diff = structureDifference(src.en.body, src.ja);
  if (diff) fail(`${src.jaPath} does not match the structure of ${src.en.path}: ${diff}; nothing was written`);
  refuseRelativeImage(src.ja, src.jaPath);
  const text = zennArticle(fields, src.ja);
  writeFileSync(src.outPath, text);
  const verifyOk = bodyBelowFrontmatter(text, src.outPath) === src.ja;
  const priorEn = recordValue(src.prior.recordBody, "English Draft sha");
  const record = [
    "## Record",
    "",
    "Rewritten by `project.mjs run --profile zenn` on every run — machine state, not owner prose.",
    "",
    `- **Japanese Draft sha.** \`${sha256(src.ja)}\``,
    `- **English Draft sha.** \`${src.en.body_sha}\``,
    "- **Profile.** `zenn`",
    `- **Verify.** ${verifyOk ? "the Article's body equals the Japanese Draft byte for byte" : "the Article's body DIFFERS from the Japanese Draft"}`,
    ...src.prior.recordBody.split("\n").filter(isZennRecordLine),
  ];
  writeFieldFile(src.fieldPath, fields, ZENN_FIELDS, record.join("\n"));
  if (!verifyOk) fail(`the Article at ${src.outPath} does not hold the Japanese Draft byte for byte`);
  process.stdout.write(
    `Article: ${src.outPath}\n  profile     zenn\n  verify      ok — its body equals ${src.jaPath} byte for byte\n` +
      (priorEn !== null && priorEn !== src.en.body_sha
        ? "note: draft/draft.md changed since the last run of this profile\n"
        : ""),
  );
}

// The Article's text, where the text below its front matter equals the Japanese Draft byte for byte.
function zennVerified(src, given) {
  if (!existsSync(src.outPath)) fail(`no Article at ${src.outPath} — run \`run ${given} --profile zenn\` first`);
  const raw = readFileSync(src.outPath, "utf8");
  if (bodyBelowFrontmatter(raw, src.outPath) !== src.ja) {
    fail(`the text below the front matter of ${src.outPath} does not equal ${src.jaPath} byte for byte`);
  }
  return raw;
}

function zennVerify(args) {
  const src = zennSource(args, "verify");
  zennVerified(src, `--plan ${args.plan}`);
  process.stdout.write(`ok: the text below the front matter of ${src.outPath} equals ${src.jaPath} byte for byte\n`);
}

// The act with the profile zenn, typed by the maintainer: verify, then the articles checkout, then Zenn's page.
async function zennPublishAct(args) {
  const src = zennSource(args, "publish");
  const raw = zennVerified(src, `--plan ${args.plan}`);
  try {
    const fields = zennFields(src.prior.fields, src.fieldPath);
    const out = await zennPublish({
      name: src.en.slug,
      slug: fields.slug,
      files: { draft: src.ja, article: raw, fieldFile: readFileSync(src.fieldPath, "utf8") },
      recordBody: src.prior.recordBody,
    });
    writeFieldFile(src.fieldPath, src.prior.fields, ZENN_FIELDS, out.recordBody);
    process.stdout.write(`publish: the article on Zenn is ${out.url}${out.made ? "" : " (no commit made)"}\n`);
  } catch (e) {
    if (e instanceof ZennRefusal || e instanceof SiteRefusal) fail(`publish: ${e.message}`);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// THE PROFILE `substack` (kogaki#2142). Its source is a column's Draft; it posts nothing, and the maintainer copies the
// page `run` writes into Substack by hand (kogaki#2143).
function refused(msg) {
  process.stderr.write(`refused: ${msg}\n`);
  process.exit(1);
}

const SUBSTACK_ACTS = { run: substackRun, verify: substackVerify, propose: substackPropose, cover: substackCover };

function substackAct(args, act) {
  if (args.draft !== undefined) refused(`${act} with the profile substack takes --plan only`);
  const plan = argString(args, "plan", `usage: project.mjs ${act} --plan <number | series/number> --profile substack`);
  try {
    SUBSTACK_ACTS[act](plan);
  } catch (e) {
    if (e instanceof SubstackRefusal) refused(e.message);
    throw e;
  }
}

function substackSource(plan) {
  const draft = readPlanDraft(plan);
  const fieldPath = join(draft.dir, SUBSTACK_FIELD_FILE);
  return { draft, fieldPath, prior: readFieldFile(fieldPath), outPath: join(draft.dir, SUBSTACK_ARTICLE) };
}

function substackRun(plan) {
  const { draft, fieldPath, prior, outPath } = substackSource(plan);
  const rp = readReaderPath(draft.dir);
  if (rp.absent) refused(`${draft.plan} does not exist; nothing was written`);
  if (rp.refusals) refused(`${draft.plan}: ${rp.refusals.join("; ")}`);
  const parts = columnParts(rp, draft.body, draft.plan, draft.path);
  const title = fieldTitle(prior.fields, fieldPath);
  const work = workTitle(prior.fields, fieldPath);
  const text = substackArticle(parts, work);
  if (draftFrom(text, parts, work) !== draft.body) {
    refused(`the Draft ${draft.path} cannot be recovered from its Substack form; nothing was written`);
  }
  writeFileSync(outPath, text);
  const page = join(draft.dir, SUBSTACK_PAGE);
  writeFileSync(page, substackPage(parts, title, work));
  writeFieldFile(fieldPath, prior.fields, Object.keys(prior.fields), substackRecord(parts, draft.body_sha));
  const cover = join(draft.dir, SUBSTACK_COVER);
  process.stdout.write(
    `title: ${title}\nsubtitle: ${parts.opening}\ncover: ${existsSync(cover) ? cover : "not made"}\npage: ${page}\n`,
  );
}

function substackVerify(plan) {
  const { draft, fieldPath, prior, outPath } = substackSource(plan);
  if (!existsSync(outPath)) refused(`no Article at ${outPath} — run \`run --plan ${plan} --profile substack\` first`);
  const parts = recordedParts(prior.recordBody, fieldPath);
  if (draftFrom(readFileSync(outPath, "utf8"), parts, workTitle(prior.fields, fieldPath)) !== draft.body) {
    refused(`${outPath} does not recover ${draft.path} byte for byte`);
  }
  process.stdout.write(`ok: ${outPath} recovers ${draft.path} byte for byte\n`);
}

function substackPropose(plan) {
  const { draft, fieldPath, prior } = substackSource(plan);
  const reply = readReply();
  if (reply.trim() === "") {
    process.stdout.write(`{"title": "..."}\n\n${draft.body}`);
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(reply);
  } catch (e) {
    refused(`the reply is not readable JSON (${e.message.split("\n")[0]})`);
  }
  if (parsed === null || typeof parsed !== "object") refused("the reply is not a JSON object");
  const title = repliedTitle(parsed);
  const fields = { title: "", ...prior.fields };
  fields.title = title;
  writeFieldFile(fieldPath, fields, Object.keys(fields), prior.recordBody);
  process.stdout.write(`${SUBSTACK_FIELD_FILE}: wrote title to ${fieldPath}\n`);
}

function substackCover(plan) {
  const named = planPathOf(plan);
  if (named.error) refused(named.error);
  const dir = dirname(named.path);
  const fieldPath = join(dir, SUBSTACK_FIELD_FILE);
  const out = join(dir, SUBSTACK_COVER);
  cutCover(readFieldFile(fieldPath).fields, fieldPath, REPO, out);
  process.stdout.write(`${out}\n`);
}

// The commit the Kogaki checkout stands at, for the website file's `generated_by`.
function kogakiHead() {
  const r = spawnSync("git", ["-C", REPO, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (r.status !== 0) fail(`the Kogaki checkout ${REPO} names no commit (${(r.stderr || "").trim()})`);
  return r.stdout.trim();
}

const args = parseArgs(process.argv.slice(2));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  switch (args._cmd) {
    case "run":
      cmdRun(args);
      break;
    case "verify":
      cmdVerify(args);
      break;
    case "propose":
      cmdPropose(args);
      break;
    case "cover":
      if (profileFor(args).id !== "substack") fail("cover is declared for the profile substack only");
      substackAct(args, "cover");
      break;
    case "upload":
    case "publish":
      await cmdDevto(args, args._cmd);
      break;
    default:
      fail(
        "usage: project.mjs run|verify|propose --plan <number | series/number> | --draft <draft.reviewed.md> --profile <name>\n" +
          "       project.mjs upload|publish --plan <number | series/number> --profile dev.to\n" +
          "       project.mjs run|verify|publish --plan <number | series/number> --profile zenn\n" +
          "       project.mjs run|verify|propose|cover --plan <number | series/number> --profile substack",
      );
  }
}
