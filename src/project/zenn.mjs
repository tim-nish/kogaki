// zenn — the profile `zenn` of Projection (kogaki#2089): a plan's Japanese Draft `draft/draft.ja.md`, its fields in
// `projection.zenn.md`, its Article `article.zenn.md`, and `publish`, which writes the article into `articles/` of the
// articles checkout, where Zenn reads it on every push whose message holds no `[skip ci]`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkCheckout, commitAndPush, fieldsOnly, git, pushOwn, settingsPath, today, waitForPage } from "./site.mjs";

export const ZENN_FIELD_FILE = "projection.zenn.md";
export const ZENN_ARTICLE = "article.zenn.md";
export const ZENN_DRAFT = "draft.ja.md";
// The field file's keys in the order it is written; the Article's front matter holds the first four.
export const ZENN_FIELDS = ["title", "emoji", "type", "topics", "slug"];
const SLUG_RE = /^[a-z0-9_-]{12,50}$/;
const DEFAULT_BASE = "https://zenn.dev/";

export class ZennRefusal extends Error {}
const refuse = (msg) => {
  throw new ZennRefusal(msg);
};

const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

// The five fields, each refused by name where it is absent or outside its form.
export function zennFields(fields, path) {
  const form = {
    title: [nonEmpty, "a string that is not empty"],
    emoji: [nonEmpty, "a string that is not empty"],
    type: [(v) => v === "tech" || v === "idea", '"tech" or "idea"'],
    topics: [
      (v) => Array.isArray(v) && v.length >= 1 && v.length <= 5 && v.every(nonEmpty),
      "a list of 1 to 5 strings, none empty",
    ],
    slug: [(v) => typeof v === "string" && SLUG_RE.test(v), "12 to 50 characters of a-z, 0-9, - and _"],
  };
  for (const key of ZENN_FIELDS) {
    const [fits, what] = form[key];
    if (fields[key] === undefined) refuse(`${path} holds no \`${key}\`; it is ${what}`);
    if (!fits(fields[key])) refuse(`${path}'s \`${key}\` ${JSON.stringify(fields[key])} is not ${what}`);
  }
  return Object.fromEntries(ZENN_FIELDS.map((k) => [k, fields[k]]));
}

// The Article: the front matter, `published: false` last, then the Japanese Draft byte for byte.
export function zennArticle(fields, ja) {
  const fm = ZENN_FIELDS.slice(0, 4).map((k) => `${k}: ${JSON.stringify(fields[k])}`);
  return ["---", ...fm, "published: false", "---", ""].join("\n") + "\n" + ja;
}

// THE RECORD's Zenn lines in projection.zenn.md; `run` keeps every line opening with `- **Zenn `.
const RECORD_KEYS = { slug: "slug", commit: "commit", url: "address", published: "first published on" };
export const isZennRecordLine = (line) => line.startsWith("- **Zenn ");
export function recordValue(recordBody, label) {
  const m = (recordBody || "").match(new RegExp("^- \\*\\*" + label + "\\.\\*\\* `([^`]*)`$", "m"));
  return m ? m[1] : null;
}

function writeZennRecord(recordBody, rec) {
  const kept = (recordBody || "").split("\n").filter((l) => !isZennRecordLine(l));
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  const lines = Object.entries(RECORD_KEYS).map(([k, label]) => `- **Zenn ${label}.** \`${rec[k]}\``);
  return [...(kept.length ? kept : ["## Record", ""]), ...lines].join("\n");
}

// The settings `publish` reads for Zenn: `articles_checkout` and `zenn_user`, and `zenn_base` where given.
function zennSettings() {
  const path = settingsPath();
  if (!existsSync(path)) refuse(`no settings file at ${path}; it names \`articles_checkout\` and \`zenn_user\``);
  let s;
  try {
    s = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    refuse(`the settings file ${path} is not readable JSON (${e.message})`);
  }
  for (const key of ["articles_checkout", "zenn_user"]) {
    if (!nonEmpty(s?.[key])) refuse(`the settings file ${path} holds no \`${key}\``);
  }
  if (s.zenn_base !== undefined && !nonEmpty(s.zenn_base)) refuse(`the settings file's \`zenn_base\` is not a string`);
  if (!existsSync(s.articles_checkout) || !git(s.articles_checkout, ["rev-parse", "--show-toplevel"]).ok) {
    refuse(`the settings file's \`articles_checkout\` names ${s.articles_checkout}, which is no git checkout`);
  }
  return { dir: s.articles_checkout, user: s.zenn_user, base: s.zenn_base ?? DEFAULT_BASE };
}

// `publish --profile zenn`: one commit of `articles/<slug>.md` and the plan's files under `kogaki/<name>/`, pushed,
// then the wait until Zenn's page answers. `files` holds the Japanese Draft, the Article and the field file as text.
export async function zennPublish({ name, slug, files, recordBody }) {
  const s = zennSettings();
  const recorded = recordValue(recordBody, "Zenn slug");
  if (recorded !== null && recorded !== slug) {
    refuse(
      `the Record names the Zenn slug ${recorded} and the field \`slug\` is ${slug}; an article public on Zenn keeps its slug`,
    );
  }
  const articleRel = `articles/${slug}.md`;
  const planRel = `kogaki/${name}`;
  const message = `kogaki: zenn ${name}`;
  const own = (m, paths) => m === message && paths.every((p) => p === articleRel || p.startsWith(`${planRel}/`));
  pushOwn(checkCheckout(s.dir, "articles checkout", own));
  mkdirSync(join(s.dir, "articles"), { recursive: true });
  mkdirSync(join(s.dir, planRel), { recursive: true });
  writeFileSync(join(s.dir, articleRel), files.article.replace(/^published: false$/m, "published: true"));
  writeFileSync(join(s.dir, planRel, ZENN_DRAFT), files.draft);
  writeFileSync(join(s.dir, planRel, ZENN_ARTICLE), files.article);
  writeFileSync(join(s.dir, planRel, ZENN_FIELD_FILE), fieldsOnly(files.fieldFile));
  const made = commitAndPush(s.dir, "articles checkout", [articleRel, planRel], message);
  const commit = git(s.dir, ["log", "-1", "--format=%H", "--", articleRel, planRel]).out;
  const url = `${s.base}${s.user}/articles/${slug}`;
  await waitForPage(url, "The commit is pushed and the page did not answer; typing the line again waits again");
  const published = recordValue(recordBody, "Zenn first published on") ?? today();
  return { url, made, recordBody: writeZennRecord(recordBody, { slug, commit, url, published }) };
}
