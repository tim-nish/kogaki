// How `read` prints a record: as kept, or with every {<id>} written as its name.

export const PRINTS = ['symbols', 'sentences'];

export function printRecord(record, how) {
  if (how === 'symbols') return record;
  const names = new Map();
  for (const el of [...record.roles, ...record.relations]) names.set(el.id, el.abstraction.name);
  const write = (s) => String(s).replace(/\{([^{}]*)\}/g, (m, id) => (names.has(id) ? names.get(id) : m));
  const copy = structuredClone(record);
  for (const rel of copy.relations) {
    for (const k of ['holds', 'holds_over_relations']) if (k in rel.abstraction) rel.abstraction[k] = write(rel.abstraction[k]);
  }
  return copy;
}
