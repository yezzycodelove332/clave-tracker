// Peças usadas pelos testes. Nada aqui fala com a internet.
import { readFileSync } from 'node:fs';
import { abrirBanco } from '../local-banco.mjs';
import { responder } from '../src/app.js';
import { preparar, rodar, uma } from '../src/banco.js';
import { lerAviso } from '../src/leitor.js';
import { registrarVenda } from '../src/vendas.js';

export const AGORA = Date.parse('2026-12-24T15:00:00Z');
export const HOJE = '2026-12-24';
export const TOKEN = 'token-secreto-da-meta';
export const CELULAR = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Instagram 350.0';
export const UTMS = {
  utm_source: 'FB', utm_campaign: 'bordado | teste|120000000000000001', utm_medium: 'cj1|120000000000000002',
  utm_content: 'ad 8|120000000000000003::PAZXh0bgN', utm_term: 'Instagram_Reels',
};
export const novo = async () => { const db = abrirBanco(); await preparar(db); return db; };
export const amostra = (nome) => JSON.parse(readFileSync(new URL(`./avisos/${nome}.json`, import.meta.url), 'utf8'));

export const wiven = (event, extra = {}, transacao = {}) => ({
  event, token: 'segredo', offerCode: 'OFERTA1',
  client: { name: 'Fulano de Tal', email: 'fulano@loja.com.br', phone: '11999990000', cpf: '00000000000' },
  transaction: { id: 'tx1', status: 'PENDING', paymentMethod: 'PIX', amount: 29.9, commissionAmount: 27.349999999999998, currency: 'BRL', createdAt: '2026-12-24T14:00:00.000Z', ...transacao },
  orderItems: [{ price: 29.9, product: { id: 'p1', name: 'Produto A' } }], ...extra,
});
export const ler = (corpo, plataforma = 'wiven', opcoes = {}) => lerAviso(plataforma, corpo, AGORA, opcoes)[0];
export async function chegar(db, corpo, { plataforma = 'wiven', agora = AGORA, webhook = null } = {}) {
  const { venda, contato } = lerAviso(plataforma, corpo, agora)[0];
  return registrarVenda(db, venda, agora, { plataforma, webhook, contato });
}
// O código que vai no script da página: o de uma dashboard ou, sem dizer qual, o da Geral.
export const codigoDe = async (db, dash) => (dash ? (await uma(db, 'SELECT codigo FROM dashboards WHERE id = ?', dash)).codigo : (await uma(db, "SELECT valor FROM ajustes WHERE chave = 'codigo_geral'")).valor);
// Páginas postas antes de existir código: só o endereço diz de quem elas são.
export const paginasAntigas = (db, ...sites) => rodar(db, "INSERT INTO ajustes (chave, valor) VALUES ('sites', ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor", JSON.stringify(sites.map(([site, dash_id = null]) => ({ site, dash_id }))));
export const conta = (db, id, nome = 'Conta ' + id, extra = {}) => {
  const c = { id, nome, ativa: 1, ...extra };
  return rodar(db, `INSERT INTO contas (${Object.keys(c).join(', ')}) VALUES (${Object.keys(c).map(() => '?').join(', ')})`, ...Object.values(c));
};
export const objeto = (db, id, nivel, conta_id, nome, extra = {}) => {
  const o = { id, nivel, conta_id, nome, situacao: 'ACTIVE', ...(nivel === 'campanha' ? { campanha_id: id } : {}), ...extra };
  return rodar(db, `INSERT INTO objetos (${Object.keys(o).join(', ')}) VALUES (${Object.keys(o).map(() => '?').join(', ')})`, ...Object.values(o));
};
export const gastar = (db, dia, anuncio, campanha, conta_id, gasto, extra = {}) => {
  const g = { dia, anuncio_id: anuncio, conjunto_id: 'cj' + campanha, campanha_id: campanha, conta_id, gasto, impressoes: 1000, cliques: 10, visitas: 8, ic: 2, video_3s: 300, video_75: 50, ...extra };
  return rodar(db, `INSERT INTO anuncio_dia (${Object.keys(g).join(', ')}) VALUES (${Object.keys(g).map(() => '?').join(', ')})`, ...Object.values(g));
};
// Total de antes da Clave Tracker: um dia, ou de um dia até outro.
export const antiga = (db, de, extra = {}) => {
  const x = { de, ate: de, produto: 'Bordado A', plataforma: 'wiven', pedidos: extra.vendas ?? 1, vendas: 1, unidades: extra.vendas ?? 1, bruto: extra.receita ?? 1000, receita: 1000, ...extra };
  return rodar(db, `INSERT INTO passado (${Object.keys(x).join(', ')}) VALUES (${Object.keys(x).map(() => '?').join(', ')})`, ...Object.values(x));
};
// Quantas vezes cada coisa vai ao banco. Um lote inteiro conta uma ida.
export function contarIdas(env) {
  const real = env.DB;
  let n = 0;
  const olhar = (c) => ({ ...c, bind: (...v) => olhar(c.bind(...v)), ...Object.fromEntries(['all', 'first', 'run'].map((f) => [f, () => { n++; return c[f](); }])) });
  env.DB = { ...real, prepare: (sql) => olhar(real.prepare(sql)), batch: (l) => { n++; return real.batch(l); } };
  return async (fazer) => { n = 0; await fazer(); return n; };
}
// O banco como era antes de cada visita dizer de qual clique veio.
export const semClique = async (db) => { for (const c of ['DROP INDEX eventos_clique', 'DROP INDEX eventos_dia', 'ALTER TABLE eventos DROP COLUMN clique', 'CREATE INDEX eventos_dia ON eventos (dia, tipo, campanha_id, conjunto_id, anuncio_id, visitante)']) await rodar(db, c); };
export const contar = async (db, tabela, onde = '1') => (await uma(db, `SELECT COUNT(*) AS n FROM ${tabela} WHERE ${onde}`)).n;

export async function ambiente(extra = {}) {
  const semInternet = async () => ({ ok: false, status: 400, headers: new Headers(), json: async () => ({ error: { code: 190 } }), text: async () => '' });
  const env = { DB: abrirBanco(), META_TOKEN: TOKEN, LOCAL: '1', SEGREDO: 'segredo-de-teste', BUSCAR: semInternet, ...extra };
  await preparar(env.DB);
  const pedir = (metodo, caminho, { corpo, cabecalhos = {}, agora = AGORA } = {}) => responder(new Request('https://clave.test' + caminho, {
    method: metodo, headers: cabecalhos, body: corpo === undefined ? undefined : typeof corpo === 'string' || corpo instanceof Uint8Array || corpo instanceof FormData || corpo instanceof URLSearchParams ? corpo : JSON.stringify(corpo),
  }), env, agora);
  const json = { 'content-type': 'application/json' };
  const get = (c, o) => pedir('GET', '/api/' + c, o);
  const post = (c, corpo, cabecalhos = {}, o = {}) => pedir('POST', '/api/' + c, { corpo, cabecalhos: { ...json, ...cabecalhos }, ...o });
  const certo = async (r) => { const j = await r.json(); if (r.status !== 200) throw new Error(`${r.status}: ${j.erro}`); return j; };
  return { env, db: env.DB, pedir, get, post, pegar: async (c, o) => certo(await get(c, o)), mandar: async (c, corpo, o) => certo(await post(c, corpo, {}, o)),
    webhook: async (plataforma, d = {}) => { const { id } = await certo(await post('webhooks', { plataforma, ...d })); const w = (await certo(await get('webhooks'))).webhooks.find((x) => x.id === id); return { ...w, caminho: new URL(w.endereco).pathname }; } };
}
