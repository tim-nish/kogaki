// draft/packet-debug — the Readback and the Sample of a Leg's Packet, made by `section` over a DocumentPlan, and the
// debugging file they are written to beside the Packet. A person reads the file; no Model does, and nothing of it
// reaches the Writer, the Packet or the Draft. Nothing here stops the act it rides on.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { sha256 } from "./brief-reader.mjs";
import { renderLegPacket } from "./render-packet.mjs";
import { langOf, packetsDir } from "./workspace.mjs";
import { callOnce } from "./writer.mjs";
import * as RB from "./readback.mjs";

export const debugJsonFile = (id) => `${id}.debug.json`;
export const debugMarkdownFile = (id) => `${id}.debug.md`;

const cell = (v) =>
  String(v ?? "")
    .replace(/\s*\n\s*/g, " ")
    .trim()
    .replace(/\|/g, "\\|");
const edgesText = (edges) =>
  edges
    .map(
      (e) => `${e.sense === null ? "(none)" : e.sense}${e.hypophora ? `, ${e.hypophora}` : ""} to ${e.to.join(", ")}`,
    )
    .join("; ") || "(none)";

// THE RENDERING A PERSON READS: what the JSON record holds, as one table with a row for each part of the plan.
export function debugMarkdown(record) {
  const rb = record.readback;
  const state =
    rb.state === "answered"
      ? "answered"
      : rb.state === "refused"
        ? `refused — ${rb.refusal}`
        : rb.state === "not asked"
          ? `not asked — ${rb.why}`
          : "asked, and no answer has been recorded";
  const lines = [
    `# Packet debug: Leg ${record.leg}`,
    "",
    `- Packet: \`${record.packet.file}\` (sha256 \`${record.packet.sha256}\`)`,
    `- Move: ${record.move ? `\`${record.move}\`` : `none recorded — ${record.move_note}`}`,
    `- Readback: ${state}`,
    "",
    "| Part | Line of the Packet | Bound sentence | Edges | Readback | Sample |",
    "|---|---|---|---|---|---|",
    ...record.parts.map(
      (p) =>
        `| ${p.part} | ${cell(p.line)} | ${p.bind === null ? "Neither" : p.bind} | ${cell(edgesText(p.edges))} | ` +
        `${cell(p.readback)} | ${cell(p.sample)} |`,
    ),
  ];
  if (rb.state === "refused" && typeof rb.answer === "string")
    lines.push("", "The answer that was refused:", "", "````", rb.answer.trimEnd(), "````");
  return `${lines.join("\n")}\n`;
}

// MAKE AND WRITE THEM for the Leg `id` of `brief`, read from a DocumentPlan, whose Packet on disk is `packetText`.
// One call with the Writer's `settings` is handed the Readback's prompt file, which renders the Packet's shared
// passage with the values the Packet was rendered with (kogaki#1904), so the two inputs differ in their closing
// sections alone. The JSON file is written before the call and again after it (kogaki#1905); the Markdown file is
// written from it each time. Returns `{ path, state }`, or `{ skipped }` saying why nothing was written.
export function readBackLeg({ brief, id, args, ws, packetText, settings }) {
  const lang = langOf(args);
  const dir = packetsDir(ws, lang);
  const jsonPath = join(dir, debugJsonFile(id));
  const mdPath = join(dir, debugMarkdownFile(id));
  const packetSha = sha256(packetText);
  // A PACKET ALREADY READ BACK IS NOT ASKED AGAIN: a second `section` over the same Packet keeps the answer it has.
  if (existsSync(jsonPath)) {
    try {
      const kept = JSON.parse(readFileSync(jsonPath, "utf8"));
      if (kept.packet?.sha256 === packetSha && kept.readback?.state === "answered")
        return { path: jsonPath, state: "answered", kept: true };
    } catch {
      /* an unreadable file is written again */
    }
  }
  const leg = brief.legs.find((s) => s.leg_id === id);
  const segments = (leg.segments || []).map((g) => ({ ...g, edges: g.edges || [] }));
  const cut = RB.planBlock(packetText);
  const lines = cut.error ? [] : RB.partLines(cut.block);
  const fitted = brief.moveOf ? brief.moveOf(id) : { move: null, why: "the Leg is read from no DocumentPlan" };
  const base = {
    leg: id,
    packet: { file: basename(join(dir, `${id}.md`)), sha256: packetSha },
    ...RB.debugRecord(fitted.move, segments, lines),
    ...(fitted.move ? {} : { move_note: fitted.why }),
  };
  const write = (record) => {
    writeFileSync(jsonPath, JSON.stringify(record, null, 2) + "\n");
    writeFileSync(mdPath, debugMarkdown(record));
    return { path: jsonPath, state: record.readback.state };
  };
  const notAsked = (why) => write({ ...base, readback: { state: "not asked", why } });
  if (cut.error) return notAsked(cut.error);
  if (!lines.length)
    return notAsked("the Packet's plan holds no part: the Leg's ParagraphPlan entry carries no Segments");
  if (lines.length !== segments.length)
    return notAsked(
      `the Packet's plan holds ${lines.length} part(s) and the Leg's ParagraphPlan entry ${segments.length}`,
    );
  // THE READBACK'S INPUT IS RENDERED WITH THE VALUES OF THE PACKET ON DISK: the render is made again, and an input is
  // handed to the call only where that render is the Packet the Writer is handed, byte for byte.
  const again = renderLegPacket(brief, id, args, ws);
  if (again.error) return notAsked(`the Packet could not be rendered again (${again.error})`);
  if (again.packet !== packetText)
    return notAsked("the Packet rendered again is not the Packet on disk, so no input shares its passage");
  write({ ...base, readback: { state: "asked" } });
  const call = callOnce({ settings, input: RB.readbackPrompt(again.values) });
  const a = call.stopped ? { refusal: call.stopped } : RB.readbackAnswer(call.text);
  const refusal = a.refusal || RB.readbackRefusal(a.record, lines.length);
  if (refusal)
    return write({
      ...base,
      readback: { state: "refused", refusal, answer: call.stopped ? null : String(call.text) },
    });
  return write({ ...RB.withAnswer(base, a.record), readback: { state: "answered" } });
}
