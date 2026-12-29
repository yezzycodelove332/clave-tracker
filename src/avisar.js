// Avisos no sino do painel e no celular. O texto vai dentro do aviso, trancado com a chave do aparelho: a Apple e o Google não leem.
import { ajustesDe, consulta, deJson, juntas, lerAjuste, porAjuste, rodar, salvarAjuste } from './banco.js';
import { abrir, trancar } from './cofre.js';
import { porDashboard, resumo } from './painel.js';
import { Recusa } from './recusa.js';
import { diaDe, horaDe } from './tempo.js';
import { emDinheiro } from './texto.js';

export const PADRAO = { paga: true, pendente: false, devolvida: true, valor: 'bruto', produto: false, campanha: false, dashboard: true, horas: [], relatorio: 'curto', dashboards: null };
const comPadrao = (guardadas) => ({ ...PADRAO, ...deJson(guardadas, {}) });
export const lerPreferencias = async (db) => comPadrao(await lerAjuste(db, 'avisos'));
export async function salvarPreferencias(db, d) {
  const p = { ...PADRAO };
  for (const k of ['paga', 'pendente', 'devolvida', 'produto', 'campanha', 'dashboard']) p[k] = d[k] === true;
  p.valor = ['liquido', 'bruto', 'esconder'].includes(d.valor) ? d.valor : PADRAO.valor;
  p.relatorio = ['curto', 'completo', 'dashboards'].includes(d.relatorio) ? d.relatorio : 'curto';
  p.dashboards = Array.isArray(d.dashboards) ? [...new Set(d.dashboards.map(String))].slice(0, 200) : null; // vazio é todas, com as que você ainda vai criar
  p.horas = [...new Set((d.horas ?? []).map(Number))].filter((h) => Number.isInteger(h) && h >= 0 && h <= 23).sort((a, b) => a - b);
  await salvarAjuste(db, 'avisos', JSON.stringify(p));
  return p;
}

const letras = new TextEncoder();
const url64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const CURVA = { name: 'ECDSA', namedCurve: 'P-256' };
export async function chavePublica(env) {
  const db = env.DB;
  if (!(await lerAjuste(db, 'push_publica'))) {
    const par = await crypto.subtle.generateKey(CURVA, true, ['sign', 'verify']);
    const segredo = await trancar(env, JSON.stringify(await crypto.subtle.exportKey('jwk', par.privateKey)));
    await db.batch([['push_segredo', segredo], ['push_publica', url64(await crypto.subtle.exportKey('raw', par.publicKey))]]
      .map((x) => db.prepare('INSERT INTO ajustes (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor').bind(...x)));
  }
  return lerAjuste(db, 'push_publica');
}

