// rs/engine — the SME engine that reads and checks an RS (kogaki#1991): its folder is `SME_HOME` where set, otherwise
// ~/.local/share/sme, and it is there when `<folder>/bin/read.mjs` is.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const engineHome = () => process.env.SME_HOME || join(homedir(), ".local", "share", "sme");

// The one line saying the engine is not there, or null.
export function engineMissing() {
  const read = join(engineHome(), "bin", "read.mjs");
  return existsSync(read) ? null : `no engine is installed at ${engineHome()}: ${read} does not exist`;
}

const linesOf = (text) =>
  String(text ?? "")
    .split("\n")
    .filter((l) => l.trim() !== "");
const run = (bin, args, input, env = process.env) =>
  spawnSync(process.execPath, [join(engineHome(), "bin", bin), ...args], {
    input,
    env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });

// The engine's record of an RS file: its sources as `texts`, without `cite`, and the three keys the engine reads.
export function engineRecordOf(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return record;
  const out = {};
  if (Object.hasOwn(record, "sources"))
    out.texts = Array.isArray(record.sources)
      ? record.sources.map((s) => (s && typeof s === "object" ? { id: s.id, text: s.text } : s))
      : record.sources;
  for (const k of ["roles", "relations", "considered"]) if (Object.hasOwn(record, k)) out[k] = record[k];
  return out;
}

// READ: `{ record }`, `{ refusals }` on the engine's exit 1, or `{ failed }` on any other exit (kogaki#1991). `env`
// reaches the model command the engine runs.
export function engineRead(texts, command, env) {
  const missing = engineMissing();
  if (missing) return { failed: missing };
  const r = run("read.mjs", ["--model", command], JSON.stringify({ texts }), env);
  if (r.status === 0) {
    try {
      return { record: JSON.parse(r.stdout) };
    } catch (e) {
      return { failed: `the engine's read printed no record (${e.message})` };
    }
  }
  if (r.status === 1 && linesOf(r.stderr).length) return { refusals: linesOf(r.stderr) };
  return { failed: linesOf(r.stderr)[0] ?? `the engine's read exited ${r.status ?? r.signal}` };
}

// CHECK: the engine's refusal lines of one record, empty where it prints `accepted`.
// A missing engine, or one that refuses with no line, is itself a refusal: an unread record is never accepted.
export function engineCheck(record) {
  const missing = engineMissing();
  if (missing) return [missing];
  const r = run("check.mjs", [], JSON.stringify(record));
  if (r.status === 0 && linesOf(r.stdout).join("\n") === "accepted") return [];
  if (r.status === 1 && linesOf(r.stdout).length) return linesOf(r.stdout);
  return [`the engine's check exited ${r.status ?? r.signal}: ${linesOf(r.stderr)[0] ?? "(no stderr)"}`];
}
