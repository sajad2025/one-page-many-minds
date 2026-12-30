/*
 * Turns a PDF into plain text, in the browser, so every model reads the same words.
 * PDF.js (in pdfjs/) finds each piece of text and where it sits on the page. This file puts the pieces
 * back together: lines, paragraphs, words split by hyphens, superscripts, subscripts and simple fractions.
 */
const right = i => i.x + i.w;
const tall = items => Math.max(...items.map(i => i.h));
const wrap = s => [...s].length === 1 ? s : '{' + s + '}';
const part = s => /^[\p{L}\p{N}]*$/u.test(s) ? s : '(' + s + ')';

/** The value that covers the most width, such as the height of ordinary text. */
function usual(items, value, weight = i => i.w) {
  const sums = new Map();
  for (const i of items) { const v = Math.round(value(i) * 2) / 2; sums.set(v, (sums.get(v) || 0) + weight(i)); }
  return [...sums].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
}

/** Group the pieces, already in reading order, into lines. Raised and lowered pieces stay with their line. */
function toLines(items) {
  const lines = [];
  let line = null, back = 0;
  for (const i of items) {
    const h = line && tall(line), last = line?.at(-1), base = line && usual(line.filter(x => x.h > .85 * h), x => x.y);
    const raised = line && last.y > base + .2 * h;
    const near = line && (Math.abs(i.y - base) < 1.05 * Math.max(h, i.h) || (raised && Math.abs(i.y - last.y) < .5 * h));
    // A denominator starts back under its numerator, so allow a return to just before the raised part.
    if (near && raised) { let k = line.length - 1; while (k > 0 && line[k - 1].y > base + .2 * h) k--; back = k ? right(line[k - 1]) : line[0].x - 1.5 * h; }
    else if (line) back = right(last);
    if (near && i.x >= back - .35 * h) line.push(i); else lines.push(line = [i]);
  }
  return lines;
}

/** Write one line as text. Wide gaps become tabs, and `cells`, if given, collects where each part between tabs starts. */
function write(items, cells = []) {
  const h = tall(items), heights = [...new Set(items.filter(i => i.h > .85 * h).sort((a, b) => b.w - a.w).map(i => i.y))];
  // The widest piece is usually on the baseline. If that makes no sense of the rest, try the others.
  for (const base of heights.slice(0, 5)) {
    const at = [], text = writeOn(items, base, h, at);
    if (text !== null) { cells.push(...at); return text; }
  }
  return null;
}

/** Write one line around a given baseline, or return null if its pieces don't fit together. */
function writeOn(items, base, h, cells) {
  const rel = i => (i.y - base) / h;
  let out = '', end = null, n = 0;
  const add = (s, x, glue) => { const gap = end === null ? 0 : (x - end) / h, tab = !glue && gap > .9; if (tab || !out) cells.push(x); out += (glue ? '' : tab ? '\t' : gap > .13 && !/\s$/.test(out) ? ' ' : '') + s; };
  const run = test => { const from = n; while (n < items.length && test(items[n], items[n - 1], n === from)) n++; return items.slice(from, n); };
  while (n < items.length) {
    const i = items[n], r = rel(i), small = i.h < .85 * h;
    if (Math.abs(r) < (small ? .08 : .2)) { add(i.s, i.x); end = right(i); n++; continue; }
    const up = r > 0, start = n, group = run((x, before, first) => first || ((up ? rel(x) > .15 : rel(x) < -.05) && x.x >= right(before) - .1 * h)
      || (up && rel(x) > .05 && x.h < .85 * i.h && x.x > i.x));
    if (group.length === items.length) return null;
    const edge = Math.max(...group.map(right)), gap = end === null ? 1 : (i.x - end) / h;
    const next = items[n], under = next && next.x < edge - .1 * h && (start === 0 || gap < .9);
    // Raised and lowered together: x with an index and a power sits closer in than a small fraction does.
    const script = small && gap < .3 && under && (gap < .08 || Math.abs(rel(next)) < .32) && !next.s.includes('√');
    if (under) {
      const other = run((x, before, first) => first || (x.x >= right(before) - .35 * h && !(Math.abs(rel(x)) < .1 && x.x >= edge - .1 * h)) || (x.h < .85 * next.h && x.x > next.x && x.x < edge));
      // The two halves of a fraction share a middle.
      const middle = g => (g[0].x + Math.max(...g.map(right))) / 2;
      if (!script && (Math.abs(middle(group) - middle(other)) > .6 * h || (up ? rel(other[0]) > -.1 : true))) return null;
      const [a, b] = [group, other].map(x => write(x)?.replaceAll('\t', ' '));
      if (a === undefined || b === undefined) return null;
      if (script) add(up ? '_' + wrap(b) + '^' + wrap(a) : '_' + wrap(a) + '^' + wrap(b), i.x, true);
      else add(up ? part(a) + '/' + part(b) : b + ' ' + a, i.x);
      end = Math.max(edge, ...other.map(right));
    } else {
      const inner = [], t = write(group, inner);
      if (t === null) return null;
      if (small && start === 0 && up) { add('^' + wrap(t) + ' ', i.x); }
      else if (small && start > 0 && gap < .5) add((up ? '^' : '_') + wrap(t), i.x, true); else add(t, i.x);
      cells.push(...inner.slice(1));
      end = edge;
    }
  }
  return out.trim();
}

