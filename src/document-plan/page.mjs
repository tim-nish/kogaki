// document-plan/page — the plan's page drawn again at the end of an act over the plan (kogaki#2069): the page program
// runs as its own process, so no file imports it, and the line it leaves is the act's last.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { relFromRepo } from "../workflow/run-record.mjs";
import { DOCUMENT_PLAN_FILE, PAGE_FILE } from "./place.mjs";
import { READER_PATH_FILE } from "../reader-path/file.mjs";

const PAGE_PROGRAM = fileURLToPath(new URL("../dossier.mjs", import.meta.url));
// The opening words of the page program's line naming a part the plan lacks (src/dossier.mjs, `NOT_DRAWN`).
const NOT_DRAWN = "dossier: not drawn:";

// WHAT AN ACT OVER THE PLAN AT `planPath` ENDS WITH: the page's path once it is drawn; where the plan's initial state
// is not whole, the page program's lines naming each part it lacks (kogaki#2103), one text of several lines; otherwise
// one line saying why no page was drawn. A folder with neither a plan file nor a ReaderPath file has no page; one with a
// ReaderPath file alone gets the page drawn from it (kogaki#2123).
export function redrawPage(planPath) {
  if (!existsSync(planPath) && !existsSync(join(dirname(planPath), READER_PATH_FILE)))
    return `page: not drawn, as ${relFromRepo(dirname(planPath))} holds no ${DOCUMENT_PLAN_FILE}`;
  const r = spawnSync(process.execPath, [PAGE_PROGRAM, "show", "--plan", planPath], { encoding: "utf8" });
  const said = (r.stderr || r.error?.message || "").trim().split("\n");
  const gaps = said.filter((l) => l.startsWith(NOT_DRAWN));
  if (r.status !== 0) return gaps.length ? gaps.join("\n") : `page: not drawn: ${said[0]}`;
  return join(dirname(planPath), PAGE_FILE);
}
