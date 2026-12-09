// structure — the headings, paragraphs and code blocks of a Draft (kogaki#2089), read the same way by the profile
// `zenn` of Projection and by the Dossier's part "Japanese". A paragraph is a run of lines between blank lines, and a
// fenced code block is one paragraph; a `## ` line opens a heading and is no paragraph.
const FENCE_RE = /^(`{3,}|~{3,})(.*)$/;

// `{ sections, blocks }`: `sections[0]` holds what stands before the first heading, with `heading` null, and each
// later section a heading and its paragraphs; `blocks` holds the text of each code block, its fences included.
export function draftStructure(text) {
  const sections = [{ heading: null, paragraphs: [] }];
  const blocks = [];
  let para = null;
  let fence = null;
  const close = () => {
    if (para) sections[sections.length - 1].paragraphs.push(para.join("\n"));
    para = null;
  };
  for (const line of text.split("\n")) {
    const m = line.match(FENCE_RE);
    if (fence !== null) {
      para.push(line);
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && m[2].trim() === "") {
        blocks.push(para.join("\n"));
        close();
        fence = null;
      }
      continue;
    }
    if (m) {
      close();
      fence = m[1];
      para = [line];
    } else if (line.trim() === "") {
      close();
    } else if (line.startsWith("## ")) {
      close();
      sections.push({ heading: line.slice(3), paragraphs: [] });
    } else {
      para = para ?? [];
      para.push(line);
    }
  }
  if (fence !== null) blocks.push(para.join("\n"));
  close();
  return { sections, blocks };
}

// Where a section stands, as a refusal names it.
export const sectionName = (i) => (i === 0 ? "before the first heading" : `under heading ${i}`);

// The first difference of structure between two Drafts as one sentence, or null where they match.
export function structureDifference(en, ja) {
  const a = draftStructure(en);
  const b = draftStructure(ja);
  const headings = (s) => s.sections.length - 1;
  if (headings(a) !== headings(b)) {
    return `the English Draft holds ${headings(a)} \`## \` heading(s) and the Japanese Draft ${headings(b)}`;
  }
  for (let i = 0; i < a.sections.length; i++) {
    const [x, y] = [a.sections[i].paragraphs.length, b.sections[i].paragraphs.length];
    if (x !== y) {
      return `${sectionName(i)} the English Draft holds ${x} paragraph(s) and the Japanese Draft ${y}`;
    }
  }
  for (let n = 0; n < Math.max(a.blocks.length, b.blocks.length); n++) {
    if (a.blocks[n] !== b.blocks[n]) return `code block ${n + 1} differs between the English and the Japanese Draft`;
  }
  return null;
}
