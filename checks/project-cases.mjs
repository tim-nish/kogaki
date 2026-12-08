// The cases of checks/check-project.sh (kogaki#2068): `node src/project.mjs` given `--plan <number>` over scratch plan
// folders this file writes under a scratch root, with KOGAKI_PLANS_DIR naming it. Run from the repository root; no
// model is called.
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

const base = mkdtempSync(join(tmpdir(), "project-"));
const PLANS = join(base, "plans");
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

// A scratch plan folder `<number>_<label>`, with its Draft and field file where given.
function plan(number, label, { draft = null, fields = null } = {}) {
  const dir = join(PLANS, `${number}_${label}`);
  mkdirSync(join(dir, "draft"), { recursive: true });
  writeFileSync(join(dir, "document-plan.yaml"), "title: A plan\n");
  if (draft !== null) writeFileSync(join(dir, "draft", "draft.md"), draft);
  if (fields !== null) writeFileSync(join(dir, "projection.md"), fields);
  return dir;
}

// THE DEV.TO ACTS (kogaki#2078), against a stand-in for the API this file starts on 127.0.0.1. No case calls dev.to.
const KEY = "scratch-key-0f3c9a";
const api = { articles: new Map(), requests: [], nextId: 100, mangleBody: false };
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
    if (url.pathname === "/page-missing") return send(404, {});
    if (req.method === "GET" && url.pathname === "/api/articles/me/all") {
      const list = url.searchParams.get("page") === "1" ? [...api.articles.values()] : [];
      return send(
        200,
        list.map((a) => ({ ...a, body_markdown: api.mangleBody ? a.body_markdown + "!" : a.body_markdown })),
      );
    }
    const a = raw ? JSON.parse(raw).article : {};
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
  ok(verify.status === 0, `verify --plan 1 passes on the Article (got ${verify.status}: ${verify.stderr.trim()})`);
  writeFileSync(articlePath, article.replace("A paragraph", "a paragraph"));
  const changed = project(["verify", "--plan", "1", "--profile", "dev.to"]);
  ok(changed.status !== 0, "verify --plan refuses after one character of the Article's body is changed");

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
  await devtoCases();
} finally {
  server.close();
  rmSync(base, { recursive: true, force: true });
}

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`project: ${cases} case(s) pass`);
