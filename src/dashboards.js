// Uma dashboard por oferta. A "Geral" não é guardada: ela é a soma de tudo, e só o nome dela é um ajuste.
import { consulta, deJson, juntas, lerAjuste, linhas, rodar, salvarAjuste, uma } from './banco.js';
import { Recusa } from './recusa.js';
import { soltarSites } from './site.js';
import { contem, normal } from './texto.js';

// O que aparece em cada tamanho de tela. Antes era uma lista só, que valia para os dois.
export function cartoesDe(guardado) {
  const c = deJson(guardado, null);
  return Array.isArray(c) || !c ? { cartoes: c, cartoes_celular: c } : { cartoes: c.computador ?? null, cartoes_celular: c.celular ?? null };
}
export async function dashboards(db) {
  return (await linhas(db, 'SELECT * FROM dashboards ORDER BY ordem, criada_em')).map((d) => ({
    ...d, contas: deJson(d.contas, []), palavras: deJson(d.palavras, []), perfis: deJson(d.perfis, []), ic: deJson(d.ic, null), ...cartoesDe(d.cartoes) }));
}
// Cada item é "id" ou "id:largura", de 2 a 12 partes. Mexer em um tamanho de tela não toca no outro.
export async function salvarCartoes(db, { dash, onde, cartoes }) {
  const antes = cartoesDe(dash ? (await uma(db, 'SELECT cartoes FROM dashboards WHERE id = ?', String(dash)))?.cartoes : await lerAjuste(db, 'cartoes_geral'));
  const lista = (Array.isArray(cartoes) ? cartoes : []).map(String).filter((c) => /^[a-z_]{2,30}(:([2-9]|1[0-2]))?$/.test(c)).slice(0, 60);
  const guardado = JSON.stringify(onde === 'celular' ? { computador: antes.cartoes, celular: lista } : { computador: lista, celular: antes.cartoes_celular });
  if (dash) await rodar(db, 'UPDATE dashboards SET cartoes = ? WHERE id = ?', guardado, String(dash)); else await salvarAjuste(db, 'cartoes_geral', guardado);
}

// A palavra no nome vale mais do que a conta inteira. Empatou, vale a dashboard que vem primeiro no menu.
const pelaPalavra = (d, nome) => d.palavras.some((p) => contem(nome, p));
export function donaDaCampanha(lista, { nome, conta_id: conta }) {
  const possiveis = lista.filter((d) => d.contas.includes(conta));
  return (possiveis.find((d) => pelaPalavra(d, nome)) ?? possiveis.find((d) => !d.palavras.length))?.id ?? null;
}
export const donaDoProduto = (lista, nome) => lista.find((d) => pelaPalavra(d, nome))?.id ?? null;

const atualizarDona = (db, tabela, chave, mudancas, extra = '') => (mudancas.length ? rodar(db, `UPDATE ${tabela} SET dash_id = j.d${extra}
  FROM (SELECT json_extract(value, '$.i') AS i, json_extract(value, '$.d') AS d, json_extract(value, '$.c') AS c FROM json_each(?)) j
  WHERE ${tabela}.${chave} = j.i`, JSON.stringify(mudancas)) : null);

async function aplicarNosProdutos(db, lista) {
  const existe = new Set(lista.map((d) => d.id));
  const mudancas = (await linhas(db, "SELECT nome, dash_id, como FROM produtos WHERE como IS NOT 'escolhido'")).map((p) => {
    const d = donaDoProduto(lista, p.nome);
    if (d) return { i: p.nome, d, c: 'palavra', igual: p.dash_id === d && p.como === 'palavra' };
    // O que foi aprendido com uma venda continua valendo enquanto a dashboard existir.
    if (p.como === 'campanha' && existe.has(p.dash_id)) return { igual: true };
    return { i: p.nome, d: null, c: null, igual: p.dash_id === null && p.como === null };
  }).filter((x) => !x.igual);
  await atualizarDona(db, 'produtos', 'nome', mudancas, ', como = j.c');
}

// Campanha que o nome não diz de quem é, mas que só vendeu produto de uma oferta: o gasto segue a venda, senão o lucro da oferta sai inflado.
const peloQueVendeu = async (db) => new Map((await linhas(db, `SELECT c, MIN(d) AS d FROM (
    SELECT v.campanha_id AS c, p.dash_id AS d FROM vendas v JOIN produtos p ON p.nome = v.produto WHERE v.campanha_id IS NOT NULL AND v.situacao = 'paga' AND v.via IS NOT 'provavel'
    UNION SELECT x.campanha_id, p.dash_id FROM passado x JOIN produtos p ON p.nome = x.produto WHERE x.campanha_id <> '' AND x.vendas > 0)
  WHERE d IS NOT NULL GROUP BY c HAVING COUNT(DISTINCT d) = 1`)).map((x) => [x.c, x.d]));

