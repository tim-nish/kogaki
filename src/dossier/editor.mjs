// dossier/editor — the RoleTree part's view of a state of the Roles and the editor that floats over the Dossier
// (kogaki#2114). The page carries every function here as its text beside `roleNodesOf` and `applyRoleLine`
// (src/document-plan/role-lines.mjs), so each refers to nothing but those and the others here; the page is drawn from
// `roleTreeView` too, so what the editor draws for the state the page was drawn with is what the page holds.
import { applyRoleLine, roleNodesOf } from "../document-plan/role-lines.mjs";

// THE LINE ABOVE THE ROLETREE PART'S TWO COLUMNS.
export function roleCountLine(trees, unshared) {
  return `${trees} ${trees === 1 ? "tree" : "trees"} and ${unshared} ${unshared === 1 ? "Role" : "Roles"} that ${unshared === 1 ? "is" : "are"} not shared.`;
}

// THE ROLETREE GRAPH (kogaki#2105): every Role of the plan, top down. Each tree is drawn with one arrow from a Role to
// each Role attached under it, a shared or tree Role with no Attachment is a tree of one node, and the Roles that are
// not shared and stand in no tree are single nodes in one box `not shared`. Single nodes stand in columns of three,
// joined by links the graph does not show, so a long list grows down. A shared Role's node is edged in its colour.
// `tree` is what `roleNodesOf` gives, `idOf` and `colourOf` map a node's name to its id and colour.
export function roleGraphText(tree, idOf, colourOf) {
  const columns = 3;
  const lines = ["flowchart TD"];
  const quote = (s) => `"${String(s).replace(/"/g, "#quot;")}"`;
  const node = (n, pad) => {
    lines.push(`${pad}${idOf[n.name]}[${quote(n.label)}]`);
    if (colourOf[n.name]) lines.push(`${pad}style ${idOf[n.name]} stroke:${colourOf[n.name]},stroke-width:3px`);
  };
  const grid = (ns, pad) =>
    ns.forEach((n, i) => i >= columns && lines.push(`${pad}${idOf[ns[i - columns].name]} ~~~ ${idOf[n.name]}`));
  const walk = (n) => {
    node(n, "  ");
    for (const c of n.children) {
      lines.push(`  ${idOf[n.name]} --> ${idOf[c.name]}`);
      walk(c);
    }
  };
  tree.roots.filter((n) => n.children.length).forEach(walk);
  const single = tree.roots.filter((n) => !n.children.length);
  single.forEach((n) => node(n, "  "));
  grid(single, "  ");
  if (tree.loose.length) {
    lines.push(`  subgraph not_shared[${quote("not shared")}]`, "    direction TB");
    tree.loose.forEach((n) => node(n, "    "));
    grid(tree.loose, "    ");
    lines.push("  end");
  }
  return lines.join("\n");
}

// WHAT THE ROLETREE PART SHOWS FOR A STATE: the graph's text, the line above it, for each row of the Legs table the
// nodes of its Leg's Roles and its shared nodes with their colours, for each Role of an RS file `<rs>:<role id>` the
// label and colour its marked words carry, and each node's label by its id. `look` holds the ids and colours of the
// nodes the page was drawn with, the list of colours and the Legs of the table's rows: a node made since takes the id
// `n<k>`, and a shared Role made since the next colour of the list.
export function roleTreeView(state, data, look) {
  const tree = roleNodesOf(state, data);
  const idOf = {};
  const colourOf = {};
  let fresh = 0;
  let next = Object.keys(look.colours).length;
  for (const n of tree.nodes) {
    idOf[n.name] = look.ids[n.name] || `n${fresh++}`;
    if (n.kind === "shared") colourOf[n.name] = look.colours[n.name] || look.palette[next++ % look.palette.length];
  }
  const memberOf = new Map();
  (state.shared_roles || []).forEach((s) => s.members.forEach((m) => memberOf.set(`${m.rs}:${m.role}`, s.name)));
  const nodeOfRole = (rs, id) => tree.byName.get(memberOf.get(`${rs}:${id}`) || `${rs}:${id}`);
  const rows = look.legs.map((leg) => {
    const held = [...new Set((data.roles[leg] || []).map((r) => nodeOfRole(leg, r.id)).filter(Boolean))];
    return {
      nodes: held.map((n) => idOf[n.name]).join(" "),
      colours: held
        .filter((n) => colourOf[n.name])
        .map((n) => `${idOf[n.name]}=${colourOf[n.name]}`)
        .join(" "),
    };
  });
  const marks = {};
  for (const rs of data.order)
    for (const r of data.roles[rs] || []) {
      const n = nodeOfRole(rs, r.id);
      if (n) marks[`${rs}:${r.id}`] = { label: n.label, colour: colourOf[n.name] || null };
    }
  const labels = {};
  for (const n of tree.nodes) labels[idOf[n.name]] = n.label;
  return {
    tree,
    idOf,
    colourOf,
    text: roleGraphText(tree, idOf, colourOf),
    count: roleCountLine(tree.roots.length, tree.loose.length),
    rows,
    marks,
    labels,
  };
}