// Só os servidores de aviso dos navegadores: o painel nunca chama outro endereço por aqui.
const SERVIDORES = /^https:\/\/([\w-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//;
// renovar: o painel abriu e só confere as chaves de um aparelho que já está na lista. O que você tirou não volta sozinho.
export async function guardarAparelho(db, { endereco, nome, chaves, renovar }, agora) {
  if (!SERVIDORES.test(String(endereco)) || String(endereco).length > 1000) throw new Recusa('Este navegador não aceita avisos.');
  const certas = /^[\w-]{87}$/.test(chaves?.p256dh) && /^[\w-]{22}$/.test(chaves?.auth) ? JSON.stringify({ p256dh: chaves.p256dh, auth: chaves.auth }) : null;
  if (renovar) { if (certas) await rodar(db, 'UPDATE aparelhos SET chaves = ? WHERE endereco = ? AND chaves IS NOT ?', certas, String(endereco), certas); return; }
  await rodar(db, 'INSERT INTO aparelhos (endereco, nome, criado_em, chaves) VALUES (?, ?, ?, ?) ON CONFLICT (endereco) DO UPDATE SET nome = excluded.nome, chaves = COALESCE(excluded.chaves, chaves)', String(endereco), String(nome ?? 'Aparelho').slice(0, 60), agora, certas);
}

// Tranca o texto para um aparelho só, no padrão dos navegadores (RFC 8291).
const juntar = (...p) => Uint8Array.from(p.flatMap((x) => [...new Uint8Array(x)]));
const daUrl64 = (t) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
async function derivar(material, sal, info, bytes) {
  const k = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, k, bytes * 8);
}
export async function trancarAviso(texto, { p256dh, auth }) {
  const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
  const dele = daUrl64(p256dh);
  const par = await crypto.subtle.generateKey(ECDH, true, ['deriveBits']);
  const minha = await crypto.subtle.exportKey('raw', par.publicKey);
  const comum = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', dele, ECDH, false, []) }, par.privateKey, 256);
  const material = await derivar(comum, daUrl64(auth), juntar(letras.encode('WebPush: info\0'), dele, minha), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey('raw', await derivar(material, sal, letras.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await derivar(material, sal, letras.encode('Content-Encoding: nonce\0'), 12);
  const fechado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, juntar(letras.encode(texto), [2]));
  return juntar(sal, [0, 0, 16, 0, 65], minha, fechado);
}

// O formato em que o iPhone (18.4 em diante) mostra o aviso ele mesmo, sem acordar o painel. Nos outros, quem mostra é o sw.js.
const formato = ({ id, tipo, titulo, texto, em }, site) => JSON.stringify({ web_push: 8030, notification: { title: titulo, body: texto, navigate: site + '/', lang: 'pt-BR', tag: 'aviso-' + id, icon: site + '/icone-192.png', silent: false, data: { id, tipo, em } } });

// endereco: o serviço de avisos exige um endereço de quem envia.
async function empurrar(env, aparelhos, aviso, { push_publica: publica, push_segredo: segredo, endereco: contato = 'https://localhost' }, agora) {
  const jwk = aparelhos.length && segredo ? deJson(await abrir(env, segredo), null) : null;
  if (!jwk) return;
  const chave = await crypto.subtle.importKey('jwk', jwk, CURVA, false, ['sign']);
  await Promise.all(aparelhos.map(async ({ endereco, chaves }) => {
    const texto = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endereco).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: contato }].map((o) => url64(letras.encode(JSON.stringify(o)))).join('.');
    const assinatura = url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, letras.encode(texto)));
    // TTL: por quanto tempo a Apple guarda o aviso de um celular sem sinal. Se ela falhar, tenta mais uma vez.
    const dentro = chaves ? await trancarAviso(formato(aviso, contato), deJson(chaves, {})).catch(() => null) : null; // sem chave boa, vai sem texto
    const mandar = () => (env.BUSCAR ?? fetch)(endereco, { method: 'POST', body: dentro ?? undefined, headers: { TTL: '86400', Urgency: 'high', Authorization: `vapid t=${texto}.${assinatura}, k=${publica}`, ...(dentro && { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' }) } }).catch(() => null);
    let r = await mandar();
    if (!r || r.status === 429 || r.status >= 500) { await new Promise((ok) => { setTimeout(ok, 1500); }); r = await mandar(); }
    if (!r?.ok) console.error('aviso no celular recusado', r?.status ?? 'sem resposta');
    if (r && (r.status === 404 || r.status === 410)) await rodar(env.DB, 'DELETE FROM aparelhos WHERE endereco = ?', endereco); // o aparelho desligou os avisos
  }));
}

export async function avisar(env, { tipo, titulo, texto }, agora, junto = []) {
  const db = env.DB;
  const escrito = [titulo.slice(0, 120), texto.slice(0, 600)];
  const [{ results: aparelhos }, ajustes, { results: [{ id }] }] = await juntas(db, [consulta(db, 'SELECT endereco, chaves FROM aparelhos LIMIT 10'), consulta(db, "SELECT chave, valor FROM ajustes WHERE chave IN ('push_publica', 'push_segredo', 'endereco')"),
    consulta(db, 'INSERT INTO notificacoes (em, tipo, titulo, texto) VALUES (?, ?, ?, ?) RETURNING id', agora, tipo, ...escrito), ...junto]);
  await empurrar(env, aparelhos, { id, tipo, titulo: escrito[0], texto: escrito[1], em: agora }, ajustesDe(ajustes), agora).catch((e) => console.error('aviso no celular', e.message));
}

// "Venda aprovada! | Nome da oferta" e, embaixo, "Valor: R$ 29,90".
const TITULOS = { paga: 'Venda aprovada!', pendente: 'Venda pendente', reembolsada: 'Venda reembolsada', contestada: 'Venda contestada' };
export function textoDaVenda(v, p, nome) {
  const valor = p.valor === 'esconder' ? null : emDinheiro((p.valor === 'bruto' ? v.bruto || v.liquido : v.liquido ?? v.bruto) ?? 0); // nem todo checkout diz os dois
  const partes = [valor && `Valor: ${valor}`, p.produto && v.produto, p.campanha && v.campanha].filter(Boolean);
  return { tipo: v.situacao === 'paga' ? 'paga' : 'venda', titulo: [TITULOS[v.situacao], p.dashboard && nome].filter(Boolean).join(' | '), texto: partes.join('\n') || 'Clave Tracker' };
}
// A venda de uma dashboard marcada chega com o nome dela. As outras chegam com o da Geral, a que soma tudo, se ela estiver marcada. Um aviso por venda, sempre.
const emNomeDe = (v, p, geral) => { const marcada = (id) => !p.dashboards || p.dashboards.includes(id); return v.dashboard && marcada(v.dash_id) ? v.dashboard : marcada('geral') ? geral || 'Geral' : null; };
const quer = (p, v) => Boolean(TITULOS[v.situacao]) && (v.situacao === 'paga' ? p.paga : v.situacao === 'pendente' ? p.pendente : p.devolvida);
const tocar = (env, agora) => [porAjuste(env.DB, 'paga_em', agora)]; // o painel aberto toca o som de dinheiro
export async function avisarVenda(env, v, { avisos, nome_geral: geral }, agora) {
  const p = comPadrao(avisos);
  const nome = emNomeDe(v, p, geral);
  if (!v.mudou || v.fora === 1 || !quer(p, v) || !nome) return;
  await avisar(env, textoDaVenda(v, p, nome), agora, v.situacao === 'paga' ? tocar(env, agora) : []);
}
// Botão de testar do checkout, ou webhook em modo teste: chega e toca igual a uma venda, com "Teste" no lugar do nome da dashboard.
const deTeste = (v, p) => textoDaVenda(v, { ...p, dashboard: true }, 'Teste');
export async function avisarTeste(env, v, { avisos }, agora) {
  const p = comPadrao(avisos);
  if (!quer(p, v)) return;
  const { tipo, ...escrito } = deTeste(v, v.moeda === 'BRL' ? p : { ...p, valor: 'esconder' });
  const paga = tipo === 'paga';
  await avisar(env, { ...escrito, tipo: paga ? 'teste' : tipo }, agora, paga ? tocar(env, agora) : []);
}
const EXEMPLO = { situacao: 'paga', bruto: 2990, liquido: 2735, produto: 'Nome do produto', campanha: 'Nome da campanha' };
export const mandarTeste = async (env, agora) => avisar(env, { ...deTeste(EXEMPLO, await lerPreferencias(env.DB)), tipo: 'teste' }, agora, tocar(env, agora));

// Resumo do dia nos horários que você escolheu, uma vez em cada.
export async function relatorioDoDia(env, agora) {
  const db = env.DB;
  const [[p, ultimo], hoje, hora] = [await Promise.all([lerPreferencias(db), lerAjuste(db, 'relatorio_em')]), diaDe(agora), horaDe(agora)];
  const marca = `${hoje} ${hora}`;
  if (!p.horas.includes(hora) || ultimo === marca) return false;
  await salvarAjuste(db, 'relatorio_em', marca);
  const linha = (r, tudo) => [`Líquido ${emDinheiro(r.receita)}`, `Gasto ${emDinheiro(r.custo)}`, `Lucro ${emDinheiro(r.lucro)}`,
    ...(tudo ? [`${r.vendas} ${r.vendas === 1 ? 'venda' : 'vendas'}`, `ROAS ${(r.roas ?? 0).toFixed(2).replace('.', ',')}`, `CPA ${r.cpa === null ? '–' : emDinheiro(r.cpa)}`, `${r.ic} IC`] : [])];
  let texto;
  if (p.relatorio === 'dashboards') {
    texto = (await porDashboard(db, hoje, hoje)).map((d) => `${d.nome}: lucro ${emDinheiro(d.lucro)}, ${d.vendas} ${d.vendas === 1 ? 'venda' : 'vendas'}`).join('\n') || 'Nenhuma dashboard ainda.';
  } else texto = linha(await resumo(db, hoje, hoje), p.relatorio === 'completo').join('\n');
  await avisar(env, { tipo: 'relatorio', titulo: `Hoje até as ${hora}h`, texto }, agora);
  return true;
}
