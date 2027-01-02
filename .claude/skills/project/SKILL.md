---
name: project
description: Realize a Dev.to-ready Article from a plan's Draft or a reviewed Draft. Use when the owner wants the Draft turned into something they can paste into the Dev.to editor — "project the draft", "run /project", "build the dev.to article for plan <number>". With --plan it reads only the plan's draft/draft.md and projection.md; with --draft only theses/<slug>/draft.reviewed.md, its sibling review.md and projection.md. Never rewrites prose, title or lede for a platform audience.
---

# Projection — invoking the Harness

Projection is a **content-neutral transformation**, in the owner's own words:
*"Projection is a content-neutral transformation; editing based on reader
personas or style is outside its boundary."* It selects and maps fields,
changes dialect and asset locations, and adds no content. Persona and style
are settled at the Brief boundary, if anywhere — never here.

## The closed input set

The Harness reads `theses/<slug>/draft.reviewed.md` (ReviewDraft's output —
never `draft.md`, and never a reviewed Draft with no `review.md` beside it: an
unreviewed Draft is not projected) and `theses/<slug>/projection.md`, the
owner-supplied field file. **It reads no Brief, no Packet, no Move file and no
Strand.**

`projection.md` carries `title` and `description` (required; the model's
wording, validated only for presence and cap), and optionally `tags` (at most
four, alphanumeric), `cover_image`, `series` and `canonical_url`. Every field
file line is written as `key: <value as JSON>` — the same convention
`draft.mjs` uses for `generated_by:` — so a hand-edited file and one `propose`
writes parse under one grammar.

## A plan's Draft

A plan's Draft is named by the plan's number. Its Draft is `draft/draft.md`
in the plan's folder, read as it stands, and it needs no review record. The
field file `projection.md` and the Article `article.dev.to.md` stand in the
plan's folder. A Draft holding an image link with no scheme is refused,
because the plan's folder is published at no address.

                       node src/project.mjs run     --plan <number> --profile dev.to
                       node src/project.mjs verify  --plan <number> --profile dev.to
    [<reply JSON>]   | node src/project.mjs propose --plan <number> --profile dev.to

## Entry points for a reviewed Draft

                       node src/project.mjs run     --draft <draft.reviewed.md> --profile dev.to
                       node src/project.mjs verify  --draft <draft.reviewed.md> --profile dev.to
    [<reply JSON>]   | node src/project.mjs propose --draft <draft.reviewed.md> --profile dev.to

**This file names entry points and carries no flow ordering.**
`run` and `verify` need no model and can run in either order any number of
times; `propose` is the one act that needs a model, and nothing else does
(the Removal Test, owner amendment 2026-09-18 item 3).

`propose` renders the schema and the reviewed Draft's body to standard output
when nothing is piped in; pipe a JSON reply — `{"title": "...", "description":
"..."}` — back in to record it. The Harness owns only that both fields exist
and fit their declared caps; it owns nothing about their wording.

`run` validates `projection.md` against the `dev.to` profile, applies the
profile's declared reversible converters where the body carries their
construct, and writes `theses/<slug>/article.dev.to.md` — frontmatter carrying
exactly the profile's fields plus `published: false`, body unchanged except
for what a converter fired. It rewrites `projection.md`'s `## Record` section
with the source body sha, the profile, every converter that fired and its
count, and the verify result, on every run.

`verify` strips the Article's frontmatter, reverses the profile's converters,
and refuses on any difference from the reviewed Draft's body — recoverability
is the acceptance instrument for every transformation in this pipeline, and a
converter that cannot be reversed is not admitted to a profile.

## Where it stops

The command ends when the Article and its record exist. Two more acts take a
plan's Article to Dev.to (kogaki#2078):

    node src/project.mjs upload  --plan <number> --profile dev.to
    node src/project.mjs publish --plan <number> --profile dev.to

`upload` puts the Article on Dev.to as a draft. A Session may run it. It
prints the draft's address and records the article in `projection.md`.

**Publishing is the owner's act**: the maintainer types the `publish` line.
It makes the uploaded draft public, or sends a correction to a public article.
A hook refuses a Session's shell call of it. The API key is read from
`~/.config/kogaki/devto-api-key`.

With the settings file `~/.config/kogaki/publish.json` (kogaki#2080),
`publish` writes to two places before anything is made public: three files
to the `articles` repository, under `kogaki/<the plan's folder name>/`, and
one to the website, `content/articles/<slug>.md`. It then waits until the
website's page answers. `upload` then requires the field file's
`canonical_url` to be that page.

## The profile zenn

The profile `zenn` (kogaki#2089) reads the plan's Japanese Draft,
`draft/draft.ja.md`, which the maintainer or a Session writes. Its field file
is `projection.zenn.md`: `title`, `emoji`, `type` (`"tech"` or `"idea"`),
`topics` (one to five) and `slug` (12 to 50 characters of `a-z`, `0-9`, `-`
and `_`), each written as `key: <value as JSON>`. Its Article is
`article.zenn.md`.

                       node src/project.mjs run     --plan <number> --profile zenn
                       node src/project.mjs verify  --plan <number> --profile zenn

`run` refuses a Japanese Draft whose headings, paragraphs under each heading
or code blocks differ from the English Draft's. The Article is the front
matter and the Japanese Draft byte for byte, and `verify` checks that.
`propose` and `upload` do not take this profile.

The maintainer types the line that puts the article on Zenn:

    node src/project.mjs publish --plan <number> --profile zenn

It needs `articles_checkout` and `zenn_user` in the settings file. It commits
`articles/<slug>.md` and the plan's files under `kogaki/<the plan's folder
name>/` to the `articles` repository, pushes, and waits until the Zenn page
answers.

## The profile substack

    [<reply JSON>]   | node src/project.mjs propose --plan <number | series/number> --profile substack
                       node src/project.mjs cover   --plan <number | series/number> --profile substack
                       node src/project.mjs run     --plan <number | series/number> --profile substack
                       node src/project.mjs verify  --plan <number | series/number> --profile substack

A Session gives the maintainer the path `run` prints after `page:`. The
maintainer opens the page in a browser and copies each box into Substack.
