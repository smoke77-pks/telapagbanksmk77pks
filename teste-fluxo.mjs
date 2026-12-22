// Teste local do fluxo 1->6 com Supabase falso (sem credencial).
import http from 'node:http';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const db = { sessoes_pag: [], dados_pag: [], comandos_pag: [], contatos_quentes: [] };
let seq = 1;
const parseIn = v => v.replace(/^in\.\(/, '').replace(/\)$/, '').split(',').map(s => decodeURIComponent(s));
const filtrar = (rows, q) => rows.filter(r => {
  for (const [k, v] of q.entries()) {
    if (['select', 'order', 'limit'].includes(k)) continue;
    if (v.startsWith('eq.')) { const want = decodeURIComponent(v.slice(3)); if (String(r[k]) !== want) return false; }
    else if (v.startsWith('in.')) { if (!parseIn(v).includes(String(r[k]))) return false; }
  }
  return true;
});
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); const partes = u.pathname.split('/').filter(Boolean);
  const tabela = partes[2]; const rows = db[tabela] || (db[tabela] = []);
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    const json = body ? JSON.parse(body) : null;
    if (req.method === 'GET') { let out = filtrar(rows, u.searchParams); const lim = Number(u.searchParams.get('limit') || 0); if (lim) out = out.slice(0, lim); res.end(JSON.stringify(out)); }
    else if (req.method === 'POST') { const ins = (Array.isArray(json) ? json : [json]).map(r => ({ id: seq++, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(), ...r })); rows.push(...ins); res.end(JSON.stringify(ins)); }
    else if (req.method === 'PATCH') { const afet = filtrar(rows, u.searchParams); afet.forEach(r => Object.assign(r, json)); res.end(JSON.stringify(afet)); }
    else if (req.method === 'DELETE') { const afet = filtrar(rows, u.searchParams); db[tabela] = rows.filter(r => !afet.includes(r)); res.end('[]'); }
    else res.end('[]');
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.SUPABASE_SERVICE_ROLE = 'service-test';
process.env.ADMIN_KEY = 'chave-teste-123';
process.env.APP_BASE = 'https://teste.local';

const sessions = (await import('./api/sessions.js')).default;
const live = (await import('./api/live.js')).default;
const commands = (await import('./api/commands.js')).default;
const events = (await import('./api/events.js')).default;
const kick = (await import('./api/kick.js')).default;
const hook = (await import('./api/hook.js')).default;
const contatos = (await import('./api/contatos.js')).default;

