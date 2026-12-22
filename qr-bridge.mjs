
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import crypto from 'node:crypto';

const BASE = (process.env.BASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.ADMIN_KEY || '';
const SID = process.env.SID || '';
const CDP = process.env.CDP_URL || 'http://127.0.0.1:9222';
const SOMENTE_TESTE = process.env.SOMENTE_TESTE === '1';

if (!BASE || !KEY || !SID) {
  console.error('Configure BASE_URL, ADMIN_KEY e SID antes de executar.');
  process.exit(1);
}

let browser = null;
let tela = 1;
let servidor = { tela: 1, qr1: null, qr2: null };
let qrVisto = false;
let qrAusenteSeguidas = 0;
let telaVigilada = 1;
let ultimaLeituraTela = 0;
let ultimoConteudo = '';
let ultimoEnvio = 0;
let ultimaAssinatura = '';

function assinatura(valor) {
  return crypto
    .createHash('sha256')
    .update(valor)
    .digest('hex')
    .slice(0, 16);
}

async function comando(corpo) {
  const r = await fetch(BASE + '/api/commands', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-key': KEY
    },
    body: JSON.stringify(corpo)
  });

  const texto = await r.text();
  let dados = {};

  try {
    dados = JSON.parse(texto);
  } catch (_) {}

  if (!r.ok || dados.ok === false) {
    throw new Error(dados.erro || texto || ('HTTP ' + r.status));
  }
}

async function atualizarTela() {
  if (Date.now() - ultimaLeituraTela < 1200) return;
  ultimaLeituraTela = Date.now();

  try {
    const r = await fetch(
      BASE + '/api/live?sid=' + encodeURIComponent(SID),
      { cache: 'no-store' }
    );

    if (!r.ok) return;

    const dados = await r.json();
    const novaTela = Number(dados.tela || 1);
    servidor = { tela: novaTela, qr1: dados.qr1 || null, qr2: dados.qr2 || null };

    if (novaTela !== tela) {
      tela = novaTela;
      ultimaAssinatura = '';
      qrVisto = false;
      qrAusenteSeguidas = 0;
      telaVigilada = novaTela;
      console.log('Sessão está na tela', tela);
    }
  } catch (_) {}
}

async function conectarNavegador() {
  console.log('Conectando ao Chrome oficial...');
  browser = await chromium.connectOverCDP(CDP);
  console.log('Chrome conectado. Aguardando o QR oficial.');
}

function paginaOficial() {
  if (!browser) return null;

  const paginas = browser.contexts().flatMap(c => c.pages());

  return paginas.find(p =>
    /pagbank\.com\.br/i.test(p.url())
  ) || null;
}

function decodificar(buffer) {
  try {
    const imagem = PNG.sync.read(buffer);

    return jsQR(
      new Uint8ClampedArray(imagem.data),
      imagem.width,
      imagem.height,
      { inversionAttempts: 'attemptBoth' }
    );
  } catch (_) {
    return null;
  }
}

function pega(t, rotulo) {
  var re = new RegExp(rotulo + '[^\\n]*?[:\\-]?\\s*([^\\n]+)', 'i');
  var m = t.match(re);
  if (m && m[1] && m[1].trim()) {
    var v = m[1].replace(/\s+/g, ' ').trim();
    if (v && v.toLowerCase() !== 'pix') return v;
  }
  var re2 = new RegExp(rotulo + '[^\\n]*\\n\\s*([^\\n]+)', 'i');
  var m2 = t.match(re2);
  if (m2 && m2[1]) return m2[1].replace(/\s+/g, ' ').trim();
  return '';
}

async function extrairFicha(page) {
  try {
    const bruto = await page.evaluate(() => document.body.innerText);
    if (!bruto) return null;
    const t = bruto.replace(/\r/g, '');

    const valor = pega(t, 'Valor');
    const nome = pega(t, 'Nome') || pega(t, 'Favorecido') || pega(t, 'Benefici');
    const cpf = pega(t, 'CPF');
    const inst = pega(t, 'Institui') || pega(t, 'Banco');
    const chave = pega(t, 'Chave');
    const tipo = pega(t, 'Tipo');
    const quando = pega(t, 'Quando');

    // Ficha parcial acompanha o QR: o que a oficial expuser vai junto.
    // So descarta se nada foi lido (ainda em transicao de tela).
    if (!valor && !nome && !cpf && !inst && !chave && !tipo && !quando) return null;

    return {
      valor2: (valor || '').slice(0, 40),
      fav2: (nome || '').slice(0, 40),
      cpf2: (cpf || '').slice(0, 40),
      inst2: (inst || '').slice(0, 40),
      chave2: (chave || '').slice(0, 40),
      tipo2: (tipo || '').slice(0, 40),
      data2: (quando || '').slice(0, 12)
    };
  } catch (_) {
    return null;
  }
}

