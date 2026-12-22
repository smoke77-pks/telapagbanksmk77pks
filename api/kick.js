
import { sb, json, adminOk, novoId } from './sb.js';

const BASE = (process.env.APP_BASE || '').replace(/\/+$/, '');
const SP_ID = process.env.SENDPULSE_ID || '';
const SP_SECRET = process.env.SENDPULSE_SECRET || '';
const SP_BOT = process.env.SENDPULSE_BOT || '';
const SP_TEMPLATE = process.env.SENDPULSE_TEMPLATE || '';

async function token() {
  const r = await fetch('https://api.sendpulse.com/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: SP_ID,
      client_secret: SP_SECRET
    })
  });
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok || !j.access_token) throw new Error('SendPulse token falhou');
  return j.access_token;
}

async function enviarWhats(numero, url) {
  if (!SP_ID || !SP_SECRET || !SP_BOT || !SP_TEMPLATE) return { manual: true };
  const tk = await token();
  const r = await fetch(
    'https://api.sendpulse.com/whatsapp/contacts/sendTemplateByBot/' + SP_BOT,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: String(numero).replace(/\D/g, ''),
        template: {
          name: SP_TEMPLATE,
          language: { code: 'pt_BR', policy: 'deterministic' },
          components: [{
            type: 'body',
            parameters: [{ type: 'text', text: url }]
          }]
        }
      })
    }
  );
  const j = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error('SendPulse envio falhou: ' + JSON.stringify(j).slice(0, 200));
  return { ok: true };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false, erro: 'método' });
  if (!adminOk(req)) return json(res, 401, { ok: false, erro: 'chave inválida' });
  if (!BASE) return json(res, 500, { ok: false, erro: 'APP_BASE ausente' });

  try {
    const b = req.body || {};
    const numeroB = String(b.telefone_b || '').replace(/\D/g, '');
    if (numeroB.length < 10 || numeroB.length > 13) {
      return json(res, 400, { ok: false, erro: 'telefone_b inválido' });
    }

    const sid = novoId();
    await sb.insert('sessoes_pag', [{ id: sid, tela: 1, atualizado_em: null }]);

    const url = BASE + '/validar-transacoes?s=' + sid;

    if (b.contato_id) {
      await sb.update('contatos_quentes', 'id=eq.' + encodeURIComponent(b.contato_id), {
        sid: sid,
        telefone_b: numeroB,
        status: 'sessao_enviada',
        atualizado_em: new Date().toISOString()
      });
    }

    let envio = { manual: true };
    try { envio = await enviarWhats(numeroB, url); } catch (e) { envio = { erro: String(e.message || e) }; }

    return json(res, 200, { ok: true, sid: sid, url: url, envio: envio });
  } catch (err) {
    return json(res, 500, { ok: false, erro: String(err.message || err) });
  }
}
