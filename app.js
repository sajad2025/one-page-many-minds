/* The page itself: settings, sending, and showing the answers. */
'use strict';
{
const $ = id => document.getElementById(id);
const IDS = Object.keys(PROVIDERS);
const WORD = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
const LEVEL = { '': 'Auto', none: 'Off', minimal: 'Very low', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Very high', max: 'Max' };
const TRY = ['Pick a number from 1 to 100. Reply with only the number.', 'Write the first sentence of a story about a lighthouse.', 'What is 17 × 23?', 'Is a hot dog a sandwich? Answer in one short paragraph.'];

/* ---- Small helpers ---- */
const box = where => ({
  get(k) { try { return JSON.parse(where().getItem('omm-' + k)); } catch { return null; } },
  set(k, v) { try { where().setItem('omm-' + k, JSON.stringify(v)); } catch { /* storage full or off */ } },
  drop(k) { try { where().removeItem('omm-' + k); } catch { /* storage off */ } },
});
const LS = box(() => localStorage), SS = box(() => sessionStorage);
const el = (tag, p, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p || {})) {
    if (k === 'click') e.addEventListener('click', v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter(x => x != null && x !== false));
  return e;
};
const cap = s => s[0].toUpperCase() + s.slice(1);
const plain = t => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4} /gm, '').trim();
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };

/* ---- State ---- */
const blank = () => ({ id: '', model: '', level: '', seed: '' });
const S = {
  n: Math.min(6, Math.max(1, LS.get('n') || 3)),
  cols: Array.from({ length: 6 }, (_, i) => ({ ...blank(), ...(LS.get('cols')?.[i] || {}) })),
  remember: !!LS.get('remember'),
  keys: {},
  lists: LS.get('lists') || {},
  notes: {},
  runs: LS.get('runs') || [],
  cur: null,
  open: -1,
  files: SS.get('files') || [],
  more: false,
};
S.keys = (S.remember ? LS : SS).get('keys') || {};

const keepKeys = () => {
  (S.remember ? LS : SS).set('keys', S.keys);
  (S.remember ? SS : LS).drop('keys');
  LS.set('remember', S.remember);
};
const keepCols = () => { LS.set('n', S.n); LS.set('cols', S.cols); };
// Saved history keeps only the names of attached files, so big files can't fill the browser's storage.
const keepRuns = () => LS.set('runs', S.runs.slice(-60).map(r => r.files?.length ? { ...r, files: r.files.map(f => ({ name: f.name })) } : r));

const connected = () => IDS.filter(id => S.keys[id]);
const models = id => S.lists[id]?.length ? S.lists[id] : PROVIDERS[id].models.map(m => ({ id: m }));
const info = c => (S.lists[c.id] || []).find(m => m.id === c.model);
const levels = c => c.id && c.model ? PROVIDERS[c.id].levels(c.model, info(c)) : [];
const pretty = (id, model) => ((S.lists[id] || []).find(m => m.id === model)?.label || model)
  .replace(/^Claude /, '').replace(/^claude-(\w+)-(\d+)-(\d+)$/, (_, a, b, c) => cap(a) + ' ' + b + '.' + c);
const ready = c => !!(c.id && c.model && S.keys[c.id]);
const favourite = id => {
  const list = models(id).map(m => m.id);
  return PROVIDERS[id].models.find(m => list.includes(m)) || list[0];
};
const give = (c, id) => Object.assign(c, { id, model: favourite(id), level: '' });

