/* The page itself: settings, sending, and comparing the answers. */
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
const every = n => n === 2 ? 'Both' : 'All ' + WORD[n];
const plain = t => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4} /gm, '').trim();
const norm = t => t.trim().replace(/[.!]+$/, '').toLowerCase();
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
  marks: !!LS.get('marks'),
  more: false,
};
S.keys = (S.remember ? LS : SS).get('keys') || {};

const keepKeys = () => {
  (S.remember ? LS : SS).set('keys', S.keys);
  (S.remember ? SS : LS).drop('keys');
  LS.set('remember', S.remember);
};
const keepCols = () => { LS.set('n', S.n); LS.set('cols', S.cols); };
const keepRuns = () => LS.set('runs', S.runs.slice(-60));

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

function drawColumns() {
  const on = connected();
  $('count').replaceChildren(...[1, 2, 3, 4, 5, 6].map(n => el('button', { type: 'button', 'aria-pressed': String(S.n === n), click: () => { S.n = n; if (on.length) S.cols.forEach(c => { if (!c.id) give(c, on[0]); }); keepCols(); drawColumns(); } }, String(n))));
  const same = el('button', { type: 'button', click: () => { const a = S.cols[0]; S.cols.forEach(c => Object.assign(c, { id: a.id, model: a.model, level: a.level })); keepCols(); drawColumns(); } }, 'Same as column 1');
  const mix = el('button', { type: 'button', click: () => { S.n = Math.max(2, on.length); S.cols.forEach((c, i) => give(c, on[i % on.length])); keepCols(); drawColumns(); } }, 'One from each company');
  same.disabled = !ready(S.cols[0]);
  mix.disabled = on.length < 2;
  $('presets').replaceChildren(same, mix);
  if (!on.length) return $('cols').replaceChildren(el('p', { className: 'warn' }, 'Add a key above, and you can pick a model for each column here.'));

  $('cols').replaceChildren(...S.cols.slice(0, S.n).map((c, i) => {
    const change = patch => { Object.assign(c, patch); if (!levels(c).includes(c.level)) c.level = ''; keepCols(); drawColumns(); };
    const listed = models(c.id || on[0]).some(m => m.id === c.model);
    const pick = el('select', { id: 'model-' + i, onchange: e => { const [id, m] = JSON.parse(e.target.value); m === null ? change({ id, model: '', other: true }) : change({ id, model: m, other: false }); $('model-' + i)?.focus(); } },
      !c.id && el('option', { value: '["",""]', selected: true, disabled: true }, 'Pick a model'),
      ...on.map(id => el('optgroup', { label: PROVIDERS[id].name },
        ...models(id).map(m => el('option', { value: JSON.stringify([id, m.id]), selected: c.id === id && c.model === m.id && !c.other }, m.label || pretty(id, m.id))),
        el('option', { value: JSON.stringify([id, null]), selected: c.id === id && (c.other || !listed) }, 'Another ' + PROVIDERS[id].name + ' model…'))));
    const lv = levels(c);
    const think = el('select', { id: 'level-' + i, onchange: e => { change({ level: e.target.value }); $('level-' + i).focus(); } },
      ...['', ...lv].map(l => el('option', { value: l, selected: l === c.level }, LEVEL[l] || l)));
    think.disabled = !lv.length;
    const canSeed = c.id && takesSeed(c.id, info(c));
    const seed = el('input', { id: 'seed-' + i, type: 'number', min: 0, max: 2147483647, step: 1, inputMode: 'numeric', value: canSeed ? c.seed : '', placeholder: canSeed ? 'Random' : 'Not offered', oninput: e => { const v = e.target.value; c.seed = /^\d{1,10}$/.test(v) ? String(Math.min(+v, 2147483647)) : ''; keepCols(); } });
    seed.disabled = !canSeed;
    const wrapL = (text, cls, x) => el('label', { className: cls }, text, x);
    return el('div', { className: 'agent k' + (i + 1) }, el('b', {}, 'Column ' + (i + 1)),
      wrapL('Model', 'm', pick), wrapL('Thinking', '', think), wrapL('Seed', '', seed),
      c.id && (c.other || !listed) && wrapL('Model name, exactly as ' + PROVIDERS[c.id].name + ' writes it', 'other',
        el('input', { id: 'other-' + i, value: c.model, autocomplete: 'off', spellcheck: false, autocapitalize: 'off', onchange: e => change({ model: e.target.value.trim(), other: true }) })));
  }));
}
function drawSettings() { drawKeys(); drawColumns(); }

