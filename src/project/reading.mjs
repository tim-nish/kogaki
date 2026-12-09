// reading — the report `publish` of the profile dev.to prints on every other plan public on Dev.to, and the line it
// writes into each such plan's record (kogaki#2088). It reads of an article `id`, `title` and `page_views_count`, and of
// a comment `created_at`, `user.name`, `body_html` and `children`, and nothing else.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { planFolders } from "../document-plan/place.mjs";
import { articleComments, isReadingLine, ownArticles, readKey, readRecord } from "./devto.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// A comment's `body_html` as text: its tags taken out and its character references decoded.
export function commentText(html) {
  return String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, ref) => {
      if (ref[0] === "#") {
        const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[ref.toLowerCase()] ?? m;
    })
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .join("\n");
}

// The comments and replies as lines, a reply indented under the comment it answers; and how many there are.
function commentLines(comments, depth = 0) {
  const pad = "  ".repeat(depth);
  let count = 0;
  const lines = [];
  for (const c of comments) {
    count += 1;
    const name = c.user && typeof c.user.name === "string" ? c.user.name : "(no name)";
    const day = typeof c.created_at === "string" ? c.created_at.slice(0, 10) : "(no day)";
    lines.push(`${pad}- ${name}, ${day}`);
    for (const l of commentText(c.body_html).split("\n")) if (l !== "") lines.push(`${pad}  ${l}`);
    const below = commentLines(Array.isArray(c.children) ? c.children : [], depth + 1);
    count += below.count;
    lines.push(...below.lines);
  }
  return { lines, count };
}

// The plans under plans/ whose record holds a Dev.to article id and the time it was made public, the named one left out.
function publicPlans(excludeDir) {
  const out = [];
  for (const f of planFolders()) {
    if (resolve(f.dir) === resolve(excludeDir)) continue;
    const path = join(f.dir, "projection.md");
    if (!existsSync(path)) continue;
    const rec = readRecord(readFileSync(path, "utf8"));
    if (rec.id && rec.public_at) out.push({ name: basename(f.dir), path, id: rec.id, publicAt: rec.public_at });
  }
  return out;
}

// One plan's record gains `- **Dev.to reading <day>.**`, replacing a line of the same day.
function recordReading(path, day, views, comments) {
  const line = `- **Dev.to reading ${day}.** views \`${views ?? "not given"}\`, comments \`${comments}\``;
  const lines = readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => !(isReadingLine(l) && l.startsWith(`- **Dev.to reading ${day}.**`)));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  writeFileSync(path, [...lines, line].join("\n") + "\n");
}

// THE REPORT, printed through `print`. A read that fails is printed for its plan and never thrown.
/** @param {string} excludeDir @param {(text: string) => void} print */
export async function readingReport(excludeDir, print, now = new Date()) {
  let plans;
  try {
    plans = publicPlans(excludeDir);
  } catch (e) {
    print(`status: not read (${e.message})\n`);
    return;
  }
  if (!plans.length) {
    print("status: no other plan is public on Dev.to\n");
    return;
  }
  const day = now.toISOString().slice(0, 10);
  let list = null;
  for (const p of plans) {
    try {
      const key = readKey();
      if (list === null) list = await ownArticles(key);
      const entry = list.find((a) => String(a.id) === String(p.id));
      if (!entry) throw new Error(`Dev.to holds no article ${p.id} among this key's articles`);
      const title = typeof entry.title === "string" ? entry.title : "(no title)";
      const views = Number.isFinite(entry.page_views_count) ? entry.page_views_count : null;
      const { lines, count } = commentLines(await articleComments(key, entry.id));
      const days = Math.floor((now.getTime() - Date.parse(p.publicAt)) / DAY_MS);
      print(
        [
          `${p.name}: ${title}, public for ${Number.isFinite(days) ? days : "?"} day(s)`,
          `views: ${views ?? "not given by Dev.to"}`,
          `comments: ${count}`,
          ...lines,
        ].join("\n") + "\n",
      );
      recordReading(p.path, day, views, count);
    } catch (e) {
      print(`${p.name}\nstatus: not read (${e.message})\n`);
    }
  }
}
