// substack — the profile `substack` of Projection (kogaki#2142): a column's Draft in the form it is pasted into
// Substack in, its fields in `projection.substack.md`, its Article `article.substack.md`, the page it is copied from,
// `article.substack.html` (kogaki#2143), and its thumbnail `images/cover.jpg`. Nothing here posts.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const SUBSTACK_FIELD_FILE = "projection.substack.md";
export const SUBSTACK_ARTICLE = "article.substack.md";
export const SUBSTACK_PAGE = "article.substack.html";
export const SUBSTACK_COVER = "images/cover.jpg";
// The cap of the field a model words; it is not a limit read from Substack.
const TITLE_CAP = 80;
const COVER = { width: 1456, height: 1048 };
const RULE = "\n\n---\n\n";

export class SubstackRefusal extends Error {}
const refuse = (msg) => {
  throw new SubstackRefusal(msg);
};
const isText = (v) => typeof v === "string" && v.trim() !== "";

// The title held by `given`, which `what` names in a refusal.
function titleOf(given, what) {
  const { title } = given;
  if (!isText(title)) refuse(`${what} holds no \`title\``);
  const length = [...title].length;
  if (length > TITLE_CAP) refuse(`${what}'s \`title\` is ${length} characters long, over the cap of ${TITLE_CAP}`);
  return title;
}

// The title a field file holds. The subtitle is the Draft's opening line, so a file that words one is refused.
export function fieldTitle(fields, path) {
  if (Object.hasOwn(fields, "subtitle")) {
    refuse(`${path} holds \`subtitle\`; the subtitle is the Draft's opening line, so remove the key`);
  }
  return titleOf(fields, path);
}

// The title a reply holds, and no other key.
export function repliedTitle(reply) {
  const other = Object.keys(reply).find((key) => key !== "title");
  if (other !== undefined) refuse(`the reply holds \`${other}\`; it holds \`title\` and nothing else`);
  return titleOf(reply, "the reply");
}

// The book's title the field file names, or null where it names none.
export function workTitle(fields, path) {
  if (fields.work_title === undefined) return null;
  if (!isText(fields.work_title)) refuse(`${path}'s \`work_title\` is not a string that is not empty`);
  return fields.work_title;
}

// THE PARTS OF A COLUMN'S DRAFT, found from its plan `rp`: the first two Legs and the last are fixed, and the plan names
// a closing note. `written` is everything between the second Leg and the last.
export function columnParts(rp, draft, planPath, draftPath) {
  const { legs } = rp;
  if (!legs[0].fixed) refuse(`${planPath}: its first Leg is not fixed`);
  if (!legs[1]?.fixed) refuse(`${planPath}: its second Leg is not fixed`);
  if (!legs.at(-1).fixed) refuse(`${planPath}: its last Leg is not fixed`);
  if (legs.length < 4) refuse(`${planPath} holds no Leg between its second Leg and its last`);
  if (!rp.closing_note) refuse(`${planPath} holds no \`closing_note\``);
  const [opening, comment, closing] = [legs[0], legs[1], legs.at(-1)].map((l) => l.statement);
  const note = `*${rp.closing_note}*`;
  const head = `${opening}\n\n${comment}\n\n`;
  const tail = `\n\n${closing}\n\n${note}\n`;
  if (!draft.startsWith(head)) refuse(`${draftPath} does not begin with the first two Legs of ${planPath}`);
  if (!draft.endsWith(tail)) refuse(`${draftPath} does not end with the last Leg and the closing note of ${planPath}`);
  if (draft.length <= head.length + tail.length) refuse(`${draftPath} holds nothing between its fixed Legs`);
  return { opening, comment, written: draft.slice(head.length, -tail.length), closing, note };
}

// The closing paragraph with `italic` applied around the book's title and `roman` to the title. Spaces and marks beside
// the title stay outside the italics too: an asterisk beside a space, or between a letter and a mark, opens and closes
// no italics in Markdown.
function inItalics(text, title, italic = (s) => `*${s}*`, roman = (s) => s) {
  const at = title === null ? -1 : text.indexOf(title);
  if (at === -1) return italic(text);
  const wrap = (s) => (s === "" ? "" : italic(s));
  const [, before, left] = text.slice(0, at).match(/^(.*?)(\s*[^\s\p{L}\p{N}*]*)$/su);
  const [, right, after] = text.slice(at + title.length).match(/^([^\s\p{L}\p{N}*]*\s*)(.*)$/su);
  return wrap(before) + roman(left + title + right) + wrap(after);
}

function outOfItalics(text, title) {
  const at = title === null ? -1 : text.indexOf(title);
  if (at === -1) return text.replace(/^\*(.*)\*$/s, "$1");
  const before = text.slice(0, at).replace(/^\*(.*)\*([^*]*)$/s, "$1$2");
  const after = text.slice(at + title.length).replace(/^([^*]*)\*(.*)\*$/s, "$1$2");
  return before + title + after;
}

export function substackArticle(parts, title) {
  const quoted = parts.comment.replace(/^/gm, "> ");
  return `${quoted}\n\n${parts.written}${RULE}${inItalics(parts.closing, title)}\n`;
}

