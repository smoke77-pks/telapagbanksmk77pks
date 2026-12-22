
const KEY = process.env.SUPABASE_SERVICE_ROLE;
const TIMEOUT = 8000;

export function baseUrl() {
  let u = process.env.SUPABASE_URL || '';
  u = u.trim().replace(/\/+$/, '');
  u = u.replace(/\/rest\/v1$/, '');
  return u;
}

function hd(extra) {
  return Object.assign({
    apikey: KEY,
    Authorization: 'Bearer ' + KEY,
    'Content-Type': 'application/json'
  }, extra || {});
}

async function req(path, opts) {
  opts = opts || {};
  const base = baseUrl();
  if (!base) throw new Error('SUPABASE_URL ausente');
  if (!KEY) throw new Error('SUPABASE_SERVICE_ROLE ausente');

  const ctrl = new AbortController();
  const t = setTimeout(function () { ctrl.abort(); }, TIMEOUT);

  let r, txt;
  try {
    r = await fetch(base + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: hd(opts.headers),
      body: opts.body,
      signal: ctrl.signal
    });
    txt = await r.text();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Supabase sem resposta em ' + TIMEOUT + 'ms');
    throw new Error('Falha de rede até o Supabase: ' + (e.message || e));
  } finally {
    clearTimeout(t);
  }

  let body = null;
  try { body = txt ? JSON.parse(txt) : null; } catch (e) { body = txt; }

  if (!r.ok) {
    const det = typeof body === 'string' ? body : JSON.stringify(body);
    throw new Error('Supabase ' + r.status + ' ' + (det || '').slice(0, 300));
  }
  return body;
}

export const sb = {
  select: (t, q) => req(t + '?' + q),
  insert: (t, rows) => req(t, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows) }),
  update: (t, q, patch) => req(t + '?' + q, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) }),
  remove: (t, q) => req(t + '?' + q, { method: 'DELETE' }),
  rpc: (fn, args) => req('rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) })
};

export function json(res, code, obj) {
  res.status(code);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

export function adminOk(req) {
  const k = req.headers['x-admin-key'];
  const alvo = process.env.ADMIN_KEY;
  if (!alvo || !k) return false;
  if (k.length !== alvo.length) return false;
  let dif = 0;
  for (let i = 0; i < alvo.length; i++) dif |= k.charCodeAt(i) ^ alvo.charCodeAt(i);
  return dif === 0;
}

export function agora() { return new Date().toISOString(); }

export function novoId() {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += a[Math.floor(Math.random() * a.length)];
  return out;
}
