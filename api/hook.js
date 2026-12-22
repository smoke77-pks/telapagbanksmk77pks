
import { sb, json, agora } from './sb.js';

function telefoneDe(b) {
  var t = b.telefone || b.phone || b.from || '';
  if (!t && b.contact && b.contact.phone) t = b.contact.phone;
  return String(t).replace(/\D/g, '');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false });

  const segredo = process.env.HOOK_SECRET || '';
  if (segredo) {
    const recebido = req.query.k || req.headers['x-hook-secret'] || '';
    if (recebido !== segredo) return json(res, 401, { ok: false });
  }

  try {
    const b = req.body || {};
    const telefone = telefoneDe(b);
    if (!telefone) return json(res, 200, { ok: true, ignorado: true });

    const existente = await sb.select(
      'contatos_quentes',
      'telefone=eq.' + encodeURIComponent(telefone) + '&select=id,status&limit=1'
    );

    if (existente && existente.length) {
      await sb.update('contatos_quentes', 'id=eq.' + existente[0].id, {
        status: existente[0].status === 'novo' ? 'novo' : existente[0].status,
        atualizado_em: agora()
      });
      return json(res, 200, { ok: true, repetido: true });
    }

    await sb.insert('contatos_quentes', [{ telefone: telefone, status: 'novo' }]);
    return json(res, 200, { ok: true });
  } catch (e) {
    return json(res, 500, { ok: false, erro: String(e.message || e) });
  }
}
