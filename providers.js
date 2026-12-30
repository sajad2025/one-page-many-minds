/*
 * The five companies this page can call, straight from the browser.
 *
 * Checked against each company's docs on 28 December 2026. New models show up by
 * themselves: once a key is saved, the real list is loaded from that company.
 * When something changes, `models` (shown until that list loads) and `levels`
 * (which thinking levels a model takes) are the two places to edit.
 */
'use strict';

const LMH = ['low', 'medium', 'high'];

const PROVIDERS = {
  openai: {
    name: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    seeds: true,
    models: ['gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-luna'],
    // These are the levels Chat Completions takes. "max" is Responses-only.
    levels: id =>
      /chat|^gpt-[34]/.test(id) ? [] :
      /^gpt-6/.test(id) ? [...LMH, 'xhigh'] :
      /^gpt-5\.[2-9]/.test(id) ? ['none', ...LMH, 'xhigh'] :
      /^gpt-5\.1/.test(id) ? ['none', ...LMH] :
      /^gpt-5/.test(id) ? ['minimal', ...LMH] : LMH,
    list: key => ({ url: 'https://api.openai.com/v1/models', headers: { Authorization: 'Bearer ' + key } }),
    readList: j => (j.data || [])
      .filter(m => /^(gpt-|o\d)/.test(m.id) && !/audio|realtime|image|tts|transcribe|search|codex|computer|instruct|live|-pro|deep-research/.test(m.id))
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .map(m => ({ id: m.id })),
    // Chat Completions rather than Responses: it takes a seed, and its browser access has been the steadier of the two.
    request: chatCompletions('https://api.openai.com/v1/chat/completions'),
    read: readChatCompletions,
  },

  gemini: {
    name: 'Google Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    seeds: true,
    models: ['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
    levels: id =>
      /gemini-4-(neon|hydrogen)/.test(id) ? [...LMH, 'xhigh'] :
      /gemini-(4|3\.8|3\.1-pro)/.test(id) ? LMH :
      /gemini-3-pro/.test(id) ? ['low', 'high'] :
      /gemini-3/.test(id) ? ['minimal', ...LMH] :
      /gemini-2\.5/.test(id) ? LMH :
      /gemini-[5-9]/.test(id) ? LMH : [],
    list: key => ({ url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', headers: { 'x-goog-api-key': key } }),
    readList: j => (j.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /models\/gem/.test(m.name) && !/image|tts|audio|live|embedding|robotics|computer|research/.test(m.name))
      .map(m => ({ id: m.name.replace('models/', ''), label: m.displayName }))
      .sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true })),
    request: ({ model, level, seed, page, pdfs, key }) => {
      const cfg = {};
      if (level) {
        // Gemini 2.5 takes a token budget where later models take a named level.
        cfg.thinkingConfig = /gemini-2\.5/.test(model)
          ? { thinkingBudget: { low: 1024, medium: 8192, high: 24576 }[level] }
          : { thinkingLevel: level };
      }
      if (seed !== '') cfg.seed = Number(seed);
      const body = { contents: [{ role: 'user', parts: [...pdfs.flatMap(f => [{ text: 'File: ' + f.name }, { inlineData: { mimeType: 'application/pdf', data: f.pdf } }]), ...(page ? [{ text: page }] : [])] }] };
      if (Object.keys(cfg).length) body.generationConfig = cfg;
      return {
        url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse',
        headers: { 'x-goog-api-key': key },
        body,
      };
    },
    read: e => {
      if (e.error) return { error: e.error.message };
      if (e.promptFeedback?.blockReason) return { error: 'It declined this page (' + e.promptFeedback.blockReason.toLowerCase() + ').' };
      const c = e.candidates?.[0];
      return {
        text: (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''),
        cut: c?.finishReason === 'MAX_TOKENS',
        stopped: /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(c?.finishReason || ''),
      };
    },
  },

  grok: {
    name: 'Grok',
    noPdf: true, // It only takes PDFs uploaded to its file store first.
    keyUrl: 'https://console.x.ai',
    seeds: true,
    models: ['grok-4.7', 'grok-4.6', 'grok-4.5', 'grok-4.3'],
    levels: id =>
      /^grok-4\.[67]/.test(id) ? [...LMH, 'xhigh'] :
      /^grok-4\.3/.test(id) ? ['none', 'low', 'medium'] :
      /^grok-(4\.[589]|[5-9])/.test(id) ? LMH : [],
    list: key => ({ url: 'https://api.x.ai/v1/models', headers: { Authorization: 'Bearer ' + key } }),
    readList: j => (j.data || [])
      .filter(m => /^grok/.test(m.id) && !/image|imagine|video|voice|multi-agent|embed/.test(m.id))
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .map(m => ({ id: m.id })),
    request: chatCompletions('https://api.x.ai/v1/chat/completions'),
    read: readChatCompletions,
  },

  claude: {
    name: 'Claude',
    keyUrl: 'https://platform.claude.com/settings/keys',
    seeds: false,
    models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'],
    levels: (id, info) =>
      info?.levels ||
      (/opus-4-6|sonnet-4-6/.test(id) ? [...LMH, 'max'] :
      /fable|mythos|(opus|sonnet|haiku)-[5-9]|opus-4-[78]/.test(id) ? [...LMH, 'xhigh', 'max'] : []),
    list: key => ({ url: 'https://api.anthropic.com/v1/models?limit=100', headers: claudeHeaders(key) }),
    readList: j => (j.data || []).map(m => ({
      id: m.id,
      label: m.display_name,
      max: m.max_tokens,
      levels: m.capabilities?.effort
        ? [...LMH, 'xhigh', 'max'].filter(l => m.capabilities.effort[l]?.supported && m.capabilities.thinking?.types?.adaptive?.supported !== false)
        : undefined,
    })),
    request: ({ model, level, page, pdfs, key, info }) => ({
      url: 'https://api.anthropic.com/v1/messages',
      headers: claudeHeaders(key),
      body: {
        model,
        // Claude requires a ceiling. Thinking counts toward it, so it is set high; only tokens used are billed.
        max_tokens: Math.min(info?.max || 64000, /xhigh|max/.test(level) ? 64000 : 32000),
        stream: true,
        ...(level && { thinking: { type: 'adaptive' }, output_config: { effort: level } }),
        messages: [{ role: 'user', content: pdfs.length ? [...pdfs.map(f => ({ type: 'document', title: f.name, source: { type: 'base64', media_type: 'application/pdf', data: f.pdf } })), ...(page ? [{ type: 'text', text: page }] : [])] : page }],
      },
    }),
    read: e => {
      if (e.type === 'error') return { error: e.error?.message };
      if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') return { text: e.delta.text };
      if (e.type === 'message_delta') return { cut: e.delta?.stop_reason === 'max_tokens', stopped: e.delta?.stop_reason === 'refusal' };
      return {};
    },
  },

  // One key for many open models. OpenRouter passes the page to a host that runs the chosen model.
  openrouter: {
    name: 'OpenRouter',
    hint: 'Open models such as Gemma, DeepSeek and Qwen, some of them free. Your page goes through OpenRouter to a company that runs the model.',
    keyUrl: 'https://openrouter.ai/settings/keys',
    seeds: true,
    models: ['qwen/qwen4-35b-a3b', 'deepseek/deepseek-v4.1-flash', 'mistralai/mistral-5-flash', 'z-ai/glm-5.3:free', 'nvidia/nemotron-3.5-lightning:free'],
    levels: (id, info) => info?.levels || [],
    // The model list is public, so it can't tell a good key from a bad one. This can.
    check: key => ({ url: 'https://openrouter.ai/api/v1/key', headers: { Authorization: 'Bearer ' + key } }),
    list: key => ({ url: 'https://openrouter.ai/api/v1/models', headers: { Authorization: 'Bearer ' + key } }),
    // Open models only: every free one first, then the past year's, newest first.
    readList: j => {
      const free = m => m.id.endsWith(':free'), yearAgo = Date.now() / 1000 - 365 * 86400;
      return (j.data || [])
        .filter(m => m.is_open_weight && !m.id.startsWith('~') && (free(m) || (!m.id.includes(':') && m.created > yearAgo)) && String(m.architecture?.output_modalities) === 'text')
        .sort((a, b) => free(b) - free(a) || b.created - a.created)
        .map(m => ({
          id: m.id,
          label: m.name.replace(/^[^:]+: /, ''),
          levels: ['none', 'minimal', ...LMH, 'xhigh', 'max'].filter(l => m.reasoning?.supported_efforts?.includes(l)),
          seed: !!m.supported_parameters?.includes('seed'),
        }));
    },
    request: a => {
      const r = chatCompletions('https://openrouter.ai/api/v1/chat/completions')({ ...a, level: '' });
      if (a.level) r.body.reasoning = { effort: a.level };
      // Most open models can't read a PDF, so OpenRouter turns it into text. This converter is the free one.
      if (a.pdfs.length) r.body.plugins = [{ id: 'file-parser', pdf: { engine: 'cloudflare-ai' } }];
      // require_parameters: a host that can't use the seed would otherwise quietly ignore it.
      if (a.seed !== '') r.body.provider = { require_parameters: true, ...(a.hosts?.length && { order: a.hosts }) };
      return r;
    },
    // Hosts run a model at different precisions, so a seed can only repeat on the same one.
    // This always gives the same order: 8-bit or better first, then the cheapest. It leaves out special tiers,
    // and "contributor" hosts, which may trade a lower price for use of your text.
    hosts: async (model, level) => {
      const res = await fetch('https://openrouter.ai/api/v1/models/' + encodeURI(model) + '/endpoints');
      const rough = e => !/^(int8|fp8|mxfp8|fp16|bf16|fp32)$/.test(e.quantization), cost = e => Number(e.pricing.prompt) + Number(e.pricing.completion);
      return (await res.json()).data.endpoints
        .filter(e => ['seed', ...(level ? ['reasoning'] : [])].every(x => e.supported_parameters.includes(x)) && !/\/(flex|spot|fast|priority|turbo|ultrafast|highspeed|contributor)(\/|$)/.test(e.tag))
        .sort((a, b) => rough(a) - rough(b) || cost(a) - cost(b) || a.tag.localeCompare(b.tag))
        .slice(0, 3).map(e => e.tag);
    },
    read: readChatCompletions,
  },
};