/** Lay out table rows so that every value stays under its own heading, even when cells are empty. */
function toTable(rows) {
  const unit = .5 * usual(rows, r => r.h), left = Math.min(...rows.map(r => r.x)), out = [];
  const cells = rows.flatMap(r => r.text.split('\t').map((s, k) => ({ s, x: r.cells[k] ?? r.x, y: r.y })));
  for (const y of [...new Set(cells.map(c => c.y))].sort((a, b) => b - a)) {
    const near = out.find(o => Math.abs(o.y - y) < .6 * unit);
    if (near) near.cells.push(...cells.filter(c => c.y === y)); else out.push({ y, cells: cells.filter(c => c.y === y) });
  }
  return out.map(o => o.cells.sort((a, b) => a.x - b.x).reduce((t, c) => t + ' '.repeat(Math.max(t ? 2 : 0, Math.round((c.x - left) / unit) - t.length)) + c.s, '')).join('\n');
}

/** Find runs of table rows, and replace each run with one laid-out block. */
function withTables(lines) {
  const parts = l => l.text.split('\t'), row = l => l && parts(l).length > 1 && (parts(l).length > 2 || Math.max(...parts(l).map(p => p.length)) < 45);
  const h = usual(lines, l => l.h, l => l.text.length), out = [], short = (l, m) => l && l.text.length < 32 && Math.abs(l.y - m.y) < 6 * m.h;
  for (let n = 0; n < lines.length; n++) {
    let end = n;
    // Rows can have a few short, stacked pieces between them.
    if (row(lines[n])) for (let k = n + 1; k < lines.length && k - end < 60; k++) { if (row(lines[k])) end = k; else if (!short(lines[k], lines[k - 1])) break; }
    // Several short pieces closer together than lines of text are a stacked equation.
    if (!row(lines[n]) && short(lines[n], lines[n]) && !(n && Math.abs(lines[n].x - lines[n - 1].x) < h && !short(lines[n - 1], lines[n - 1]))) {
      let k = n, stacked = 0;
      while (k + 1 < lines.length && (short(lines[k + 1], lines[k]) || row(lines[k + 1]))) { k++; if (lines[k - 1].y - lines[k].y < .95 * h) stacked++; }
      if (stacked && k - n > 1) end = k;
    }
    if (end === n) { out.push({ ...lines[n], text: parts(lines[n]).join(parts(lines[n]).length > 2 ? '   ' : ' '), table: parts(lines[n]).length > 2 }); continue; }
    const rows = lines.slice(n, end + 1), last = rows.at(-1);
    out.push({ ...last, text: toTable(rows), table: true, top: rows[0].y });
    n = end;
  }
  return out;
}

