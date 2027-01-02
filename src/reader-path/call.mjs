// reader-path/call — one call of a model with its whole Prompt on standard input and no tool (kogaki#2064): the call
// `write` makes of the Writer, and `select-passages` of the selector (kogaki#2140).
import { spawn } from "node:child_process";
import { answerText } from "../rs/model-output.mjs";
import { resolveJudgeBinary } from "../workflow/judge.mjs";

// The model's binary; `KOGAKI_JUDGE_CLI` replaces it FOR FIXTURES ONLY.
export const modelBinary = () => resolveJudgeBinary(process.env.KOGAKI_JUDGE_CLI || "claude", process.env.PATH).path;

// ONE CALL under `settings`, `{ model, call_limit_s }`: `{ text, seconds }` or `{ died }`.
export function callModel(binary, settings, prompt) {
  const argv = ["-p", "--model", settings.model, "--output-format", "json", "--tools", ""];
  argv.push("--disable-slash-commands", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence");
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(binary, argv, { stdio: ["pipe", "pipe", "pipe"], timeout: 1000 * settings.call_limit_s });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) =>
      done({ died: `the call could not run (${/** @type {NodeJS.ErrnoException} */ (e).code || e.message})` }),
    );
    child.on("close", (code, signal) => {
      if (code !== 0) return done({ died: `the call exited ${code ?? `on ${signal}`}: ${err.trim().split("\n")[0]}` });
      let text;
      try {
        text = answerText(out);
      } catch (e) {
        return done({ died: `the call's answer carries no text: ${e.message}` });
      }
      if (!text.trim()) return done({ died: "the call answered nothing" });
      done({ text, seconds: Math.round((Date.now() - started) / 100) / 10 });
    });
    child.stdin.end(prompt);
  });
}