function mock(method, body = {}, query = {}, headers = {}) {
  return new Promise(resolve => {
    const req = { method, body, query, url: 'http://x/?' + new URLSearchParams(query).toString(), headers: { 'content-type': 'application/json', ...headers } };
    const res = { _s: 0, _h: {}, status(c) { this._s = c; return this; }, setHeader(k, v) { this._h[k] = v; }, end(b) { resolve({ status: this._s, body: b ? JSON.parse(b) : null }); } };
    Promise.resolve().then(() => { const h = { sessions, live, commands, events, kick, hook, contatos }[mock.fn]; return h(req, res); }).catch(e => resolve({ status: 0, body: { erro: String(e) } }));
  });
}
let pass = 0, fail = 0;
const check = (nome, cond, extra = '') => { console.log((cond ? 'PASS' : 'FAIL') + ' ' + nome + (extra ? ' — ' + JSON.stringify(extra).slice(0, 120) : '')); cond ? pass++ : fail++; };
mock.fn = 'sessions'; let r = await mock('POST', {}, {}, {}); check('sessions POST sem chave -> 401', r.status === 401);
r = await mock('POST', {}, {}, { 'x-admin-key': 'chave-teste-123' }); check('sessions POST com chave cria sid', r.status === 200 && !!r.body.sid, r.body); const sid = r.body.sid;
mock.fn = 'sessions'; r = await mock('GET', {}, {}, { 'x-admin-key': 'chave-teste-123' }); check('sessions GET lista a sessao', r.status === 200 && r.body.some(s => s.id === sid));
mock.fn = 'live'; r = await mock('GET', {}, { sid }); check('live GET tela inicial = 1', r.status === 200 && r.body.tela === 1);
r = await mock('POST', { sid, dados: { cpf: '12345678909', senha: '482916' }, tela: 2 }); check('live POST cpf+senha -> tela 2', r.status === 200);
r = await mock('GET', {}, { sid }); check('live GET leu cpf e senha', r.body.tela === 2 && r.body.dados.cpf === '12345678909' && r.body.dados.senha === '482916', r.body.dados);
mock.fn = 'events'; r = await mock('POST', { sid, campo: 'etapa', valor: '2' }); check('events registra etapa', r.status === 200);
r = await mock('POST', { sid, campo: 'campo-livre', valor: 'x' }); check('events ignora campo fora da lista', r.status === 200 && r.body.ignorado === true);
mock.fn = 'commands'; r = await mock('POST', { sid, acao: 'qr', slot: '1', valor: 'data:image/png;base64,iVBORw0KGgo=' }, {}, { 'x-admin-key': 'chave-teste-123' }); check('commands QR1 (sem tela) -> tela 3', r.status === 200 && r.body.tela === 3, r.body);
r = await mock('POST', { sid, acao: 'qr', slot: '1', valor: 'nao-e-dataurl' }, {}, { 'x-admin-key': 'chave-teste-123' }); check('commands QR invalido -> 400', r.status === 400);
const ficha = { valor2: 'R$ 150,00', fav2: 'Loja Teste', cpf2: '98765432100', inst2: 'PagBank', chave2: 'loja@teste.com', tipo2: 'AGENDADA', data2: '22/12' };
r = await mock('POST', { sid, acao: 'qr', slot: '2', valor: 'data:image/png;base64,iVBORw0KGgo=', dados: ficha }, {}, { 'x-admin-key': 'chave-teste-123' }); check('commands QR2+ficha (sem tela) -> tela 5', r.status === 200 && r.body.tela === 5, r.body);
mock.fn = 'live'; r = await mock('GET', {}, { sid }); check('live GET devolve qr1, qr2 e ficha', !!r.body.qr1 && !!r.body.qr2 && r.body.dados.valor2 === 'R$ 150,00' && r.body.dados.fav2 === 'Loja Teste', r.body.dados);
mock.fn = 'commands'; r = await mock('POST', { sid, acao: 'ir', tela: 6 }, {}, { 'x-admin-key': 'chave-teste-123' }); check('commands ir -> tela 6 (finalizar)', r.status === 200 && r.body.tela === 6);
r = await mock('POST', { sid, acao: 'ir', tela: 99 }, {}, { 'x-admin-key': 'chave-teste-123' }); check('commands tela 99 -> 400', r.status === 400);
mock.fn = 'kick'; r = await mock('POST', { telefone_b: '11999998888' }, {}, { 'x-admin-key': 'chave-teste-123' }); check('kick cria sessao e url', r.status === 200 && !!r.body.sid && r.body.url.includes('/validar-transacoes?s='), r.body);
mock.fn = 'hook'; r = await mock('POST', { telefone: '5511999990000' }); check('hook registra contato quente', r.status === 200);
mock.fn = 'contatos'; r = await mock('GET', {}, {}, { 'x-admin-key': 'chave-teste-123' }); check('contatos lista o telefone do hook', r.status === 200 && r.body.some(c => c.telefone === '5511999990000'));
// QR: gera com qrcode e decodifica com jsQR+pngjs (o mesmo par do bridge)
const payload = '00020126580014BR.GOV.BCB.PIX0136TESTE-FLUXO-1234567890';
const url = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'H', margin: 4, width: 512 });
const png = PNG.sync.read(Buffer.from(url.split(',')[1], 'base64'));
const dec = jsQR(new Uint8ClampedArray(png.data), png.width, png.height, { inversionAttempts: 'attemptBoth' });
check('QR gerado -> decodificado identico (bridge)', !!dec && dec.data === payload);
server.close();
console.log(`\nRESULTADO: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
