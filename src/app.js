// Porta de entrada: o que é público (página e avisos de venda) e o que é do painel (só com a senha).
import { anotarFalha, criarSenha, criarSessao, lerSenha, podeTentar, senhaCerta, sessaoValida } from './acesso.js';
import { avisarTeste, avisarVenda } from './avisar.js';
import { anotarLidas, preparar, salvarAjuste } from './banco.js';
import { enviarVenda } from './envio.js';
import { ErroMeta } from './meta.js';
import { anotarEvento } from './pagina.js';
import { Recusa } from './recusa.js';
import config from './rotas-config.js';
import painel from './rotas-painel.js';
import { diaDe, ehDia, somaDias } from './tempo.js';
import { limpar } from './utm.js';
import { receber } from './webhooks.js';

const ROTAS = { ...painel, ...config };
const LIMITES = { 'POST importar': 2_000_000, 'POST aviso': 100_000 };
// Não mudam o que aparece nas telas de número.
const NEUTRAS = new Set(['POST atualizar', 'POST dashboards/previa', 'POST aviso', 'POST testar', 'POST notificacoes', 'POST notificacoes/lidas', 'POST aparelhos']);

const json = (dados, status = 200, extra = {}) => new Response(JSON.stringify(dados), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra },
});
async function lerBytes(pedido, limite) {
  const grande = () => new Recusa('Conteúdo grande demais.', 413);
  if (Number(pedido.headers.get('content-length') ?? 0) > limite) throw grande();
  const bytes = new Uint8Array(await pedido.arrayBuffer());
  if (bytes.length > limite) throw grande();
  return bytes;
}
const lerJson = async (pedido, limite) => { try { return JSON.parse(new TextDecoder().decode(await lerBytes(pedido, limite))); } catch (e) { if (e instanceof Recusa) throw e; return null; } };

export async function responder(pedido, ambiente, agora = Date.now()) {
  const url = new URL(pedido.url);
  // ESPERAR: o que pode terminar depois da resposta. Na Cloudflare é o waitUntil; aqui, espera na hora.
  const env = { ESPERAR: (p) => p, ...ambiente };
  try {
    await preparar(env.DB);
    if (url.pathname === '/e') return await evento(pedido, env, agora);
    if (url.pathname.startsWith('/w/')) return await avisoDeVenda(pedido, env, url, url.pathname.slice(3), agora);
    if (url.pathname === '/api-credentials/orders') return await avisoDeVenda(pedido, env, url, pedido.headers.get('x-api-token') ?? '', agora);
    if (url.pathname.startsWith('/api/')) return await doPainel(pedido, env, url, agora);
    return json({ erro: 'Não encontrado.' }, 404);
  } catch (e) {
    if (e instanceof Recusa) return json({ erro: e.message }, e.status);
    if (e instanceof ErroMeta) return json({ erro: e.message }, 502);
    console.error(url.pathname.replace(/^\/w\/.*/, '/w/…'), e);
    return json({ erro: 'Erro interno.' }, 500);
  }
}

async function evento(pedido, env, agora) {
  const deFora = { 'access-control-allow-origin': '*' }; // a página de vendas mora em outro endereço
  if (pedido.method !== 'POST') return new Response(null, { status: 405, headers: deFora });
  const { status, corpo } = await anotarEvento(env, await lerJson(pedido, 6000), {
    origemDoPedido: pedido.headers.get('origin'), navegador: pedido.headers.get('user-agent'), ip: pedido.headers.get('cf-connecting-ip'), pais: pedido.cf?.country }, agora);
  return corpo ? json(corpo, status, deFora) : new Response(null, { status, headers: deFora });
}

async function avisoDeVenda(pedido, env, url, chave, agora) {
  const r = await receber(env.DB, chave, { bytes: await lerBytes(pedido, 300_000), tipo: pedido.headers.get('content-type'), cabecalhos: pedido.headers, url }, agora);
  if (!r) return json({ erro: 'Não encontrado.' }, 404);
  // A plataforma recebe a resposta primeiro. O pixel e o aviso no celular vêm depois: um não atrapalha o outro, e nenhum derruba a venda.
  const depois = async (nome, fazer) => { try { await fazer(); } catch (e) { console.error(nome, e); } };
  if (r.feitas.length || r.testes.length) await env.ESPERAR((async () => {
    for (const v of r.feitas) { await depois('pixel', () => enviarVenda(env, v, r, agora)); await depois('aviso', () => avisarVenda(env, v, r.ajustes, agora)); }
    for (const v of r.testes) await depois('aviso', () => avisarTeste(env, v, r.ajustes, agora)); // teste nunca passa pelo pixel
  })());
  return new Response(r.texto, { status: r.status, headers: { 'content-type': r.texto.startsWith('{') ? 'application/json' : 'text/plain', 'cache-control': 'no-store' } });
}

