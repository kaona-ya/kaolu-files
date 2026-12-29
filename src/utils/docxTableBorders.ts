// Which tables of a Word document draw their cell borders. The iPhone's system reader keeps the
// borders written on a table or a cell but drops those that come from a table style ("Table Grid"…),
// so the native conversion draws them again from this list (one flag per table, in document order,
// nested tables included).

const SIDE = /<w:(?:top|left|bottom|right|start|end|insideH|insideV)\b[^>]*\bw:val="([^"]+)"/g;

/** True when a border block has at least one visible side. */
function hasVisibleSide(block: string): boolean {
  for (const m of block.matchAll(SIDE)) {
    if (m[1] !== 'nil' && m[1] !== 'none') return true;
  }
  return false;
}

function blocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<w:${tag}\\b[^>]*>([\\s\\S]*?)</w:${tag}>`, 'g');
  return Array.from(xml.matchAll(re), (m) => m[1]);
}

/** Table styles with visible borders, following basedOn. */
function borderedTableStyles(stylesXml: string): Set<string> {
  const own = new Map<string, { bordered: boolean; basedOn: string | null }>();
  const re = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
  for (const m of stylesXml.matchAll(re)) {
    const attrs = m[1];
    if (!/w:type="table"/.test(attrs)) continue;
    const id = /w:styleId="([^"]+)"/.exec(attrs)?.[1];
    if (!id) continue;
    const body = m[2];
    // Only the table-wide properties: conditional parts (first row…) are not borders of every cell
    const main = body.replace(/<w:tblStylePr\b[\s\S]*?<\/w:tblStylePr>/g, '');
    const bordered = blocks(main, 'tblBorders').some(hasVisibleSide);
    const basedOn = /<w:basedOn\b[^>]*w:val="([^"]+)"/.exec(main)?.[1] ?? null;
    own.set(id, { bordered, basedOn });
  }
  const out = new Set<string>();
  for (const id of own.keys()) {
    let cur: string | null = id;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const s = own.get(cur);
      if (!s) break;
      if (s.bordered) {
        out.add(id);
        break;
      }
      cur = s.basedOn;
    }
  }
  return out;
}

export function docxTableBorders(documentXml: string, stylesXml: string | null): boolean[] {
  const styled = stylesXml ? borderedTableStyles(stylesXml) : new Set<string>();
  const flags: boolean[] = [];
  const tag = /<w:tbl\b[^>]*>|<\/w:tbl>/g;
  // Start offsets of the open tables, so each one is read once its end is known
  const open: Array<{ index: number; start: number }> = [];
  for (const m of documentXml.matchAll(tag)) {
    if (m[0].startsWith('</')) {
      const t = open.pop();
      if (!t) continue;
      const xml = documentXml.slice(t.start, m.index);
      // The table's own properties come first, before any row
      const firstRow = xml.search(/<w:tr\b/);
      const head = firstRow >= 0 ? xml.slice(0, firstRow) : xml;
      const style = /<w:tblStyle\b[^>]*w:val="([^"]+)"/.exec(head)?.[1];
      flags[t.index] =
        blocks(head, 'tblBorders').some(hasVisibleSide) ||
        (style ? styled.has(style) : false) ||
        blocks(xml, 'tcBorders').some(hasVisibleSide);
    } else {
      open.push({ index: flags.length, start: (m.index ?? 0) + m[0].length });
      flags.push(false);
    }
  }
  return flags;
}