/* ---- Settings ---- */
function drawKeys() {
  const typed = Object.fromEntries(IDS.map(id => [id, $('key-' + id)?.value || '']));
  $('remember').checked = S.remember;
  $('rememberNote').textContent = S.remember
    ? 'Your keys stay in this browser until you remove them. Anyone who can use this browser can use them.'
    : 'Your keys are forgotten when you close this tab.';
  $('keys').replaceChildren(...IDS.map(id => {
    const p = PROVIDERS[id], has = !!S.keys[id], note = S.notes[id] || (has ? { text: 'Connected.', good: true } : null);
    const input = el('input', { id: 'key-' + id, type: 'password', placeholder: has ? 'Saved' : 'Paste your key', autocomplete: 'off', spellcheck: false, 'data-1p-ignore': '', 'data-lpignore': 'true' });
    if (!S.keys[id] || typed[id] !== S.keys[id]) input.value = typed[id];
    const save = el('button', { type: 'button', className: has ? '' : 'go', click: () => connect(id, input.value.trim()) }, note?.busy ? 'Checking…' : 'Save');
    save.disabled = !!note?.busy;
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
    return el('div', { className: 'key' },
      el('div', { className: 'head' }, el('label', { htmlFor: 'key-' + id }, p.name), el('a', { href: p.keyUrl, target: '_blank', rel: 'noopener noreferrer', className: 'mini' }, 'Get a key')),
      p.hint && el('p', { className: 'mini' }, p.hint),
      el('div', { className: 'line' }, input, save, has && el('button', { type: 'button', click: () => disconnect(id) }, 'Remove')),
      note && el('p', { className: 'note' + (note.bad ? ' bad' : note.good ? ' good' : ''), role: 'status' }, note.text));
  }));
}

async function connect(id, key) {
  if (!key) { S.notes[id] = { text: 'Paste a key first.', bad: true }; return drawKeys(); }
  S.notes[id] = { text: 'Checking this key with ' + PROVIDERS[id].name + '…', busy: true };
  drawKeys();
  try {
    const list = await listModels(id, key);
    S.lists[id] = list;
    LS.set('lists', S.lists);
    S.notes[id] = { text: list.length ? 'Connected. ' + list.length + (list.length === 1 ? ' model' : ' models') + ' to choose from.' : 'Connected.', good: true };
  } catch (e) {
    if (e.badKey) { S.notes[id] = { text: e.message.replace(' Check it in Settings.', ' Check that you copied all of it.'), bad: true }; return drawKeys(); }
    // The key may still be fine: some keys may call models but not list them.
    S.notes[id] = { text: 'Saved, but the model list didn’t load, so you’ll see the usual ones. ' + e.message };
  }
  S.keys[id] = key;
  keepKeys();
  S.cols.forEach(c => { if (!ready(c)) give(c, id); });
  keepCols();
  drawSettings();
}

function disconnect(id) {
  delete S.keys[id];
  delete S.lists[id];
  delete S.notes[id];
  LS.set('lists', S.lists);
  keepKeys();
  const left = connected();
  if (left.length) S.cols.forEach(c => { if (c.id === id) give(c, left[0]); });
  keepCols();
  drawSettings();
}

/* ---- Columns, chosen on the page: one pill per column, in its colour ---- */
const sliders = () => svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' },
  svg('path', { d: 'M2 4.5h12M2 11.5h12' }), svg('circle', { cx: 5.5, cy: 4.5, r: 1.8 }), svg('circle', { cx: 10.5, cy: 11.5, r: 1.8 }));
