// page-holds <page> <dir> <check> : prints a line per mismatch between a tutorial page and what check prints,
// and exits 1 on any.
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const [page, dir, check] = process.argv.slice(2);
const lines = fs.readFileSync(page, "utf8").split("\n");
let bad = 0,
  blocks = 0;
const say = (s) => {
  console.log(s);
  bad++;
};
if (lines.length > 300) say(`${page}: ${lines.length} lines, over 300`);
const record = JSON.parse(fs.readFileSync(`${dir}/record.json`, "utf8"));
for (const t of record.texts) {
  const n = t.text.split(/(?<=[.!?])\s+/).filter((s) => s.trim()).length;
  if (n > 3) say(`${dir}: a worked text of ${n} sentences, over 3`);
}
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^```check (\S+)$/);
  if (!m) continue;
  blocks++;
  const want = [];
  while (lines[++i] !== "```") want.push(lines[i]);
  const got = spawnSync("node", [check], {
    input: fs.readFileSync(`${dir}/${m[1]}`),
    encoding: "utf8",
  }).stdout.trimEnd();
  if (got !== want.join("\n")) say(`${page}: ${m[1]} prints [${got}], the page says [${want.join("\n")}]`);
}
if (blocks === 0) say(`${page}: no check block`);
process.exit(bad ? 1 : 0);
