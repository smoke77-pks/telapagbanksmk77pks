
import { sb, json, agora } from './sb.js';

const CAMPOS = ['cpf', 'senha', 'escolha1', 'escolha2', 'confirmado1', 'confirmado2'];

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const sid = req.query.sid;
      if (!sid) return json(res, 400, { ok: false, erro: 'sid ausente' });
      const e = encodeURIComponent(sid);

      const s = await sb.select('sessoes_pag', 'id=eq.' + e + '&select=*');
      if (!s || !s.length) return json(res, 404, { ok: false, erro: 'sessão inexistente' });

      const d = await sb.select('dados_pag', 'sessao_id=eq.' + e + '&select=chave,valor');
      const dados = {};
      (d || []).forEach(function (r) { dados[r.chave] = r.valor; });

      let ev = [];
      try {
        ev = await sb.select(
          'comandos_pag',
          'sessao_id=eq.' + e + '&order=id.asc&limit=80&select=acao,campo,valor,origem,criado_em'
        );
      } catch (errEv) {
        ev = [];
      }

      return json(res, 200, {
        ok: true,
        tela: s[0].tela,
        qr1: s[0].qr1 || null,
        qr2: s[0].qr2 || null,
        dados: dados,
        eventos: ev || []
      });
    }

    if (req.method === 'POST') {
      const b = req.body || {};
      if (!b.sid) return json(res, 400, { ok: false, erro: 'sid ausente' });

      const e = encodeURIComponent(b.sid);
      const s = await sb.select('sessoes_pag', 'id=eq.' + e + '&select=id');

      if (!s || !s.length) {
        return json(res, 404, { ok: false, erro: 'sessão inexistente' });
      }

      const patch = { atualizado_em: agora() };

      if (b.tela !== undefined && b.tela !== null) {
        const n = parseInt(b.tela, 10);
        if (n >= 1 && n <= 6) patch.tela = n;
      }

      const dados = b.dados || {};
      const chaves = Object.keys(dados).filter(function (k) {
        return CAMPOS.indexOf(k) >= 0;
      });

      if (chaves.length) {
        let antes = {};

        try {
          const atuais = await sb.select(
            'dados_pag',
            'sessao_id=eq.' + e + '&select=chave,valor'
          );

          (atuais || []).forEach(function (r) {
            antes[r.chave] = r.valor;
          });
        } catch (errL) {}

        const novos = chaves.filter(function (k) {
          return String(dados[k]).slice(0, 40) !== antes[k];
        });

        if (novos.length) {
          await sb.remove(
            'dados_pag',
            'sessao_id=eq.' + e + '&chave=in.(' + novos.join(',') + ')'
          );

          await sb.insert(
            'dados_pag',
            novos.map(function (k) {
              return {
                sessao_id: b.sid,
                chave: k,
                valor: String(dados[k]).slice(0, 40)
              };
            })
          );

          try {
            await sb.insert(
              'comandos_pag',
              novos.map(function (k) {
                return {
                  sessao_id: b.sid,
                  acao: 'ev',
                  campo: k,
                  valor: String(dados[k]).slice(0, 60),
                  origem: 'cliente'
                };
              })
            );
          } catch (errL2) {}
        }
      }

      await sb.update('sessoes_pag', 'id=eq.' + e, patch);
      return json(res, 200, { ok: true, tela: patch.tela || null });
    }

    return json(res, 405, { ok: false, erro: 'método' });
  } catch (err) {
    return json(res, 500, {
      ok: false,
      erro: String(err.message || err)
    });
  }
}