/** Whether a model takes a fixed seed. OpenRouter says so model by model. */
const takesSeed = (id, info) => PROVIDERS[id].seeds && info?.seed !== false;

function claudeHeaders(key) {
  return {
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    // Anthropic asks for this header so that browser calls are a deliberate choice.
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

function chatCompletions(url) {
  return ({ model, level, seed, page, pdfs, key }) => ({
    url,
    headers: { Authorization: 'Bearer ' + key },
    body: {
      model,
      stream: true,
      ...(level && { reasoning_effort: level }),
      ...(seed !== '' && { seed: Number(seed) }),
      messages: [{ role: 'user', content: pdfs.length ? [...pdfs.map(f => ({ type: 'file', file: { filename: f.name, file_data: 'data:application/pdf;base64,' + f.pdf } })), ...(page ? [{ type: 'text', text: page }] : [])] : page }],
    },
  });
}

function readChatCompletions(e) {
  if (e.error) return { error: e.error.message || String(e.error) };
  const c = e.choices?.[0];
  return { host: e.provider, text: c?.delta?.content || c?.delta?.refusal || '', cut: c?.finish_reason === 'length', stopped: c?.finish_reason === 'content_filter' };
}

/* ---- Calling ---- */

/** Turn whatever went wrong into one plain sentence. Never includes the key. */
async function explain(provider, res, key) {
  let msg = '';
  try {
    const raw = await res.text();
    try {
      const j = JSON.parse(raw), e = Array.isArray(j) ? j[0]?.error : j.error;
      // OpenRouter puts what the model's host said in metadata.raw.
      msg = (typeof e === 'string' ? e : typeof e?.metadata?.raw === 'string' ? e.metadata.raw : e?.message) || j.message || '';
    } catch { msg = raw; }
  } catch { /* no body to read */ }
  msg = msg.replaceAll(key, '…').replace(/\s+/g, ' ').trim().slice(0, 280);
  const badKey = res.status === 401 || /api[ _-]?key.*(invalid|incorrect|not valid)|(invalid|incorrect).*api[ _-]?key/i.test(msg);
  const said = (msg ? ' It said: “' + msg + '”' : '') + ' (error ' + res.status + ')';
  const text =
    badKey ? provider.name + ' didn’t accept this key. Check it in Settings.' :
    res.status === 429 && /rate-limited upstream/i.test(msg) ? 'This model is too busy right now. Try again in a minute, or pick another one.' + said.replace(' It said', ' ' + provider.name + ' said') :
    res.status === 429 ? provider.name + ' says you’ve hit a limit or run out of credit, or this model isn’t in your plan.' + said :
    res.status >= 500 ? provider.name + ' is having trouble right now. Try again in a minute.' + said :
    provider.name + ' said: ' + (msg || 'error ' + res.status);
  return Object.assign(new Error(text), { badKey });
}

const unreachable = provider => new Error('Couldn’t reach ' + provider.name + '. Check your connection, or whether an ad blocker is stopping it.');

/** Ask a company which models this key can use. Also the way a key is checked. */
async function listModels(id, key) {
  const p = PROVIDERS[id];
  let res;
  for (const { url, headers } of [p.check?.(key), p.list(key)].filter(Boolean)) {
    try { res = await fetch(url, { headers }); } catch { throw unreachable(p); }
    if (!res.ok) throw await explain(p, res, key);
  }
  return p.readList(await res.json());
}

/** Looked up once per model, so every column and every send asks for the same hosts. */
const hostLists = {};
function sameHosts(p, model, level) {
  const k = model + (level ? '|thinking' : '');
  return hostLists[k] ||= p.hosts(model, level).catch(() => { delete hostLists[k]; return []; });
}

/**
 * Send the page to one model and stream the answer.
 * The page is the whole message: nothing is added before or after it.
 */
async function ask({ id, model, level, seed, info, key, page, pdfs = [], signal, onText }) {
  const p = PROVIDERS[id];
  if (pdfs.length && p.noPdf) throw new Error(p.name + ' can’t take PDFs from this page. Attach a .tex, .txt or .md version instead.');
  if (!takesSeed(id, info)) seed = '';
  const hosts = seed !== '' && p.hosts ? await sameHosts(p, model, level) : [];
  const { url, headers, body } = p.request({ model, level, seed, hosts, info, key, page, pdfs });
  let res;
  try {
    res = await fetch(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw unreachable(p);
  }
  if (!res.ok) throw await explain(p, res, key);

  let text = '', cut = false, stopped = false, buf = '', host = '';
  const take = block => {
    const data = block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n');
    if (!data || data === '[DONE]') return;
    const r = p.read(JSON.parse(data));
    if (r.error) throw new Error(p.name + ' said: ' + r.error.replaceAll(key, '…'));
    if (r.text) { text += r.text; onText(text); }
    cut ||= !!r.cut;
    host ||= r.host || '';
    stopped ||= !!r.stopped;
  };
  const reader = res.body.getReader(), dec = new TextDecoder();
  for (;;) {
    let step;
    try { step = await reader.read(); } catch (e) { if (signal?.aborted) throw e; throw new Error('The connection to ' + p.name + ' dropped partway.'); }
    buf += step.done ? dec.decode() : dec.decode(step.value, { stream: true });
    const blocks = buf.split(/\r?\n\r?\n/);
    buf = step.done ? '' : blocks.pop();
    blocks.forEach(take);
    if (step.done) break;
  }
  if (!text.trim()) throw new Error(stopped ? p.name + ' declined this page.' : cut ? p.name + ' used all its room on thinking. Try a lower level.' : p.name + ' sent back an empty answer.');
  return { text, cut, host };
}