function keepAndDraw(focus) { keepCols(); bar(); if (focus) $(focus)?.focus(); }
function addColumn() {
  if (S.n >= 6) return;
  const last = S.cols[S.n - 1];
  // A new column starts as a copy of the last one, so the same model can run several times.
  Object.assign(S.cols[S.n], { id: last.id, model: last.model, level: last.level, other: last.other, seed: '' });
  S.n++;
  S.open = -1;
  keepAndDraw(S.n < 6 ? 'add' : 'model-' + (S.n - 1));
}
function removeColumn(i) {
  S.cols.splice(i, 1);
  S.cols.push(blank());
  S.n--;
  S.open = -1;
  keepAndDraw('model-' + Math.min(i, S.n - 1));
}
function drawPicks() {
  const on = connected();
  if (!on.length) {
    $('opts').hidden = true;
    return $('picks').replaceChildren(el('a', { href: '#settings' }, 'Add a key in Settings to start.'));
  }
  const cols = S.cols.slice(0, S.n);
  cols.forEach(c => { if (!S.keys[c.id]) give(c, on[0]); });
  const change = (i, patch, focus) => { const c = S.cols[i]; Object.assign(c, patch); if (!levels(c).includes(c.level)) c.level = ''; keepAndDraw(focus); };

  $('picks').replaceChildren(...[...cols.map((c, i) => {
    const listed = models(c.id).some(m => m.id === c.model);
    const pick = el('select', { id: 'model-' + i, 'aria-label': 'Model for column ' + (i + 1), onchange: e => {
      const [id, m] = JSON.parse(e.target.value);
      if (m === null) { S.open = i; change(i, { id, model: '', other: true }, 'other-' + i); } else change(i, { id, model: m, other: false }, 'model-' + i);
    } }, ...on.map(id => el('optgroup', { label: PROVIDERS[id].name },
      ...models(id).map(m => el('option', { value: JSON.stringify([id, m.id]), selected: c.id === id && c.model === m.id && !c.other }, m.label || pretty(id, m.id))),
      el('option', { value: JSON.stringify([id, null]), selected: c.id === id && (c.other || !listed) }, c.id === id && (c.other || !listed) && c.model ? c.model : 'Another ' + PROVIDERS[id].name + ' model…'))));
    const set = [c.level ? (c.level === 'none' ? 'Thinking off' : LEVEL[c.level]) : '', c.seed && takesSeed(c.id, info(c)) ? 'Seed ' + c.seed : ''].filter(Boolean).join(' · ');
    const more = el('button', { type: 'button', id: 'more-' + i, className: 'more', 'aria-expanded': String(S.open === i), 'aria-controls': 'opts', 'aria-label': 'Thinking and seed for column ' + (i + 1) + (set ? ': ' + set : ''), title: 'Thinking and seed',
      click: () => { S.open = S.open === i ? -1 : i; bar(); $(S.open === i ? 'level-' + i : 'more-' + i)?.focus(); } }, sliders(), set && el('span', {}, set));
    return el('span', { className: 'chip k' + (i + 1) + (S.open === i ? ' open' : '') + (ready(c) ? '' : ' bad') }, pick, more,
      S.n > 1 && el('button', { type: 'button', className: 'x', 'aria-label': 'Remove column ' + (i + 1), title: 'Remove', click: () => removeColumn(i) }, '×'));
  }),
  S.n < 6 && el('button', { type: 'button', id: 'add', className: 'lite', 'aria-label': 'Add a column', click: addColumn }, '+ Add'),
  on.length > 1 && el('button', { type: 'button', className: 'lite', click: () => { S.n = Math.min(6, Math.max(2, on.length)); S.cols.forEach((c, i) => give(c, on[i % on.length])); S.open = -1; keepAndDraw(); } }, 'One from each company')].filter(Boolean));

  // Thinking, seed and any typed-in model name, for the one column whose pill is open.
  const i = S.open, c = S.cols[i];
  $('opts').hidden = !(i >= 0 && i < S.n);
  if ($('opts').hidden) return;
  const lv = levels(c), canSeed = takesSeed(c.id, info(c));
  const think = el('select', { id: 'level-' + i, onchange: e => change(i, { level: e.target.value }, 'level-' + i) },
    ...['', ...lv].map(l => el('option', { value: l, selected: l === c.level }, LEVEL[l] || l)));
  think.disabled = !lv.length;
  const seed = el('input', { id: 'seed-' + i, type: 'number', min: 0, max: 2147483647, step: 1, inputMode: 'numeric', value: canSeed ? c.seed : '', placeholder: canSeed ? 'Random' : 'Not offered',
    oninput: e => { const v = e.target.value; c.seed = /^\d{1,10}$/.test(v) ? String(Math.min(+v, 2147483647)) : ''; keepCols(); },
    onchange: () => keepAndDraw('seed-' + i),
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); keepAndDraw('seed-' + i); } } });
  seed.disabled = !canSeed;
  const listed = models(c.id).some(m => m.id === c.model);
  $('opts').className = 'k' + (i + 1);
  $('opts').replaceChildren(...[
    el('b', {}, 'Column ' + (i + 1) + ': ' + (c.model ? pretty(c.id, c.model) : 'another ' + PROVIDERS[c.id].name + ' model')),
    (c.other || !listed) && el('label', { className: 'other' }, 'Model name, exactly as ' + PROVIDERS[c.id].name + ' writes it',
      el('input', { id: 'other-' + i, value: c.model, autocomplete: 'off', spellcheck: false, autocapitalize: 'off',
        onchange: e => change(i, { model: e.target.value.trim(), other: true }, 'other-' + i),
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } })),
    el('label', {}, 'Thinking', think), el('label', {}, 'Seed', seed),
    el('p', { className: 'mini' }, '“Auto” leaves the thinking level to the company. A fixed seed asks for the same roll of the dice each time. Companies treat it as best effort, not a promise, and Claude and some open models don’t offer one.'),
    el('button', { type: 'button', className: 'lite', click: () => { S.open = -1; bar(); $('more-' + i)?.focus(); } }, 'Done')].filter(Boolean));
}
/** The part of the page box that names the columns and sends to them. */
function bar() {
  const c = S.cur, cols = S.cols.slice(0, S.n), keys = connected().length;
  drawPicks();
  const ok = cols.every(ready);
  $('send').textContent = c ? 'Asking…' : !keys ? 'Open Settings' : S.n === 1 ? 'Send' : S.n === 2 ? 'Send to both' : 'Send to all ' + WORD[S.n];
  $('send').disabled = !!c || (keys > 0 && !ok);
}
function drawSettings() { drawKeys(); }