// THE RECORD OF THE EDITOR: `{ lines, undone }`, the lines applied in order and those Undo took back, the last taken
// back last.
export function emptyRecord() {
  return { lines: [], undone: [] };
}
// The state the record gives over the state the page was drawn with, or null where a line of it is refused.
export function recordState(record, base, data) {
  let state = base;
  for (const line of record.lines) {
    const r = applyRoleLine(state, data, line);
    if (r.refusal) return null;
    state = r.state;
  }
  return state;
}
// One line applied after the record: `{ record, state }`, or `{ refusal }` with nothing recorded.
export function recordApply(record, base, data, line) {
  const r = applyRoleLine(recordState(record, base, data) || base, data, line);
  if (r.refusal) return { refusal: r.refusal };
  return { record: { lines: [...record.lines, String(line).trim()], undone: [] }, state: r.state };
}
export function recordUndo(record) {
  if (!record.lines.length) return record;
  return { lines: record.lines.slice(0, -1), undone: [...record.undone, record.lines[record.lines.length - 1]] };
}
export function recordRedo(record) {
  if (!record.undone.length) return record;
  return { lines: [...record.lines, record.undone[record.undone.length - 1]], undone: record.undone.slice(0, -1) };
}
// What Copy writes: the recorded lines, one to a line, as `node src/document-plan.mjs edit --file` reads them.
export function recordText(record) {
  return record.lines.map((l) => `${l}\n`).join("");
}

