// Leviticus Auto: sits between Harness and OpenRouter (Harness's OpenRouter route points here).
// Every request goes to the cheapest host for its model (OpenRouter otherwise may pick one costing ~6x more).
// Requests for openrouter/auto also get the Chinese ladder and the cheapest cost tier, so Auto never picks
// Opus/GPT/Fable on its own: those run only when picked in the model menu or started as a helper (AGENTS.md rung 4).
// It also records what each request cost and which model actually answered (Auto resolves to one), into a small
// JSON file Harness's web server serves to the app at /leviticus-usage.json (spend meter, per-reply line).
// Started by install.sh via keep-running; `node auto-router.mjs --check` runs the self-check.
import http from 'node:http';
import assert from 'node:assert';
import fs from 'node:fs';

// AGENTS.md rungs 1-3, cheapest first.
const ALLOWED = [
  'deepseek/deepseek-v4.1-flash',
  'moonshotai/kimi-k3.1-pro',
  '~deepseek/deepseek-pro-latest',
  'qwen/qwen4-max',
  'z-ai/glm-5.3-prime',
];
const COST_TIER = 'low'; // low = cheapest that works, medium = balance, high = most capable
const PORT = 5199;
const USAGE = '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist/leviticus-usage.json';
const KEEP = 3000; // entries kept (a few weeks of use)

export function withRouting(body) {
  if (!body?.model) return body;
  body = { ...body, provider: { sort: 'price', ...body.provider } };
  if (body.messages) body.usage = { include: true, ...body.usage }; // OpenRouter adds the cost to the last chunk
  if (body.model !== 'openrouter/auto') return body;
  const plugins = (body.plugins || []).filter(p => p.id !== 'auto-router');
  return { ...body, plugins: [...plugins, { id: 'auto-router', allowed_models: ALLOWED, cost_tier: COST_TIER }] };
}

// OpenRouter refuses with 403 when a spending guardrail is hit, which Harness labels "API key is invalid".
// Returns plain wording for that refusal (shown as-is by Harness when sent as 402), or null for any other 403.
export function budgetMessage(text, now = Date.now()) {
  let e;
  try { const j = JSON.parse(text); e = j.error || j; } catch { return null; }
  const meta = e?.metadata || {};
  if (!/budget/i.test(`${meta.limit_source} ${e?.message}`)) return null;
  const used = meta.spend_usd != null && meta.limit_usd != null ? ` ($${(+meta.spend_usd).toFixed(2)} of $${(+meta.limit_usd).toFixed(2)} used)` : '';
  const mins = Math.max(0, Math.round((Date.parse(meta.resets_at) - now) / 60000));
  const resets = Number.isFinite(mins) ? ` It resets in ${Math.floor(mins / 60)}h ${mins % 60}m.` : '';
  const daily = /daily/i.test(e?.message) ? 'Daily spending' : 'Spending';
  return `${daily} cap reached on OpenRouter${used}.${resets} Raise the cap in your OpenRouter settings to keep going now.`;
}

/** The last usage block in a response (SSE stream or plain JSON): which model answered, tokens, cost in USD. */
export function usageFrom(text) {
  let found = null;
  for (const line of text.split('\n')) {
    const json = line.startsWith('data:') ? line.slice(5).trim() : line.trim();
    if (!json.startsWith('{') || !json.includes('"usage"')) continue;
    try {
      const j = JSON.parse(json);
      if (j.usage) found = { model: j.model, cost: j.usage.cost ?? null, in: j.usage.prompt_tokens ?? 0, out: j.usage.completion_tokens ?? 0, cached: j.usage.prompt_tokens_details?.cached_tokens ?? 0 };
    } catch {}
  }
  return found;
}

let usage = [];
try { usage = JSON.parse(fs.readFileSync(USAGE, 'utf8')); } catch {}
function record(entry) {
  usage = [...usage.slice(-(KEEP - 1)), entry];
  try { fs.writeFileSync(USAGE + '.tmp', JSON.stringify(usage)); fs.renameSync(USAGE + '.tmp', USAGE); } catch {}
}

