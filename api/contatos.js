
import { sb, json, adminOk, agora } from './sb.js';

const STATUS = ['novo', 'sessao_enviada', 'concluido', 'sem_atende', 'recusou'];

export default async function handler(req, res) {
  if (!adminOk(req)) return json(res, 401, { ok: false, erro: 'chave inválida' });

  try {
    if (req.method === 'GET') {
      const arr = await sb.select(
        'contatos_quentes',
        'select=id,telefone,telefone_b,sid,status,criado_em,atualizado_em&order=criado_em.desc&limit=60'
      );
      return json(res, 200, arr || []);
    }

    if (req.method === 'PATCH') {
      const b = req.body || {};
      if (!b.id) return json(res, 400, { ok: false, erro: 'id ausente' });
      if (b.status && STATUS.indexOf(b.status) < 0) {
        return json(res, 400, { ok: false, erro: 'status inválido' });
      }
      const patch = { atualizado_em: agora() };
      if (b.status) patch.status = b.status;
      await sb.update('contatos_quentes', 'id=eq.' + encodeURIComponent(b.id), patch);
      return json(res, 200, { ok: true });
    }

    if (req.method === 'DELETE') {
      if (!req.query.id) return json(res, 400, { ok: false, erro: 'id ausente' });
      await sb.remove('contatos_quentes', 'id=eq.' + encodeURIComponent(req.query.id));
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { ok: false });
  } catch (e) {
    return json(res, 500, { ok: false, erro: String(e.message || e) });
  }
}
