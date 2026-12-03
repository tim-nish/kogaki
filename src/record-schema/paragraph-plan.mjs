// record-schema/paragraph-plan — the function under each name of schema/paragraph-plan.rules.json. `context` is
// `{ want, planAt, ids }`: the hash of the DocumentPlan and its RS files as they stand, the plan file's place, and
// the plan's RSs in order.
import { planLegRefusal } from "../compose/record.mjs";

export const RULES = Object.freeze({
  "made-from-this-state": (record, at, { want, planAt }) =>
    record.document_plan.sha256 === want
      ? null
      : `${at} was made from another state: it names sha256 ${record.document_plan.sha256}, and ` +
        `${planAt} with its RS files is sha256 ${want} — run /paragraph-plan on this DocumentPlan again`,

  "one-leg-for-each-rs-in-order": (record, at, { ids }) =>
    record.legs.length === ids.length && record.legs.every((l, i) => l.leg_id === ids[i])
      ? null
      : `${at} carries the Legs ${JSON.stringify(record.legs.map((l) => l.leg_id))}, ` +
        `and the DocumentPlan's order is ${JSON.stringify(ids)} — one entry per RS, in order`,

  "a-leg-is-a-paragraph-plan-leg": (record, at) => {
    for (const l of record.legs) {
      const refusal = planLegRefusal(l, `${at}, leg ${l.leg_id}`);
      if (refusal) return refusal;
    }
    return null;
  },
});
