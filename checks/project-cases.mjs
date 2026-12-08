// The cases of checks/check-project.sh (kogaki#2068): `node src/project.mjs` given `--plan <number>` over scratch plan
// folders this file writes under a scratch root, with KOGAKI_PLANS_DIR naming it. Run from the repository root; no
// model is called.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
} finally {
  rmSync(base, { recursive: true, force: true });
}

if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`project: ${cases} case(s) pass`);
