// The cases of the profile `substack` (kogaki#2142), run by checks/check-project.sh over scratch plans of a
// column's shape, with KOGAKI_PLANS_DIR naming their folder. Run from the repository root. The images are made and read with ImageMagick's `convert`; no case reaches the network.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OPENING = "A woman of 1917 answers a comment posted today.";
const COMMENT = "I still get a <smug> glow.\n\nHe wheezed & I rode on.";
const WRITTEN = ["The first written paragraph, with *tides*.", "The second written paragraph."];
const CLOSING = "The speaker is rebuilt. Her Woman as Decoration (1917) treats dress as line.";
const NOTE = "The prose was written by a program.";
const DRAFT = [OPENING, COMMENT, ...WRITTEN, CLOSING, `*${NOTE}*`].join("\n\n") + "\n";

const LEGS = [OPENING, COMMENT, ...WRITTEN, CLOSING].map((statement, i) => ({ statement, fixed: i < 2 || i === 4 }));
const legText = (l, i) =>
  `      - id: leg_${i + 1}\n        statement: ${JSON.stringify(l.statement)}\n` +
  (l.fixed ? "        fixed: true\n" : "");
const planText = (legs, closing) =>
  "move_source: fixture_source\nstretches:\n  - id: column\n    holds:\n" +
  legs.map(legText).join("") +
  (closing ? `closing_note: ${JSON.stringify(NOTE)}\n` : "");
const fieldText = (fields) => {
  const lines = Object.entries(fields).map(([k, v]) => `${k}: ${JSON.stringify(v)}\n`);
  return `---\n${lines.join("")}---\n`;
};
const WORDED = { title: "The Smug Glow" };

function substackCases({ ok, project, plans }) {
  const fieldsAt = (dir) => join(dir, "projection.substack.md");
  const articleAt = (dir) => join(dir, "article.substack.md");
  const pageAt = (dir) => join(dir, "article.substack.html");
  const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
  const act = (name, n, input) => project([name, "--plan", String(n), "--profile", "substack"], input);
  const column = (n, { legs = LEGS, closing = true, fields = WORDED } = {}) => {
    const dir = join(plans, `${n}_column`);
    mkdirSync(join(dir, "draft"), { recursive: true });
    writeFileSync(join(dir, "document-plan.yaml"), planText(legs, closing));
    writeFileSync(join(dir, "draft", "draft.md"), DRAFT);
    writeFileSync(fieldsAt(dir), fieldText(fields));
    return dir;
  };
  const isRefused = (r, ...words) =>
    r.status !== 0 && /^refused: [^\n]*\n$/.test(r.stderr) && words.every((w) => r.stderr.includes(w));

  const dir = column(900);
  const run = act("run", 900);
  const article = read(articleAt(dir));
  const record = read(fieldsAt(dir)).split("## Record")[1] ?? "";
  const quoted = "> I still get a <smug> glow.\n> \n> He wheezed & I rode on.";
  ok(
    article === `${quoted}\n\n${WRITTEN.join("\n\n")}\n\n---\n\n*${CLOSING}*\n`,
    `run with substack writes the quotation, the written paragraphs, the rule and the italics (got ${run.status}: ${run.stderr.trim()})`,
  );
  ok(
    !article.includes(OPENING) && !article.includes(NOTE) && record.includes(OPENING) && record.includes(NOTE),
    "the opening line and the closing note stand under ## Record and nowhere in the Article",
  );
  ok(
    run.stdout === `title: The Smug Glow\nsubtitle: ${OPENING}\ncover: not made\npage: ${pageAt(dir)}\n`,
    "run with substack prints its four labels in order, the opening line, `cover: not made` and the page's path",
  );
  pageCases({ ok, page: read(pageAt(dir)) });
  ok(act("verify", 900).status === 0, "verify with substack passes over the Article run wrote");
  writeFileSync(articleAt(dir), article.replace("smug", "smog"));
  ok(isRefused(act("verify", 900)), "verify with substack refuses after one character of the Article is changed");

  for (const [n, work_title, want] of [
    [901, "Woman as Decoration", "*The speaker is rebuilt. Her* Woman as Decoration *(1917) treats dress as line.*"],
    [902, "Another Book", `*${CLOSING}*`],
    [903, "rebuilt", "*The speaker is* rebuilt. *Her Woman as Decoration (1917) treats dress as line.*"],
  ]) {
    const d = column(n, { fields: { ...WORDED, work_title } });
    act("run", n);
    ok(
      read(articleAt(d)).endsWith(`\n\n---\n\n${want}\n`) && act("verify", n).status === 0,
      `with work_title ${JSON.stringify(work_title)} the closing paragraph is ${want} and verify passes`,
    );
    const html = want.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    ok(
      read(pageAt(d)).includes(`<hr>\n<p>${html}</p>\n</div>`),
      `with work_title ${JSON.stringify(work_title)} the page's last paragraph is ${html}`,
    );
  }

  const unfixed = (i) => LEGS.map((l, j) => (i === j ? { ...l, fixed: false } : l));
  for (const [n, opts, word] of [
    [904, { legs: unfixed(0) }, "first Leg"],
    [905, { legs: unfixed(1) }, "second Leg"],
    [906, { legs: unfixed(4) }, "last Leg"],
    [907, { closing: false }, "closing_note"],
    [908, { fields: {} }, "title"],
    [912, { fields: { ...WORDED, subtitle: "S" } }, "subtitle"],
  ]) {
    const d = column(n, opts);
    ok(
      isRefused(act("run", n), word) && !existsSync(articleAt(d)) && !existsSync(pageAt(d)),
      `run with substack refuses in one line naming ${word}, with no Article and no page written`,
    );
  }

  const bare = column(911);
  rmSync(join(bare, "document-plan.yaml"));
  ok(
    isRefused(act("run", 911), "document-plan.yaml") && !existsSync(articleAt(bare)),
    "run with substack refuses in one line a folder with no document-plan.yaml, naming it",
  );

  const made = column(909, { fields: { cover_top: 7 } });
  ok(
    act("propose", 909).stdout === `{"title": "..."}\n\n${DRAFT}`,
    "propose with substack and nothing piped in prints the schema and the Draft's body",
  );
  const reply = (r) => act("propose", 909, JSON.stringify(r));
  const long = reply({ title: "t".repeat(81) });
  ok(isRefused(long, "title", "81"), "propose with substack refuses a title of 81 characters");
  ok(isRefused(reply({}), "title"), "propose with substack refuses a reply with no title");
  ok(
    isRefused(reply({ title: "T", subtitle: "S" }), "subtitle"),
    "propose with substack refuses a reply holding subtitle, naming it",
  );
  ok(
    reply({ title: "t".repeat(80) }).status === 0 &&
      read(fieldsAt(made)) === fieldText({ title: "t".repeat(80), cover_top: 7 }),
    "an accepted reply puts the title in the field file and keeps the field it held",
  );

  for (const name of ["upload", "publish"]) {
    ok(isRefused(act(name, 900), "substack"), `${name} with the profile substack is refused, naming it`);
  }
  ok(
    isRefused(project(["run", "--draft", "x.md", "--profile", "substack"]), "substack", "--plan"),
    "run --draft with the profile substack is refused, naming it",
  );
  coverCases({ ok, act, column, isRefused, fieldsAt, scratch: mkdtempSync(join(plans, "..", "cover-")) });
}

