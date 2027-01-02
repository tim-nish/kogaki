---
name: column
description: Run one of the two named Workflows of a column, search-comments or generate-reader-path. Use when the maintainer asks for one by name — "run search-comments with Package <name>", "run generate-reader-path with Package <name> on this comment" — or asks to find comments for a column or to plan a column's answer.
---

# Column

A column is a short article in which a speaker rebuilt from one book's
Package answers a comment posted online. Two Workflows prepare it:
`search-comments` finds comments, and `generate-reader-path` plans the answer
to one comment as Statements.

## Entry points

    node src/column.mjs search-comments --package <name>
    node src/column.mjs search-comments --run <folder>
    node src/column.mjs generate-reader-path --package <name> --comment <file>
    node src/column.mjs generate-reader-path --run <folder>

The first line of each Workflow makes a run and prints `run: <folder>`, then
a Prompt. The second takes that folder.

## Rules

- Run the act the maintainer named.
- Give each printed Prompt whole, and nothing else, to one subagent on the
  model `opus`. The `run:` line is not part of the Prompt.
- After each reply run the act again with `--run <folder>`, until it prints
  `complete:`.
- Change no reply file.
