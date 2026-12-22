
import { sb, json } from './sb.js';

const CAMPOS = ['sessao', 'etapa'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false, erro: 'método' });
  try {
    const b = req.body || {};
    const sid = b.sid;
    const campo = String(b.campo || '').slice(0, 40);
    const valor = b.valor === undefined || b.valor === null ? null : String(b.valor).slice(0, 60);

    if (!sid || !campo) return json(res, 400, { ok: false, erro: 'sid/campo ausentes' });
    if (CAMPOS.indexOf(campo) < 0) return json(res, 200, { ok: true, ignorado: true });

    const e = encodeURIComponent(sid);
    const s = await sb.select('sessoes_pag', 'id=eq.' + e + '&select=id');
    if (!s || !s.length) return json(res, 404, { ok: false, erro: 'sessão inexistente' });

    try {
      const ultimo = await sb.select('comandos_pag', 'sessao_id=eq.' + e + '&order=id.desc&limit=1&select=campo,valor');
      if (ultimo && ultimo.length && ultimo[0].campo === campo && ultimo[0].valor === valor) {
        return json(res, 200, { ok: true, repetido: true });
      }
      await sb.insert('comandos_pag', [{ sessao_id: sid, acao: 'ev', campo: campo, valor: valor, origem: 'cliente' }]);
    } catch (errL) {}

    return json(res, 200, { ok: true });
  } catch (err) {
    return json(res, 500, { ok: false, erro: String(err.message || err) });
  }
}
