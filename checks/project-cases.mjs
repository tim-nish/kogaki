// The cases of checks/check-project.sh (kogaki#2068): `node src/project.mjs` given `--plan <number>` over scratch plan
// folders this file writes under a scratch root, with KOGAKI_PLANS_DIR naming it. Run from the repository root; no
// model is called.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { checkCheckout, SiteRefusal } from "../src/project/site.mjs";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

const base = mkdtempSync(join(tmpdir(), "project-"));
const PLANS = join(base, "plans");
// The MoveSource every scratch ReaderPath names (kogaki#2126), beside each plans root this file writes.
mkdirSync(join(base, "move-sources", "fixture_source"), { recursive: true });
const project = (argv, input = "") =>
  spawnSync("node", ["src/project.mjs", ...argv], {
    encoding: "utf8",
    input,
    env: { ...process.env, KOGAKI_PLANS_DIR: PLANS },
  });

const DRAFT = [
  "## The first heading",
  "",
  "A paragraph of the Draft, with `code` and a [link](https://example.com).",
  "",
  "## The second heading",
  "",
  "```js",
  "const x = 1;",
  "```",
  "",
].join("\n");
const FIELDS = '---\ntitle: "A title"\ndescription: "A description"\n---\n';
const FENCED = ["Text.", "", "```", "plain text", "```", "", "```js", "const x = 1;", "```", ""].join("\n");
// The text of an Article below its frontmatter and the blank line after it.
const articleFieldsBody = (path) => {
  const text = readFileSync(path, "utf8");
  return text.slice(text.indexOf("\n---\n\n", 3) + "\n---\n\n".length);
};

// A ReaderPath of one Leg, naming a closing note where `closing` is true (kogaki#2119).
const READER_PATH =
  "move_source: fixture_source\nstretches:\n  - id: one\n    title: One\n    holds:\n      - id: leg\n        statement: A statement.\n";
const readerPath = (closing) => READER_PATH + (closing ? 'closing_note: "A closing note."\n' : "");

// A scratch plan folder `<number>_<label>`, with its ReaderPath, and its Draft and field file where given.
function plan(number, label, { draft = null, fields = null, closing = true } = {}) {
  const dir = join(PLANS, `${number}_${label}`);
  mkdirSync(join(dir, "draft"), { recursive: true });
  writeFileSync(join(dir, "document-plan.yaml"), readerPath(closing));
  if (draft !== null) writeFileSync(join(dir, "draft", "draft.md"), draft);
  if (fields !== null) writeFileSync(join(dir, "projection.md"), fields);
  return dir;
}