function periodo(url, agora) {
  const hoje = diaDe(agora);
  const q = (nome, max = 60) => limpar(url.searchParams.get(nome), max);
  const de = q('de') ?? hoje;
  const ate = q('ate') ?? de;
  if (!ehDia(de) || !ehDia(ate) || de > ate || somaDias(de, 1500) < ate) throw new Recusa('Período inválido.');
  const dash = q('dash');
  const contas = (q('conta', 6000) ?? '').split(',').filter(Boolean); // uma conta ou várias: "1,2,3"
  if (contas.length > 200) throw new Recusa('Marque até 200 contas de cada vez.');
  return { de, ate, dash: dash === 'geral' ? null : dash, semImposto: q('imposto') === '0', conta: contas.length > 1 ? contas : contas[0] ?? null, fonte: q('fonte'), plataforma: q('plataforma'), produto: q('produto', 200) };
}

// Devolve a resposta quando o pedido para na porta, e null quando ele pode passar.
async function portaria(pedido, env, url, rota, agora) {
  let senha = await lerSenha(env);
  const criar = rota === 'POST criar-senha';
  if (!senha && !criar) return json({ erro: 'Este painel ainda não tem senha. Abra o link que cria a senha.' }, 503);
  if (!criar && rota !== 'POST entrar') return (await sessaoValida(pedido, env, senha, agora)) ? null : json({ erro: 'Entre com a senha.' }, 401);

  const ip = pedido.headers.get('cf-connecting-ip') ?? '';
  if (!(await podeTentar(env.DB, ip, agora))) return json({ erro: 'Muitas tentativas. Espere 15 minutos.' }, 429);
  const c = (await lerJson(pedido, 2000)) ?? {};
  if (criar) senha = await criarSenha(env, c, agora);
  else if (!(await senhaCerta(env, senha, c.senha))) senha = null;
  if (senha) return json({ ok: true }, 200, { 'set-cookie': await criarSessao(env, senha, agora, url.protocol === 'https:') });
  await anotarFalha(env.DB, ip, agora);
  return criar ? json({ erro: 'Este link já foi usado ou venceu. Se você já criou a senha, entre com ela.' }, 403)
    : json({ erro: 'Senha incorreta. Para criar outra, peça ao Claude um link novo de senha, no computador onde você instalou.' }, 401);
}

async function doPainel(pedido, env, url, agora) {
  const rota = `${pedido.method} ${url.pathname.slice(5)}`;
  // Formulário de outro site não consegue mandar este formato: nenhuma página de fora mexe no painel.
  if (pedido.method === 'POST' && !(pedido.headers.get('content-type') ?? '').startsWith('application/json')) return json({ erro: 'Formato inválido.' }, 415);

  // No computador não tem senha: ele atende apenas em 127.0.0.1.
  const barrado = env.LOCAL === '1' ? null : await portaria(pedido, env, url, rota, agora);
  if (barrado) return barrado;
  if (rota === 'POST sair') return json({ ok: true }, 200, { 'set-cookie': 'clave=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' });

  const fazer = Object.hasOwn(ROTAS, rota) ? ROTAS[rota] : null;
  if (!fazer) return json({ erro: 'Não encontrado.' }, 404);
  const corpo = pedido.method === 'POST' ? await lerJson(pedido, LIMITES[rota] ?? 20_000) : null;
  if (pedido.method === 'POST' && (!corpo || typeof corpo !== 'object')) throw new Recusa('Conteúdo inválido.');
  const dados = await fazer({ db: env.DB, env, url, corpo, agora, p: periodo(url, agora), q: (nome, max = 60) => limpar(url.searchParams.get(nome), max) });
  if (pedido.method === 'POST' && !NEUTRAS.has(rota)) await salvarAjuste(env.DB, 'mexeu', agora);
  await env.ESPERAR(anotarLidas(env.DB, agora));
  return json(dados);
}