// Depois de mudar uma dashboard ou de chegar campanha nova: refaz quem é de quem.
export async function aplicar(db) {
  const lista = await dashboards(db);
  await aplicarNosProdutos(db, lista);
  const [campanhas, vendeu] = await Promise.all([linhas(db, "SELECT id, nome, conta_id, dash_id FROM objetos WHERE nivel = 'campanha'"), peloQueVendeu(db)]);
  await atualizarDona(db, 'objetos', 'id', campanhas.map((c) => ({ i: c.id, d: donaDaCampanha(lista, c) ?? vendeu.get(c.id) ?? null, antes: c.dash_id })).filter((x) => x.d !== x.antes));
  await situar(db);
}

// Dona da venda: a do webhook, se ele for de uma oferta só; senão a da campanha; senão a do produto; senão a da compra principal, no upsell que não diz nada disso.
const donaDaVenda = (db, id = null) => consulta(db, `UPDATE vendas SET dash_id = n.d FROM (
      SELECT v.id, COALESCE(w.dash_id, c.dash_id, p.dash_id, (SELECT COALESCE(gw.dash_id, gc.dash_id, gp.dash_id) FROM vendas g LEFT JOIN webhooks gw ON gw.id = g.webhook_id
          LEFT JOIN objetos gc ON gc.id = g.campanha_id LEFT JOIN produtos gp ON gp.nome = g.produto WHERE g.id = v.grupo AND v.grupo <> v.id)) AS d FROM vendas v LEFT JOIN webhooks w ON w.id = v.webhook_id
        LEFT JOIN objetos c ON c.id = v.campanha_id LEFT JOIN produtos p ON p.nome = v.produto ${id ? 'WHERE v.id = ?1' : ''}) n
    WHERE n.id = vendas.id AND n.d IS NOT vendas.dash_id`, ...(id ? [id] : []));
export const situar = (db) => juntas(db, [donaDaVenda(db)]);
// Os passos de uma venda só. O primeiro anota os produtos dela: se algum é novo, falta ver se uma palavra diz de quem ele é.
export const deQuemE = (db, id) => [
  consulta(db, `INSERT INTO produtos (nome, visto_em) SELECT DISTINCT json_extract(i.value, '$.nome'), v.criada_em
    FROM vendas v, json_each(v.itens) i WHERE v.id = ? AND json_extract(i.value, '$.nome') IS NOT NULL ON CONFLICT (nome) DO NOTHING`, id),
  // Produto sem dona vendido por uma campanha com dona: fica aprendido para a próxima venda sem UTM.
  consulta(db, `UPDATE produtos SET como = 'campanha', dash_id = (SELECT o.dash_id FROM vendas v JOIN objetos o ON o.id = v.campanha_id WHERE v.id = ?1)
    WHERE dash_id IS NULL AND como IS NOT 'escolhido' AND nome = (SELECT v.produto FROM vendas v JOIN objetos o ON o.id = v.campanha_id
      WHERE v.id = ?1 AND v.via IS NOT 'provavel' AND o.dash_id IS NOT NULL)`, id),
  // E o contrário: campanha sem dona que vendeu produto com dona.
  consulta(db, `UPDATE objetos SET dash_id = (SELECT p.dash_id FROM vendas v JOIN produtos p ON p.nome = v.produto WHERE v.id = ?1)
    WHERE dash_id IS NULL AND nivel = 'campanha' AND id = (SELECT campanha_id FROM vendas WHERE id = ?1 AND situacao = 'paga' AND via IS NOT 'provavel')`, id),
  donaDaVenda(db, id)];
export const pelasPalavras = async (db) => aplicarNosProdutos(db, await dashboards(db));

