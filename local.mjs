// Roda a Clave Tracker só neste computador, sem conta em lugar nenhum: node local.mjs (com --abrir, abre também o navegador).
// Com --exemplo, abre com duas ofertas inventadas, para ver o painel cheio antes de instalar.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador, lerSegredo, lerToken, PASTA } from './guardados.mjs';
import { abrirBanco } from './local-banco.mjs';
import { responder } from './src/app.js';
import { preparar } from './src/banco.js';
import { rotina as girarRotina } from './src/worker.js';

const TIPOS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg' };

// A mesma proteção da nuvem: o que o navegador barraria lá, barra aqui também.
const PROTECAO = readFileSync(join(PASTA, 'public', '_headers'), 'utf8').match(/Content-Security-Policy: (.+)/)[1].trim();

export async function ligar({ porta = 8795, banco = join(PASTA, 'dados', 'clave.db'), token = lerToken(), rotina = true, extra = {} } = {}) {
  if (banco !== ':memory:') mkdirSync(dirname(banco), { recursive: true });
  const env = { DB: abrirBanco(banco), META_TOKEN: token, LOCAL: '1', ...extra };
  env.SEGREDO ??= lerSegredo();
  await preparar(env.DB);
  const atender = async (req, res) => {
    // Sem senha no computador, então só vale quem chamou por este endereço (evita truque de site malicioso).
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) { res.writeHead(403); return res.end(); }
    const url = new URL(req.url, `http://127.0.0.1:${servidor.address().port}`);
    const arquivo = join(PASTA, 'public', normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    if (req.method === 'GET' && arquivo.startsWith(join(PASTA, 'public')) && extname(arquivo) && existsSync(arquivo)) {
      res.writeHead(200, { 'content-type': (TIPOS[extname(arquivo)] ?? 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-store', ...(extname(arquivo) === '.html' ? { 'content-security-policy': PROTECAO } : {}) });
      return res.end(readFileSync(arquivo));
    }
    const partes = [];
    for await (const p of req) partes.push(p);
    const corpo = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(partes);
    const r = await responder(new Request(url, { method: req.method, headers: req.headers, body: corpo }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  };
  // Endereço torto ou conexão cortada no meio vira erro daquele pedido, e não derruba o programa.
  const servidor = createServer((req, res) => atender(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); }));
  // Só o próprio computador consegue abrir.
  await new Promise((ok, falha) => { servidor.once('error', falha); servidor.listen(porta, '127.0.0.1', ok); });
  let relogio = null;
  if (rotina) {
    let ocupado = false;
    const girar = async () => {
      if (ocupado) return;
      ocupado = true;
      try { await girarRotina(env, { maximo: 6 }); } catch (e) { console.error('rotina', e); } finally { ocupado = false; }
    };
    girar();
    relogio = setInterval(girar, 60e3);
  }
  return {
    env, endereco: `http://127.0.0.1:${servidor.address().port}`,
    async desligar() { clearInterval(relogio); await new Promise((ok) => servidor.close(ok)); env.DB.fechar(); },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const exemplo = process.argv.includes('--exemplo');
  const porta = Number(process.env.PORTA ?? (exemplo ? 8796 : 8795));
  const endereco = `http://127.0.0.1:${porta}`;
  let ligada = true;
  if (exemplo) console.log('Montando o exemplo. Leva uns segundos…');
  try { await ligar({ porta, ...(exemplo ? await (await import('./exemplo.mjs')).prepararExemplo() : {}) }); } catch (e) {
    if (!['EADDRINUSE', 'EBUSY', 'EPERM'].includes(e.code)) throw e;
    ligada = false; // já estava aberta: só mostra
  }
  console.log(`${ligada ? 'Clave Tracker aberta em' : 'A Clave Tracker já está aberta em'} ${endereco}.${exemplo ? ' É um exemplo: tudo nele é inventado.' : ''}${ligada ? ' Para desligar, feche esta janela.' : ''}`);
  if (process.argv.includes('--abrir')) abrirNavegador(endereco);
  if (!ligada) setTimeout(() => process.exit(), 500);
}
