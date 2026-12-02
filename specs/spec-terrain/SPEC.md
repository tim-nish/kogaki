# SPEC-terrain — the shared workflow executor: its table, run record, waits, writes and judge calls

## 15. The control plane — ownership, and the conformance the carriers are read against

### 15.0 The ownership definition, and what it forecloses

**The Harness owns this workflow and executes its Acts.** Ownership is
determined by **which component executes each Act**, never by where an
instruction is written. A sentence telling a session what to do carries no Act;
the component that performs the Act carries it.

**So this section names no mechanism by which a session advances a run**, and
the absence is the contract rather than an omission. Across kogaki#17 through
#890 this control plane was specified as Harness-controlled and every
implementation satisfied the words while leaving the Acts that mattered to the
model — starting the executor, putting a rendering on screen, raising the
question, re-entering the run. A file that names such a mechanism has handed
back the Act it was written to place, and naming it here is the one way this
spec could re-open that gap.

**This file is a CONFORMANCE ORACLE.** No hook and no executor path reads it.
It states what a conformant run looks like, and a run is conformant or not
whether or not this file is present.

`necessity:` ownership is the one thing the carriers cannot say about
themselves. A flow's workflow table states the order of Acts and the executor performs
them; neither can state that the set of Acts is closed under the Harness, which
is exactly the claim every prior implementation satisfied in words and broke in
fact.

### 15.1 The workflow table is DATA, and its carrier is the flow's `src/<flow>-workflow.json`

**EVOLVABILITY IS THE CONTRACT.** Moving a handoff, adding a wait, or adding an
entry point is a **data** change, licensed by an issue and settled by a dated
owner decision.

The states, waits, write bindings, judgment points, counted baseline and
entry-point accounting are **all in the carrier**. They are not restated here.

`necessity:` that the table is data rather than code is a property of the
design, not a row the table can hold.

### 15.2 The executor is RE-ENTRANT, and no single process owns the run

**ONE entry point, entered once per act.** The executor reads the run record,
performs the act, and returns.

`necessity:` re-entrancy is a property of the process boundary, which no
carrier field can state.

### 15.3 The run record carries CONTROL state, and never a second copy

Lifetime and siting: machine-local, under `runs/<lane>/`, never committed.

`necessity:` a negative — what the record does NOT hold — has no field.

### 15.4 A wait is the executor STOPPING, and the Harness is what resumes it

Nothing runs unattended between a gate's question and its answer.

Which waits render a gate declaration is the workflow table's
`renders_gate_declaration`, per state — a statement about which states the
executor composes a declaration for, and about which hook chain carries that
declaration to the owner and the answer back. It is never an obligation on a
session.

`necessity:` the distinction between the executor stopping and the runtime
asking is a claim about who holds control at a wait, which the table's rows
cannot make about themselves.

### 15.5 Write authority — owner artifacts are written only from writing states

**The discriminator is the RESOLVED destination, never a flag.** The authority is
held by the executor and **released on the way out**.

**What this does NOT claim:** the composition remains callable out of order. What
is refused is the *write*, not the computation.

**One writer per artifact.** The artifact **name** does not change from one state
to the next; per-state names were the declined arm.

**The ledger records what a writing state OBSERVED, and an under-report is the
same defect as an assertion facing the other way.** A write state names the path
its renderer returned; `{ artifact: null }` is the state that ran and deliberately
wrote nothing. So the return value has to travel the whole way out of the
renderer. The count is countable only if every writing state's observed path reaches it.

`necessity:` the write/compute split and the declined per-state-name arm are
decisions, and a decision's declined arm has no carrier.

### 15.6 Judgment points are typed, fenced, and reached only from declared states

### 15.6.3 A removed entry point is DELETED, and leaves no stub

An entry point that is gone is gone: no refusing case, no pointer, no record of
what it used to do. Where its behaviour **is** a state, a stub would additionally
be a second way to reach that state.

### 15.6.4 A GATE WAIT IS ANSWERED BY A CAPTURE, AND THE HARNESS WRITES IT

At a wait whose declaration was written, **the capture is not one way to answer;
it is the way.**

The declaration is composed by the executor. The question reaches the owner on a
harness-rendered surface, the answer is recorded by
`.claude/hooks/write-gate-capture.py` at the moment the owner gives it, and the
same hook chain invokes the executor again. **Every component in that sentence is
the Harness**, which is what §15.0 requires of a gate.

The join is the declaration's `gate_instance_id`, minted per **raising** — the
mechanism, and why it is a nonce rather than a digest, is
`specs/spec-gate-carrier/SPEC.md` §10, cited here and restated nowhere.

### 15.6.6 A JUDGMENT POINT IS A CALL THE EXECUTOR MAKES, AND THE MODEL IS PINNED

**The executor invokes the judge.** At every state of kind `judgment` it runs the
command the workflow table's `judge` block names, with the model it **pins**
through a named setting, hands it the state's prompt file and the composed
input the preceding state wrote, and parses one typed record out of the response.

**The model is a called function and never the driver.** Nothing about what runs
next is decided by the response: the record passes through the state's EXISTING
refusals, unchanged and not duplicated, and every decision stays in the executor.

**THE MODEL IS PINNED IN THE TABLE AND NEVER INHERITED FROM THE SESSION.** A
judgment performed by whatever model happened to be driving is not reproducible,
and the run record could not say what judged it.

