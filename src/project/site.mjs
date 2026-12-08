// site — what `publish` writes before the Dev.to draft is made public (kogaki#2080): the plan's files committed to the
// `articles` checkout, the article committed to the website's checkout, and the wait until the website's page answers.
// The settings file is `~/.config/kogaki/publish.json`; with none, `upload` and `publish` do what kogaki#2078 says.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export const DEFAULT_SETTINGS_FILE = join(homedir(), ".config", "kogaki", "publish.json");
const settingsPath = () => process.env.KOGAKI_PUBLISH_SETTINGS || DEFAULT_SETTINGS_FILE;
const KEYS = ["site_base", "website_checkout", "articles_checkout", "source_name"];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class SiteRefusal extends Error {}
const refuse = (msg) => {
  throw new SiteRefusal(msg);
};

function git(dir, argv) {
  const r = spawnSync("git", ["-C", dir, ...argv], { encoding: "utf8" });
  return { ok: r.status === 0, out: (r.stdout || "").trim(), err: ((r.stderr || "") + (r.stdout || "")).trim() };
}

// The settings, or null when the file is absent.
export function readSettings() {
  const path = settingsPath();
  if (!existsSync(path)) return null;
  let s;
  try {
    s = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    refuse(`the settings file ${path} is not readable JSON (${e.message})`);
  }
  for (const key of KEYS) {
    if (typeof s?.[key] !== "string" || s[key].trim() === "") refuse(`the settings file ${path} holds no \`${key}\``);
  }
  for (const key of ["website_checkout", "articles_checkout"]) {
    if (!existsSync(s[key]) || !git(s[key], ["rev-parse", "--show-toplevel"]).ok) {
      refuse(`the settings file's \`${key}\` names ${s[key]}, which is no git checkout`);
    }
  }
  return s;
}

// The slug of a canonical address under `site_base`, or a refusal giving the form.
export function slugOf(settings, canonicalUrl) {
  const form = `${settings.site_base}<slug>/, the slug lowercase letters and digits in groups joined by single hyphens`;
  if (typeof canonicalUrl !== "string")
    refuse(`the field file holds no \`canonical_url\`; give one of the form ${form}`);
  const rest = canonicalUrl.startsWith(settings.site_base) ? canonicalUrl.slice(settings.site_base.length) : null;
  const slug = rest !== null && rest.endsWith("/") ? rest.slice(0, -1) : null;
  if (slug === null || !SLUG_RE.test(slug)) {
    refuse(`the field file's \`canonical_url\` ${canonicalUrl} is not of the form ${form}`);
  }
  return slug;
}

// STEP 1: a checkout with no uncommitted or untracked change, neither ahead of nor behind its remote branch.
function checkCheckout(dir, key) {
  const status = git(dir, ["status", "--porcelain"]);
  if (!status.ok) refuse(`the ${key} ${dir}: git status failed (${status.err})`);
  if (status.out !== "") refuse(`the ${key} ${dir} holds uncommitted or untracked changes:\n${status.out}`);
  const fetch = git(dir, ["fetch", "--quiet"]);
  if (!fetch.ok) refuse(`the ${key} ${dir}: the fetch failed (${fetch.err})`);
  const count = git(dir, ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]);
  if (!count.ok) refuse(`the ${key} ${dir} has no remote branch its branch follows (${count.err})`);
  const [ahead, behind] = count.out.split(/\s+/).map(Number);
  if (ahead !== 0 || behind !== 0) {
    refuse(`the ${key} ${dir} is ${ahead} commit(s) ahead of and ${behind} behind its remote branch`);
  }
}

// One commit of what changed under `path`, pushed; the commit's hook runs. Returns whether a commit was made.
function commitAndPush(dir, key, path, message) {
  const add = git(dir, ["add", "--", path]);
  if (!add.ok) refuse(`the ${key} ${dir}: git add failed (${add.err})`);
  if (git(dir, ["diff", "--cached", "--quiet", "--", path]).ok) return false;
  const commit = git(dir, ["commit", "--quiet", "-m", message, "--", path]);
  if (!commit.ok) {
    git(dir, ["reset", "--quiet", "--", path]);
    refuse(`the ${key} ${dir} refused the commit; its hook said:\n${commit.err}`);
  }
  const push = git(dir, ["push", "--quiet"]);
  if (!push.ok) refuse(`the ${key} ${dir}: the push failed (${push.err})`);
  return true;
}

