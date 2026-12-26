// Avisos no sino do painel e no celular. O aviso do celular vai sem conteúdo: o aparelho busca o texto aqui, já com a sua sessão.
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
export async function guardarAparelho(db, { endereco, nome }, agora) {
  if (!SERVIDORES.test(String(endereco)) || String(endereco).length > 1000) throw new Recusa('Este navegador não aceita avisos.');
  await rodar(db, 'INSERT INTO aparelhos (endereco, nome, criado_em) VALUES (?, ?, ?) ON CONFLICT (endereco) DO UPDATE SET nome = excluded.nome', String(endereco), String(nome ?? 'Aparelho').slice(0, 60), agora);
}

// endereco: o serviço de avisos exige um endereço de quem envia.
async function empurrar(env, aparelhos, { push_publica: publica, push_segredo: segredo, endereco: contato = 'https://localhost' }, agora) {
  const jwk = aparelhos.length && segredo ? deJson(await abrir(env, segredo), null) : null;
  if (!jwk) return;
  const chave = await crypto.subtle.importKey('jwk', jwk, CURVA, false, ['sign']);
  await Promise.all(aparelhos.map(async ({ endereco }) => {
    const texto = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(endereco).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: contato }].map((o) => url64(letras.encode(JSON.stringify(o)))).join('.');
    const assinatura = url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, letras.encode(texto)));
    const r = await (env.BUSCAR ?? fetch)(endereco, { method: 'POST', headers: { TTL: '3600', Urgency: 'high', Authorization: `vapid t=${texto}.${assinatura}, k=${publica}` } }).catch(() => null);
    if (r && (r.status === 404 || r.status === 410)) await rodar(env.DB, 'DELETE FROM aparelhos WHERE endereco = ?', endereco); // o aparelho desligou os avisos
  }));
}

export async function avisar(env, { tipo, titulo, texto }, agora, junto = []) {
  const db = env.DB;
  const [{ results: aparelhos }, ajustes] = await juntas(db, [consulta(db, 'SELECT endereco FROM aparelhos LIMIT 10'), consulta(db, "SELECT chave, valor FROM ajustes WHERE chave IN ('push_publica', 'push_segredo', 'endereco')"),
    consulta(db, 'INSERT INTO notificacoes (em, tipo, titulo, texto) VALUES (?, ?, ?, ?)', agora, tipo, titulo.slice(0, 120), texto.slice(0, 600)), ...junto]);
  await empurrar(env, aparelhos, ajustesDe(ajustes), agora).catch((e) => console.error('aviso no celular', e.message));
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