**A refused response is RE-ASKED, up to the count the STATE declares** — with
one exception, §15.6.10's timeout. When the retries are spent the STATE stops
and asks (§15.6.10); it no longer fails the run outright. **The count carried
in that stop is the Calls MADE, never the Calls licensed**: a message
composed from the bound would say a call had been retried when it had not.

**The judgment provenance state `observed` now has a producer**, on the split
between what the Harness OBSERVED and what a record DECLARES. The invocation
record is the Harness's own act — the command it ran, the model it pinned, the
Calls it made, and a sha it took from the response bytes on disk. Nothing in
it comes from the response's content: a model cannot write its own provenance by
saying it judged.

**What is NOT asserted anywhere**: that the pinned model is reachable, or that
its answers are good. The registered fixture stubs the binary through
`KOGAKI_JUDGE_CLI` and binds the executor's call, parse, retry and refusal —
never the judgment, which is not this repository's to assert.

`necessity:` who produces a judgment record is a placement decision, and §15.6
fenced the judgment points without making it — which is how the states came to be
fenced and unreachable at the same time.

### 15.6.7 THE JUDGE BINARY IS THE RUN'S, RESOLVED ONCE BY THE SESSION THAT STARTS IT

**The pinned model is not the whole pin.** §15.6.6 pins the MODEL in the table so
a judgment cannot be performed by whatever model happened to be driving. The
command that reaches that model was left as the table writes it — the bare word
`claude` — and a bare word is resolved by whoever spawns it. So the EXECUTABLE a
judgment ran was whatever the firing session's `PATH` offered first, which is the
same defect one layer down: a run's judgments depending on something the run
neither owned nor recorded.

**The start act resolves it, verifies it, and records it.** The session that
opens a run walks `PATH` in its declared order and RUNS each candidate with
`--version`; the first to exit 0 is the run's binary, and its path and version
are written onto the run record. **Running the candidate is what makes the walk a
resolution**: existence and the execute bit do not tell a working install from a
shim whose own `exec` fails, so a walk that stopped at the first existing file
would choose the shim. **A start whose resolution fails REFUSES before the
run record is written**, naming every candidate `PATH` offered and why each was rejected — the
shim's own stderr beside the path it came from, because "the judge could not be
run" over a bare word is not something an operator can act on.

**Every later judgment call of that run executes the recorded path.** An advance
is fired inside the PostToolUse hook of whichever session answered a gate, and
that session's `PATH` is not the run's business. A record already carrying a
resolution is never re-resolved.

`necessity:` §15.6.6 pinned the model and left the command, and the two are not
one fact — the observed 2026-09-10 failure ran the pinned model's name against a
binary that was not one.

### 15.6.10 A JUDGMENT WHOSE BOUND IS SPENT STOPS AND ASKS, RATHER THAN FAILING THE RUN

**The concrete event that licensed this** (kogaki#1172, the 2026-09-20
sitting). On the design fork: "Render a retry question — the failure renders a
question (retry / abandon); the owner's click re-fires the advance through the
existing hook."

**A timeout is not re-asked.** `judgeCalls` fails the Call loop on the
FIRST occurrence of the judge's child process exceeding the table's declared
`timeout_s`, rather than looping to the state's declared `retries`: a re-ask
changes nothing about a call's wall-clock cost, so re-asking spends the bound on
a fact a re-ask cannot repair. The run record's Call count is `1` on a
timeout, never the licensed bound.

**A judgment state that exhausts its bound — by timeout or by repeated
refusal — raises `judgment-retry` (`src/gate-registry.json`) rather than
failing the run.** The gate offers exactly two options: `retry`, which
re-fires the advance into the SAME state (it is not marked complete, so the
ordinary table loop re-enters it — any per-group record already validated on
disk from before the exhaustion is reused rather than re-asked, on the same
per-group reuse rule kogaki#1073 gave a killed advance), and `abandon`, which
clears the open-run pointer and marks the run `done` without writing any
further owner artifact. The `judgment_refusals` run-record entry this state
already wrote carries the raised gate's id beside the refusal text.

**This replaces a dead advance with a recoverable one.** Before this, a spent
bound called `fail()` — the process exited, the advance's own hook relayed the
stderr text, and no gate was outstanding: the run was open with nothing that
could resume it, which was the concrete event this issue was filed from. The
gate this raises is answered exactly like any other gate — through
`.claude/hooks/write-gate-capture.py` and `.claude/hooks/advance-brief.py` —
so no new relay machinery is owed to either hook.

### 15.8 What is NOT carried — the honest list

Stated **once, here**, for the whole spec. This section holds the file's only
not-carried list and its only slot declaration; a second copy of either would be
a surface that can disagree with this one.

- **The table's SEMANTIC honesty is not checkable.** That the declared order is
  the right order, that a wait belongs where it sits, and that a judgment point
  is placed where judgment is owed are judgments, and they route to the review
  lane.
- **The runtime's answering affordances are not enumerated here.** Which flags
  `run` accepts at which wait is the executor's own surface and its refusals;
  enumerating them in this file would be naming a way to advance a run, which
  §15.0 forecloses. What this file states is that at a declared gate the
  answering path is the capture.

`deferred slots:` none.

`necessity:` §15 states only what the carriers cannot say about themselves —
ownership, re-entrancy, where write authority lives and when it is released —
plus the honest list of what nothing enforces, which by construction has no carrier.