if (process.argv.includes('--check')) {
  const sse = 'data: {"model":"moonshotai/kimi-k3.1-pro","choices":[{"delta":{"content":"hi"}}]}\n\n'
    + 'data: {"model":"moonshotai/kimi-k3.1-pro","choices":[],"usage":{"prompt_tokens":1200,"completion_tokens":40,"cost":0.00062,"prompt_tokens_details":{"cached_tokens":1000}}}\n\ndata: [DONE]\n';
  assert.deepEqual(usageFrom(sse), { model: 'moonshotai/kimi-k3.1-pro', cost: 0.00062, in: 1200, out: 40, cached: 1000 });
  assert.equal(usageFrom('data: {"choices":[]}\n'), null);
  assert.deepEqual(withRouting({ model: 'a/b', messages: [] }).usage, { include: true });
  const sample = JSON.stringify({ error: { message: 'Budget limit exceeded (daily limit). Contact your org admin.', code: 403,
    metadata: { limit_source: 'openrouter_guardrail_budget', limit_usd: 1, spend_usd: 1.1218, resets_at: '2026-11-27T00:00:00.000Z' } } });
  assert.equal(budgetMessage(sample, Date.parse('2026-11-26T20:30:00Z')),
    'Daily spending cap reached on OpenRouter ($1.12 of $1.00 used). It resets in 3h 30m. Raise the cap in your OpenRouter settings to keep going now.');
  assert.equal(budgetMessage('{"error":{"message":"User not found.","code":401}}'), null);
  assert.equal(budgetMessage('not json'), null);
  assert.deepEqual(withRouting({ x: 1 }), { x: 1 });
  assert.deepEqual(withRouting({ model: 'moonshotai/kimi-k3.1-pro' }), { model: 'moonshotai/kimi-k3.1-pro', provider: { sort: 'price' } });
  assert.deepEqual(withRouting({ model: 'a/b', provider: { sort: 'latency' } }).provider, { sort: 'latency' });
  assert.ok(!ALLOWED.some(m => /claude|gpt|gemini|grok/.test(m)));
  const r = withRouting({ model: 'openrouter/auto', plugins: [{ id: 'web' }, { id: 'auto-router', cost_tier: 'high' }] });
  assert.deepEqual(r.plugins, [{ id: 'web' }, { id: 'auto-router', allowed_models: ALLOWED, cost_tier: COST_TIER }]);
  console.log('auto-router self-check passed');
  process.exit(0);
}

const DROP_REQ = ['host', 'connection', 'keep-alive', 'content-length', 'transfer-encoding', 'expect', 'accept-encoding'];
const DROP_RES = ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive'];

http.createServer(async (req, res) => {
  const abort = new AbortController();
  res.on('close', () => abort.abort()); // chat stopped: stop the upstream request too, so it isn't billed on
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body = Buffer.concat(chunks);
    let requested = null;
    if (body.length && (req.headers['content-type'] || '').includes('json')) {
      const routed = withRouting(JSON.parse(body));
      if (routed?.messages) requested = routed.model;
      body = Buffer.from(JSON.stringify(routed));
    }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !DROP_REQ.includes(k)));
    const up = await fetch('https://openrouter.ai' + req.url, {
      method: req.method, headers, signal: abort.signal,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    });
    const upHeaders = Object.fromEntries([...up.headers].filter(([k]) => !DROP_RES.includes(k)));
    if (up.status === 403) {
      const text = await up.text();
      const msg = budgetMessage(text);
      if (msg) { res.writeHead(402, { 'content-type': 'text/plain' }); res.end(msg); } // plain text: shown without JSON wrapping
      else { res.writeHead(403, upHeaders); res.end(text); }
      return;
    }
    res.writeHead(up.status, upHeaders);
    let tail = ''; // the usage block comes last: keep only the end of the response
    if (up.body) for await (const c of up.body) {
      res.write(c);
      if (requested) tail = (tail + Buffer.from(c).toString('utf8')).slice(-16000);
    }
    res.end();
    const u = requested && up.ok ? usageFrom(tail) : null;
    if (u) record({ t: Date.now(), requested, ...u });
  } catch (e) {
    if (abort.signal.aborted) return;
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Leviticus auto-router could not reach OpenRouter: ' + e.message } }));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`auto-router on 127.0.0.1:${PORT}`));