/** Join lines into paragraphs. `whole` is every line, used to tell a real hyphen from a split word. */
function toParagraphs(all, whole) {
  const lines = withTables(all);
  const step = usual(all.slice(1).map((l, k) => ({ d: all[k].y - l.y, w: 1 })).filter(x => x.d > 0), x => x.d);
  // A line that stops early, with room for the next word, was ended on purpose.
  const full = (p, at, l) => {
    const edge = Math.max(...lines.slice(Math.max(0, at - 6), at + 7).filter(x => !x.table && Math.abs(x.x - p.x) < 5 * p.h).map(x => x.right));
    return p.right + (l.text.split(' ')[0].length * .45 + .3) * l.h > edge;
  };
  let out = '';
  lines.forEach((l, k) => {
    const p = lines[k - 1];
    if (!p) { out = l.text; return; }
    const drop = p.y - (l.top ?? l.y), jump = drop < 0, same = Math.abs(l.h - p.h) < .6, indent = l.x - p.x, table = l.table || p.table;
    const item = /^(•|–|\d+\.|\[\d+\]|\(\w+\))\s/.test(p.text);
    const flows = same && !table && (jump ? !/[.:!?]$/.test(p.text) && l.h > 0 && /^[\p{Ll}(]/u.test(l.text)
      : drop < Math.max(1.35 * step, 1.3 * l.h) && full(p, k - 1, l) && indent < (item || !/[.:?!]$/.test(p.text) ? 4 : .6) * l.h && indent > -4 * l.h);
    if (!flows) { out += (jump || drop > 1.35 * step || !same || (indent > .6 * l.h && !table) ? '\n\n' : '\n') + l.text; return; }
    const cut = /(\p{L}+)-$/u.exec(out), word = /^\p{Ll}+/u.exec(l.text);
    if (cut && word) out = whole.includes(cut[1] + '-' + word[0]) ? out + l.text : out.slice(0, -1) + l.text;
    else out += ' ' + l.text;
  });
  return out;
}

function pageLines(content) {
  let items = content.items.filter(i => i.str?.trim()).map(i => ({
    s: i.str.replace(/[\ue000-\uf8ff]/g, '').replace(/[\u0000-\u001f]/g, '\ufffd'), x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || Math.hypot(i.transform[2], i.transform[3]), flat: Math.abs(i.transform[1]) < .01 * Math.abs(i.transform[0]),
  })).filter(i => i.s.trim());
  // Sideways text is usually a stamp in the margin. Keep it only when the whole page is sideways.
  const flat = items.filter(i => i.flat);
  if (flat.length * 2 > items.length) items = flat;
  // A root sign hangs from its top edge, so give it the height of what it covers.
  items.forEach((i, k) => { const next = items[k + 1]; if (i.s.endsWith('√') && next && Math.abs(next.y - i.y) < 1.2 * i.h) i.y = next.y; });
  // A line that doesn't fit together is stacked maths. Split it into level pieces, to be laid out as on the page.
  const level = l => l.reduce((out, i) => { const last = out.at(-1)?.at(-1); if (last && Math.abs(i.y - last.y) < .2 * last.h && i.x > last.x) out.at(-1).push(i); else out.push([i]); return out; }, []);
  const lines = toLines(items).flatMap(l => write(l) === null ? level(l) : [l]).map(l => { const cells = []; return { text: write(l, cells) ?? l.map(i => i.s).join(' '), cells, x: l[0].x, y: usual(l, i => i.y), h: usual(l, i => i.h), right: Math.max(...l.map(right)) }; });
  // Drop the page number.
  for (const k of [lines.length - 1, 0]) if (/^\d{1,4}$/.test(lines[k]?.text || '')) { lines.splice(k, 1); break; }
  return lines;
}

/** @returns {Promise<{text: string, pages: number, blank: number}>} `blank` counts pages with no text, such as scans. */
export async function pdfText(bytes, pdfjs) {
  const task = pdfjs.getDocument({ data: bytes, verbosity: 0, isEvalSupported: false, useSystemFonts: false, disableFontFace: true });
  try {
    const doc = await task.promise, pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push(pageLines(await page.getTextContent()));
      page.cleanup();
    }
    const whole = pages.flat().map(l => l.text).join('\n');
    return {
      text: pages.map((lines, k) => '[Page ' + (k + 1) + ']\n' + (lines.length ? toParagraphs(lines, whole) : '(no text found on this page)')).join('\n\n'),
      pages: pages.length,
      blank: pages.filter(l => !l.length).length,
    };
  } finally { task.destroy(); }
}
