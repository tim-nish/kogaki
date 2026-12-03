// record-schema/paragraph-plan-moves — the function under each name of schema/paragraph-plan-moves.rules.json.
// `context` is `{ want, planAt, ids }`: the hash of the ParagraphPlan file beside this one, that file's place, and
// the plan's RSs in order.
export const RULES = Object.freeze({
  "written-with-this-paragraph-plan": (record, at, { want, planAt }) =>
    record.paragraph_plan.sha256 === want
      ? null
      : `${at} was written with another ParagraphPlan: it names sha256 ${record.paragraph_plan.sha256}, and ` +
        `${planAt} is sha256 ${want}`,

  "one-leg-for-each-rs-in-order": (record, at, { ids }) =>
    record.legs.length === ids.length && record.legs.every((l, i) => l.leg_id === ids[i])
      ? null
      : `${at} carries the Legs ${JSON.stringify(record.legs.map((l) => l.leg_id))}, ` +
        `and the DocumentPlan's order is ${JSON.stringify(ids)} — one entry per RS, in order`,
});
