// Leviticus Auto: sits between Harness and OpenRouter (Harness's OpenRouter route points here).
// Requests for openrouter/auto get Leviticus's model ladder and a balanced cost tier, so OpenRouter's Auto picks,
// per message, the cheapest of these that can handle it. Every other request passes through untouched.
// Started by install.sh via keep-running; `node auto-router.mjs --check` runs the self-check.
import http from 'node:http';
import assert from 'node:assert';

// One best model per lab, cheapest first (same ladder as AGENTS.md).
const ALLOWED = [
  'deepseek/deepseek-v4.1-flash',
  'moonshotai/kimi-k3.1-pro',
  '~deepseek/deepseek-pro-latest',
  'qwen/qwen4-max',
  'z-ai/glm-5.3-prime',
  'anthropic/claude-opus-5.5',
  'openai/gpt-6.2-astra',
  'anthropic/claude-fable-5.2',
];
const COST_TIER = 'medium'; // low = cheapest that works, medium = balance, high = most capable
const PORT = 5199;

export function withRouting(body) {
  if (body?.model !== 'openrouter/auto') return body;
  const plugins = (body.plugins || []).filter(p => p.id !== 'auto-router');
  return { ...body, plugins: [...plugins, { id: 'auto-router', allowed_models: ALLOWED, cost_tier: COST_TIER }] };
}

if (process.argv.includes('--check')) {
  assert.deepEqual(withRouting({ model: 'moonshotai/kimi-k3.1-pro', x: 1 }), { model: 'moonshotai/kimi-k3.1-pro', x: 1 });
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
    res.writeHead(up.status, Object.fromEntries([...up.headers].filter(([k]) => !DROP_RES.includes(k))));
    if (up.body) for await (const c of up.body) res.write(c);
    res.end();
  } catch (e) {
    if (abort.signal.aborted) return;
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Leviticus auto-router could not reach OpenRouter: ' + e.message } }));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`auto-router on 127.0.0.1:${PORT}`));