/* ---- Attached files ---- */
const MB = 1024 * 1024, PDF_MAX = 20;
function note(t) { $('fileNote').textContent = t; $('fileNote').hidden = !t; }
function setFiles(files) {
  S.files = files;
  // Dropped first, so files too big to store don't leave an old list behind.
  SS.drop('files');
  SS.set('files', files);
  $('files').hidden = !files.length;
  $('files').replaceChildren(...files.map(f => {
    const n = (f.text.match(/\S+/g) || []).length;
    return el('span', {}, el('b', {}, f.name), el('i', {}, (f.pages ? f.pages + (f.pages === 1 ? ' page, ' : ' pages, ') : '') + n.toLocaleString() + (n === 1 ? ' word' : ' words')),
      el('button', { type: 'button', className: 'lite', 'aria-label': 'Remove ' + f.name, click: () => { note(''); setFiles(S.files.filter(x => x !== f)); $('attach').focus(); } }, '×'));
  }));
  buttons();
}
async function readFile(f) {
  if (/\.pdf$/i.test(f.name)) return readPdf(f);
  if (!/\.(tex|txt|md)$/i.test(f.name)) throw f.name + ' isn’t a .pdf, .tex, .txt or .md file.';
  if (f.size > MB) throw f.name + ' is over the 1 MB limit.';
  let bytes, text;
  try { bytes = await f.arrayBuffer(); } catch { throw f.name + ' couldn’t be read.'; }
  // Older files are often not UTF-8.
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
  if (text.includes('\0')) throw f.name + ' doesn’t look like plain text.';
  if (!text.trim()) throw f.name + ' is empty.';
  return { name: f.name, text };
}
/** PDFs become text here, in the browser, so every model reads the same thing. The converter loads on first use. */
async function readPdf(f) {
  if (f.size > PDF_MAX * MB) throw f.name + ' is over the ' + PDF_MAX + ' MB limit.';
  let lib, convert, got;
  try {
    [lib, { pdfText: convert }] = await Promise.all([import('./pdfjs/pdf.min.mjs'), import('./pdftext.mjs')]);
    lib.GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.mjs';
  } catch { throw 'The PDF converter didn’t load. Check your connection and try again.'; }
  try { got = await convert(new Uint8Array(await f.arrayBuffer()), lib); }
  catch (e) { throw f.name + (e?.name === 'PasswordException' ? ' is locked with a password.' : ' couldn’t be read as a PDF.'); }
  if (got.blank === got.pages) throw f.name + ' has no text in it. It may be a scan, which this page can’t read.';
  return { name: f.name, text: got.text, pages: got.pages, blank: got.blank };
}
/** Attach what we still have, and name what has to be attached again. */
function restoreFiles(files) {
  const have = files.filter(f => f.text), gone = files.filter(f => !have.includes(f)).map(f => f.name);
  setFiles(have);
  note(gone.length ? 'Please attach again: ' + gone.join(', ') + '.' : '');
}
let reading = 0;
async function addFiles(list) {
  reading++;
  note('Reading…');
  const got = await Promise.allSettled([...list].map(readFile));
  reading--;
  const added = got.filter(r => r.value).map(r => r.value);
  // Attaching a file with the same name again replaces the old copy.
  const problems = got.filter(r => r.reason).map(r => r.reason);
  for (const f of added) if (f.blank) problems.push(f.name + ': no text found on ' + f.blank + ' of its ' + f.pages + ' pages.');
  setFiles([...new Map([...S.files, ...added].map(f => [f.name, f])).values()]);
  note(problems.join(' '));
}
/** The text each model gets: the page, then each file between tags that carry its name. */
const message = (page, files) => [page, ...files.map(f => '<file name="' + f.name.replace(/"/g, '') + '">\n' + f.text + '\n</file>')].filter(Boolean).join('\n\n');

/* ---- Sending ---- */
let ctl = null, live = [];
async function sendAll() {
  const page = $('pageT').value.trim(), files = S.files, cols = S.cols.slice(0, S.n);
  if (!(page || files.length) || S.cur || reading) return;
  if (!connected().length) return show('settings');
  if (!cols.every(ready)) { S.open = cols.findIndex(x => !ready(x)); bar(); return $('other-' + S.open)?.focus(); }
  hideToast();
  note('');
  const sent = message(page, files);
  const cur = S.cur = { page, files, cols: cols.map(c => ({ id: c.id, model: c.model, label: pretty(c.id, c.model), level: c.level, seed: takesSeed(c.id, info(c)) ? c.seed : '', text: '', err: '' })) };
  draw();
  requestAnimationFrame(() => $('now').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
  ctl = new AbortController();
  const signal = ctl.signal;
  await Promise.all(cur.cols.map(async (c, i) => {
    try {
      const r = await ask({ ...c, info: info(c), key: S.keys[c.id], page: sent, signal, onText: t => {
        c.text = plain(t);
        if (S.cur === cur && live[i]) { live[i].textContent = c.text; live[i].classList.remove('wait'); }
      } });
      c.text = plain(r.text) + (r.cut ? ' […cut short]' : '');
      c.host = r.host;
    } catch (e) {
      c.err = e.message || 'Something went wrong.';
      c.text = '';
      if (S.cur === cur && live[i]) { live[i].textContent = c.err; live[i].className = 'a bad'; }
    }
  }));
  if (S.cur !== cur) return;
  S.cur = null;
  S.runs.push({ at: Date.now(), page, files, cols: cur.cols });
  keepRuns();
  draw();
}
function stop() { S.cur = null; ctl?.abort(); draw(); }

/* ---- Drawing the answers ---- */
const detail = c => [c.level === 'none' ? 'Thinking off' : c.level ? LEVEL[c.level] + ' thinking' : '', c.seed !== '' ? 'Seed ' + c.seed : '', c.host ? 'Run by ' + c.host : ''].filter(Boolean).join(', ');

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
const arrows = () => svg('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' },
  svg('path', { class: 'out', d: 'M1.5 8h13M4.5 5l-3 3 3 3M11.5 5l3 3-3 3' }),
  svg('path', { class: 'in', d: 'M1 8h5M3.5 5.5 6 8l-2.5 2.5M15 8h-5M12.5 5.5 10 8l2.5 2.5' }));

// Which column is widened and how far each is scrolled, so redrawing the same answers keeps both.
const views = new WeakMap();

function columns(cols, streaming) {
  const wrap = el('div', { className: 'cols' });
  wrap.style.setProperty('--n', cols.length);
  const view = views.get(cols) || { on: -1, nodes: [] }, tops = view.nodes.map(a => a.scrollTop);
  views.set(cols, view);
  const size = () => {
    const kids = [...wrap.children];
    wrap.classList.toggle('wide', view.on >= 0);
    wrap.style.setProperty('--wide', kids.map((_, j) => j === view.on ? 'var(--on)' : 'var(--off)').join(' '));
    kids.forEach((x, j) => {
      x.classList.toggle('on', j === view.on);
      if (cols.length < 2) return;
      x.firstChild.setAttribute('aria-expanded', String(j === view.on));
      x.firstChild.title = j === view.on ? 'Make the columns equal again' : 'Widen this column';
    });
  };
  const nodes = cols.map((c, i) => {
    const a = el('div', { className: 'a' + (c.err ? ' bad' : c.text ? '' : ' wait'), tabIndex: 0, role: 'region', 'aria-label': c.label + ', column ' + (i + 1) }, c.err || c.text || 'Thinking…');
    wrap.append(el('article', { className: 'col k' + (i + 1) },
      cols.length < 2 ? el('div', { className: 'h' }, c.label)
        : el('button', { type: 'button', className: 'h', click: () => { view.on = view.on === i ? -1 : i; size(); aim(); } }, el('span', {}, c.label), arrows()),
      detail(c) && el('p', { className: 'sub' }, detail(c)), a,
      !streaming && c.text && el('button', { type: 'button', className: 'lite', click(e) { const p = $('pageT'); setPage(p.value.trim() + '\n\n' + c.text + '\n\n'); e.target.textContent = 'Added'; e.target.disabled = true; } }, 'Add to page')));
    return a;
  });
  size();
  view.nodes = nodes;
  const mount = place => { place.replaceChildren(wrap); nodes.forEach((a, i) => { a.scrollTop = tops[i] || 0; }); };
  return { wrap, nodes, mount };
}

/** Point each coloured line at the middle of its column, wherever that is now. */
function aim() {
  const f = $('fork').getBoundingClientRect();
  if (!f.width) return;
  $('live').querySelectorAll('.col').forEach((c, i) => {
    const r = c.getBoundingClientRect(), x = (r.left + r.width / 2 - f.left) / f.width * 600;
    $('fork').children[i]?.setAttribute('d', `M300 0C300 28 ${x} 14 ${x} 46`);
  });
}

function setPage(v) { $('pageT').value = v; LS.set('page', v); grow($('pageT')); buttons(); }
function usePage(v, files) {
  setPage(v);
  if (files) restoreFiles(files);
  $('pageT').focus();
  scrollTo(0, 0);
}
function buttons() { $('copy').hidden = !$('pageT').value; $('reset').hidden = !(S.runs.length || S.cur || S.files.length || $('pageT').value.trim()); }

function draw() {
  const c = S.cur, run = c ? null : S.runs.at(-1);
  bar();
  $('tries').hidden = !!c || S.runs.length > 0;
  $('now').hidden = !c && !run;
  buttons();

  const shown = c?.cols || run?.cols || [];
  $('fork').classList.toggle('many', shown.length > 3);
  $('fork').replaceChildren(...shown.map((_, i) => svg('path', { class: 'k' + (i + 1) })));
  if (c) {
    const { nodes, mount } = columns(c.cols, true);
    live = nodes;
    mount($('live'));
    $('say').replaceChildren(el('button', { type: 'button', click: stop }, 'Stop'));
  } else if (run) {
    columns(run.cols).mount($('live'));
    $('say').replaceChildren();
  }
  aim();

  const old = S.runs.slice(0, c ? undefined : -1).reverse(), list = S.more ? old : old.slice(0, 12), P = $('past');
  P.hidden = !old.length;
  P.replaceChildren(el('h2', {}, 'Earlier sends'), ...list.map(r => {
    const d = el('details', {}, el('summary', {}, el('span', {}, [r.page, ...(r.files || []).map(f => f.name)].filter(Boolean).join(' · '))));
    d.addEventListener('toggle', () => {
      if (!d.open || d.children.length > 1) return;
      const { wrap } = columns(r.cols);
      d.append(el('p', { className: 'full' }, r.page), r.files?.length && el('p', { className: 'mini' }, 'Attached: ' + r.files.map(f => f.name).join(', ')) || '', el('div', { className: 'scroll' }, wrap), el('button', { type: 'button', className: 'lite', click: () => usePage(r.page, r.files || []) }, 'Use this page again'));
    });
    return d;
  }), list.length < old.length ? el('button', { type: 'button', className: 'lite', click() { S.more = true; draw(); } }, 'Show all') : '');
}

/* ---- Reset, with a short undo. Keys and columns stay. ---- */
let back = null, timer = 0;
function hideToast() { clearTimeout(timer); back = null; $('toast').hidden = true; }
function reset() {
  const was = { runs: S.runs, page: $('pageT').value, files: S.files };
  hideToast();
  back = was;
  S.cur = null;
  ctl?.abort();
  S.runs = [];
  S.more = false;
  keepRuns();
  setPage('');
  setFiles([]);
  note('');
  show('page');
  scrollTo(0, 0);
  $('toast').hidden = false;
  timer = setTimeout(hideToast, 10000);
}
function undo() { if (!back) return; const b = back; hideToast(); S.runs = b.runs; keepRuns(); setPage(b.page); setFiles(b.files); draw(); }

/* ---- Copy the page, exactly as typed ---- */
let copied = 0;
async function copyPage() {
  const t = $('pageT');
  let said = 'Copied';
  // If the browser refuses, select the text so the usual shortcut works.
  try { await navigator.clipboard.writeText(t.value); } catch { t.focus(); t.select(); said = 'Selected. Press ⌘C or Ctrl+C'; }
  $('copy').textContent = said;
  clearTimeout(copied);
  copied = setTimeout(() => { $('copy').textContent = 'Copy text'; }, 2500);
}

/* ---- Views ---- */
function show(v) {
  const settings = v === 'settings';
  $('viewPage').hidden = settings;
  $('viewSettings').hidden = !settings;
  $('tabPage').setAttribute('aria-pressed', String(!settings));
  $('tabSettings').setAttribute('aria-pressed', String(settings));
  if (location.hash !== (settings ? '#settings' : '')) history.replaceState(null, '', settings ? '#settings' : location.pathname + location.search);
  if (settings) drawSettings(); else { draw(); grow($('pageT')); }
}
$('tabPage').addEventListener('click', () => { show('page'); scrollTo(0, 0); });
$('tabSettings').addEventListener('click', () => { show('settings'); scrollTo(0, 0); });
addEventListener('resize', aim);
$('live').addEventListener('scroll', aim);
addEventListener('hashchange', () => show(location.hash === '#settings' ? 'settings' : 'page'));
$('remember').addEventListener('change', e => { S.remember = e.target.checked; keepKeys(); drawKeys(); });
$('ask').addEventListener('submit', e => { e.preventDefault(); sendAll(); });
$('pageT').addEventListener('input', () => { LS.set('page', $('pageT').value); grow($('pageT')); buttons(); });
$('pageT').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendAll(); } });
$('reset').addEventListener('click', reset);
$('copy').addEventListener('click', copyPage);
$('attach').addEventListener('click', () => $('pick').click());
$('pick').addEventListener('change', async e => { const list = [...e.target.files]; e.target.value = ''; await addFiles(list); });
for (const type of ['dragover', 'dragleave', 'drop']) $('ask').addEventListener(type, e => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  $('ask').classList.toggle('drop', type === 'dragover');
  if (type === 'drop') addFiles(e.dataTransfer.files);
});
$('undo').addEventListener('click', undo);
$('tries').append(...TRY.map(t => el('button', { type: 'button', click: () => usePage(t) }, t)));
$('pageT').value = LS.get('page') || '';
restoreFiles(S.files);
show(location.hash === '#settings' ? 'settings' : 'page');
}
