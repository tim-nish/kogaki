// rs/model-call — the model command `node src/rs.mjs create` hands the engine's `read` (kogaki#1991): the prompt on
// stdin, one call through `callOutput` of src/rs/model-output.mjs, the answer's text on stdout. It runs only the binary named in
// `KOGAKI_RS_JUDGE`, which `create` resolved, and keeps each call as `call-<n>/` under `KOGAKI_RS_CALLS`.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answerText, callOutput } from "./model-output.mjs";

function died(line, d = null) {
  if (d) writeFileSync(join(d, "died.txt"), `${line}\n`);
  process.stderr.write(`model-call: ${line}\n`);
  process.exit(1);
}

const judge = process.env.KOGAKI_RS_JUDGE;
const dir = process.env.KOGAKI_RS_CALLS;
if (!judge || !dir) died("KOGAKI_RS_JUDGE and KOGAKI_RS_CALLS are both required");
const prompt = readFileSync(0, "utf8");
const n = (existsSync(dir) ? readdirSync(dir).filter((f) => /^call-[0-9]+$/.test(f)).length : 0) + 1;
const d = join(dir, `call-${n}`);
mkdirSync(d, { recursive: true });
writeFileSync(join(d, "prompt.txt"), prompt);
const out = callOutput(judge, prompt);
writeFileSync(join(d, "answer.txt"), out.raw);
if (out.died) died(`the call died: ${out.died}`, d);
let text = "";
try {
  text = answerText(out.raw);
} catch (e) {
  died(`the call's answer carries no text: ${e.message}`, d);
}
process.stdout.write(text);
