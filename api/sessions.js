
import { sb, json, adminOk, novoId } from './sb.js';

function q(req, nome) {
  if (req.query && req.query[nome]) return req.query[nome];
  try {
    var u = new URL(req.url, 'http://x');
    return u.searchParams.get(nome);
  } catch (_) { return null; }
}

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      if (!adminOk(req)) return json(res, 401, { ok: false, erro: 'chave inválida' });
      const id = novoId();
      await sb.insert('sessoes_pag', [{ id: id, tela: 1, atualizado_em: null }]);
      return json(res, 200, { ok: true, sid: id });
    }

    if (req.method === 'GET') {
      if (!adminOk(req)) return json(res, 401, { ok: false, erro: 'chave inválida' });
      const arr = await sb.select(
        'sessoes_pag',
        'select=id,tela,atualizado_em,criado_em&order=criado_em.desc&limit=40'
      );
      return json(res, 200, arr || []);
    }

    if (req.method === 'DELETE') {
      if (!adminOk(req)) return json(res, 401, { ok: false, erro: 'chave inválida' });
      const sid = q(req, 'sid');
      if (!sid) return json(res, 400, { ok: false, erro: 'sid ausente' });
      await sb.remove('sessoes_pag', 'id=eq.' + encodeURIComponent(sid));
      return json(res, 200, { ok: true });
    }

    return json(res, 405, { ok: false });
  } catch (e) {
    return json(res, 500, { ok: false, erro: String(e.message || e) });
  }
}
