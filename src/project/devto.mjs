// devto — the Dev.to acts of Projection over a plan's Article (kogaki#2078): `upload` puts it on Dev.to as a
// draft, `publish` makes that draft public. `publish` is run only by a line the maintainer types; the guard is
// `.claude/hooks/gate-devto-publish.py`.
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

export const DEFAULT_KEY_FILE = join(homedir(), ".config", "kogaki", "devto-api-key");

export const keyFilePath = () => process.env.KOGAKI_DEVTO_KEY_FILE || DEFAULT_KEY_FILE;
const apiBase = () => (process.env.KOGAKI_DEVTO_API || "https://dev.to/api").replace(/\/+$/, "");

export class DevtoRefusal extends Error {}
const refuse = (msg) => {
  throw new DevtoRefusal(msg);
};

// The key is read here and nowhere else, and no message below carries it.
export function readKey() {
  const path = keyFilePath();
  if (!existsSync(path)) refuse(`no Dev.to API key file at ${path} — save the key from your Dev.to settings there`);
  const key = readFileSync(path, "utf8").trim();
  if (key === "") refuse(`the Dev.to API key file ${path} is empty — save the key from your Dev.to settings there`);
  return key;
}

async function call(key, method, path, body) {
  let res;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method,
      headers: {
        "api-key": key,
        "content-type": "application/json",
        accept: "application/vnd.forem.api-v1+json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    refuse(`${method} ${path} did not reach Dev.to (${e.message})`);
  }
  const text = await res.text();
  if (!res.ok) refuse(`${method} ${path} answered ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    refuse(`${method} ${path} answered with no readable JSON`);
  }
}

// THE READ-BACK: the author's own list, which holds drafts as well as public articles, with their Markdown.
export async function readArticle(key, id) {
  for (let page = 1; ; page++) {
    const list = await call(key, "GET", `/articles/me/all?page=${page}&per_page=1000`);
    if (!Array.isArray(list)) refuse("GET /articles/me/all answered with no list");
    const found = list.find((a) => String(a.id) === String(id));
    if (found) return found;
    if (list.length < 1000) refuse(`Dev.to holds no article ${id} among this key's articles`);
  }
}

// THE READS OF A READING (kogaki#2088): every article of this key's own list, and the comments of one article.
export async function ownArticles(key) {
  const all = [];
  for (let page = 1; ; page++) {
    const list = await call(key, "GET", `/articles/me/all?page=${page}&per_page=1000`);
    if (!Array.isArray(list)) refuse("GET /articles/me/all answered with no list");
    all.push(...list);
    if (list.length < 1000) return all;
  }
}

export async function articleComments(key, id) {
  const list = await call(key, "GET", `/comments?a_id=${encodeURIComponent(id)}`);
  if (!Array.isArray(list)) refuse(`GET /comments?a_id=${id} answered with no list`);
  return list;
}

// The Article as Dev.to receives it: its frontmatter fields and the text below them.
export function articleFields(text, path) {
  const end = text.startsWith("---\n") ? text.indexOf("\n---\n\n", 3) : -1;
  if (end === -1) refuse(`${path} opens with no frontmatter followed by a blank line`);
  const fields = {};
  for (const line of text.slice(4, end).split("\n")) {
    const m = line.match(/^([a-z_]+): (.*)$/);
    if (m) fields[m[1]] = JSON.parse(m[2]);
  }
  return { fields, body: text.slice(end + "\n---\n\n".length), sha: createHash("sha256").update(text).digest("hex") };
}

function payload(article, published) {
  const f = article.fields;
  const out = { title: f.title, description: f.description, body_markdown: article.body, published };
  if (f.tags !== undefined) out.tags = f.tags;
  if (f.canonical_url !== undefined) out.canonical_url = f.canonical_url;
  if (f.series !== undefined) out.series = f.series;
  if (f.cover_image !== undefined) out.main_image = f.cover_image;
  return { article: out };
}

const tagsOf = (remote) => {
  const t = remote.tag_list ?? remote.tags ?? [];
  return (Array.isArray(t) ? t : String(t).split(/,\s*/).filter(Boolean)).slice().sort();
};

// The first field in which the article read back differs from the Article, or null.
export function firstDifference(article, remote) {
  const f = article.fields;
  if (remote.title !== f.title) return "the title";
  if (remote.description !== f.description) return "the description";
  if (JSON.stringify(tagsOf(remote)) !== JSON.stringify((f.tags ?? []).slice().sort())) return "the tags";
  if (f.canonical_url !== undefined && remote.canonical_url !== f.canonical_url) return "the canonical address";
  if (remote.body_markdown !== article.body) return "the body";
  return null;
}

// THE RECORD's Dev.to lines in projection.md; `run` keeps every line opening with `- **Dev.to `.
const RECORD_KEYS = {
  id: "article id",
  url: "address",
  sha: "uploaded Article sha",
  uploaded_at: "uploaded at",
  public_at: "made public at",
};
export const isDevtoRecordLine = (line) => line.startsWith("- **Dev.to ");
// A reading line (kogaki#2088) is written by `publish` of another plan, and `writeRecord` keeps it.
export const isReadingLine = (line) => line.startsWith("- **Dev.to reading ");

export function readRecord(recordBody) {
  const rec = {};
  for (const [k, label] of Object.entries(RECORD_KEYS)) {
    const m = (recordBody || "").match(new RegExp(`^- \\*\\*Dev\\.to ${label}\\.\\*\\* \`([^\`]*)\`$`, "m"));
    if (m) rec[k] = m[1];
  }
  return rec;
}