// The field file's text up to its `## Record` heading.
const fieldsOnly = (text) => {
  const at = text.search(/^## Record$/m);
  return (at === -1 ? text : text.slice(0, at)).replace(/\n+$/, "\n");
};

// STEP 2: the plan's Draft, Article and field file under `kogaki/<the plan's folder name>/`; the source commit.
function writeArticles(settings, planDir, files) {
  const dir = settings.articles_checkout;
  const name = basename(planDir);
  const rel = join("kogaki", name);
  mkdirSync(join(dir, rel), { recursive: true });
  writeFileSync(join(dir, rel, "draft.md"), files.draft);
  writeFileSync(join(dir, rel, "article.dev.to.md"), files.article);
  writeFileSync(join(dir, rel, "projection.md"), fieldsOnly(files.fieldFile));
  commitAndPush(dir, "articles checkout", rel, `kogaki: plan ${name} [skip ci]`);
  const source = git(dir, ["log", "-1", "--format=%H", "--", rel]);
  if (!source.ok || source.out === "") refuse(`the articles checkout ${dir} holds no commit of ${rel}`);
  return source.out;
}

function frontValue(text, key) {
  const m = text.match(new RegExp(`^${key}: (.*)$`, "m"));
  return m ? m[1] : null;
}

const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// STEP 3: `content/articles/<slug>.md` in the website's checkout; its `published` and `generated_by` kept once set.
function writeWebsite(settings, slug, title, body, source, kogakiHead) {
  const dir = settings.website_checkout;
  const rel = join("content", "articles", `${slug}.md`);
  const path = join(dir, rel);
  const prior = existsSync(path) ? readFileSync(path, "utf8").split("\n---\n")[0] : "";
  const published = frontValue(prior, "published") ?? today();
  const generatedBy = frontValue(prior, "generated_by") ?? `kogaki@${kogakiHead.slice(0, 7)}`;
  const text = [
    "---",
    `title: ${JSON.stringify(title)}`,
    `slug: ${slug}`,
    `source: ${settings.source_name}@${source}`,
    "variant: site",
    "language: en",
    `published: ${published}`,
    `generated_by: ${generatedBy}`,
    "---",
    "",
    body,
  ].join("\n");
  mkdirSync(join(dir, "content", "articles"), { recursive: true });
  writeFileSync(path, text);
  commitAndPush(dir, "website checkout", rel, `Article ${slug} from ${settings.source_name}@${source.slice(0, 7)}`);
  const commit = git(dir, ["log", "-1", "--format=%H", "--", rel]);
  return { commit: commit.out, published };
}

// STEP 4: the canonical address asked every ten seconds until it answers with success, within the limit.
async function waitForPage(url) {
  const limit = Number(process.env.KOGAKI_PUBLISH_WAIT_SECONDS || 600) * 1000;
  const step = Math.min(10000, limit);
  const until = Date.now() + limit;
  for (;;) {
    try {
      const res = await fetch(url, { method: "GET", redirect: "follow" });
      if (res.ok) return;
    } catch {
      // A page that does not answer yet is asked again below.
    }
    if (Date.now() >= until) {
      refuse(
        `${url} did not answer with success within ${limit / 1000} s. The website file is pushed and the ` +
          "Dev.to article is still a draft; typing the line again goes on from there",
      );
    }
    await new Promise((r) => setTimeout(r, Math.min(step, Math.max(0, until - Date.now()))));
  }
}

// THE RECORD's website lines in projection.md; `run` keeps every line opening with `- **Website `.
const RECORD_KEYS = {
  source: "source commit",
  commit: "commit",
  url: "address",
  published: "first published on",
};
export const isSiteRecordLine = (line) => line.startsWith("- **Website ");

export function writeRecord(recordBody, rec) {
  const kept = (recordBody || "").split("\n").filter((l) => !isSiteRecordLine(l));
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  const lines = Object.entries(RECORD_KEYS).map(([k, label]) => `- **Website ${label}.** \`${rec[k]}\``);
  return [...(kept.length ? kept : ["## Record", ""]), ...lines].join("\n");
}

// Steps 1 to 4. `files` holds the plan's Draft, Article and field file as text; `wait` is false for a public article.
export async function toWebsite(settings, { planDir, files, title, body, canonicalUrl, kogakiHead, wait, record }) {
  const slug = slugOf(settings, canonicalUrl);
  checkCheckout(settings.articles_checkout, "articles checkout");
  checkCheckout(settings.website_checkout, "website checkout");
  const source = writeArticles(settings, planDir, files);
  const site = writeWebsite(settings, slug, title, body, source, kogakiHead);
  record(writeRecord(files.recordBody, { source, commit: site.commit, url: canonicalUrl, published: site.published }));
  if (wait) await waitForPage(canonicalUrl);
}