function slotParaTela(t) { return t >= 4 ? '2' : '1'; }

async function executar() {
  try {
    if (!browser || !browser.isConnected()) {
      await conectarNavegador();
    }

    await atualizarTela();

    if (telaVigilada !== tela) {
      qrVisto = false;
      qrAusenteSeguidas = 0;
      telaVigilada = tela;
    }

    if (tela >= 6) {
      console.log('Sessão encerrada. Ponte finalizada.');
      process.exit(0);
    }
    if (tela === 1) { setTimeout(executar, 500); return; }

    const page = paginaOficial();

    if (page && !page.isClosed()) {
      const captura = await page.screenshot({ type: 'png' });
      const qr = decodificar(captura);

      if (qr && qr.data) {
        qrVisto = true;
        qrAusenteSeguidas = 0;
        const novaAssinatura = assinatura(qr.data);

        if (novaAssinatura !== ultimaAssinatura) {
          ultimaAssinatura = novaAssinatura;
          console.log(new Date().toISOString(), 'Token detectado:', novaAssinatura);
        }

        if (!SOMENTE_TESTE) {
          const slot = slotParaTela(tela);
          const ficha = slot === '2' ? await extrairFicha(page) : null;
          const identidade = slot + ':' + qr.data;
          const tokenMudou = identidade !== ultimoConteudo;
          const intervaloLiberado = Date.now() - ultimoEnvio >= 400;
          const alvoTela = slot === '1' ? 3 : 5;
          const qrServidor = slot === '1' ? servidor.qr1 : servidor.qr2;
          const servidorAtras = servidor.tela < alvoTela;
          // Sem heartbeat cego: so reenvia se o servidor ainda nao tem
          // o QR deste slot E a tela ainda esta atras do alvo. Assim o
          // "limpar" manual cola e o bridge nao puxa a tela 3 de volta.
          const podeReenviar = Date.now() - ultimoEnvio >= 4000;
          const slotVazio = !qrServidor;

          if ((tokenMudou && intervaloLiberado) || (slotVazio && servidorAtras && podeReenviar)) {
            const limpo = await QRCode.toDataURL(qr.data, {
              errorCorrectionLevel: 'H',
              margin: 4,
              width: 512,
              color: {
                dark: '#000000',
                light: '#ffffff'
              }
            });

            await comando({
              sid: SID,
              acao: 'qr',
              slot: slot,
              valor: limpo,
              dados: ficha,
              // So avanca a tela se o servidor esta atras; nunca regride.
              tela: servidorAtras ? alvoTela : servidor.tela
            });
            console.log(
              new Date().toLocaleTimeString(),
              'QR limpo enviado (slot ' + slot + (ficha ? ' + ficha' : '') + ')'
            );

            ultimoConteudo = identidade;
            ultimoEnvio = Date.now();
          }
        }
      } else if (!SOMENTE_TESTE && qrVisto && (tela === 3 || tela === 5)) {
        // QR sumiu da oficial apos ter sido visto: celular leu e a
        // oficial foi para a hub/confirmacao. Debounce de 4 capturas
        // seguidas sem QR evita avancar num piscar de transicao.
        qrAusenteSeguidas++;
        if (qrAusenteSeguidas >= 4) {
          const proxima = tela === 3 ? 4 : 6;
          qrVisto = false;
          qrAusenteSeguidas = 0;
          try {
            await comando({ sid: SID, acao: 'ir', tela: proxima });
            console.log(new Date().toLocaleTimeString(), 'QR consumido na oficial -> avancando para tela ' + proxima);
          } catch (e) {
            console.log(new Date().toLocaleTimeString(), 'Falha ao avancar para tela ' + proxima + ':', e.message);
          }
        }
      } else {
        qrAusenteSeguidas = 0;
      }
    }
  } catch (erro) {
    console.log('Aguardando página/QR oficial:', erro.message);

    if (!browser || !browser.isConnected()) {
      browser = null;
    }
  }

  setTimeout(executar, 500);
}

console.log(
  SOMENTE_TESTE
    ? 'Modo diagnóstico: nenhum QR será enviado ao painel.'
    : 'Modo espelhamento: QR limpo será enviado ao painel.'
);

executar();