// THE DEV.TO ACTS (kogaki#2078), against a stand-in for the API this file starts on 127.0.0.1. No case calls dev.to.
// Like Dev.to, the stand-in stores an opening fence of exactly three backticks with the label `plaintext` (kogaki#2082).
function devtoStores(body) {
  let open = null;
  return body
    .split("\n")
    .map((line) => {
      const m = line.match(/^(`{3,})(.*)$/);
      if (open === null) {
        if (!m) return line;
        open = m[1];
        return line === "```" ? "```plaintext" : line;
      }
      if (m && m[1].length >= open.length && m[2].trim() === "") open = null;
      return line;
    })
    .join("\n");
}
const KEY = "scratch-key-0f3c9a";
const api = {
  articles: new Map(),
  requests: [],
  nextId: 100,
  mangleBody: false,
  pages: new Set(),
  comments: new Map(),
  refuseComments: false,
  zennPages: new Set(),
};
const server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const url = new URL(req.url, "http://x");
    api.requests.push({ method: req.method, path: url.pathname, key: req.headers["api-key"], body: raw });
    const send = (status, obj) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    if (url.pathname === "/page-ok") return send(200, {});
    const zennPage = url.pathname.match(/^\/zenn\/me\/articles\/([a-z0-9_-]+)$/);
    if (zennPage) return send(api.zennPages.has(zennPage[1]) ? 200 : 404, {});
    if (url.pathname === "/page-missing") return send(404, {});
    const page = url.pathname.match(/^\/writing\/([a-z0-9-]+)\/$/);
    if (page) return send(api.pages.has(page[1]) ? 200 : 404, {});
    if (req.method === "GET" && url.pathname === "/api/articles/me/all") {
      const list = url.searchParams.get("page") === "1" ? [...api.articles.values()] : [];
      return send(
        200,
        list.map((a) => ({ ...a, body_markdown: api.mangleBody ? a.body_markdown + "!" : a.body_markdown })),
      );
    }
    // THE COMMENTS of an article (kogaki#2088), replies nested under `children` as Dev.to answers them.
    if (req.method === "GET" && url.pathname === "/api/comments") {
      if (api.refuseComments) return send(500, { error: "comments refused" });
      return send(200, api.comments.get(url.searchParams.get("a_id")) ?? []);
    }
    const a = raw ? JSON.parse(raw).article : {};
    if (typeof a.body_markdown === "string") a.body_markdown = devtoStores(a.body_markdown);
    const fields = (prev) => ({
      ...prev,
      ...Object.fromEntries(Object.entries(a).filter(([k]) => k !== "tags")),
      ...(a.tags ? { tag_list: a.tags } : {}),
    });
    if (req.method === "POST" && url.pathname === "/api/articles") {
      const id = api.nextId++;
      const made = fields({ id, url: `https://dev.to/me/article-${id}`, tag_list: [] });
      api.articles.set(String(id), made);
      return send(201, made);
    }
    const m = url.pathname.match(/^\/api\/articles\/(\d+)$/);
    if (req.method === "PUT" && m && api.articles.has(m[1])) {
      api.articles.set(m[1], fields(api.articles.get(m[1])));
      return send(200, api.articles.get(m[1]));
    }
    send(404, { error: "not found" });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const API = `http://127.0.0.1:${server.address().port}`;
const keyFile = join(base, "devto-api-key");

const projectAsync = (argv, env = {}) =>
  new Promise((done) => {
    const child = spawn("node", ["src/project.mjs", ...argv], {
      env: {
        ...process.env,
        KOGAKI_PLANS_DIR: PLANS,
        KOGAKI_DEVTO_API: `${API}/api`,
        KOGAKI_DEVTO_KEY_FILE: keyFile,
        KOGAKI_PUBLISH_SETTINGS: join(base, "absent-publish.json"),
        ...env,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stderr += c));
    child.on("close", (status) => done({ status, stdout, stderr }));
  });

const sends = () => api.requests.filter((r) => r.method !== "GET");
const reset = () => {
  api.requests.length = 0;
  api.mangleBody = false;
};
const recordOf = (dir) => readFileSync(join(dir, "projection.md"), "utf8");

async function devtoCases() {
  writeFileSync(keyFile, `${KEY}\n`);
  const outputs = [];
  const act = async (name, n, env) => {
    const r = await projectAsync([name, "--plan", String(n), "--profile", "dev.to"], env);
    outputs.push(r.stdout, r.stderr);
    return r;
  };
  const runPlan = (n) => project(["run", "--plan", String(n), "--profile", "dev.to"]);

  // UPLOAD with no article in the record: one create, carrying the key and published false.
  const up = plan("010", "upload", { draft: DRAFT, fields: FIELDS });
  runPlan(10);
  reset();
  const first = await act("upload", 10);
  ok(first.status === 0, `upload exits 0 on a new article (got ${first.status}: ${first.stderr.trim()})`);
  const created = sends();
  ok(
    created.length === 1 &&
      created[0].method === "POST" &&
      created[0].key === KEY &&
      JSON.parse(created[0].body).article.published === false,
    "upload sends one create request carrying the key in api-key and published false",
  );
  const rec = recordOf(up);
  const sha = createHash("sha256")
    .update(readFileSync(join(up, "article.dev.to.md"), "utf8"))
    .digest("hex");
  ok(
    rec.includes("- **Dev.to article id.** `100`") &&
      rec.includes("https://dev.to/me/article-100") &&
      rec.includes(sha),
    "the record then holds the id and address the stand-in returned and the Article's sha",
  );
  ok(first.stdout.includes("https://dev.to/me/article-100"), "upload prints the draft's address");

  // UPLOAD over a draft in the record: a change to that id, nothing created.
  reset();
  const again = await act("upload", 10);
  ok(
    again.status === 0 &&
      sends().length === 1 &&
      sends()[0].method === "PUT" &&
      sends()[0].path === "/api/articles/100",
    "upload over a draft in the record sends a change to that id and creates nothing",
  );

  // UPLOAD with a body that differs on read-back.
  const before = recordOf(up);
  writeFileSync(join(up, "draft", "draft.md"), DRAFT + "One more line.\n");
  runPlan(10);
  const beforeMangle = recordOf(up);
  reset();
  api.mangleBody = true;
  const mangled = await act("upload", 10);
  ok(
    mangled.status !== 0 && mangled.stderr.includes("the body") && recordOf(up) === beforeMangle,
    "upload refuses when the stand-in returns a different body, names the body and leaves the record",
  );
  ok(before !== beforeMangle, "the scratch Draft moved before the read-back case");

  // UPLOAD refusals that send nothing.
  plan("011", "noarticle", { draft: DRAFT, fields: FIELDS });
  reset();
  const noArticle = await act("upload", 11);
  ok(noArticle.status !== 0 && api.requests.length === 0, "upload with no Article refuses and sends nothing");
  const bad = plan("012", "badverify", { draft: DRAFT, fields: FIELDS });
  runPlan(12);
  writeFileSync(
    join(bad, "article.dev.to.md"),
    readFileSync(join(bad, "article.dev.to.md"), "utf8").replace("A paragraph", "a paragraph"),
  );
  reset();
  const badVerify = await act("upload", 12);
  ok(
    badVerify.status !== 0 && badVerify.stderr.includes("verify") && api.requests.length === 0,
    "upload over an Article that verify refuses refuses and sends nothing",
  );
  plan("013", "nokey", { draft: DRAFT, fields: FIELDS });
  runPlan(13);
  reset();
  const noKey = await act("upload", 13, { KOGAKI_DEVTO_KEY_FILE: join(base, "absent-key") });
  ok(
    noKey.status !== 0 && noKey.stderr.includes(join(base, "absent-key")) && api.requests.length === 0,
    "upload with no key file refuses naming the path and sends nothing",
  );

  // UPLOAD of a plan whose ReaderPath holds no closing_note (kogaki#2119) is refused and sends nothing.
  const unnoted = plan("061", "noclosingupload", { draft: DRAFT, fields: FIELDS });
  runPlan(61);
  writeFileSync(join(unnoted, "document-plan.yaml"), readerPath(false));
  reset();
  const noNote = await act("upload", 61);
  ok(
    noNote.status !== 0 && noNote.stderr.includes("`closing_note`") && api.requests.length === 0,
    `upload of a plan whose ReaderPath holds no closing_note is refused naming the key and sends nothing (got ${noNote.status}: ${noNote.stderr.trim()})`,
  );

  // PUBLISH refusals.
  plan("014", "noupload", { draft: DRAFT, fields: FIELDS });
  runPlan(14);
  reset();
  const noUpload = await act("publish", 14);
  ok(noUpload.status !== 0 && sends().length === 0, "publish with no upload in the record refuses and sends nothing");

  reset();
  const moved = await act("publish", 10);
  ok(
    moved.status !== 0 && moved.stderr.includes("upload --plan 10") && sends().length === 0,
    "publish after run wrote a different Article than the one uploaded refuses and names upload",
  );

  const pd = plan("015", "differs", { draft: DRAFT, fields: FIELDS });
  runPlan(15);
  await act("upload", 15);
  reset();
  api.mangleBody = true;
  const differs = await act("publish", 15);
  ok(
    differs.status !== 0 && sends().length === 0,
    "publish refuses when the stand-in's draft differs from the Article",
  );

  const canon = (path) => FIELDS.replace("---\n", "---\n").replace(/---\n$/, `canonical_url: "${API}${path}"\n---\n`);
  const missing = plan("016", "missing", { draft: DRAFT, fields: canon("/page-missing") });
  runPlan(16);
  reset();
  const up16 = await act("upload", 16);
  ok(up16.status === 0, `upload with a canonical address exits 0 (got ${up16.status}: ${up16.stderr.trim()})`);
  reset();
  const notFound = await act("publish", 16);
  ok(
    notFound.status !== 0 && notFound.stderr.includes("404") && sends().length === 0,
    `publish refuses when the canonical address answers not found and sends no change (got ${notFound.status}: ${notFound.stderr.trim()})`,
  );
  ok(!recordOf(missing).includes("made public at"), "a refused publish records no time made public");

  // PUBLISH that goes through.
  const live = plan("017", "live", { draft: DRAFT, fields: canon("/page-ok") });
  runPlan(17);
  const up17 = await act("upload", 17);
  ok(
    up17.status === 0,
    `upload of a plan with a live canonical address exits 0 (got ${up17.status}: ${up17.stderr.trim()})`,
  );
  reset();
  const pub = await act("publish", 17);
  const id17 = readFileSync(join(live, "projection.md"), "utf8").match(/article id\.\*\* `(\d+)`/)[1];
  ok(
    pub.status === 0 &&
      sends().length === 1 &&
      JSON.parse(sends()[0].body).article.published === true &&
      api.articles.get(id17).published === true,
    `publish with every check passing sends one change with published true (got ${pub.status}: ${pub.stderr.trim()})`,
  );
  ok(recordOf(live).includes("- **Dev.to made public at.**"), "the record then holds when the article was made public");

  // A PUBLIC ARTICLE: upload refuses; publish sends the current Article as one correction.
  reset();
  const upPublic = await act("upload", 17);
  ok(
    upPublic.status !== 0 && upPublic.stderr.includes("publish") && sends().length === 0,
    "upload over an article the stand-in reports as public refuses, names publish and sends no change",
  );
  writeFileSync(join(live, "draft", "draft.md"), DRAFT + "A correction.\n");
  runPlan(17);
  const newSha = createHash("sha256")
    .update(readFileSync(join(live, "article.dev.to.md"), "utf8"))
    .digest("hex");
  reset();
  const fix = await act("publish", 17);
  ok(
    fix.status === 0 &&
      sends().length === 1 &&
      JSON.parse(sends()[0].body).article.published === true &&
      JSON.parse(sends()[0].body).article.body_markdown.endsWith("A correction.\n") &&
      recordOf(live).includes(newSha),
    `publish over a public article sends the new Article as one change and records its sha (got ${fix.status}: ${fix.stderr.trim()})`,
  );
  writeFileSync(
    join(live, "article.dev.to.md"),
    readFileSync(join(live, "article.dev.to.md"), "utf8").replace("A paragraph", "a paragraph"),
  );
  reset();
  const fixBad = await act("publish", 17);
  ok(
    fixBad.status !== 0 && sends().length === 0,
    "publish over a public article with an Article verify refuses sends nothing",
  );

  // A FENCE WITH NO LABEL (kogaki#2082): the stand-in labels it, and the Article already holds that label.
  const fenced = plan("018", "fenced", { draft: FENCED, fields: FIELDS });
  runPlan(18);
  reset();
  const upFenced = await act("upload", 18);
  ok(
    upFenced.status === 0 && /- \*\*Dev\.to uploaded Article sha\.\*\* `[0-9a-f]{64}`/.test(recordOf(fenced)),
    `upload of an Article with an unlabelled fence succeeds against the labelling stand-in and records the sha (got ${upFenced.status}: ${upFenced.stderr.trim()})`,
  );

  // A CREATED DRAFT WHOSE READ-BACK DIFFERS is recorded with no uploaded sha.
  const created19 = plan("019", "created", { draft: DRAFT, fields: FIELDS });
  runPlan(19);
  reset();
  api.mangleBody = true;
  const differs19 = await act("upload", 19);
  const bodyLen = articleFieldsBody(join(created19, "article.dev.to.md")).length;
  ok(differs19.status !== 0, "upload of a new draft refuses when the stand-in returns a different body");
  ok(
    differs19.stderr.includes(`${bodyLen} characters`) &&
      differs19.stderr.includes(`${bodyLen + 1};`) &&
      differs19.stderr.includes(`at character ${bodyLen}:`) &&
      differs19.stderr.includes('the Article "", Dev.to "!"'),
    `the refusal gives both lengths, the position of the first difference and both excerpts (got ${differs19.stderr.trim()})`,
  );
  const id19 = String(api.nextId - 1);
  const rec19 = recordOf(created19);
  ok(
    rec19.includes(`- **Dev.to article id.** \`${id19}\``) &&
      rec19.includes(`https://dev.to/me/article-${id19}`) &&
      !rec19.includes("uploaded Article sha"),
    "the record then holds the id and the address the stand-in returned and no uploaded sha",
  );
  reset();
  const pubNoSha = await act("publish", 19);
  ok(
    pubNoSha.status !== 0 && pubNoSha.stderr.includes("upload --plan 19") && sends().length === 0,
    "publish over a record with an id and no uploaded sha refuses, names upload and sends no change",
  );
  reset();
  const retry19 = await act("upload", 19);
  ok(
    retry19.status === 0 &&
      sends().length === 1 &&
      sends()[0].method === "PUT" &&
      sends()[0].path === `/api/articles/${id19}`,
    `upload run again sends one change to that id and no create request (got ${retry19.status}: ${retry19.stderr.trim()})`,
  );

  // RUN keeps the Dev.to lines.
  runPlan(15);
  ok(
    recordOf(pd).includes("- **Dev.to article id.**"),
    "a run after an upload keeps the record's lines for the Dev.to article",
  );

  // THE KEY appears in no output and no file under the scratch plans.
  ok(
    !outputs.some((o) => o.includes(KEY)) && !files(PLANS).some((f) => readFileSync(f, "utf8").includes(KEY)),
    "the scratch key appears in no output and in no file under the scratch plan folder",
  );
}

// THE WEBSITE (kogaki#2080): two scratch git checkouts, each with a bare remote under the scratch root. No case
// pushes to GitHub or calls tim-nish.dev.
const sh = (dir, ...argv) => {
  const r = spawnSync("git", ["-C", dir, ...argv], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${argv.join(" ")} in ${dir}: ${r.stderr}`);
  return r.stdout.trim();
};
const HOOK_FLAG = join(base, "hook-refuses");
const pushFlag = (name) => join(base, `${name}-push-refuses`);

function makeCheckout(name, hook) {
  const remote = join(base, `${name}.git`);
  const dir = join(base, name);
  spawnSync("git", ["init", "--quiet", "--bare", remote]);
  sh(remote, "symbolic-ref", "HEAD", "refs/heads/main");
  writeFileSync(
    join(remote, "hooks", "pre-receive"),
    `#!/bin/sh\nif [ -f "${pushFlag(name)}" ]; then echo "scratch remote: this push is refused"; exit 1; fi\n`,
    { mode: 0o755 },
  );
  spawnSync("git", ["clone", "--quiet", remote, dir]);
  sh(dir, "config", "user.name", "Scratch");
  sh(dir, "config", "user.email", "scratch@example.invalid");
  sh(dir, "config", "commit.gpgsign", "false");
  sh(dir, "checkout", "--quiet", "-b", "main");
  writeFileSync(join(dir, "README.md"), `${name}\n`);
  sh(dir, "add", "README.md");
  sh(dir, "commit", "--quiet", "-m", "start");
  sh(dir, "push", "--quiet", "-u", "origin", "main");
  if (hook) {
    mkdirSync(join(dir, ".hooks"));
    writeFileSync(
      join(dir, ".hooks", "pre-commit"),
      `#!/bin/sh\nif [ -f "${HOOK_FLAG}" ]; then echo "scratch hook: this projection is refused"; exit 1; fi\n`,
      { mode: 0o755 },
    );
    writeFileSync(join(dir, ".git", "info", "exclude"), ".hooks/\n");
    sh(dir, "config", "core.hooksPath", ".hooks");
  }
  return { dir, remote };
}

function makeCheckouts() {
  const a = makeCheckout("articles", false);
  const w = makeCheckout("website", true);
  return { articles: a.dir, articlesRemote: a.remote, website: w.dir, websiteRemote: w.remote };
}

const remoteHeads = (c) => [sh(c.articlesRemote, "rev-parse", "main"), sh(c.websiteRemote, "rev-parse", "main")];

async function websiteCases(c) {
  const SITE = `${API}/writing/`;
  const settingsFile = join(base, "publish.json");
  const settings = {
    site_base: SITE,
    website_checkout: c.website,
    articles_checkout: c.articles,
    source_name: "articles",
  };
  writeFileSync(settingsFile, JSON.stringify(settings));
  const env = { KOGAKI_PUBLISH_SETTINGS: settingsFile };
  const act = (name, n, extra = {}) =>
    projectAsync([name, "--plan", String(n), "--profile", "dev.to"], { ...env, ...extra });
  const runPlan = (n) => project(["run", "--plan", String(n), "--profile", "dev.to"]);
  const withCanon = (url) => FIELDS.replace(/---\n$/, `canonical_url: "${url}"\n---\n`);
  const published = () => sends().filter((r) => JSON.parse(r.body).article.published === true);
  const remoteFile = (remote, path) =>
    spawnSync("git", ["-C", remote, "show", `main:${path}`], { encoding: "utf8" }).stdout;
  const remoteLog = (remote) => sh(remote, "log", "--format=%H %s", "main").split("\n");

  // THE SETTINGS FILE.
  const partial = join(base, "partial.json");
  writeFileSync(partial, JSON.stringify({ ...settings, site_base: undefined }));
  plan("020", "nosite", { draft: DRAFT, fields: withCanon(`${SITE}nosite/`) });
  runPlan(20);
  reset();
  const noSite = await act("upload", 20, { KOGAKI_PUBLISH_SETTINGS: partial });
  ok(
    noSite.status !== 0 && noSite.stderr.includes("site_base") && sends().length === 0,
    "a settings file without site_base is refused, the message names site_base",
  );

  // UPLOAD with a settings file.
  plan("021", "nocanon", { draft: DRAFT, fields: FIELDS });
  runPlan(21);
  reset();
  const noCanon = await act("upload", 21);
  ok(
    noCanon.status !== 0 && noCanon.stderr.includes(`${SITE}<slug>/`) && sends().length === 0,
    "upload with no canonical_url in the field file refuses, gives the form and sends nothing",
  );
  plan("022", "elsewhere", { draft: DRAFT, fields: withCanon("https://example.com/writing/elsewhere/") });
  runPlan(22);
  reset();
  const elsewhere = await act("upload", 22);
  ok(
    elsewhere.status !== 0 && sends().length === 0,
    "upload with a canonical_url under another address than site_base refuses and sends nothing",
  );
  const slug = "a-first-article";
  const live = plan("023", "site", { draft: DRAFT, fields: withCanon(`${SITE}${slug}/`) });
  runPlan(23);
  reset();
  const up = await act("upload", 23);
  ok(up.status === 0, `upload with site_base, a valid slug and / uploads (got ${up.status}: ${up.stderr.trim()})`);

  // PUBLISH refuses over an unclean checkout, writing nothing to either.
  const heads0 = remoteHeads(c);
  writeFileSync(join(c.articles, "stray.txt"), "stray\n");
  reset();
  const stray = await act("publish", 23);
  ok(
    stray.status !== 0 &&
      stray.stderr.includes(c.articles) &&
      JSON.stringify(remoteHeads(c)) === JSON.stringify(heads0) &&
      !existsSync(join(c.articles, "kogaki")) &&
      !existsSync(join(c.website, "content")) &&
      sends().length === 0,
    "publish over an untracked file in the articles checkout refuses, names it, writes nothing and sends nothing",
  );
  rmSync(join(c.articles, "stray.txt"));
  writeFileSync(join(c.website, "local.txt"), "local\n");
  sh(c.website, "add", "local.txt");
  sh(c.website, "commit", "--quiet", "-m", "a local commit");
  const localWeb = sh(c.website, "rev-parse", "--short=7", "HEAD");
  reset();
  const ahead = await act("publish", 23);
  ok(
    ahead.status !== 0 &&
      ahead.stderr.includes(c.website) &&
      ahead.stderr.includes(localWeb) &&
      ahead.stderr.includes("a local commit") &&
      JSON.stringify(remoteHeads(c)) === JSON.stringify(heads0) &&
      !existsSync(join(c.articles, "kogaki")) &&
      sends().length === 0,
    "publish with the website checkout one commit ahead by another commit refuses, names it and that commit, writes nothing and sends nothing",
  );
  sh(c.website, "reset", "--quiet", "--hard", "origin/main");

  // PUBLISH with every check passing.
  const hadContent = existsSync(join(c.website, "content"));
  api.pages.add(slug);
  reset();
  const pub = await act("publish", 23);
  ok(pub.status === 0, `publish with every check passing exits 0 (got ${pub.status}: ${pub.stderr.trim()})`);
  const aLog = remoteLog(c.articlesRemote);
  const dir = "kogaki/023_site";
  ok(
    aLog.length === 2 && aLog[0].includes("[skip ci]"),
    "the articles remote holds one new commit whose message holds [skip ci]",
  );
  ok(
    remoteFile(c.articlesRemote, `${dir}/draft.md`) === DRAFT &&
      remoteFile(c.articlesRemote, `${dir}/article.dev.to.md`) ===
        readFileSync(join(live, "article.dev.to.md"), "utf8") &&
      !remoteFile(c.articlesRemote, `${dir}/projection.md`).includes("## Record") &&
      remoteFile(c.articlesRemote, `${dir}/projection.md`).includes("canonical_url"),
    "in it the Draft, the Article and the field file with no Record heading stand under kogaki/<the plan's folder>/",
  );
  const sourceCommit = aLog[0].split(" ")[0];
  const site = remoteFile(c.websiteRemote, `content/articles/${slug}.md`);
  const front = site.split("\n---\n")[0];
  ok(
    JSON.stringify(
      front
        .split("\n")
        .slice(1)
        .map((l) => l.split(":")[0]),
    ) === JSON.stringify(["title", "slug", "source", "variant", "language", "published", "generated_by"]),
    "the website file's front matter holds the seven keys in order",
  );
  ok(
    front.includes(`source: articles@${sourceCommit}`) && /^generated_by: kogaki@[0-9a-f]{7}$/m.test(front),
    "its source names the full id of the articles commit and its generated_by is kogaki@ and seven characters",
  );
  ok(site.slice(site.indexOf("\n---\n\n") + 6) === DRAFT, "the text below the front matter equals the Draft");
  const okAt = api.requests.findIndex((r) => r.path === `/writing/${slug}/`);
  const pubAt = api.requests.findIndex(
    (r) => r.method === "PUT" && r.body && JSON.parse(r.body).article.published === true,
  );
  ok(
    okAt !== -1 && pubAt > okAt && published().length === 1,
    "the stand-in received published true only after it had answered the page's address",
  );
  const webCommit = sh(c.websiteRemote, "rev-parse", "main");
  const rec = recordOf(live);
  ok(
    rec.includes(sourceCommit) &&
      rec.includes(webCommit) &&
      rec.includes(`${SITE}${slug}/`) &&
      /- \*\*Website first published on\.\*\* `\d{4}-\d{2}-\d{2}`/.test(rec),
    "the record holds the source commit, the website's commit, the page's address and the day",
  );
  runPlan(23);
  ok(recordOf(live).includes(webCommit), "run keeps the record's website lines");

  // THE PAGE NOT ANSWERING within the limit; then the line typed again.
  const slow = "a-slow-page";
  plan("024", "slow", { draft: DRAFT, fields: withCanon(`${SITE}${slow}/`) });
  runPlan(24);
  await act("upload", 24);
  const heads1 = remoteHeads(c);
  reset();
  const late = await act("publish", 24, { KOGAKI_PUBLISH_WAIT_SECONDS: "1" });
  const heads2 = remoteHeads(c);
  ok(
    late.status !== 0 &&
      late.stderr.includes("still a draft") &&
      published().length === 0 &&
      heads2[0] !== heads1[0] &&
      heads2[1] !== heads1[1],
    `publish refuses when the page answers not found past the limit, sends nothing public, and both remotes hold new commits (got ${late.status}: ${late.stderr.trim()})`,
  );
  api.pages.add(slow);
  reset();
  const resumed = await act("publish", 24);
  ok(
    resumed.status === 0 && JSON.stringify(remoteHeads(c)) === JSON.stringify(heads2) && published().length === 1,
    `typed again with the page answering, publish makes no new commit and sends published true (got ${resumed.status}: ${resumed.stderr.trim()})`,
  );

  // THE WEBSITE'S HOOK REFUSING.
  const hooked = "a-refused-page";
  plan("025", "hooked", { draft: DRAFT, fields: withCanon(`${SITE}${hooked}/`) });
  runPlan(25);
  await act("upload", 25);
  api.pages.add(hooked);
  writeFileSync(HOOK_FLAG, "");
  reset();
  const refused = await act("publish", 25);
  ok(
    refused.status !== 0 &&
      refused.stderr.includes("scratch hook: this projection is refused") &&
      published().length === 0,
    "when the website's commit hook fails, publish stops, prints what it said and sends nothing public",
  );
  rmSync(HOOK_FLAG);
  sh(c.website, "clean", "--quiet", "-fd", "content");

  // A PUBLIC ARTICLE, corrected after `run` wrote a different Article.
  const sitePath = join(c.website, "content", "articles", `${slug}.md`);
  writeFileSync(
    sitePath,
    readFileSync(sitePath, "utf8")
      .replace(/^published: .*$/m, "published: 2000-01-02")
      .replace(/^generated_by: .*$/m, "generated_by: kogaki@0000000"),
  );
  sh(c.website, "commit", "--quiet", "-am", "set the birth record");
  sh(c.website, "push", "--quiet");
  writeFileSync(join(live, "draft", "draft.md"), DRAFT + "A correction.\n");
  runPlan(23);
  reset();
  const fix = await act("publish", 23);
  const fixed = remoteFile(c.websiteRemote, `content/articles/${slug}.md`);
  const newSource = sh(c.articlesRemote, "log", "-1", "--format=%H", "main", "--", dir);
  ok(
    fix.status === 0 &&
      newSource !== sourceCommit &&
      fixed.includes(`source: articles@${newSource}`) &&
      fixed.includes("published: 2000-01-02") &&
      fixed.includes("generated_by: kogaki@0000000") &&
      sends().length === 1,
    `publish over a public article puts a new source on the website, keeps published and generated_by, and sends one change (got ${fix.status}: ${fix.stderr.trim()})`,
  );
  ok(
    !hadContent && existsSync(sitePath),
    "a website checkout with no content/articles/ folder got the folder and the file",
  );
  await ownCommitCases(c, { SITE, act, runPlan, withCanon, published, remoteFile, remoteLog });
}

// A COMMIT PUBLISH MADE AND LEFT UNPUSHED (kogaki#2084): pushed by the line typed again; any other refused.
async function ownCommitCases(c, { SITE, act, runPlan, withCanon, published, remoteFile, remoteLog }) {
  const ready = (n, label, slug) => {
    const dir = plan(n, label, { draft: DRAFT, fields: withCanon(`${SITE}${slug}/`) });
    runPlan(Number(n));
    api.pages.add(slug);
    return dir;
  };
  const localCommits = (dir) => sh(dir, "rev-list", "--count", "HEAD");

  // The articles remote refuses the push; typed again with it accepting, the commit is pushed and published.
  const aSlug = "an-articles-push";
  ready("026", "apush", aSlug);
  await act("upload", 26);
  const before = remoteHeads(c);
  writeFileSync(pushFlag("articles"), "");
  reset();
  const refusedPush = await act("publish", 26);
  rmSync(pushFlag("articles"));
  const made = sh(c.articles, "rev-parse", "HEAD");
  ok(
    refusedPush.status !== 0 &&
      refusedPush.stderr.includes("made and not pushed") &&
      refusedPush.stderr.includes("typing the line again pushes it") &&
      JSON.stringify(remoteHeads(c)) === JSON.stringify(before) &&
      published().length === 0,
    `a refused push of the articles checkout refuses, says the commit is made and not pushed and that the line typed again pushes it (got ${refusedPush.status}: ${refusedPush.stderr.trim()})`,
  );
  const aCount = localCommits(c.articles);
  const aRemoteLen = remoteLog(c.articlesRemote).length;
  reset();
  const aResumed = await act("publish", 26);
  const aSite = remoteFile(c.websiteRemote, `content/articles/${aSlug}.md`);
  ok(
    aResumed.status === 0 &&
      aResumed.stdout.includes(made.slice(0, 7)) &&
      sh(c.articlesRemote, "rev-parse", "main") === made &&
      localCommits(c.articles) === aCount &&
      remoteLog(c.articlesRemote).length === aRemoteLen + 1 &&
      aSite.includes(`source: articles@${made}`) &&
      published().length === 1,
    `the articles checkout one unpushed commit of publish's own ahead: publish names and pushes it, makes no second commit, writes the website file whose source names it and sends published true (got ${aResumed.status}: ${aResumed.stderr.trim()})`,
  );

  // The website remote refuses the push; typed again, the commit is pushed and published.
  const wSlug = "a-website-push";
  ready("027", "wpush", wSlug);
  await act("upload", 27);
  writeFileSync(pushFlag("website"), "");
  reset();
  const wRefused = await act("publish", 27);
  rmSync(pushFlag("website"));
  const wMade = sh(c.website, "rev-parse", "HEAD");
  const wCount = localCommits(c.website);
  reset();
  const wResumed = await act("publish", 27);
  ok(
    wRefused.status !== 0 &&
      published().length === 1 &&
      wResumed.status === 0 &&
      wResumed.stdout.includes(wMade.slice(0, 7)) &&
      sh(c.websiteRemote, "rev-parse", "main") === wMade &&
      localCommits(c.website) === wCount,
    `the website checkout one unpushed commit of publish's own ahead: publish pushes it, makes no second commit and sends published true (got ${wResumed.status}: ${wResumed.stderr.trim()})`,
  );

  // Another commit ahead in the articles checkout.
  const oSlug = "an-other-commit";
  ready("028", "other", oSlug);
  await act("upload", 28);
  writeFileSync(join(c.articles, "note.txt"), "note\n");
  sh(c.articles, "add", "note.txt");
  sh(c.articles, "commit", "--quiet", "-m", "a note of my own");
  const other = sh(c.articles, "rev-parse", "--short=7", "HEAD");
  const heads3 = remoteHeads(c);
  reset();
  const otherRun = await act("publish", 28);
  ok(
    otherRun.status !== 0 &&
      otherRun.stderr.includes(other) &&
      otherRun.stderr.includes("a note of my own") &&
      JSON.stringify(remoteHeads(c)) === JSON.stringify(heads3) &&
      sends().length === 0,
    "the articles checkout one commit ahead with another message: publish refuses naming its short id and first line, pushes nothing and sends nothing",
  );
  sh(c.articles, "reset", "--quiet", "--hard", "origin/main");

  // publish's message, and a file outside the plan's folder.
  mkdirSync(join(c.articles, "kogaki", "028_other"), { recursive: true });
  writeFileSync(join(c.articles, "kogaki", "028_other", "draft.md"), DRAFT);
  writeFileSync(join(c.articles, "outside.txt"), "outside\n");
  sh(c.articles, "add", "kogaki", "outside.txt");
  sh(c.articles, "commit", "--quiet", "-m", "kogaki: plan 028_other [skip ci]");
  reset();
  const outside = await act("publish", 28);
  ok(
    outside.status !== 0 && JSON.stringify(remoteHeads(c)) === JSON.stringify(heads3) && sends().length === 0,
    "the articles checkout one commit ahead with publish's message that changes a file outside the plan's folder: publish refuses and pushes nothing",
  );
  sh(c.articles, "reset", "--quiet", "--hard", "origin/main");

  // The articles checkout one commit behind its remote.
  const other2 = join(base, "articles-other");
  spawnSync("git", ["clone", "--quiet", c.articlesRemote, other2]);
  sh(other2, "config", "user.name", "Scratch");
  sh(other2, "config", "user.email", "scratch@example.invalid");
  sh(other2, "config", "commit.gpgsign", "false");
  writeFileSync(join(other2, "elsewhere.txt"), "elsewhere\n");
  sh(other2, "add", "elsewhere.txt");
  sh(other2, "commit", "--quiet", "-m", "made elsewhere");
  sh(other2, "push", "--quiet");
  reset();
  const behindRun = await act("publish", 28);
  ok(
    behindRun.status === 0 &&
      behindRun.stdout.includes("fast-forwarded by 1 commit(s)") &&
      existsSync(join(c.articles, "elsewhere.txt")) &&
      published().length === 1,
    `the articles checkout one commit behind its remote: publish fast-forwards it and goes on (got ${behindRun.status}: ${behindRun.stderr.trim()})`,
  );
}

// A checkout behind its remote branch (kogaki#2120): \`checkCheckout\` called on scratch checkouts, each with a bare remote
// and a second clone that pushes the commits the checkout is behind by.
function checkoutCases() {
  let n = 0;
  const scratch = () => {
    n += 1;
    const { dir, remote } = makeCheckout(`behind-${n}`, false);
    const other = join(base, `behind-${n}-other`);
    spawnSync("git", ["clone", "--quiet", remote, other]);
    sh(other, "config", "user.name", "Scratch");
    sh(other, "config", "user.email", "scratch@example.invalid");
    sh(other, "config", "commit.gpgsign", "false");
    const pushRemote = (count) => {
      for (let i = 0; i < count; i += 1) {
        writeFileSync(join(other, `remote-${i}.txt`), `${i}\n`);
        sh(other, "add", `remote-${i}.txt`);
        sh(other, "commit", "--quiet", "-m", `remote ${i}`);
      }
      sh(other, "push", "--quiet");
      return sh(other, "rev-parse", "HEAD");
    };
    return { dir, pushRemote };
  };
  const call = (dir) => {
    let printed = "";
    const write = process.stdout.write;
    process.stdout.write = (s) => {
      printed += s;
      return true;
    };
    try {
      checkCheckout(dir, "scratch checkout", () => false);
      return { refused: null, printed };
    } catch (e) {
      if (!(e instanceof SiteRefusal)) throw e;
      return { refused: e.message, printed };
    } finally {
      process.stdout.write = write;
    }
  };

  const two = scratch();
  const remoteTip = two.pushRemote(2);
  const ff = call(two.dir);
  ok(
    ff.refused === null &&
      sh(two.dir, "rev-parse", "HEAD") === remoteTip &&
      ff.printed.includes(two.dir) &&
      ff.printed.includes("fast-forwarded by 2 commit(s)"),
    `a clean checkout two commits behind its remote branch is at the remote's commit after checkCheckout, the line naming the checkout and 2 (got ${ff.refused}: ${ff.printed.trim()})`,
  );

  const both = scratch();
  both.pushRemote(1);
  writeFileSync(join(both.dir, "local.txt"), "local\n");
  sh(both.dir, "add", "local.txt");
  sh(both.dir, "commit", "--quiet", "-m", "a local commit");
  const bothHead = sh(both.dir, "rev-parse", "HEAD");
  const diverged = call(both.dir);
  ok(
    diverged.refused !== null &&
      diverged.refused.includes("1 commit(s) ahead of and 1 behind") &&
      sh(both.dir, "rev-parse", "HEAD") === bothHead,
    "a checkout behind by one commit and ahead by one commit is refused and its HEAD is unchanged",
  );

  const untracked = scratch();
  untracked.pushRemote(1);
  const untrackedHead = sh(untracked.dir, "rev-parse", "HEAD");
  writeFileSync(join(untracked.dir, "stray.txt"), "stray\n");
  const stray = call(untracked.dir);
  ok(
    stray.refused !== null &&
      stray.refused.includes("uncommitted or untracked") &&
      sh(untracked.dir, "rev-parse", "HEAD") === untrackedHead,
    "a checkout behind its remote branch that holds an untracked file is refused and its HEAD is unchanged",
  );

  const level = scratch();
  const levelHead = sh(level.dir, "rev-parse", "HEAD");
  const even = call(level.dir);
  ok(
    even.refused === null && even.printed === "" && sh(level.dir, "rev-parse", "HEAD") === levelHead,
    "a checkout level with its remote branch is left as it is and prints no line",
  );
}

// THE READING (kogaki#2088): `publish` of one plan reports on the other plans public on Dev.to, under a scratch plans
// root of its own.
async function readingCases() {
  const root = join(base, "reading-plans");
  const env = { KOGAKI_PLANS_DIR: root };
  const make = (name) => {
    const dir = join(root, name);
    mkdirSync(join(dir, "draft"), { recursive: true });
    writeFileSync(join(dir, "document-plan.yaml"), readerPath(true));
    writeFileSync(join(dir, "draft", "draft.md"), DRAFT);
    writeFileSync(join(dir, "projection.md"), FIELDS);
    return dir;
  };
  const act = (name, n) => projectAsync([name, "--plan", String(n), "--profile", "dev.to"], env);
  const runPlan = (n) =>
    spawnSync("node", ["src/project.mjs", "run", "--plan", String(n), "--profile", "dev.to"], {
      encoding: "utf8",
      env: { ...process.env, KOGAKI_PLANS_DIR: root },
    });
  const today = new Date().toISOString().slice(0, 10);
  const readings = (dir) =>
    recordOf(dir)
      .split("\n")
      .filter((l) => l.startsWith("- **Dev.to reading "));

  const first = make("001_already");
  const second = make("002_next");
  runPlan(1);
  runPlan(2);
  await act("upload", 1);
  const alone = await act("publish", 1);
  ok(
    alone.status === 0 && alone.stdout.includes("status: no other plan is public on Dev.to"),
    `with one plan only, publish prints that no other plan is public on Dev.to (got ${alone.status}: ${alone.stderr.trim()})`,
  );

  const id = readRecordId(first);
  Object.assign(api.articles.get(id), {
    page_views_count: 321,
    public_reactions_count: 987654,
    positive_reactions_count: 876543,
  });
  api.comments.set(id, [
    {
      created_at: "2026-12-08T10:00:00Z",
      user: { name: "Ada Reader" },
      body_html: "<p>Clear &amp; useful.</p>",
      positive_reactions_count: 876543,
      children: [
        {
          created_at: "2026-12-09T11:00:00Z",
          user: { name: "Bo Writer" },
          body_html: "<p>Agreed &amp; thanks.</p>",
          positive_reactions_count: 987654,
          children: [],
        },
      ],
    },
  ]);
  await act("upload", 2);
  const pub = await act("publish", 2);
  const out = pub.stdout + pub.stderr;
  ok(
    pub.status === 0 &&
      out.includes("001_already") &&
      out.includes("views: 321") &&
      out.includes("comments: 2") &&
      out.includes("Ada Reader") &&
      out.includes("Bo Writer"),
    `publish of the second plan prints the first plan's folder, views 321, comments 2 and both writers (got ${pub.status}: ${out.trim()})`,
  );
  ok(
    out.includes("\n  Clear & useful.\n") && out.includes("\n    Agreed & thanks.\n") && !out.includes("<p>"),
    "both texts are printed with no tag and with `&`, the reply indented under the comment",
  );
  ok(!out.includes("987654") && !out.includes("876543"), "the output holds no count of reactions");
  ok(
    !files(base).some((f) => {
      const text = readFileSync(f, "latin1");
      return text.includes("987654") || text.includes("876543");
    }),
    "no file under the scratch root holds a count of reactions",
  );
  const lines = readings(first);
  ok(
    lines.length === 1 && lines[0].includes(today) && lines[0].includes("`321`") && lines[0].includes("`2`"),
    `the first plan's record holds one Dev.to reading line with today's day, 321 and 2 (got ${JSON.stringify(lines)})`,
  );
  ok(readings(second).length === 0, "the second plan's record holds no Dev.to reading line");
  runPlan(1);
  ok(readings(first).length === 1, "run on the first plan keeps the Dev.to reading line");

  const twice = await act("publish", 2);
  ok(
    twice.status === 0 && readings(first).length === 1,
    `publish typed again for the second plan the same day leaves one Dev.to reading line (got ${twice.status}: ${twice.stderr.trim()})`,
  );

  delete api.articles.get(id).page_views_count;
  const noViews = await act("publish", 2);
  ok(
    noViews.stdout.includes("views: not given by Dev.to") && readings(first)[0]?.includes("not given"),
    `with no page_views_count the line reads views: not given by Dev.to and the record holds not given (got ${noViews.stdout.trim()})`,
  );

  const third = make("003_third");
  runPlan(3);
  await act("upload", 3);
  api.refuseComments = true;
  const refused = await act("publish", 3);
  api.refuseComments = false;
  ok(
    refused.status === 0 &&
      /001_already\nstatus: not read \(.*500.*\)/.test(refused.stdout) &&
      recordOf(third).includes("- **Dev.to made public at.**"),
    `with the comments read refused, publish prints status: not read with the reason, the plan is public and exit is 0 (got ${refused.status}: ${refused.stdout.trim()} ${refused.stderr.trim()})`,
  );
}

// THE PROFILE ZENN (kogaki#2089): a plan's Japanese Draft, its field file `projection.zenn.md`, and `publish` into a
// scratch articles checkout with a bare remote; Zenn's page is the stand-in under `zenn_base`. No case calls zenn.dev.
const JA = [
  "## 最初の見出し",
  "",
  "下書きの段落。`code` と [リンク](https://example.com)。",
  "",
  "## 二つ目の見出し",
  "",
  "```js",
  "const x = 1;",
  "```",
  "",
].join("\n");
const ZENN_FIELDS = (over = {}) => {
  const f = { title: "題", emoji: "📝", type: "tech", topics: ["claudecode", "ai"], slug: "zenn-scratch-01", ...over };
  return (
    "---\n" +
    Object.entries(f)
      .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
      .join("\n") +
    "\n---\n"
  );
};
function zennPlan(number, label, { ja = JA, en = DRAFT, fields = ZENN_FIELDS() } = {}) {
  const dir = plan(number, label, { draft: en });
  if (ja !== null) writeFileSync(join(dir, "draft", "draft.ja.md"), ja);
  if (fields !== null) writeFileSync(join(dir, "projection.zenn.md"), fields);
  return dir;
}
const zenn = (act, n) => project([act, "--plan", String(n), "--profile", "zenn"]);

async function zennCases() {
  // RUN and VERIFY.
  const dir = zennPlan("040", "zenn");
  const first = zenn("run", 40);
  const art = existsSync(join(dir, "article.zenn.md")) ? readFileSync(join(dir, "article.zenn.md"), "utf8") : "";
  const front = art.split("\n---\n")[0].split("\n").slice(1);
  ok(
    first.status === 0 &&
      JSON.stringify(front.map((l) => l.split(":")[0])) ===
        JSON.stringify(["title", "emoji", "type", "topics", "published"]) &&
      front[4] === "published: false" &&
      articleFieldsBody(join(dir, "article.zenn.md")) === JA,
    `run with zenn writes the five front matter lines in order, published false, and the Japanese Draft below (got ${first.status}: ${first.stderr.trim()})`,
  );
  ok(zenn("verify", 40).status === 0, "verify with zenn passes over the Article run wrote");
  writeFileSync(join(dir, "article.zenn.md"), art.replace("下書き", "下書ぎ"));
  ok(zenn("verify", 40).status !== 0, "verify with zenn refuses after one character of the Article's body changes");
  const rec = readFileSync(join(dir, "projection.zenn.md"), "utf8");
  ok(
    rec.includes(createHash("sha256").update(JA).digest("hex")) &&
      rec.includes(createHash("sha256").update(DRAFT).digest("hex")) &&
      rec.includes("- **Profile.** `zenn`"),
    "the Record holds the sha of both Drafts and the profile",
  );

  // REFUSALS of run.
  const none = zennPlan("041", "noja", { ja: null });
  const noJa = zenn("run", 41);
  ok(
    noJa.status !== 0 && noJa.stderr.includes(join(none, "draft", "draft.ja.md")),
    "run with zenn refuses a plan with no Japanese Draft, naming the path",
  );
  const refusedRun = (n, label, opts, want, msg) => {
    const d = zennPlan(n, label, opts);
    const r = zenn("run", Number(n));
    ok(
      r.status !== 0 && want.every((w) => r.stderr.includes(w)) && !existsSync(join(d, "article.zenn.md")),
      `${msg} (got ${r.status}: ${r.stderr.trim()})`,
    );
  };
  refusedRun(
    "042",
    "heading",
    { ja: JA.replace("## 二つ目の見出し\n\n", "") },
    ["heading"],
    "run refuses a Japanese Draft with one heading fewer",
  );
  refusedRun(
    "043",
    "para",
    { ja: JA.replace("```js", "余分な段落。\n\n```js") },
    ["heading 2", "1 paragraph", " 2"],
    "run refuses one paragraph more under the second heading, the message holding 2 and both numbers",
  );
  refusedRun(
    "044",
    "block",
    { ja: JA.replace("const x = 1;", "const x = 2;") },
    ["code block 1"],
    "run refuses a code block that differs by one character",
  );
  refusedRun("045", "type", { fields: ZENN_FIELDS({ type: "note" }) }, ["`type`"], "run refuses the type note");
  refusedRun(
    "046",
    "topics",
    { fields: ZENN_FIELDS({ topics: ["a", "b", "c", "d", "e", "f"] }) },
    ["`topics`"],
    "run refuses six topics",
  );
  refusedRun("047", "slug", { fields: ZENN_FIELDS({ slug: "eleven-char" }) }, ["`slug`"], "run refuses a slug of 11");

  // THE NOTE after the English Draft changes with its structure kept.
  writeFileSync(join(dir, "draft", "draft.md"), DRAFT.replace("A paragraph", "One paragraph"));
  const moved = zenn("run", 40);
  ok(
    moved.status === 0 && moved.stdout.includes("note: draft/draft.md changed since the last run of this profile"),
    "after draft/draft.md changes with its structure kept, the next run prints the note",
  );
  writeFileSync(join(dir, "draft", "draft.md"), DRAFT);
  for (const act of ["propose", "upload"]) {
    const r = zenn(act, 40);
    ok(r.status !== 0 && r.stderr.includes("dev.to only"), `${act} with zenn refuses, naming dev.to`);
  }

  // PUBLISH into a scratch articles checkout.
  zenn("run", 40);
  const c = makeCheckout("zenn-articles", false);
  const settingsFile = join(base, "zenn-publish.json");
  const settings = { articles_checkout: c.dir, zenn_user: "me", zenn_base: `${API}/zenn/` };
  const pub = (extra = {}) =>
    projectAsync(["publish", "--plan", "40", "--profile", "zenn"], { KOGAKI_PUBLISH_SETTINGS: settingsFile, ...extra });
  const log = () => sh(c.remote, "log", "--format=%H %s", "main").split("\n");
  const show = (path) => spawnSync("git", ["-C", c.remote, "show", `main:${path}`], { encoding: "utf8" }).stdout;
  writeFileSync(settingsFile, JSON.stringify({ ...settings, zenn_user: undefined }));
  const noUser = await pub();
  ok(
    noUser.status !== 0 && noUser.stderr.includes("zenn_user") && log().length === 1,
    "publish with zenn refuses a settings file with no zenn_user, naming it",
  );
  writeFileSync(settingsFile, JSON.stringify(settings));
  const late = await pub({ KOGAKI_PUBLISH_WAIT_SECONDS: "1" });
  ok(
    late.status !== 0 && late.stderr.includes("The commit is pushed and the page did not answer") && log().length === 2,
    `with the page not found past the limit, publish refuses saying the commit is pushed (got ${late.status}: ${late.stderr.trim()})`,
  );
  api.zennPages.add("zenn-scratch-01");
  const done = await pub();
  const [head] = log();
  const fieldFile = readFileSync(join(dir, "projection.zenn.md"), "utf8");
  ok(
    done.status === 0 && log().length === 2 && fieldFile.includes(`${API}/zenn/me/articles/zenn-scratch-01`),
    `typed again, publish makes no commit and records the address once the page answers (got ${done.status}: ${done.stderr.trim()})`,
  );
  ok(
    head.endsWith(" kogaki: zenn 040_zenn") && !head.includes("[skip ci]"),
    "the remote holds one commit whose message is `kogaki: zenn 040_zenn`, with no [skip ci]",
  );
  ok(
    /^published: true$/m.test(show("articles/zenn-scratch-01.md")) &&
      show("kogaki/040_zenn/draft.ja.md") === JA &&
      show("kogaki/040_zenn/article.zenn.md") === readFileSync(join(dir, "article.zenn.md"), "utf8") &&
      show("kogaki/040_zenn/projection.zenn.md").includes("slug") &&
      !show("kogaki/040_zenn/projection.zenn.md").includes("## Record"),
    "the commit holds articles/<slug>.md with published true and the three files under kogaki/<plan folder>/",
  );
  ok(
    fieldFile.includes("- **Zenn slug.** `zenn-scratch-01`") &&
      fieldFile.includes(head.split(" ")[0]) &&
      /- \*\*Zenn first published on\.\*\* `\d{4}-\d{2}-\d{2}`/.test(fieldFile),
    "the Record holds the slug, the commit, the address and the day",
  );
  const again = await pub();
  ok(again.status === 0 && log().length === 2, "typed again with nothing changed, publish makes no commit");
  writeFileSync(
    join(dir, "projection.zenn.md"),
    fieldFile.replace('slug: "zenn-scratch-01"', 'slug: "zenn-scratch-02"'),
  );
  const moveSlug = await pub();
  ok(
    moveSlug.status !== 0 && moveSlug.stderr.includes("zenn-scratch-01") && log().length === 2,
    "after the field slug changes, publish refuses",
  );
}

// The Dev.to article id a plan's record holds.
const readRecordId = (dir) => (recordOf(dir).match(/^- \*\*Dev\.to article id\.\*\* `([^`]*)`$/m) || [])[1];

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)],
  );

try {
  // THE ARTICLE of a plan's Draft.
  const one = plan("001", "first", { draft: DRAFT, fields: FIELDS });
  const run = project(["run", "--plan", "1", "--profile", "dev.to"]);
  ok(run.status === 0, `run --plan 1 exits 0 (got ${run.status}: ${run.stderr.trim()})`);
  const articlePath = join(one, "article.dev.to.md");
  ok(existsSync(articlePath), "run --plan writes article.dev.to.md into the plan's folder");
  const article = existsSync(articlePath) ? readFileSync(articlePath, "utf8") : "";
  const fm = article.split("\n---\n\n")[0];
  ok(fm.includes('title: "A title"'), "the Article's frontmatter holds the title");
  ok(fm.includes('description: "A description"'), "the Article's frontmatter holds the description");
  ok(fm.includes("published: false"), "the Article's frontmatter holds published: false");
  ok(
    article.slice(article.indexOf("\n---\n\n") + 6) === DRAFT,
    "the text below the frontmatter equals the Draft byte for byte",
  );
  ok(
    !files(base).some((f) => f.endsWith("review.md")),
    "the run succeeds with no review record anywhere in the scratch folder",
  );
  ok(
    existsSync(join(base, "runs", "001_first", "project", "run.json")),
    "run.json stands in the plan's folder under runs/",
  );
  ok(
    readFileSync(join(one, "projection.md"), "utf8").includes("## Record"),
    "run writes the Record into projection.md",
  );

  // VERIFY.
  const verify = project(["verify", "--plan", "1", "--profile", "dev.to"]);
  ok(
    verify.status === 0,
    `verify --plan 1, a plan with a closing_note, recovers the Draft byte for byte (got ${verify.status}: ${verify.stderr.trim()})`,
  );
  writeFileSync(articlePath, article.replace("A paragraph", "a paragraph"));
  const changed = project(["verify", "--plan", "1", "--profile", "dev.to"]);
  ok(changed.status !== 0, "verify --plan refuses after one character of the Article's body is changed");

  // NO CLOSING NOTE (kogaki#2119): `run` is refused naming the file and the key, and writes no Article.
  const bare = plan("060", "noclosing", { draft: DRAFT, fields: FIELDS, closing: false });
  const unnoted = project(["run", "--plan", "60", "--profile", "dev.to"]);
  ok(
    unnoted.status !== 0 &&
      unnoted.stderr.includes(join(bare, "document-plan.yaml")) &&
      unnoted.stderr.includes("`closing_note`") &&
      !existsSync(join(bare, "article.dev.to.md")),
    `run --plan on a plan whose ReaderPath holds no closing_note is refused naming the file and the key, and writes no Article (got ${unnoted.status}: ${unnoted.stderr.trim()})`,
  );
  rmSync(join(bare, "document-plan.yaml"));
  const nofile = project(["run", "--plan", "60", "--profile", "dev.to"]);
  ok(
    nofile.status !== 0 && nofile.stderr.includes("`closing_note`") && !existsSync(join(bare, "article.dev.to.md")),
    `run --plan on a plan with no plan file is refused and writes no Article (got ${nofile.status}: ${nofile.stderr.trim()})`,
  );

  // THE FOLDER IN THE OLD FORM (kogaki#2134): `run` is refused in one line naming both files, and writes no Article.
  const old = plan("062", "oldform", { draft: DRAFT, fields: FIELDS });
  writeFileSync(join(old, "reader-path.yaml"), readerPath(true));
  const oldForm = project(["run", "--plan", "62", "--profile", "dev.to"]);
  ok(
    oldForm.status !== 0 &&
      oldForm.stderr.includes(`${join(old, "reader-path.yaml")} now stand in document-plan.yaml`) &&
      !existsSync(join(old, "article.dev.to.md")),
    `run --plan on a folder holding reader-path.yaml is refused naming both files, and writes no Article (got ${oldForm.status}: ${oldForm.stderr.trim()})`,
  );

  // A RELATIVE IMAGE LINK.
  const two = plan("002", "image", { draft: `${DRAFT}\n![a figure](figure.png)\n`, fields: FIELDS });
  const image = project(["run", "--plan", "2", "--profile", "dev.to"]);
  ok(image.status !== 0, "run --plan refuses a Draft holding a relative image link");
  ok(image.stderr.includes("![a figure](figure.png)"), "the refusal names the link");
  ok(!existsSync(join(two, "article.dev.to.md")), "no Article is written for a relative image link");
  plan("003", "absolute", { draft: `${DRAFT}\n![a figure](https://example.com/f.png)\n`, fields: FIELDS });
  const absolute = project(["run", "--plan", "3", "--profile", "dev.to"]);
  ok(absolute.status === 0, "run --plan passes an image link that opens with https://");

  // BOTH, OR NEITHER.
  const both = project(["run", "--plan", "1", "--draft", "x/draft.reviewed.md", "--profile", "dev.to"]);
  ok(both.status !== 0 && both.stderr.includes("not both"), "run given both --plan and --draft is refused");
  const neither = project(["run", "--profile", "dev.to"]);
  ok(neither.status !== 0 && neither.stderr.includes("--plan <number> or --draft"), "run given neither is refused");

  // NO DRAFT.
  plan("004", "nodraft", { fields: FIELDS });
  const noDraft = project(["run", "--plan", "4", "--profile", "dev.to"]);
  ok(
    noDraft.status !== 0 && noDraft.stderr.includes("node src/reader-path.mjs write --plan 4"),
    "run --plan over a plan with no Draft is refused naming the command that writes one",
  );

  // PROPOSE.
  const five = plan("005", "propose", { draft: DRAFT });
  const shown = project(["propose", "--plan", "5", "--profile", "dev.to"]);
  ok(
    shown.status === 0 && shown.stdout.includes(DRAFT),
    "propose --plan with nothing piped in prints the Draft's text",
  );
  const said = project(
    ["propose", "--plan", "5", "--profile", "dev.to"],
    JSON.stringify({ title: "Proposed", description: "Described" }),
  );
  const field = existsSync(join(five, "projection.md")) ? readFileSync(join(five, "projection.md"), "utf8") : "";
  ok(
    said.status === 0 && field.includes('title: "Proposed"') && field.includes('description: "Described"'),
    "propose --plan with a reply records the title and the description in the plan folder's field file",
  );

  // NO FIELD FILE.
  plan("006", "nofields", { draft: DRAFT });
  const noFields = project(["run", "--plan", "6", "--profile", "dev.to"]);
  ok(
    noFields.status !== 0 && noFields.stderr.includes(join(PLANS, "006_nofields", "projection.md")),
    "run --plan with no field file is refused naming the file it looked for",
  );
  // THE CODE FENCE CONVERTER (kogaki#2082).
  const fence = plan("007", "fence", { draft: FENCED, fields: FIELDS });
  const fenceRun = project(["run", "--plan", "7", "--profile", "dev.to"]);
  const fenceBody = existsSync(join(fence, "article.dev.to.md"))
    ? articleFieldsBody(join(fence, "article.dev.to.md"))
    : "";
  ok(
    fenceRun.status === 0 &&
      fenceBody === FENCED.replace("```\nplain text", "```plaintext\nplain text") &&
      fenceBody.includes("```js\nconst x = 1;\n```\n"),
    `run --plan labels the unlabelled opening fence plaintext and leaves the js block and both closing fences (got ${fenceRun.status}: ${fenceRun.stderr.trim()})`,
  );
  ok(
    readFileSync(join(fence, "projection.md"), "utf8").includes("`fence-plaintext` (1)"),
    "the record names fence-plaintext with the count 1",
  );
  const fenceVerify = project(["verify", "--plan", "7", "--profile", "dev.to"]);
  ok(fenceVerify.status === 0, `verify passes over the labelled Article (got ${fenceVerify.stderr.trim()})`);
  const prose = "## A heading\n\nA paragraph with `code` and no code block.\n";
  plan("031", "prose", { draft: prose, fields: FIELDS });
  project(["run", "--plan", "31", "--profile", "dev.to"]);
  ok(
    articleFieldsBody(join(PLANS, "031_prose", "article.dev.to.md")) === prose &&
      readFileSync(join(PLANS, "031_prose", "projection.md"), "utf8").includes("**Converters fired.** none"),
    "a Draft with no code block gives an Article equal to it byte for byte and the record names no converter",
  );
  const labelled = plan("008", "labelled", { draft: "Text.\n\n```plaintext\nx\n```\n", fields: FIELDS });
  const labelledRun = project(["run", "--plan", "8", "--profile", "dev.to"]);
  ok(
    labelledRun.status !== 0 &&
      labelledRun.stderr.includes("line 3") &&
      !existsSync(join(labelled, "article.dev.to.md")),
    "run --plan refuses a Draft whose opening fence is labelled plaintext, names its line and writes no Article",
  );
  const nested = "````md\n```\ninside\n```\n````\n";
  plan("009", "nested", { draft: nested, fields: FIELDS });
  const nestedRun = project(["run", "--plan", "9", "--profile", "dev.to"]);
  ok(
    nestedRun.status === 0 && articleFieldsBody(join(PLANS, "009_nested", "article.dev.to.md")) === nested,
    "a line of three backticks inside a block a longer fence opened is unchanged",
  );
  const three = "```\na\n```\n\n```\nb\n```\n\n```\nc\n```\n";
  plan("030", "three", { draft: three, fields: FIELDS });
  const threeRun = project(["run", "--plan", "30", "--profile", "dev.to"]);
  const threeVerify = project(["verify", "--plan", "30", "--profile", "dev.to"]);
  ok(
    threeRun.status === 0 &&
      threeVerify.status === 0 &&
      readFileSync(join(PLANS, "030_three", "projection.md"), "utf8").includes("`fence-plaintext` (3)"),
    "over three unlabelled code blocks the converter's reversal of its own output equals the Draft",
  );

  const checkouts = makeCheckouts();
  const headsBefore = remoteHeads(checkouts);
  await devtoCases();
  ok(
    JSON.stringify(remoteHeads(checkouts)) === JSON.stringify(headsBefore) &&
      !existsSync(join(checkouts.articles, "kogaki")) &&
      !existsSync(join(checkouts.website, "content")),
    "with no settings file, upload and publish write to no checkout",
  );
  await websiteCases(checkouts);
  checkoutCases();
  await readingCases();
  await zennCases();
} finally {
  server.close();
  rmSync(base, { recursive: true, force: true });
}

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`project: ${cases} case(s) pass`);
