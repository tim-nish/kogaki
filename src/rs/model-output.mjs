// rs/model-output — one model call's output and the text of its answer (kogaki#2085): the call src/rs/model-call.mjs
// makes, and the text src/reader-path.mjs reads out of a call's json output. Moved from src/analogy.mjs at kogaki#2085, bodies unchanged.
import { spawnSync } from "node:child_process";
import { settingValue } from "../workflow/judge.mjs";

// THE SETTINGS A CALL READS, in kogaki.settings.json.
const MODEL = { setting: "brief.judge_model" };
const CALL_LIMIT_S = { setting: "brief.call_limit_s" };

// THE TEXT OF A CALL'S ANSWER, out of the binary's json output; throws where it carries none.
export function answerText(stdout) {
  const env = JSON.parse(stdout);
  if (typeof env === "string") return env;
  if (env && typeof env.result === "string") return env.result;
  throw new Error("the call's json answer carries no string `result`");
}

// ONE MODEL CALL'S OUTPUT: `{ raw }` or `{ raw, died }`. src/rs/model-call.mjs makes its calls through it
// (kogaki#1991).
export function callOutput(judge, prompt) {
  const argv = [
    "-p",
    "--model",
    String(settingValue(MODEL)),
    "--output-format",
    "json",
    "--tools",
    "",
    "--disable-slash-commands",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
  ];
  const r = spawnSync(judge, argv, {
    input: prompt,
    encoding: "utf8",
    timeout: 1000 * Number(settingValue(CALL_LIMIT_S)),
    maxBuffer: 64 * 1024 * 1024,
  });
  const raw = String(r.stdout ?? "");
  if (r.error) {
    const code = /** @type {NodeJS.ErrnoException} */ (r.error).code;
    return { raw, died: `the call could not finish (${code || "spawn failed"}: ${r.error.message})` };
  }
  if (r.status !== 0) {
    const said =
      String(r.stderr || "")
        .trim()
        .split("\n")[0] || "(no stderr)";
    return { raw, died: `the call exited ${r.status === null ? `on ${r.signal}` : r.status}: ${said}` };
  }
  return { raw };
}
