// The reading: one model call through the installing repository's command
// line, its answer turned into a record with minted ids, and the check run
// over it. A refused answer is asked again with its refusals, three calls at most.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { checkRecord } from './check.mjs';

export const MAX_CALLS = 3;
const PROMPT = new URL('../prompt/read.prompt', import.meta.url);
const AGAIN = '=== again ===';

export function textsOf(input) {
  const list = input && Array.isArray(input.texts) ? input.texts : null;
  if (!list || list.length === 0) throw new Error('the input carries no texts');
  return list.map((t, i) => (typeof t === 'string' ? { id: `t_${i + 1}`, text: t } : { id: t.id ?? `t_${i + 1}`, text: t.text }));
}

export function promptFor(texts, history) {
  const [main, again] = readFileSync(PROMPT, 'utf8').split(`${AGAIN}\n`);
  let text = main.replace('{{input}}', JSON.stringify({ texts }, null, 2));
  const last = history[history.length - 1];
  const asked = last
    ? again.replace('{{record}}', JSON.stringify(last.record, null, 2)).replace('{{refusals}}', last.refusals.join('\n'))
    : '';
  return text.replace('{{again}}', asked);
}

function parseAnswer(stdout) {
  const s = String(stdout);
  const from = s.indexOf('{');
  const to = s.lastIndexOf('}');
  if (from < 0 || to < from) return null;
  try {
    return JSON.parse(s.slice(from, to + 1));
  } catch {
    return null;
  }
}

const rewrite = (s, map) => (typeof s === 'string' ? s.replace(/\{([^{}]*)\}/g, (m, n) => (map.has(n) ? `{${map.get(n)}}` : m)) : s);
const ids = (list, map) => (Array.isArray(list) ? list.map((n) => (map.has(n) ? map.get(n) : n)) : list);

// The model names every element; the reader mints the ids and writes them in.
export function recordFrom(texts, answer) {
  if (answer === null || typeof answer !== 'object' || Array.isArray(answer)) return { texts, roles: answer, relations: [], considered: [] };
  const roles = Array.isArray(answer.roles) ? answer.roles : [];
  const relations = Array.isArray(answer.relations) ? answer.relations : [];
  const roleIds = new Map();
  const relIds = new Map();
  roles.forEach((r, i) => {
    const name = r?.abstraction?.name;
    if (typeof name === 'string' && !roleIds.has(name)) roleIds.set(name, `r_${i + 1}`);
  });
  let pairs = 0;
  let joins = 0;
  const minted = relations.map((r) => (r && typeof r === 'object' && 'relates' in r ? `h_${++joins}` : `c_${++pairs}`));
  relations.forEach((r, i) => {
    const name = r?.abstraction?.name;
    if (typeof name === 'string' && !relIds.has(name)) relIds.set(name, minted[i]);
  });
  const out = { texts };
  out.roles = Array.isArray(answer.roles) ? roles.map((r, i) => ({ id: `r_${i + 1}`, ...r })) : answer.roles;
  out.relations = Array.isArray(answer.relations)
    ? relations.map((r, i) => {
        const rel = { id: minted[i], ...r };
        if ('between' in rel) rel.between = ids(rel.between, roleIds);
        if ('relates' in rel) rel.relates = ids(rel.relates, relIds);
        if (rel.abstraction && typeof rel.abstraction === 'object') {
          rel.abstraction = { ...rel.abstraction, holds: rewrite(rel.abstraction.holds, roleIds) };
          if ('holds_over_relations' in r.abstraction) rel.abstraction.holds_over_relations = rewrite(r.abstraction.holds_over_relations, relIds);
        }
        return rel;
      })
    : answer.relations;
  out.considered = Array.isArray(answer.considered)
    ? answer.considered.map((c) => (c && typeof c === 'object' ? { ...c, relations: ids(c.relations, relIds) } : c))
    : answer.considered;
  for (const k of Object.keys(answer)) if (!(k in out)) out[k] = answer[k];
  return out;
}

export function callModel(command, prompt) {
  const r = spawnSync('sh', ['-c', command], { input: prompt, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`the model command failed: ${r.error?.message ?? `exit ${r.status}`}`);
  return r.stdout;
}

// `{ record }` on an accepted answer, `{ refusals }` after the last refused one.
export function read(texts, command) {
  const history = [];
  for (let call = 1; call <= MAX_CALLS; call++) {
    const answer = parseAnswer(callModel(command, promptFor(texts, history)));
    const record = answer === null ? null : recordFrom(texts, answer);
    const refusals = record === null ? ['answer: is not one JSON object'] : checkRecord(record);
    if (refusals.length === 0) return { record };
    history.push({ record, refusals });
  }
  return { refusals: history[history.length - 1].refusals };
}
