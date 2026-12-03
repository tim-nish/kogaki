#!/usr/bin/env bash
# check-brief-plan-playground -- the BriefPlanPlayground (kogaki#1776, kogaki#1967) and the check of the structure a
# Brief is read into, each called with no model call. Its cases are checks/brief-plan-playground-cases.mjs, and case
# (m)'s checks/brief-plan-playground-considered-cases.mjs.
# The file drove the Leg-Planning Playground's Trial until that Playground left; the cases kept carry the letters they
# had, and cases (a), (b), (f), (g) and (h), the runs of the Trial, left with it.

#   (c) validateReadSet refuses a non-apex higher-order relation with no `from` or a `from` naming no claim, a Role in no
#       relation, a higher-order relation relating one relation, a relation naming three Roles and a non-apex higher-order
#       relation relating three (kogaki#1874), one relating itself through another, a written `reach` and
#       a missing `attains_thesis`, naming each; the apex with no `from` and a higher-order relation relating a
#       higher-order relation pass. The ids are minted
#       (kogaki#1772): an answer writing an `id` is refused, every element carries its `name` and the id `r_<n>` or
#       `c_<n>` in order of appearance, the relations among Roles and the higher-order relations in the one list
#       `relations`, an element with no `name` or an id out of that order is refused naming it, an
#       apex carrying `from` is refused naming the apex, and `withReach` over the apex with no `from` is the same reach.
#       A relation carrying both `between` and `relates`, or neither, is refused naming it, as are a written
#       `higher_order` and a list holding no relation among Roles or no higher-order relation.

#   (d) `structureLegs` derives five Legs in post-order -- each higher-order relation after what it relates -- each `text` its
#       relation's `holds` with the Role names substituted, the apex's Leg alone marked `reaches_target`.
#   (j) over four claims whose fourth is the `from` of a relation the apex does not reach, `withReach` lists that relation,
#       the higher-order relation over it and the claim under `unreached`, the relations of both sorts in one list, and
#       no Leg serves the unreached relation. A structure stored under `relations` and `higher_order` with `h_<n>` ids is
#       read by `asOneList` as the one list the same reading mints, each `h_<n>` renamed `c_<R+n>` with every reference
#       to it, the record in hand unchanged, and a structure already in one list is returned as it is.
#   (k) the BriefPlanPlayground (kogaki#1776): `sheet.mjs brief` over a Brief of that structure and its Legs renders
#       with no model call, its title and first heading BriefPlanPlayground and the slug (kogaki#1967), the graph first labelled by name, the Legs last, no retired word, every table under a <thead> of one
#       heading per column, the Claims table id, claim and reached with no cite, and the apex's `from` empty. A Brief
#       stored under the two lists renders the sheet of the same Brief stored under one, and is not written back.

#   (l) the BriefPlanPlayground's `show` (kogaki#1788): `sheet.mjs show` over the Brief of (k) writes
#       <root>/runs/brief-plan-playground/<slug>/sheet.html beside brief.sha256 and prints its file:// URL, and a Leg
#       carrying `waypoints`, `move` or no `text` is refused naming the Leg and the key, with nothing written. No slash
#       command runs it (kogaki#1967).
#   (m) the connections the Brief's read weighed (kogaki#1817): under `considered: true` a read carrying a `considered` row
#       per weighed connection passes with its names minted to ids, and a missing `considered`, a higher-order relation
#       with no `connected` row, a relation in no row, a `connected` row no higher-order relation relates, a
#       `not_connected` row one does, a verdict outside the two and a criterion naming no claim are refused naming each;
#       the BriefPlanPlayground renders each connected row's why beside its higher-order relation and a "Not connected" table
#       naming the relations, the claims read and the why, and a Brief carrying no `considered` renders neither. Its
#       cases are checks/brief-plan-playground-considered-cases.mjs.

#   (t) the part RoleTree of a DocumentPlan's page: the deepest tree drawn as a graph of short names, and two tables,
#       the Roles in the graph and the Roles outside it, each row a Role with the Role it is attached under, the
#       Attachment's sentence and every place the Role appears. Its cases are
#       checks/brief-plan-playground-role-tree-cases.mjs.
# Cases (e) and (i), the GROUNDED re-ask and the no-fit stop, went with the Waypoint Call (kogaki#1775).
set -u
cd "$(dirname -- "${BASH_SOURCE[0]}")/.."

node checks/brief-plan-playground-cases.mjs
main=$?
# Case (m)'s pass is held to this member's `case_floor` in checks/registry.json, in both directions (kogaki#661, kogaki#970).
FLOOR=$(node -e 'const r = require("./checks/registry.json"); console.log(r.checks.find((t) => t.id === "brief-plan-playground").admission.case_floor)')
out=$(node checks/brief-plan-playground-considered-cases.mjs) || { echo "$out"; exit 1; }
echo "$out"
n=$(printf '%s\n' "$out" | sed -n 's/^check-brief-plan-playground (m): ok, \([0-9][0-9]*\) case(s)$/\1/p')
if [ -z "$n" ] || (( n < FLOOR )); then echo "FAIL: (m) ran ${n:-no} case(s), below its case_floor of $FLOOR — cases were lost"; exit 1; fi
if (( n > FLOOR )); then echo "FAIL: (m) ran $n case(s), above its case_floor of $FLOOR — set case_floor to $n in checks/registry.json"; exit 1; fi
# Case (t), the part RoleTree of a DocumentPlan's page: its cases are checks/brief-plan-playground-role-tree-cases.mjs.
node checks/brief-plan-playground-role-tree-cases.mjs || exit 1
exit "$main"
