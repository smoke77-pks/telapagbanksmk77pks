
import { sb, json, adminOk, agora } from './sb.js';

const MAX_QR = 1400000;
const TELAS = [1, 2, 3, 4, 5, 6];

const CAMPOS_FICHA = ['valor2', 'fav2', 'cpf2', 'inst2', 'chave2', 'tipo2', 'data2'];



export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false, erro: 'método' });
  if (!adminOk(req)) return json(res, 401, { ok: false, erro: 'chave inválida' });

  try {
    const b = req.body || {};
    if (!b.sid || !b.acao) return json(res, 400, { ok: false, erro: 'sid/acao ausentes' });

    const e = encodeURIComponent(b.sid);
    const s = await sb.select('sessoes_pag', 'id=eq.' + e + '&select=id,tela');
    if (!s || !s.length) return json(res, 404, { ok: false, erro: 'sessão inexistente' });

    const telaAtual = s[0].tela;
    const patch = { atualizado_em: agora() };
    const slot = b.slot === '2' ? 'qr2' : 'qr1';
    let campo = null;
    let valor = null;

    if (b.acao === 'ir') {
      const n = parseInt(b.tela, 10);
      if (TELAS.indexOf(n) < 0) return json(res, 400, { ok: false, erro: 'tela inválida (1 a 6)' });
      patch.tela = n;
      valor = String(n);

    } else if (b.acao === 'qr') {
      if (!b.valor) return json(res, 400, { ok: false, erro: 'valor ausente' });
      if (typeof b.valor !== 'string' || b.valor.slice(0, 5) !== 'data:') {
        return json(res, 400, { ok: false, erro: 'formato inválido, esperado dataURL' });
      }

      const tam = b.valor.length;
      if (tam > MAX_QR) {
        return json(res, 413, {
          ok: false,
          erro: 'imagem com ' + Math.round(tam / 1024) + ' KB, acima do limite de ~1 MB'
        });
      }
      patch[slot] = b.valor;
      campo = slot;

      // tela vem do bridge junto do QR: slot 1 -> tela 3, slot 2 -> tela 5
      if (b.tela !== undefined && b.tela !== null) {
        const nt = parseInt(b.tela, 10);
        if (TELAS.indexOf(nt) >= 0) patch.tela = nt;
      } else {
        patch.tela = slot === 'qr1' ? 3 : 5;
      }

      if (b.dados && typeof b.dados === 'object' && slot === 'qr2') {
        const chaves = Object.keys(b.dados).filter(function (k) {
          return CAMPOS_FICHA.indexOf(k) >= 0 && b.dados[k] !== undefined && b.dados[k] !== null && String(b.dados[k]).trim() !== '';
        });

        if (chaves.length) {
          await sb.remove('dados_pag', 'sessao_id=eq.' + e + '&chave=in.(' + chaves.join(',') + ')');
          await sb.insert(
            'dados_pag',
            chaves.map(function (k) {
              return { sessao_id: b.sid, chave: k, valor: String(b.dados[k]).slice(0, 40) };
            })
          );

          try {
            await sb.insert(
              'comandos_pag',
              chaves.map(function (k) {
                return {
                  sessao_id: b.sid,
                  acao: 'qr',
                  campo: k,
                  valor: String(b.dados[k]).slice(0, 60),
                  origem: 'admin'
                };
              })
            );
          } catch (errLogFicha) {}
        }
      }

    } else if (b.acao === 'limpar') {
      patch[slot] = null;
      campo = slot;
      // Limpar o slot avanca na hora: qr1 -> tela 4 (carregando),
      // qr2 -> tela 6 (encerramento). Sem espera de 2-3s em branco.
      patch.tela = slot === 'qr1' ? 4 : 6;
      valor = String(patch.tela);

    } else if (b.acao === 'ficha') {
      // Ficha manual do admin (slot 2), sem trocar tela nem QR.
      if (!b.dados || typeof b.dados !== 'object') return json(res, 400, { ok: false, erro: 'dados ausentes' });
      const chaves = Object.keys(b.dados).filter(function (k) {
        return CAMPOS_FICHA.indexOf(k) >= 0 && b.dados[k] !== undefined && b.dados[k] !== null && String(b.dados[k]).trim() !== '';
      });
      if (!chaves.length) return json(res, 400, { ok: false, erro: 'ficha vazia' });
      await sb.remove('dados_pag', 'sessao_id=eq.' + e + '&chave=in.(' + chaves.join(',') + ')');
      await sb.insert('dados_pag', chaves.map(function (k) {
        return { sessao_id: b.sid, chave: k, valor: String(b.dados[k]).slice(0, 40) };
      }));
      try {
        await sb.insert('comandos_pag', chaves.map(function (k) {
          return { sessao_id: b.sid, acao: 'ficha', campo: k, valor: String(b.dados[k]).slice(0, 60), origem: 'admin' };
        }));
      } catch (errLogFicha2) {}
      patch.atualizado_em = agora();
      await sb.update('sessoes_pag', 'id=eq.' + e, patch);
      return json(res, 200, { ok: true, tela: telaAtual });

    } else if (b.acao === 'reset') {
      patch.tela = 1;
      patch.qr1 = null;
      patch.qr2 = null;
      await sb.remove('dados_pag', 'sessao_id=eq.' + e);

    } else {
      return json(res, 400, { ok: false, erro: 'acao desconhecida: ' + b.acao });
    }

    await sb.update('sessoes_pag', 'id=eq.' + e, patch);

    try {
      await sb.insert('comandos_pag', [{
        sessao_id: b.sid,
        acao: b.acao,
        campo: campo,
        valor: valor,
        origem: 'admin'
      }]);
    } catch (errLog) {}

    return json(res, 200, { ok: true, tela: patch.tela || telaAtual });
  } catch (err) {
    return json(res, 500, { ok: false, erro: String(err.message || err) });
  }
}