// The page `run` writes (kogaki#2143), over the plan whose comment holds `<` and `&` and whose prose holds `*tides*`.
function pageCases({ ok, page }) {
  const body = [
    "<blockquote><p>I still get a &lt;smug&gt; glow.</p>\n<p>He wheezed &amp; I rode on.</p></blockquote>",
    "<p>The first written paragraph, with <em>tides</em>.</p>",
    "<p>The second written paragraph.</p>",
    "<hr>",
    `<p><em>${CLOSING}</em></p>`,
  ].join("\n");
  const boxes = [...page.matchAll(/<div class="label">(.*?)<\/div>\n<div class="box">\n(.*?)\n<\/div>/gs)];
  ok(
    JSON.stringify(boxes.map(([, label, html]) => [label, html])) ===
      JSON.stringify([
        ["Title", "<p>The Smug Glow</p>"],
        ["Subtitle", `<p>${OPENING}</p>`],
        ["Body", body],
      ]),
    "the page holds the title, the opening line and the formatted body in three labelled boxes, in order",
  );
  ok(
    page !== "" && !/<(script|link|img)\b/i.test(page) && !page.includes(NOTE),
    "the page holds no script, link or img element, and no closing note",
  );
}

function coverCases({ ok, act, column, isRefused, fieldsAt, scratch }) {
  const dir = column(910);
  const cover = join(dir, "images", "cover.jpg");
  ok(isRefused(act("cover", 910), "cover_source"), "cover with no cover_source is refused, naming it");
  const image = join(scratch, "plate.png");
  const convert = (args) => spawnSync("convert", args, { encoding: "utf8" });
  const has = convert(["-size", "400x600", "gradient:white-black", image]).status === 0;
  // A case skipped for want of `convert` is printed and counted, so the count stays at the member's floor.
  const cut = (msg, holds) => {
    if (!has) console.log(`skipped, no \`convert\` on this machine: ${msg}`);
    ok(!has || holds(), msg);
  };
  const given = (fields) => {
    writeFileSync(fieldsAt(dir), fieldText({ ...WORDED, ...fields }));
    return act("cover", 910);
  };
  cut("cover past the bottom of the image is refused, naming 1136, and writes nothing", () => {
    return isRefused(given({ cover_source: image, cover_top: 2000 }), "1136") && !existsSync(cover);
  });
  cut("cover at the largest cover_top is cut", () => given({ cover_source: image, cover_top: 1136 }).status === 0);
  cut("cover writes an image of 1456 by 1048 pixels and prints its path, and run prints that path", () => {
    const r = given({ cover_source: image, cover_top: 0 });
    const size = convert([cover, "-format", "%w %h", "info:"]).stdout;
    return r.stdout === `${cover}\n` && size === "1456 1048" && act("run", 910).stdout.includes(`\ncover: ${cover}\n`);
  });
  cut("a cover_source that is no image file is refused, naming it", () => {
    const text = join(scratch, "text.png");
    writeFileSync(text, "no image");
    return isRefused(given({ cover_source: text }), text);
  });
}

const fails = [];
let cases = 0;
const base = mkdtempSync(join(tmpdir(), "project-substack-"));
const plans = join(base, "plans");
mkdirSync(join(base, "move-sources", "fixture_source"), { recursive: true });
mkdirSync(plans);
const project = (argv, input = "") =>
  spawnSync("node", ["src/project.mjs", ...argv], {
    encoding: "utf8",
    input,
    env: { ...process.env, KOGAKI_PLANS_DIR: plans },
  });
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
try {
  substackCases({ ok, project, plans });
} finally {
  rmSync(base, { recursive: true, force: true });
}
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`project substack: ${cases} case(s) pass`);
