# sme

Reads one or more texts as Roles and the Relations among them, and keeps every
one in two parts: its Abstraction, in general words, and its Target, in each
text's own words.

- `node bin/read.mjs --model "<command line>" [--print symbols|sentences] < input.json`
  makes the model call and prints one record, asking again at most twice.
- `node bin/check.mjs [--text <file>] < record.json` prints `accepted`, or one
  line per refusal.

This folder stands alone. No file in it reads a file outside it, and a program
outside it runs the two commands above and imports nothing from it. Copied
anywhere, the folder runs as it does here.

The form is `schema/record.schema.json`. Start with the tutorial:
[`tutorial/cat.md`](tutorial/cat.md), [`tutorial/gate.md`](tutorial/gate.md),
[`tutorial/seeds.md`](tutorial/seeds.md).
