// The check over one record: every refusal is one line naming the element by
// its id and its key. The form is schema/record.schema.json.

const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const BRACED = /\{([^{}]*)\}/g;
const ARTICLE = /^(the|a|an)\s+/i;

const KEYS = {
  record: ['texts', 'roles', 'relations', 'considered'],
  text: ['id', 'text'],
  role: ['id', 'abstraction', 'target'],
  roleAbstraction: ['name', 'context'],
  roleTarget: ['text', 'words', 'attributes'],
  pair: ['id', 'between', 'abstraction', 'target'],
  pairAbstraction: ['name', 'holds'],
  join: ['id', 'relates', 'abstraction', 'target'],
  joinAbstraction: ['name', 'holds', 'holds_over_relations'],
  relationTarget: ['text', 'words'],
  considered: ['relations', 'verdict', 'why'],
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const quote = (s) => JSON.stringify(s);

// A phrase as it is looked for in other values: lower case, without a leading article.
export function bare(phrase) {
  return String(phrase).trim().replace(ARTICLE, '').toLowerCase();
}

// Does `phrase` stand in `value` as whole words, ignoring case?
export function standsIn(phrase, value) {
  const p = bare(phrase);
  if (!p) return false;
  const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(String(value));
}

export function outsideBraces(value) {
  return String(value).replace(BRACED, ' ');
}

export function bracedIds(value) {
  return [...String(value).matchAll(BRACED)].map((m) => m[1]);
}

function keyLines(id, where, value, keys, out) {
  if (!isObject(value)) {
    out.push(`${id} ${where}: is not an object`);
    return false;
  }
  for (const k of Object.keys(value)) if (!keys.includes(k)) out.push(`${id} ${where}: carries a key the form does not declare: ${quote(k)}`);
  for (const k of keys) if (!(k in value)) out.push(`${id} ${where}: misses the key ${quote(k)}`);
  return keys.every((k) => k in value);
}

const join = (where, key) => (where ? `${where}.${key}` : key);

export function checkRecord(record) {
  const out = [];
  if (!keyLines('record', '', record, KEYS.record, out)) return out;
  for (const k of ['texts', 'roles', 'relations', 'considered']) {
    if (!Array.isArray(record[k])) out.push(`record ${k}: is not a list`);
  }
  if (out.length) return out;

  const texts = new Map();
  for (const t of record.texts) {
    const id = isObject(t) && isText(t.id) ? t.id : 'text';
    if (!keyLines(id, 'text', t, KEYS.text, out)) continue;
    if (texts.has(t.id)) out.push(`${t.id} id: is repeated`);
    if (!isText(t.text)) out.push(`${t.id} text: is empty`);
    texts.set(t.id, String(t.text));
  }
  if (record.roles.length === 0) out.push('record roles: is empty');
  if (record.relations.length === 0) out.push('record relations: is empty');

  const roles = new Map();
  const relations = new Map();
  const names = { role: new Set(), relation: new Set() };
  const ids = new Set(texts.keys());

  const seeId = (el, kind) => {
    if (!isObject(el) || !isText(el.id)) {
      out.push(`${kind} id: is missing`);
      return null;
    }
    if (ids.has(el.id)) out.push(`${el.id} id: is repeated`);
    ids.add(el.id);
    return el.id;
  };

  const seeName = (id, abstraction, kind) => {
    const name = abstraction.name;
    if (typeof name !== 'string' || !SNAKE.test(name)) out.push(`${id} abstraction.name: is not one lower-case word joined by underscores: ${quote(name)}`);
    else if (names[kind].has(name)) out.push(`${id} abstraction.name: is repeated: ${quote(name)}`);
    names[kind].add(name);
  };

  // Each target entry names a text once, and its words occur in that text.
  const seeTarget = (id, target, keys, wordsRequired) => {
    if (!Array.isArray(target) || target.length === 0) {
      out.push(`${id} target: is empty`);
      return [];
    }
    const seen = new Set();
    const entries = [];
    for (const entry of target) {
      const where = isObject(entry) && isText(entry.text) ? `target.${entry.text}` : 'target';
      if (!keyLines(id, where, entry, keys, out)) continue;
      if (!texts.has(entry.text)) {
        out.push(`${id} target.text: names no text: ${quote(entry.text)}`);
        continue;
      }
      if (seen.has(entry.text)) out.push(`${id} ${where}: names its text twice`);
      seen.add(entry.text);
      const body = texts.get(entry.text);
      if (!Array.isArray(entry.words)) out.push(`${id} ${where}.words: is not a list`);
      else {
        if (entry.words.length === 0 && wordsRequired) out.push(`${id} ${where}.words: is empty, so the text does not state it`);
        for (const w of entry.words) {
          if (!isText(w)) out.push(`${id} ${where}.words: holds an empty phrase`);
          else if (!body.includes(w)) out.push(`${id} ${where}.words: does not occur in the text: ${quote(w)}`);
        }
      }
      if ('attributes' in entry) {
        if (!Array.isArray(entry.attributes)) out.push(`${id} ${where}.attributes: is not a list`);
        else for (const a of entry.attributes) {
          if (!isText(a)) out.push(`${id} ${where}.attributes: holds an empty phrase`);
          else if (!body.includes(a)) out.push(`${id} ${where}.attributes: does not occur in the text: ${quote(a)}`);
        }
      }
      entries.push(entry);
    }
    return entries;
  };

  for (const role of record.roles) {
    const id = seeId(role, 'role');
    if (!id) continue;
    if (!keyLines(id, 'role', role, KEYS.role, out)) continue;
    if (!keyLines(id, 'abstraction', role.abstraction, KEYS.roleAbstraction, out)) continue;
    seeName(id, role.abstraction, 'role');
    if (!isText(role.abstraction.context)) out.push(`${id} abstraction.context: is empty`);
    roles.set(id, { role, entries: seeTarget(id, role.target, KEYS.roleTarget, true) });
  }

  for (const rel of record.relations) {
    const id = seeId(rel, 'relation');
    if (!id) continue;
    const hasBetween = isObject(rel) && 'between' in rel;
    const hasRelates = isObject(rel) && 'relates' in rel;
    if (hasBetween === hasRelates) {
      out.push(`${id} relation: carries ${hasBetween ? 'both between and relates' : 'neither between nor relates'}`);
      continue;
    }
    const keys = hasBetween ? KEYS.pair : KEYS.join;
    if (!keyLines(id, 'relation', rel, keys, out)) continue;
    if (!keyLines(id, 'abstraction', rel.abstraction, hasBetween ? KEYS.pairAbstraction : KEYS.joinAbstraction, out)) continue;
    seeName(id, rel.abstraction, 'relation');
    for (const k of hasBetween ? ['holds'] : ['holds', 'holds_over_relations']) {
      if (!isText(rel.abstraction[k])) out.push(`${id} abstraction.${k}: is empty`);
    }
    const ends = hasBetween ? rel.between : rel.relates;
    const endKey = hasBetween ? 'between' : 'relates';
    if (!Array.isArray(ends) || ends.length !== 2) out.push(`${id} ${endKey}: does not name exactly two`);
    relations.set(id, { rel, pair: hasBetween, ends: Array.isArray(ends) ? ends : [], entries: seeTarget(id, rel.target, KEYS.relationTarget, hasBetween) });
  }

  // The ends of every Relation, and the braces of every `holds`.
  for (const [id, { rel, pair, ends }] of relations) {
    const pool = pair ? roles : relations;
    const endKey = pair ? 'between' : 'relates';
    for (const e of ends) if (!pool.has(e)) out.push(`${id} ${endKey}: names no ${pair ? 'Role' : 'Relation'}: ${quote(e)}`);
    if (pair) {
      const braced = bracedIds(rel.abstraction.holds);
      for (const e of ends) if (roles.has(e) && !braced.includes(e)) out.push(`${id} abstraction.holds: does not write {${e}}`);
      for (const b of braced) if (!roles.has(b)) out.push(`${id} abstraction.holds: writes in braces no Role: ${quote(b)}`);
    } else {
      const over = bracedIds(rel.abstraction.holds_over_relations);
      for (const e of ends) if (relations.has(e) && !over.includes(e)) out.push(`${id} abstraction.holds_over_relations: does not write {${e}}`);
      for (const b of over) if (!ends.includes(b)) out.push(`${id} abstraction.holds_over_relations: writes in braces another name: ${quote(b)}`);
      const under = rolesUnder(id, relations);
      const braced = bracedIds(rel.abstraction.holds);
      if (braced.length === 0) out.push(`${id} abstraction.holds: writes no Role in braces`);
      for (const b of braced) if (!under.has(b)) out.push(`${id} abstraction.holds: writes in braces a Role no Relation under it is between: ${quote(b)}`);
    }
  }

  for (const id of relations.keys()) if (reaches(id, id, relations, new Set())) out.push(`${id} relates: is related to itself through others`);

  const named = new Set();
  for (const { pair, ends } of relations.values()) if (pair) ends.forEach((e) => named.add(e));
  for (const id of roles.keys()) if (!named.has(id)) out.push(`${id} role: no Relation's between names it`);

  checkWords(roles, relations, out);
  checkConsidered(record.considered, relations, out);
  return out;
}

function rolesUnder(id, relations, seen = new Set()) {
  const found = new Set();
  if (seen.has(id)) return found;
  seen.add(id);
  const node = relations.get(id);
  if (!node) return found;
  if (node.pair) node.ends.forEach((e) => found.add(e));
  else for (const e of node.ends) rolesUnder(e, relations, seen).forEach((r) => found.add(r));
  return found;
}

function reaches(from, goal, relations, seen) {
  const node = relations.get(from);
  if (!node || node.pair) return false;
  for (const e of node.ends) {
    if (e === goal) return true;
    if (seen.has(e)) continue;
    seen.add(e);
    if (reaches(e, goal, relations, seen)) return true;
  }
  return false;
}

// Refusals 3 and 4: the two vocabularies kept apart.
function checkWords(roles, relations, out) {
  const wordsOf = [];
  for (const [id, { entries }] of roles) {
    for (const e of entries) for (const w of Array.isArray(e.words) ? e.words : []) if (isText(w)) wordsOf.push({ id, text: e.text, w });
  }
  for (const [id, { role, entries }] of roles) {
    const name = String(role.abstraction.name).replace(/_/g, ' ');
    for (const { id: owner, w } of wordsOf) {
      if (owner === id && bare(w) === name.toLowerCase()) out.push(`${id} abstraction.name: is the text's own words: ${quote(role.abstraction.name)}`);
    }
    for (const { id: owner, w } of wordsOf) {
      if (standsIn(w, role.abstraction.context)) out.push(`${id} abstraction.context: writes ${owner}'s words outside braces: ${quote(bare(w))}`);
    }
    for (const e of entries) {
      for (const a of Array.isArray(e.attributes) ? e.attributes : []) {
        for (const { id: other, text, w } of wordsOf) {
          if (other !== id && text === e.text && standsIn(w, a)) out.push(`${id} target.${e.text}.attributes: carries ${other}'s words, so it states a Relation: ${quote(a)}`);
        }
      }
    }
  }
  for (const [id, { rel }] of relations) {
    for (const k of ['holds', 'holds_over_relations']) {
      if (!(k in rel.abstraction)) continue;
      const plain = outsideBraces(rel.abstraction[k]);
      for (const { id: owner, w } of wordsOf) {
        if (standsIn(w, plain)) out.push(`${id} abstraction.${k}: writes ${owner}'s words outside braces: ${quote(bare(w))}`);
      }
    }
  }
  dedupe(out);
}

function dedupe(out) {
  const kept = [...new Set(out)];
  out.length = 0;
  out.push(...kept);
}

function checkConsidered(considered, relations, out) {
  const joins = [...relations].filter(([, n]) => !n.pair);
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const relatesExactly = (ids) => joins.some(([, n]) => sameSet(n.ends, ids));
  const connected = [];
  const unjoined = new Set();
  considered.forEach((row, i) => {
    const id = `considered.${i + 1}`;
    if (!keyLines(id, 'row', row, KEYS.considered, out)) return;
    if (!Array.isArray(row.relations) || row.relations.length < 2) {
      out.push(`${id} relations: names fewer than two Relations`);
      return;
    }
    for (const r of row.relations) if (!relations.has(r)) out.push(`${id} relations: names no Relation: ${quote(r)}`);
    if (!isText(row.why)) out.push(`${id} why: is empty`);
    if (row.verdict === 'connected') {
      if (!relatesExactly(row.relations)) out.push(`${id} verdict: is connected, and no Relation relates exactly these`);
      connected.push(row.relations);
    } else if (row.verdict === 'not_connected') {
      if (relatesExactly(row.relations)) out.push(`${id} verdict: is not_connected, and a Relation relates exactly these`);
      row.relations.forEach((r) => unjoined.add(r));
    } else out.push(`${id} verdict: is neither connected nor not_connected: ${quote(row.verdict)}`);
  });
  for (const [id, n] of joins) if (!connected.some((c) => sameSet(c, n.ends))) out.push(`${id} considered: has no connected row`);
  const related = new Set(joins.flatMap(([, n]) => n.ends));
  const tops = [...relations.keys()].filter((id) => !related.has(id));
  if (tops.length >= 2) for (const id of tops) if (!unjoined.has(id)) out.push(`${id} considered: is related by no other and stands in no not_connected row`);
}

// The joins between Relations that the texts state by no word.
export function unwordedJoins(record) {
  return record.relations.filter((r) => 'relates' in r && (r.target || []).every((e) => (e.words || []).length === 0)).length;
}

// `check --text`: a text written from a record carries no Target words and no attribute.
export function checkWritten(record, written) {
  const out = [];
  for (const role of record.roles || []) {
    for (const e of role.target || []) {
      for (const w of e.words || []) if (standsIn(w, written)) out.push(`text: carries ${role.id}'s words: ${quote(bare(w))}`);
      for (const a of e.attributes || []) if (standsIn(a, written)) out.push(`text: carries ${role.id}'s attribute: ${quote(bare(a))}`);
    }
  }
  return [...new Set(out)];
}
