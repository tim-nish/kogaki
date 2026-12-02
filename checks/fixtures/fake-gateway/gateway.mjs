#!/usr/bin/env node
// A fixture gateway for the Terrain runtime's command surface (kogaki#1257).
//
// WHY IT EXISTS. The case files under checks/ used to import the runtime's
// internals and call them in process, which is what kept 75 of its exports
// alive with no reader outside checks/. The cases now drive the runtime the way
// a run does, through `node src/terrain.mjs <command>` or the module's own
// production exports, and the commands that read served material reach the
// gateway through `policy/kit/bin/gateway-query.mjs`. That transport resolves
// the gateway from `$TSUREZURE_GATEWAY_JS`, so a case points it here.
//
// WHAT IT SERVES. The two tools the runtime calls -- `element_survey` and
// `recall_query` -- answered from the JSON file named by `KOGAKI_FAKE_GATEWAY`:
//
//   { "element_survey": <structured response>,
//     "recall_query":   { "<query>": <structured response>, "*": <fallback> } }
//
// where <query> is the call written as a Query: the Kind, the pairs, then
// `--count`, `--whole` or `--full` with its addresses, each only where the call
// carries it -- `lesson --count`, `lesson tag=agents`,
// `journey --full coding::journey/first-journey`.
//
// A tool the file carries no answer for is answered with the transport's miss
// shape, `{ "miss": true, "lines": [] }`, which is what the substrate says for
// an address it does not serve. Every call is appended to the file named by
// `KOGAKI_FAKE_GATEWAY_LOG`, one JSON line each, so a case can assert WHICH
// addresses the runtime asked for and not only what it rendered from them.
//
// IT SPEAKS THE MCP SHAPE THE TRANSPORT CHECKS, and no more: `initialize`, a
// `tools/list` declaring each tool's argument keys (the transport refuses an
// undeclared key before sending it) and an `outputSchema` of `{}` (a published
// schema that constrains nothing, which the transport admits), and `tools/call`
// answering with `structuredContent`.
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const TOOLS = [
  { name: "element_survey", inputSchema: { type: "object", properties: { kind: {}, tag: {} } }, outputSchema: {} },
  {
    name: "recall_query",
    inputSchema: {
      type: "object",
      properties: { kind: {}, filter: {}, count: {}, whole: {}, fields: {}, full: {}, include_exited: {}, package: {} },
    },
    outputSchema: {},
  },
];
const MISS = { miss: true, lines: [] };

function answers() {
  const file = process.env.KOGAKI_FAKE_GATEWAY;
  if (!file) return {};
  return JSON.parse(readFileSync(file, "utf8"));
}

const queryOf = (a) =>
  [
    a.kind,
    a.filter,
    a.count && "--count",
    a.whole && "--whole",
    ...(Array.isArray(a.full) ? ["--full", ...a.full] : []),
  ]
    .filter(Boolean)
    .join(" ");

function answerFor(tool, args) {
  const all = answers();
  if (tool === "recall_query") {
    const byQuery = all.recall_query || {};
    const query = queryOf(args || {});
    if (Object.prototype.hasOwnProperty.call(byQuery, query)) return byQuery[query];
    return byQuery["*"] || MISS;
  }
  return all[tool] || MISS;
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (msg.id === undefined) return;
  if (msg.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "kogaki-fixture-gateway", version: "0" },
      },
    });
  } else if (msg.method === "tools/list") {
    send({ jsonrpc: "2.0", id: msg.id, result: { tools: TOOLS } });
  } else if (msg.method === "tools/call") {
    const { name, arguments: args } = msg.params || {};
    if (process.env.KOGAKI_FAKE_GATEWAY_LOG) {
      appendFileSync(process.env.KOGAKI_FAKE_GATEWAY_LOG, `${JSON.stringify({ tool: name, args })}\n`);
    }
    const structured = answerFor(name, args);
    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        content: [{ type: "text", text: JSON.stringify(structured) }],
        structuredContent: structured,
      },
    });
  } else {
    send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `no method ${msg.method}` } });
  }
});
