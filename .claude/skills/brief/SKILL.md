---
name: brief
description: Compose a Brief from a settled set of Strands. Use when the owner wants to begin an article Brief — "start a brief", "begin a brief". Invoke it with the SERVED LESSON ADDRESSES the Brief composes from, space-separated — `coding::lesson/<local-name>` (a bare local name resolves against the Lesson kind). A description in prose is YOUR resolution to make BEFORE invoking this skill: find the Lessons through the kit's `consult-query` (the strand-search skill) and invoke this skill with the addresses it printed; the runtime refuses an address the Package does not serve, and refuses a start with no argument. The resolved set is rendered back to the owner at the first gate, which is where a mis-resolution is caught. The Brief ends at Legs — one per relation and higher-order relation its Thesis reaches, each saying its relation's `holds`. Runs the whole flow on a Harness-owned workflow table and stops only at its two owner gates or at a refusal.
allowed-tools: Bash(node src/brief.mjs start:*), Bash(node src/brief.mjs run --status --job status:*), Bash(node src/brief.mjs run --status --job await:*)
---
!`node src/brief.mjs start $ARGUMENTS`
