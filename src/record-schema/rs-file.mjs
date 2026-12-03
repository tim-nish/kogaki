// record-schema/rs-file — the function under each name of schema/rs-file.rules.json. Each reads a record its schema
// has passed and answers one refusal or null.
const RESTS_ON = "rests_on";
const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);

// The Relations no other Relation's `relates` names.
export const topsOf = (record) => {
  const named = new Set(record.relations.flatMap((c) => c.relates || []));
  return record.relations.filter((c) => !named.has(c.id));
};

const statement = (record) => Object.hasOwn(record, RESTS_ON);

export const RULES = Object.freeze({
  "rests-on-stands-beside-one-source": (record, at) =>
    statement(record) && record.sources.length !== 1
      ? `${at}: \`${RESTS_ON}\` stands beside ${record.sources.length} sources, and a statement is one`
      : null,

  "no-cite-beside-rests-on": (record, at) => {
    if (!statement(record)) return null;
    const cited = record.sources.find((s) => Object.hasOwn(s, "cite"));
    return cited
      ? `${at}: the source ${cited.id} carries a cite beside \`${RESTS_ON}\`, which a file read from Units does not carry`
      : null;
  },

  "a-cite-on-every-source-without-rests-on": (record, at) => {
    if (statement(record)) return null;
    const bare = record.sources.find((s) => !Object.hasOwn(s, "cite"));
    return bare ? `${at}: the source ${bare.id} carries no cite, and the file carries no \`${RESTS_ON}\`` : null;
  },

  "one-relation-named-by-no-other": (record, at) => {
    if (!Array.isArray(record.relations) || !record.relations.every(isMap)) return null;
    const tops = topsOf(record);
    return tops.length > 1
      ? `${at}: the Relations ${tops.map((c) => c.id).join(", ")} are each named by no other; one is`
      : null;
  },
});