const texto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function salvarDashboard(db, dados, agora) {
  const nome = texto(dados.nome, 40);
  if (!nome) throw new Recusa('Dê um nome para a dashboard.');
  if (dados.id === 'geral') { await salvarAjuste(db, 'nome_geral', nome); return 'geral'; }
  const conhecidas = new Set((await linhas(db, 'SELECT id FROM contas')).map((c) => c.id));
  const contas = [...new Set((Array.isArray(dados.contas) ? dados.contas : []).map(String))].filter((c) => conhecidas.has(c));
  const palavras = [...new Set((Array.isArray(dados.palavras) ? dados.palavras : String(dados.palavras ?? '').split(',')).map((p) => texto(p, 40)).filter((p) => normal(p).length > 1))].slice(0, 20);
  let id = dados.id ? String(dados.id) : null;
  if (id) {
    if (!(await uma(db, 'SELECT id FROM dashboards WHERE id = ?', id))) throw new Recusa('Essa dashboard não existe mais.');
    await rodar(db, 'UPDATE dashboards SET nome = ?, contas = ?, palavras = ? WHERE id = ?', nome, JSON.stringify(contas), JSON.stringify(palavras), id);
  } else {
    const base = normal(nome).slice(0, 24) || 'oferta';
    const usados = new Set(['geral', 'sem', ...(await linhas(db, 'SELECT id FROM dashboards')).map((d) => d.id)]);
    id = base;
    for (let n = 2; usados.has(id); n++) id = base + n;
    // Cópia: leva os cartões escolhidos na dashboard de origem.
    const { cartoes = null } = dados.copiar ? (await uma(db, 'SELECT cartoes FROM dashboards WHERE id = ?', String(dados.copiar))) ?? {} : {};
    const { fim } = await uma(db, 'SELECT COALESCE(MAX(ordem), 0) + 1 AS fim FROM dashboards');
    await rodar(db, 'INSERT INTO dashboards (id, nome, ordem, contas, palavras, cartoes, criada_em, codigo) VALUES (?, ?, ?, ?, ?, ?, ?, lower(hex(randomblob(6))))', id, nome, fim, JSON.stringify(contas), JSON.stringify(palavras), cartoes, agora);
  }
  if (contas.length) {
    await rodar(db, 'UPDATE contas SET ativa = 1 WHERE ativa = 0 AND id IN (SELECT value FROM json_each(?))', JSON.stringify(contas));
    // A conta traz junto o perfil que a lê, se nenhum perfil já ligado nesta dashboard a enxerga.
    await rodar(db, `UPDATE dashboards SET perfis = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(dashboards.perfis) UNION
      SELECT c.perfil_id FROM contas c, json_each(dashboards.contas) j WHERE c.id = j.value AND c.perfil_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM perfis q, json_each(q.ve) x WHERE x.value = c.id AND q.id IN (SELECT value FROM json_each(dashboards.perfis))))) WHERE id = ?`, id);
  }
  await aplicar(db);
  return id;
}

// O que entraria na dashboard antes de salvar: serve para conferir a palavra escolhida.
export async function previa(db, { id = null, contas = [], palavras = [] }) {
  const lista = await dashboards(db);
  const eu = { ...(lista.find((d) => d.id === id) ?? {}), id: id ?? '*', contas: contas.map(String), palavras: palavras.map((p) => texto(p, 40)).filter((p) => normal(p).length > 1) };
  const nova = id ? lista.map((d) => (d.id === id ? eu : d)) : [...lista, eu];
  const campanhas = (await linhas(db, "SELECT nome, conta_id FROM objetos WHERE nivel = 'campanha' AND conta_id IN (SELECT value FROM json_each(?))", JSON.stringify(eu.contas))).filter((c) => donaDaCampanha(nova, c) === eu.id);
  const produtos = (await linhas(db, "SELECT nome FROM produtos WHERE como IS NOT 'escolhido'")).filter((p) => donaDoProduto(nova, p.nome) === eu.id);
  return { campanhas: campanhas.length, exemplos: campanhas.slice(0, 6).map((c) => c.nome), produtos: produtos.map((p) => p.nome).slice(0, 12) };
}

// Apagar a dashboard não apaga número nenhum: tudo continua na Geral.
export async function apagarDashboard(db, id) {
  // O que valia só para ela não pode passar a valer para todas: a taxa sai, a regra e o pixel desligam.
  await db.batch([...['webhooks', 'despesas'].map((t) => db.prepare(`UPDATE ${t} SET dash_id = NULL WHERE dash_id = ?`).bind(id)),
    db.prepare('DELETE FROM taxas WHERE dash_id = ?').bind(id), db.prepare('UPDATE regras SET dash_id = NULL, ativa = 0 WHERE dash_id = ?').bind(id),
    db.prepare("UPDATE pixel_eventos SET situacao = 'travado', motivo = 'modo', quando = NULL WHERE situacao = 'esperando' AND pixel_id IN (SELECT id FROM pixels WHERE dash_id = ?)").bind(id),
    db.prepare("UPDATE pixels SET dash_id = NULL, modo = 'desligado' WHERE dash_id = ?").bind(id),
    db.prepare("UPDATE produtos SET dash_id = NULL, como = NULL WHERE dash_id = ?").bind(id),
    db.prepare('DELETE FROM metas WHERE dash_id = ?').bind(id), db.prepare('DELETE FROM dashboards WHERE id = ?').bind(id)]);
  await soltarSites(db, id);
  await aplicar(db);
}

export async function ordenar(db, ids) {
  await rodar(db, `UPDATE dashboards SET ordem = j.key FROM (SELECT key, value FROM json_each(?)) j WHERE dashboards.id = j.value`, JSON.stringify(ids.map(String)));
  await aplicar(db);
}

// dash vazio = "não é de nenhuma"; null em como = deixa a Clave Tracker decidir de novo.
export async function escolherProduto(db, nome, dash) {
  await rodar(db, 'UPDATE produtos SET dash_id = ?, como = ? WHERE nome = ?', dash || null, dash === undefined ? null : 'escolhido', String(nome));
  await aplicar(db);
}
