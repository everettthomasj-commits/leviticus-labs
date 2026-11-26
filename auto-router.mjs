// Leviticus Auto: sits between Harness and OpenRouter (Harness's OpenRouter route points here).
// Every request goes to the cheapest host for its model (OpenRouter otherwise may pick one costing ~6x more).
// Requests for openrouter/auto also get the Chinese ladder and the cheapest cost tier, so Auto never picks
// Opus/GPT/Fable on its own: those run only when picked in the model menu or started as a helper (AGENTS.md rung 4).
// Started by install.sh via keep-running; `node auto-router.mjs --check` runs the self-check.
import http from 'node:http';
import assert from 'node:assert';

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

export function withRouting(body) {
  if (!body?.model) return body;
  body = { ...body, provider: { sort: 'price', ...body.provider } };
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

if (process.argv.includes('--check')) {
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
    if (body.length && (req.headers['content-type'] || '').includes('json')) {
      body = Buffer.from(JSON.stringify(withRouting(JSON.parse(body))));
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
    if (up.body) for await (const c of up.body) res.write(c);
    res.end();
  } catch (e) {
    if (abort.signal.aborted) return;
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Leviticus auto-router could not reach OpenRouter: ' + e.message } }));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`auto-router on 127.0.0.1:${PORT}`));