/* ---- Comparing answers, word by word ---- */
const seg = window.Intl?.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
const split = t => seg ? [...seg.segment(t)].map(s => [s.segment, s.isWordLike]) : t.split(/([\p{L}\p{N}]+)/u).map((s, i) => [s, i % 2 === 1]);

function compare(answers) {
  const parts = answers.map(split), words = parts.map(p => p.filter(x => x[1]).map(x => x[0]));
  const sets = words.map(w => new Set(w.map(x => x.toLowerCase())));
  let n = 0;
  while (words.every(w => n < w.length && w[n] === words[0][n])) n++;
  const all = new Set(sets.flatMap(s => [...s])), shared = [...all].filter(w => sets.every(s => s.has(w))).length;
  return { parts, sets, n, count: answers.length, equal: answers.every(a => a === answers[0]), kinds: new Set(answers.map(norm)).size, pct: all.size ? Math.round(100 * shared / all.size) : 0 };
}

function paint(node, cmp, i) {
  let w = 0, buf = null, kind = '';
  const out = [];
  const add = (k, s) => { if (!buf || k !== kind) { buf = k ? el('span', { className: k }) : document.createTextNode(''); kind = k; out.push(buf); } buf.textContent += s; };
  for (const [s, isWord] of cmp.parts[i]) {
    if (isWord) w++;
    const lead = isWord ? w <= cmp.n : w < cmp.n;
    const only = S.marks && isWord && !lead && cmp.sets.every((x, j) => j === i || !x.has(s.toLowerCase()));
    add(lead ? 'same' : only ? 'only' : '', s);
  }
  node.replaceChildren(...out);
}

function verdict(c) {
  if (!c) return '';
  if (c.sets.every(s => s.size < 4)) return c.kinds === 1 ? every(c.count) + ' agree.' : c.kinds === c.count ? cap(WORD[c.kinds]) + ' different answers.' : c.kinds + ' different answers from ' + c.count + ' columns.';
  if (c.equal) return every(c.count) + ' gave exactly the same answer.';
  const lead = c.n === 0 ? 'They split at the very first word.' : 'The first ' + (c.n === 1 ? 'word is' : c.n + ' words are') + ' the same, then they split.';
  return lead + ' ' + c.pct + '% of the words used turn up in ' + (c.count === 2 ? 'both' : 'all ' + WORD[c.count]) + '.';
}

