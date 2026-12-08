// document-plan/page — the plan's page drawn again at the end of an act over the plan (kogaki#2069): the page program
// runs as its own process, so no file imports it, and the line it leaves is the act's last.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { relFromRepo } from "../workflow/run-record.mjs";
import { DOCUMENT_PLAN_FILE, PAGE_FILE } from "./place.mjs";

const PAGE_PROGRAM = fileURLToPath(new URL("../brief-plan-playground/sheet.mjs", import.meta.url));

// THE LINE AN ACT OVER THE PLAN AT `planPath` ENDS WITH: the page's path once it is drawn, or one line saying why no
// page was drawn. A folder with no plan file has no page.
export function redrawPage(planPath) {
  if (!existsSync(planPath))
    return `page: not drawn, as ${relFromRepo(dirname(planPath))} holds no ${DOCUMENT_PLAN_FILE}`;
  const r = spawnSync(process.execPath, [PAGE_PROGRAM, "show", "--plan", planPath], { encoding: "utf8" });
  if (r.status !== 0) return `page: not drawn: ${(r.stderr || r.error?.message || "").trim().split("\n")[0]}`;
  return join(dirname(planPath), PAGE_FILE);
}
