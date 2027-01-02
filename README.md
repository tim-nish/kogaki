# Kogaki (小書)

Kogaki is a small set of scripts for writing development articles and publishing them. An article's material comes from PolicyPackageManager, a private system that keeps what a project has decided and learned as small records and serves them to coding agents.

The first article made with it is [Why a Claude Code slash command cannot simply show you a table](https://tim-nish.dev/writing/why-a-slash-command-cannot-show-a-table/).

## How an article is made

Each article has a folder of its own, `plans/<number>_<label>/`, on the maintainer's machine. The folder is not committed. Six commands work on it:

| Command | What it does |
|---|---|
| `node src/rs.mjs` | Reads one statement of the article, with the records it rests on, into a file of the plan. |
| `node src/document-plan.mjs` | Makes an article's folder with its one plan file, nothing filled in, checks a plan, and has a model select its example passages. |
| `node src/reader-path.mjs` | Has a model write the Draft, one part of the plan at a time, and keeps every writing. |
| `node src/dossier.mjs` | Draws the plan and its Draft as one page, `dossier.html`, for the maintainer to read. |
| `node src/project.mjs` | Turns the Draft into the article for Dev.to or Zenn, checks that the Draft can be recovered from it, and publishes it. |
| `node src/passage-source-text.mjs` | Collects example passages into one file of source text. |

A column is a short article that answers a comment someone posted online, in the voice of one book. `node src/column.mjs` prepares one: it prints the instructions for finding comments and for planning the answer, and checks each reply.

The plan is one file, `document-plan.yaml`. It holds the statements in the order in which the reader meets them, and for each the example passage it is written after. The page is drawn from it as soon as the folder is made, and says which statements have no passage yet. `node src/document-plan.mjs select-passages --plan <number>` has a model select them, each passage once in an article, or twice where the plan says `passage_uses: 2`, and with `--leg <id> --passage <name>` the maintainer sets one. Writing the Draft runs that step first wherever the passages are not the ones it recorded. A plan may also join its statements' record files. Its page then shows those too, and is drawn only once each statement has its file and two statements share a role; until then each command still does its own work and prints one line for each part that is missing.

The order file groups the statements into stretches, and a stretch may hold smaller stretches. A connection joins two members of one stretch, each a statement or a stretch, or two top-level stretches; in each stretch every member but one is joined to another. The page draws the whole order in one graph, left to right: each statement a node, each stretch a box holding its statements and its smaller stretches, shaded darker or lighter by how deep it stands, and each connection one arrow labelled with its relation, starting or ending at a box where it joins a stretch. The article's main statement and the stretches that hold it are bordered.

The page's RoleTree part, after the order, draws every role of the plan in one graph: each tree of roles top down, a role in no tree as a node of its own, and the roles no two statements share in one box. Beside the graph stands a table of the statements in reading order. Pointing at a statement marks its roles: a shared role in its own colour, any other role lighter, and the rest dimmed. Pointing at a role dims the statements that do not hold it. A click keeps the marking until something else is clicked, a click elsewhere clears it, and a double click on a role goes to its row in the Roles part.

The roles can be rearranged on the page itself. A small button at the lower left opens a floating editor with a box for one line, written with the names the graph shows:

- `parent: child` puts one role under another. A role stands under at most one role, and a name the graph does not show makes a new role.
- `A = B` makes two roles one. A shared role stays and takes the other in; where neither is shared, a new shared role is made, named after the left side.
- `parent x child` takes a role from under another.

Clicking a role in the graph or a marked word in a statement writes its name into the box, and Enter applies the line. The graph, the colours and the marking are drawn again at once; links still lead where they did when the page was drawn. The editor keeps the lines applied so far, with Undo, Redo, Restore and Copy. Copy gives the lines as text, and `node src/document-plan.mjs edit --plan <number> --file <path>` applies them to the plan and draws the page again; if one line cannot be applied, the plan is left as it was.

The page's Roles part, after the RoleTree part, holds one table of every role of the plan, one row for each node of the role graph above it: the role's name, a shared role with its colour, the role it stands under, and the words and statement it appears in.

A person publishes. The line that makes an article public is typed by the maintainer, and a hook refuses it from an agent's session.

## Using it

This is one person's working repository, published as it is. The commands read records through a PolicyPackageManager client installed on the maintainer's machine, so the repository does not run elsewhere without one.