// THE EDITOR ON THE PAGE: the control opens and closes the panel; a click on a node or a marked word while it is open
// writes the Role's label into the box, after the sign where the box holds one; Enter applies the line; Undo, Redo,
// Restore and Copy act on the record, which the browser keeps under the plan's folder and the digest of the state the
// page was drawn with. After each change the graph, the line above it, the rows' nodes and the marked words are drawn
// again from the record's state.
export function startRoleEditor() {
  const win = /** @type {any} */ (globalThis);
  const doc = win.document;
  const source = doc.getElementById("role-lines-data");
  const panel = doc.querySelector(".role-editor");
  const toggle = doc.querySelector(".role-editor-toggle");
  const part = doc.querySelector(".role-cols");
  if (!source || !panel || !toggle || !part) return;
  const d = JSON.parse(source.textContent);
  const key = `kogaki-role-lines:${d.folder}:${d.digest}`;
  let record = emptyRecord();
  try {
    const kept = JSON.parse(win.localStorage.getItem(key) || "null");
    if (kept && Array.isArray(kept.lines) && Array.isArray(kept.undone)) record = kept;
  } catch {
    record = emptyRecord();
  }
  const box = panel.querySelector(".role-line");
  const said = panel.querySelector(".role-refusal");
  const list = panel.querySelector(".role-record");
  const button = (act) => panel.querySelector(`button[data-act="${act}"]`);
  const graph = part.querySelector(".role-graph .mermaid");
  const asText = part.querySelector(".role-graph pre");
  const count = doc.querySelector("#roletree > p.line");
  const rows = [...part.querySelectorAll("tr[data-nodes]")];
  let view = roleTreeView(d.state, d.data, d.look);
  let drawn = 0;
  let drawing = Promise.resolve();
  const show = () => {
    view = roleTreeView(recordState(record, d.state, d.data) || d.state, d.data, d.look);
    try {
      win.localStorage.setItem(key, JSON.stringify(record));
    } catch {
      said.textContent = "";
    }
    list.replaceChildren(
      ...record.lines.map((l) => {
        const li = doc.createElement("li");
        li.textContent = l;
        return li;
      }),
    );
    button("undo").disabled = !record.lines.length;
    button("redo").disabled = !record.undone.length;
    if (count) count.textContent = view.count;
    if (asText) asText.textContent = view.text;
    rows.forEach((r, i) => {
      r.dataset.nodes = view.rows[i].nodes;
      r.dataset.colours = view.rows[i].colours;
    });
    doc.querySelectorAll("mark[data-role]").forEach((m) => {
      const v = view.marks[m.dataset.role];
      if (!v) return;
      m.title = v.label;
      if (v.colour) {
        m.style.background = v.colour;
        m.classList.remove("plain");
      } else {
        m.style.removeProperty("background");
        m.classList.add("plain");
      }
    });
    // One drawing at a time, each of the view current when its turn comes.
    if (win.mermaid && graph)
      drawing = drawing
        .then(async () => {
          drawn += 1;
          const out = await win.mermaid.render(`role-graph-${drawn}`, view.text);
          graph.innerHTML = out.svg;
        })
        .catch((e) => {
          said.textContent = String(e && e.message ? e.message : e);
        });
  };
  const SIGN = /^(.*?)(\s*=\s*|\s+x\s+|\s*:\s*)/;
  const put = (label) => {
    const m = SIGN.exec(box.value);
    box.value = m ? `${m[1].trim()}${m[2].trim() === ":" ? ": " : ` ${m[2].trim()} `}${label}` : label;
    box.focus();
  };
  panel.querySelectorAll("button[data-sign]").forEach((b) =>
    b.addEventListener("click", () => {
      const m = SIGN.exec(box.value);
      box.value = `${(m ? m[1] : box.value).trim()}${b.dataset.sign}`;
      box.focus();
    }),
  );
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) box.focus();
  });
  doc.addEventListener("click", (e) => {
    if (panel.hidden || !e.target.closest) return;
    const g = e.target.closest(".role-graph g.node");
    const mark = e.target.closest("mark[data-role]");
    const id = g && (/flowchart-([tn]\d+)-/.exec(g.id) || [])[1];
    if (id && view.labels[id]) put(view.labels[id]);
    else if (mark && view.marks[mark.dataset.role]) put(view.marks[mark.dataset.role].label);
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const r = recordApply(record, d.state, d.data, box.value);
    if (r.refusal) {
      said.textContent = r.refusal;
      return;
    }
    record = r.record;
    box.value = "";
    said.textContent = "";
    show();
  });
  button("undo").addEventListener("click", () => {
    record = recordUndo(record);
    show();
  });
  button("redo").addEventListener("click", () => {
    record = recordRedo(record);
    show();
  });
  button("restore").addEventListener("click", () => {
    record = emptyRecord();
    said.textContent = "";
    show();
  });
  button("copy").addEventListener("click", () => {
    const t = recordText(record);
    const old = () => {
      const a = doc.createElement("textarea");
      a.value = t;
      doc.body.append(a);
      a.select();
      doc.execCommand("copy");
      a.remove();
    };
    (win.navigator.clipboard ? win.navigator.clipboard.writeText(t) : Promise.reject()).catch(old);
  });
  button("undo").disabled = !record.lines.length;
  button("redo").disabled = !record.undone.length;
  if (record.lines.length || record.undone.length) {
    if (win.mermaid) show();
    else doc.addEventListener("mermaid-ready", () => show(), { once: true });
  }
}