/* ---- Sending ---- */
let ctl = null, live = [];
async function sendAll() {
  const page = $('pageT').value.trim(), cols = S.cols.slice(0, S.n);
  if (!page || S.cur) return;
  if (!cols.every(ready)) return show('settings');
  hideToast();
  const cur = S.cur = { page, cols: cols.map(c => ({ id: c.id, model: c.model, label: pretty(c.id, c.model), level: c.level, seed: takesSeed(c.id, info(c)) ? c.seed : '', text: '', err: '' })) };
  draw();
  requestAnimationFrame(() => $('now').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
  ctl = new AbortController();
  const signal = ctl.signal;
  await Promise.all(cur.cols.map(async (c, i) => {
    try {
      const r = await ask({ ...c, info: info(c), key: S.keys[c.id], page, signal, onText: t => {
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
  S.runs.push({ at: Date.now(), page, cols: cur.cols });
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
  const good = cols.filter(c => c.text), cmp = !streaming && good.length > 1 ? compare(good.map(c => c.text)) : null;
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
    if (cmp && c.text) paint(a, cmp, good.indexOf(c));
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
  return { wrap, cmp, nodes, mount };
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

const sig = c => c.id + '|' + c.model + '|' + c.level;
function drawTally(run) {
  const T = $('tally');
  T.hidden = true;
  if (!run || S.cur) return;
  const sigs = run.cols.map(sig);
  const all = S.runs.filter(r => r.page === run.page).flatMap(r => r.cols).filter(c => c.text && sigs.includes(sig(c)));
  if (all.length < 2 || all.some(c => c.text.length > 60)) return;
  const m = new Map();
  for (const c of all) {
    const k = norm(c.text), v = m.get(k) || { text: c.text.replace(/[.!]+$/, ''), total: 0, by: {} }, i = sigs.indexOf(sig(c));
    v.total++;
    v.by[i] = (v.by[i] || 0) + 1;
    m.set(k, v);
  }
  const rows = [...m.values()].sort((a, b) => b.total - a.total), top = rows[0].total;
  T.replaceChildren(el('h2', {}, rows.length === 1 ? 'All ' + all.length + ' answers agree' : all.length + ' answers, ' + rows.length + ' different'),
    el('p', { className: 'mini' }, 'Every answer so far to this same page from these models. Colours match the columns. Send it again to add more.'),
    el('ol', {}, ...rows.slice(0, 15).map(r => el('li', {}, el('span', {}, r.text),
      el('span', { className: 'bars' }, ...Object.entries(r.by).map(([i, n]) => { const b = el('i', { className: 'k' + (+i + 1) }); b.style.width = 100 * n / top + '%'; return b; })),
      el('span', {}, String(r.total))))));
  T.hidden = false;
}

function setPage(v) { $('pageT').value = v; LS.set('page', v); grow($('pageT')); buttons(); }
function usePage(v) { setPage(v); $('pageT').focus(); scrollTo(0, 0); }
function buttons() { $('copy').hidden = !$('pageT').value; $('reset').hidden = !(S.runs.length || S.cur || $('pageT').value.trim()); }

function draw() {
  const c = S.cur, run = c ? null : S.runs.at(-1), cols = S.cols.slice(0, S.n), ok = cols.every(ready);
  $('title').textContent = 'One page, ' + WORD[S.n] + (S.n === 1 ? ' mind' : ' minds');
  $('lede').textContent = !ok ? 'Send the same page to several AI models at once and see where their answers split.'
    : S.n === 1 ? 'Just one model for now. Add columns in Settings to compare.'
    : new Set(cols.map(sig)).size === 1 ? cap(WORD[S.n]) + ' copies of the same model read the same page. Only chance is different.'
    : cap(WORD[S.n]) + ' columns, side by side, all answering the same page.';
  $('who').replaceChildren(...(ok ? cols.map((x, i) => el('span', { className: 'k' + (i + 1) }, pretty(x.id, x.model) + (x.level ? ', ' + LEVEL[x.level].toLowerCase() : ''))) : ['Add a key in Settings to start.']));
  $('send').textContent = c ? 'Asking…' : ok ? (S.n === 1 ? 'Send' : S.n === 2 ? 'Send to both' : 'Send to all ' + WORD[S.n]) : 'Open Settings';
  $('send').disabled = !!c;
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
    const { cmp, mount } = columns(run.cols);
    mount($('live'));
    $('say').replaceChildren(...[
      cmp && el('p', { className: 'big' }, verdict(cmp)),
      cmp && el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'marks', checked: S.marks, onchange: e => { S.marks = e.target.checked; LS.set('marks', S.marks); draw(); $('marks').focus(); } }), 'Underline words only one column used'),
    ].filter(Boolean));
  }
  aim();
  drawTally(run);

  const old = S.runs.slice(0, c ? undefined : -1).reverse(), list = S.more ? old : old.slice(0, 12), P = $('past');
  P.hidden = !old.length;
  P.replaceChildren(el('h2', {}, 'Earlier sends'), ...list.map(r => {
    const d = el('details', {}, el('summary', {}, el('span', {}, r.page)));
    d.addEventListener('toggle', () => {
      if (!d.open || d.children.length > 1) return;
      const { wrap, cmp } = columns(r.cols);
      d.append(el('p', { className: 'full' }, r.page), el('div', { className: 'scroll' }, wrap), el('p', { className: 'verdict' }, verdict(cmp)), el('button', { type: 'button', className: 'lite', click: () => usePage(r.page) }, 'Use this page again'));
    });
    return d;
  }), list.length < old.length ? el('button', { type: 'button', className: 'lite', click() { S.more = true; draw(); } }, 'Show all') : '');
}

/* ---- Reset, with a short undo. Keys and columns stay. ---- */
let back = null, timer = 0;
function hideToast() { clearTimeout(timer); back = null; $('toast').hidden = true; }
function reset() {
  const was = { runs: S.runs, page: $('pageT').value };
  hideToast();
  back = was;
  S.cur = null;
  ctl?.abort();
  S.runs = [];
  S.more = false;
  keepRuns();
  setPage('');
  show('page');
  scrollTo(0, 0);
  $('toast').hidden = false;
  timer = setTimeout(hideToast, 10000);
}
function undo() { if (!back) return; const b = back; hideToast(); S.runs = b.runs; keepRuns(); setPage(b.page); draw(); }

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
$('ask').addEventListener('submit', e => { e.preventDefault(); if (S.cols.slice(0, S.n).every(ready)) sendAll(); else show('settings'); });
$('pageT').addEventListener('input', () => { LS.set('page', $('pageT').value); grow($('pageT')); buttons(); });
$('pageT').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendAll(); } });
$('reset').addEventListener('click', reset);
$('copy').addEventListener('click', copyPage);
$('undo').addEventListener('click', undo);
$('tries').append(...TRY.map(t => el('button', { type: 'button', click: () => usePage(t) }, t)));
$('pageT').value = LS.get('page') || '';
show(location.hash === '#settings' ? 'settings' : 'page');
}