export function writeRecord(recordBody, rec) {
  const kept = (recordBody || "").split("\n").filter((l) => !isDevtoRecordLine(l) || isReadingLine(l));
  while (kept.length && kept[kept.length - 1] === "") kept.pop();
  const lines = Object.entries(RECORD_KEYS)
    .filter(([k]) => rec[k] !== undefined)
    .map(([k, label]) => `- **Dev.to ${label}.** \`${rec[k]}\``);
  return [...(kept.length ? kept : ["## Record", ""]), ...lines].join("\n");
}

// Where two bodies first differ (kogaki#2082): both lengths, the position, and sixty characters of each from there.
export function bodyDifference(ours, theirs) {
  let at = 0;
  while (at < ours.length && at < theirs.length && ours[at] === theirs[at]) at++;
  const cut = (s) => JSON.stringify(s.slice(at, at + 60));
  return (
    `the Article's body is ${ours.length} characters and Dev.to's ${theirs.length}; they first differ at character ` +
    `${at}: the Article ${cut(ours)}, Dev.to ${cut(theirs)}`
  );
}

const differenceOf = (diff, article, remote) =>
  diff === "the body" ? `the body (${bodyDifference(article.body, String(remote.body_markdown ?? ""))})` : diff;

async function readBackEquals(key, id, article, recordState = "the record is unchanged") {
  const remote = await readArticle(key, id);
  const diff = firstDifference(article, remote);
  if (diff) refuse(`Dev.to returned ${differenceOf(diff, article, remote)} different from the Article; ${recordState}`);
  return remote;
}

// `upload`: the Article, which `verify` has already passed, as a draft. `record` saves the record; a created draft is
// recorded with no uploaded sha before the read-back, so a refused read-back leaves it named (kogaki#2082).
/** @param {(recordBody: string) => void} record */
export async function upload(article, recordBody, record) {
  const key = readKey();
  const rec = readRecord(recordBody);
  let sent;
  if (rec.id) {
    const remote = await readArticle(key, rec.id);
    if (remote.published) {
      refuse(
        `Dev.to article ${rec.id} is already public — upload changes only a draft; a change to a public article is ` +
          "made by `publish`, which the maintainer types",
      );
    }
    sent = await call(key, "PUT", `/articles/${rec.id}`, payload(article, false));
  } else {
    sent = await call(key, "POST", "/articles", payload(article, false));
    recordBody = writeRecord(recordBody, { id: String(sent.id), url: sent.url });
    record(recordBody);
  }
  const remote = await readBackEquals(
    key,
    sent.id,
    article,
    rec.id ? "the record is unchanged" : `the record names draft ${sent.id} and no uploaded sha`,
  );
  const next = {
    ...rec,
    id: String(sent.id),
    url: remote.url ?? sent.url,
    sha: article.sha,
    uploaded_at: new Date().toISOString(),
  };
  return { recordBody: writeRecord(recordBody, next), url: next.url };
}

async function checkCanonical(article) {
  const url = article.fields.canonical_url;
  if (url === undefined) return;
  let res;
  try {
    res = await fetch(url, { method: "GET", redirect: "follow" });
  } catch (e) {
    refuse(`the canonical address ${url} did not answer (${e.message}); nothing was made public`);
  }
  if (!res.ok) refuse(`the canonical address ${url} answered ${res.status}; nothing was made public`);
}

// `publish`: the uploaded draft made public, or a public article corrected to the Article `verify` passed. `before`,
// given whether the article is public, runs after the checks and before anything is made public, and returns the
// record (kogaki#2080).
/** @param {(state: { isPublic: boolean }) => Promise<string>} [before] */
export async function publish(article, recordBody, planNumber, before = async () => recordBody) {
  let rec = readRecord(recordBody);
  if (!rec.id) refuse("the record names no uploaded draft — run `upload` first; nothing was sent");
  if (!rec.sha) {
    refuse(
      `the record names Dev.to draft ${rec.id} with no uploaded sha, so its last upload did not read back equal — ` +
        `run \`node src/project.mjs upload --plan ${planNumber} --profile dev.to\` again; nothing was sent`,
    );
  }
  const key = readKey();
  const remote = await readArticle(key, rec.id);
  const now = new Date().toISOString();
  if (remote.published) {
    recordBody = await before({ isPublic: true });
    await checkCanonical(article);
    await call(key, "PUT", `/articles/${rec.id}`, payload(article, true));
    const back = await readBackEquals(key, rec.id, article);
    const next = { ...rec, sha: article.sha, url: back.url ?? rec.url };
    return { recordBody: writeRecord(recordBody, next), url: next.url, corrected: true };
  }
  if (rec.sha !== article.sha) {
    refuse(
      `the Article is not the one uploaded (sha ${String(rec.sha).slice(0, 16)}, now ${article.sha.slice(0, 16)}) — ` +
        `run \`node src/project.mjs upload --plan ${planNumber} --profile dev.to\` again; nothing was made public`,
    );
  }
  const diff = firstDifference(article, remote);
  if (diff) {
    refuse(
      `the draft on Dev.to holds ${differenceOf(diff, article, remote)} different from the Article; nothing was made public`,
    );
  }
  recordBody = await before({ isPublic: false });
  rec = readRecord(recordBody);
  await checkCanonical(article);
  await call(key, "PUT", `/articles/${rec.id}`, { article: { published: true } });
  const back = await readBackEquals(key, rec.id, article);
  if (!back.published) refuse(`Dev.to article ${rec.id} reads back as not public`);
  const next = { ...rec, url: back.url ?? rec.url, public_at: now };
  return { recordBody: writeRecord(recordBody, next), url: next.url, corrected: false };
}