const PAGE_STYLE = `
  body { max-width: 680px; margin: 2rem auto; padding: 0 1rem; font: 18px/1.6 Georgia, serif; color: #222; }
  .label { margin: 1.5rem 0 0.25rem; font: 14px system-ui, sans-serif; color: #666; }
  .box { border: 1px solid #ccc; border-radius: 6px; padding: 0.5rem 1rem; }
  blockquote { border-left: 3px solid #999; margin: 1rem 0; padding-left: 1rem; }
`;
const escaped = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const paragraphs = (text) => text.split(/\n{2,}/);
const box = (label, html) => `<div class="label">${label}</div>\n<div class="box">\n${html}\n</div>\n`;
const p = (html) => `<p>${html}</p>`;
const em = (s) => `<em>${escaped(s)}</em>`;

// THE PAGE the maintainer copies into Substack from: a box for each of its three fields. A browser copies a box with its
// formatting, which Substack's editor keeps.
export function substackPage(parts, title, work) {
  const comment = paragraphs(parts.comment).map((t) => p(escaped(t)));
  const written = paragraphs(parts.written).map((t) =>
    p(escaped(t).replace(/(?<!\*)\*([^*\s]|[^*\s][^*]*[^*\s])\*(?!\*)/g, "<em>$1</em>")),
  );
  const closing = p(inItalics(parts.closing, work, em, escaped));
  const body = [`<blockquote>${comment.join("\n")}</blockquote>`, ...written, "<hr>", closing].join("\n");
  return (
    `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${escaped(title)}</title>\n` +
    `<style>${PAGE_STYLE}</style>\n</head>\n<body>\n` +
    box("Title", p(escaped(title))) +
    box("Subtitle", p(escaped(parts.opening))) +
    box("Body", body) +
    "</body>\n</html>\n"
  );
}

// THE DRAFT AN ARTICLE CAME FROM: the quotation, the rule and the italics taken off, and the two recorded parts put
// back; null where the Article holds no quotation or no rule.
export function draftFrom(article, { opening, note }, title) {
  const lines = article.replace(/\n$/, "").split("\n");
  const end = lines.findIndex((l) => !l.startsWith("> "));
  const rest = end < 1 ? "" : `\n${lines.slice(end).join("\n")}`;
  const rule = rest.lastIndexOf(RULE);
  if (rule === -1) return null;
  const comment = lines.slice(0, end).map((l) => l.slice(2));
  const closing = outOfItalics(rest.slice(rule + RULE.length), title);
  return `${opening}\n\n${comment.join("\n")}${rest.slice(0, rule)}\n\n${closing}\n\n${note}\n`;
}

// THE RECORD in the field file, its two parts left out written as JSON so that each stands on one line.
export function substackRecord(parts, sha) {
  return [
    "## Record",
    "",
    "Rewritten by `project.mjs run --profile substack` on every run — machine state, not owner prose.",
    "",
    `- **Source body sha.** \`${sha}\``,
    "- **Profile.** `substack`",
    `- **Opening line, left out.** ${JSON.stringify(parts.opening)}`,
    `- **Closing note, left out.** ${JSON.stringify(parts.note)}`,
    "- **Verify.** recovers the Draft body byte for byte",
  ].join("\n");
}

// The two parts a record holds, or a refusal naming the one it does not hold.
export function recordedParts(recordBody, path) {
  const part = (label) => {
    const opens = `- **${label}, left out.** `;
    const line = recordBody.split("\n").find((l) => l.startsWith(opens)) ?? "";
    try {
      return JSON.parse(line.slice(opens.length));
    } catch {
      return refuse(`the Record of ${path} holds no readable "${label}"; \`run\` writes it`);
    }
  };
  return { opening: part("Opening line"), note: part("Closing note") };
}

function convert(args) {
  const r = spawnSync("convert", args, { encoding: "utf8" });
  if (r.error) refuse(`ImageMagick's \`convert\` does not run on this machine (${r.error.message})`);
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim().split("\n")[0] };
}

// THE THUMBNAIL: the image `cover_source` names, scaled to the cover's width and cut from `cover_top` rows down.
// A path that is not absolute is read from `root`.
export function cutCover(fields, fieldPath, root, outPath) {
  if (!isText(fields.cover_source)) refuse(`${fieldPath} holds no \`cover_source\``);
  const top = fields.cover_top ?? 0;
  if (!Number.isSafeInteger(top) || top < 0) refuse(`${fieldPath}'s \`cover_top\` is not a whole number of pixels`);
  const source = resolve(root, fields.cover_source);
  const scale = [`${source}[0]`, "-resize", `${COVER.width}x`];
  const scaled = convert([...scale, "-format", "%h", "info:"]);
  if (!scaled.ok) refuse(`the \`cover_source\` ${source} is not a readable image file (${scaled.err})`);
  const largest = Number(scaled.out) - COVER.height;
  if (largest < 0) {
    refuse(`${source} is ${scaled.out} rows high at ${COVER.width} pixels wide; the cover needs ${COVER.height}`);
  }
  if (top > largest) refuse(`the \`cover_top\` ${top} runs past the bottom of ${source}; the largest is ${largest}`);
  mkdirSync(dirname(outPath), { recursive: true });
  const crop = `${COVER.width}x${COVER.height}+0+${top}`;
  const cut = convert([...scale, "-crop", crop, "+repage", "-quality", "90", outPath]);
  if (!cut.ok) refuse(`\`convert\` did not write ${outPath} (${cut.err})`);
}
