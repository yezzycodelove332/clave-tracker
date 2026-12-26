// Guarda cada pedido uma vez só, junta o que chega em avisos separados e descobre o anúncio.
import { consulta, juntas, linhas, rodar, uma } from './banco.js';
import { deQuemE, pelasPalavras } from './dashboards.js';
import { quantoSai } from './dinheiro.js';
import { cifra, email, telefone } from './pessoa.js';
import { Recusa } from './recusa.js';
import { diaDe, horaDe } from './tempo.js';
import { normal, semAcento } from './texto.js';
import { origem } from './utm.js';

// Um aviso atrasado nunca rebaixa a venda: "criada" que chega depois de "paga" não desfaz o pagamento.
export const PESO = { pendente: 1, expirada: 2, recusada: 2, paga: 3, reembolsada: 4, contestada: 5 };
const JANELA = 30 * 60e3;
const SEMANA = 7 * 864e5;
const PRAZO_DO_UPSELL = 2 * 3600e3; // depois de pagar a primeira compra

// Cotação do dia da venda; em fim de semana e feriado, a última antes dele.
const cotacao = async (db, moeda, dia) => (moeda === 'BRL' ? 1
  : (await uma(db, 'SELECT valor FROM cotacoes WHERE moeda = ? AND dia <= ? ORDER BY dia DESC LIMIT 1', moeda, dia))?.valor ?? null);

// Pedido de antes da Clave Tracker, de um dia que já entrou pelos totais importados (fora = 2). Ele chega quando o cliente pede
// reembolso, por exemplo: contar de novo dobraria a venda e, sozinho, ele tomaria o lugar do total daquele dia.
// Se daquele dia em diante os pedidos já chegam um a um, vale o pedido.
const jaImportado = async (db, plataforma, dia, agora) => dia < diaDe(agora) && Boolean(await uma(db, `SELECT 1 AS sim WHERE EXISTS (SELECT 1 FROM passado WHERE plataforma = ?1 AND ?2 BETWEEN de AND ate)
  AND NOT EXISTS (SELECT 1 FROM vendas WHERE dia <= ?2 AND plataforma = ?1 AND fora = 0)`, plataforma, dia));
// O total importado contava essa venda como boa: sai de lá só o que voltou para o cliente.
const descontar = (db, v) => rodar(db, `UPDATE passado SET vendas = vendas - 1, unidades = MAX(unidades - 1, 0), devolvidas = devolvidas + 1, bruto = bruto - MIN(bruto, CASE WHEN ?5 > 0 THEN ?5 ELSE bruto / vendas END),
    receita = receita - MIN(receita, CASE WHEN ?6 > 0 THEN ?6 ELSE receita / vendas END), valor_devolvido = valor_devolvido + MIN(receita, CASE WHEN ?6 > 0 THEN ?6 ELSE receita / vendas END)
  WHERE (de, ate, produto, plataforma, campanha_id, conjunto_id, anuncio_id) = (SELECT de, ate, produto, plataforma, campanha_id, conjunto_id, anuncio_id FROM passado
    WHERE plataforma = ?1 AND ?2 BETWEEN de AND ate AND vendas > 0 ORDER BY anuncio_id IS ?3 DESC, produto IS ?4 DESC, de = ate DESC, vendas DESC LIMIT 1)`, v.plataforma, v.dia, v.anuncio_id, v.produto, v.bruto, v.liquido);
const voltou = (situacao) => ['reembolsada', 'contestada'].includes(situacao);

// De quem é a venda, o que sai dela e como ela ficou, junto com o que mais precisar ir na mesma ida ao banco. Devolve [respostas, venda].
async function acertar(db, id, antes = [], depois = []) {
  const passos = [...deQuemE(db, id), quantoSai(db, id), consulta(db, `SELECT v.*, (SELECT nome FROM objetos WHERE id = v.campanha_id) AS campanha, (SELECT nome FROM dashboards WHERE id = v.dash_id) AS dashboard FROM vendas v WHERE v.id = ?`, id)];
  const r = await juntas(db, [...antes, ...passos, ...depois]);
  const [venda] = r[antes.length + passos.length - 1].results;
  if (!r[antes.length].meta.changes) return [r, venda];
  await pelasPalavras(db); // produto novo
  return [r, await refazer(db, venda)];
}
// A situação continua a do primeiro momento: se outro aviso chegou no meio, quem fala dele é ele mesmo.
const refazer = async (db, venda) => ({ ...(await acertar(db, venda.id))[1], situacao: venda.situacao });

export const codigoDa = (prefixo, id) => `${prefixo}:${id}`;
// junto: o que gravar na mesma ida ao banco que a venda.
export async function registrarVenda(db, v, agora, { plataforma, prefixo = plataforma, webhook = null, contato = null, junto = [] } = {}) {
  const u = v.utms ?? {};
  const id = codigoDa(prefixo, v.id);
  const dia = diaDe(v.criada_em);
  const moeda = v.moeda ?? 'BRL';
  const cambio = await cotacao(db, moeda, dia);
  const [bruto, liquido] = [v.bruto ?? 0, v.liquido ?? v.bruto ?? 0];
  const reais = (valor) => Math.round(valor * (cambio ?? 0));
  const linha = {
    id, grupo: codigoDa(prefixo, v.pai ?? v.id), plataforma, webhook_id: webhook, situacao: v.situacao, peso: PESO[v.situacao], criada_em: v.criada_em, paga_em: v.paga_em ?? null, dia, hora: horaDe(v.criada_em),
    metodo: v.metodo ?? null, bruto: reais(bruto), liquido: reais(liquido), sem_taxa: Number(v.liquido === null || v.liquido === undefined), moeda, cambio,
    bruto_moeda: moeda === 'BRL' ? null : bruto, liquido_moeda: moeda === 'BRL' ? null : liquido, oferta: v.oferta ?? null, produto: v.produto ?? null, itens: JSON.stringify(v.itens ?? []), cliente: v.cliente ?? null,
    utm_source: u.utm_source ?? null, utm_medium: u.utm_medium ?? null, utm_campaign: u.utm_campaign ?? null, utm_content: u.utm_content ?? null, utm_term: u.utm_term ?? null, src: u.src ?? null, sck: u.sck ?? null,
    fonte: v.fonte ?? null, campanha_id: v.campanha_id ?? null, conjunto_id: v.conjunto_id ?? null, anuncio_id: v.anuncio_id ?? null,
    via: v.anuncio_id || v.conjunto_id || v.campanha_id ? 'utm' : null, visitante: v.visitante ?? null, comprador: await quemComprou(contato, moeda), atualizada_em: agora,
    fora: await jaImportado(db, plataforma, dia, agora) ? 2 : 0, // só vale para o pedido que ainda não estava aqui
  };
  const colunas = Object.keys(linha);
  // Aviso sem a informação não apaga a que já existe.
  const manter = ['oferta', 'produto', 'cliente', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'sck', 'visitante', 'comprador', 'paga_em']
    .map((c) => `${c} = COALESCE(vendas.${c}, excluded.${c})`).join(', ');
  // A mesma venda pode chegar por dois endereços. O de uma oferta diz de quem ela é; o da Geral, não.
  const deUma = (t) => `(SELECT w.dash_id FROM webhooks w WHERE w.id = ${t}.webhook_id) IS`;
  const porOnde = `webhook_id = CASE WHEN ${deUma('vendas')} NULL AND ${deUma('excluded')} NOT NULL THEN excluded.webhook_id ELSE COALESCE(vendas.webhook_id, excluded.webhook_id) END`;
  // Origem escrita na UTM vale mais do que a deduzida; a que você escolheu à mão vale mais do que todas.
  const ids = ['campanha_id', 'conjunto_id', 'anuncio_id'].map((c) => `${c} = CASE WHEN excluded.via = 'utm' AND vendas.via IS NOT 'manual' THEN excluded.${c} ELSE vendas.${c} END`).join(', ');
  // Reembolso costuma vir com valor zerado, e às vezes sem a parte líquida: fica o valor conhecido.
  const valores = ['bruto', 'bruto_moeda'].map((c) => `${c} = CASE WHEN excluded.${c} > 0 THEN excluded.${c} ELSE vendas.${c} END`)
    .concat(['liquido', 'liquido_moeda'].map((c) => `${c} = CASE WHEN excluded.${c} > 0 AND excluded.sem_taxa <= vendas.sem_taxa THEN excluded.${c} ELSE vendas.${c} END`)).join(', ');

  const [r, venda] = await acertar(db, id, [consulta(db, 'SELECT situacao FROM vendas WHERE id = ?', id), consulta(db, `INSERT INTO vendas (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})
    ON CONFLICT (id) DO UPDATE SET
      aviso = CASE WHEN excluded.situacao = 'recusada' AND vendas.situacao = 'paga'
        THEN 'Chegou um cancelamento depois do pagamento. Confira na plataforma.' ELSE vendas.aviso END,
      situacao = CASE WHEN excluded.peso >= vendas.peso THEN excluded.situacao ELSE vendas.situacao END,
      peso = MAX(vendas.peso, excluded.peso), sem_taxa = MIN(vendas.sem_taxa, excluded.sem_taxa), cambio = COALESCE(excluded.cambio, vendas.cambio),
      metodo = CASE WHEN excluded.situacao = 'paga' THEN COALESCE(excluded.metodo, vendas.metodo) ELSE COALESCE(vendas.metodo, excluded.metodo) END,
      itens = CASE WHEN excluded.itens <> '[]' THEN excluded.itens ELSE vendas.itens END,
      ${valores}, ${manter}, ${porOnde}, ${ids}, fonte = COALESCE(excluded.fonte, vendas.fonte),
      via = CASE WHEN vendas.via = 'manual' THEN 'manual' WHEN excluded.via = 'utm' THEN 'utm' ELSE vendas.via END,
      atualizada_em = excluded.atualizada_em`, ...Object.values(linha)), completar(db, id), ligarPeloVisitante(db, id)], [daMesmaPessoa(db, id), ...junto]);
  const [antes, ligou] = [r[0].results[0], r[3].meta.changes > 0];
  const perto = r.at(-1 - junto.length).results;
  const principal = perto.find((p) => ehUpsell(p, venda, perto));
  if (principal) await juntarNaPrincipal(db, venda, principal);
  const depois = principal || (!ligou && await ligarPeloClique(db, venda)) ? await refazer(db, venda) : venda;
  // O aviso da compra principal atrasou e o upsell chegou antes dela.
  for (const u of principal ? [] : [...perto].reverse()) if (ehUpsell(depois, u, perto)) { await juntarNaPrincipal(db, u, depois); await refazer(db, u); u.grupo = depois.id; }
  if (depois.fora === 2 && voltou(depois.situacao) && !voltou(antes?.situacao)) await descontar(db, depois);
  return { ...depois, mudou: antes?.situacao !== depois.situacao, upsell: depois.grupo !== linha.grupo };
}

// ---------- Upsell ----------
// Ele chega como um pedido novo, que não diz de qual compra saiu. Vale pelo e-mail (ou telefone) de quem comprou.
async function quemComprou(c, moeda) {
  const quem = email(c?.email) ?? telefone(c?.telefone, { ddi: c?.ddi, ddd: c?.ddd, pais: moeda === 'BRL' ? 'BR' : null });
  return quem ? (await cifra(quem)).slice(0, 24) : null;
}
const daMesmaPessoa = (db, id) => consulta(db, `SELECT o.id, o.grupo, o.situacao, o.criada_em, o.paga_em, o.itens, o.cliente, o.campanha_id, o.via, o.dash_id
  FROM vendas v CROSS JOIN vendas o ON o.dia IN (date(v.dia, '-1 day'), v.dia, date(v.dia, '+1 day')) AND o.comprador = v.comprador AND o.plataforma = v.plataforma AND o.fora = 0 AND o.id <> v.id
  WHERE v.id = ? AND v.fora = 0 ORDER BY o.criada_em DESC`, id);
const produtosDe = (v) => JSON.parse(v.itens ?? '[]').map((i) => normal(i.nome)).filter(Boolean);
const semBriga = (a, b) => !a || !b || a === b;
const certa = (v) => (v.via === 'provavel' ? null : v.campanha_id);
// p: a primeira compra, já paga. u: o que a mesma pessoa pediu logo depois. O mesmo produto de novo é outra compra; outro nome ou outra oferta, também.
function ehUpsell(p, u, perto) {
  if (p.situacao !== 'paga' || p.id !== p.grupo || u.id !== u.grupo || u.criada_em < p.criada_em || u.criada_em > (p.paga_em ?? p.criada_em) + PRAZO_DO_UPSELL) return false;
  const [levou, quer] = [[p, ...perto.filter((x) => x.grupo === p.id && x.id !== u.id)].flatMap(produtosDe), produtosDe(u)];
  const nome = (v) => semAcento(v.cliente).trim().split(/\s+/)[0];
  return quer.length > 0 && !quer.some((x) => levou.includes(x)) && semBriga(nome(p), nome(u)) && semBriga(certa(p), certa(u)) && semBriga(p.dash_id, u.dash_id);
}
// O que já estava junto com o upsell vai com ele. Sem origem própria, ele fica com a da compra principal.
const juntarNaPrincipal = (db, u, p) => juntas(db, [
  consulta(db, `UPDATE vendas SET visitante = p.visitante, via = p.via, fonte = p.fonte, campanha_id = p.campanha_id, conjunto_id = p.conjunto_id, anuncio_id = p.anuncio_id,
      ${UTMS.map((c) => `${c} = COALESCE(vendas.${c}, p.${c})`).join(', ')}
    FROM (SELECT * FROM vendas WHERE id = ?2) p WHERE vendas.id = ?1 AND p.via IS NOT NULL AND (vendas.via IS NULL OR vendas.via = 'provavel')`, u.id, p.id),
  consulta(db, 'UPDATE vendas SET grupo = ?2 WHERE grupo = ?1', u.id, p.id)]);
const UTMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'sck'];

// O anúncio diz a que conjunto e campanha pertence, mesmo que a UTM venha incompleta.
export const completarPeloAnuncio = async (db, desde) => (await juntas(db, [completar(db, null, desde)]))[0];
const completar = (db, id, desde = '') => consulta(db, `UPDATE vendas SET
    conjunto_id = (SELECT o.conjunto_id FROM objetos o WHERE o.id = vendas.anuncio_id),
    campanha_id = (SELECT o.campanha_id FROM objetos o WHERE o.id = vendas.anuncio_id)
  WHERE ${id ? 'id = ?1' : 'dia >= ?1'} AND EXISTS (SELECT 1 FROM objetos o WHERE o.id = vendas.anuncio_id
    AND (o.conjunto_id IS NOT vendas.conjunto_id OR o.campanha_id IS NOT vendas.campanha_id))`, id ?? desde);

// O checkout devolveu o nosso código do visitante: é certeza, basta ver por qual anúncio ele entrou.
const ligarPeloVisitante = (db, id) => consulta(db, `UPDATE vendas SET via = CASE WHEN COALESCE(c.anuncio_id, c.campanha_id) IS NOT NULL THEN 'clique' END, fonte = COALESCE(vendas.fonte, c.fonte),
    campanha_id = c.campanha_id, conjunto_id = c.conjunto_id, anuncio_id = c.anuncio_id
  FROM (SELECT e.fonte, e.campanha_id, e.conjunto_id, e.anuncio_id FROM vendas v JOIN eventos e ON e.visitante = v.visitante AND e.em BETWEEN v.criada_em - ${SEMANA} AND v.criada_em + 60000
    WHERE v.id = ?1 AND (v.via IS NULL OR v.via = 'provavel') ORDER BY e.anuncio_id IS NULL, e.em DESC LIMIT 1) c
  WHERE vendas.id = ?1 AND COALESCE(c.anuncio_id, c.campanha_id, c.fonte) IS NOT NULL`, id);

// Venda que chegou sem UTM nenhuma: olha quem clicou nessa mesma oferta na meia hora anterior.
// Só liga se sobrar um único visitante possível, e marca como "provável", nunca como certeza.
async function ligarPeloClique(db, v) {
  if (v.via || v.utm_source || v.src || !v.oferta) return false;
  const cliques = await linhas(db, `SELECT visitante, MAX(em) AS em, fonte, campanha_id, conjunto_id, anuncio_id
    FROM eventos WHERE dia IN (?, ?) AND tipo = 'ic' AND oferta = ? AND em BETWEEN ? AND ? GROUP BY visitante`,
  diaDe(v.criada_em - JANELA), diaDe(v.criada_em), v.oferta, v.criada_em - JANELA, v.criada_em + 60e3);
  if (!cliques.length) return false;
  const outras = await linhas(db, `SELECT anuncio_id, visitante, criada_em FROM vendas
    WHERE dia IN (?, ?, ?) AND id <> ? AND oferta = ? AND via IS NOT NULL AND criada_em BETWEEN ? AND ?`,
  diaDe(v.criada_em - JANELA), diaDe(v.criada_em), diaDe(v.criada_em + JANELA), v.id, v.oferta, v.criada_em - JANELA, v.criada_em + JANELA);
  const livres = cliques.filter((c) => !outras.some((o) =>
    o.visitante === c.visitante
    || (o.anuncio_id && o.anuncio_id === c.anuncio_id && o.criada_em >= c.em - 60e3 && o.criada_em <= c.em + JANELA)));
  if (livres.length !== 1 || !livres[0].anuncio_id) return false;
  const c = livres[0];
  await rodar(db, `UPDATE vendas SET via = 'provavel', visitante = ?, fonte = ?, campanha_id = ?, conjunto_id = ?, anuncio_id = ?
    WHERE id = ? AND via IS NULL`, c.visitante, c.fonte, c.campanha_id, c.conjunto_id, c.anuncio_id, v.id);
  return true;
}

// Dia importado que já veio dividido por campanha: a venda dele já está na conta de uma, só que o total não diz qual pedido é de qual.
export const DIVIDIDA = `EXISTS (SELECT 1 FROM passado x WHERE x.plataforma = v.plataforma AND v.dia BETWEEN x.de AND x.ate AND x.campanha_id <> '' AND x.vendas > 0)`;
// Você diz de qual campanha, conjunto ou anúncio a venda veio. Sem objeto, volta ao que a venda dizia.
export async function ligarNaMao(db, id, objetoId) {
  const o = objetoId ? await uma(db, 'SELECT id, nivel, campanha_id, conjunto_id FROM objetos WHERE id = ?', objetoId) : null;
  if (objetoId && !o) return false;
  if (objetoId && await uma(db, `SELECT 1 AS sim FROM vendas v WHERE v.id = ? AND ${DIVIDIDA}`, id)) throw new Recusa('Este dia foi importado já dividido por campanha, e esta venda está nessa conta. Ligar de novo contaria errado.');
  if (o) {
    // Se a visita era só um palpite, ela sai junto com o palpite.
    await rodar(db, "UPDATE vendas SET visitante = CASE WHEN via = 'provavel' THEN NULL ELSE visitante END, via = 'manual', fonte = COALESCE(fonte, 'FB'), campanha_id = ?, conjunto_id = ?, anuncio_id = ? WHERE id = ?",
      o.campanha_id, o.conjunto_id, o.nivel === 'anuncio' ? o.id : null, id);
  } else {
    const v = await uma(db, 'SELECT utm_source, utm_medium, utm_campaign, utm_content FROM vendas WHERE id = ?', id);
    const d = origem(v ?? {});
    await rodar(db, 'UPDATE vendas SET via = ?, fonte = ?, campanha_id = ?, conjunto_id = ?, anuncio_id = ? WHERE id = ?',
      d.campanha_id || d.conjunto_id || d.anuncio_id ? 'utm' : null, d.fonte, d.campanha_id, d.conjunto_id, d.anuncio_id, id);
  }
  await acertar(db, id, [completar(db, id)]);
  // A compra é uma só: o order bump e o upsell acompanham.
  for (const x of await linhas(db, "SELECT id FROM vendas WHERE grupo = ? AND id <> grupo AND id <> ?", id, id)) await ligarNaMao(db, x.id, objetoId);
  return true;
}

// Venda em outra moeda que chegou antes da cotação: converte assim que ela aparece.
export async function converterPendentes(db) {
  for (const v of await linhas(db, 'SELECT id, moeda, dia, bruto_moeda, liquido_moeda FROM vendas WHERE cambio IS NULL LIMIT 20')) {
    const c = await cotacao(db, v.moeda, v.dia);
    if (!c) continue;
    await juntas(db, [consulta(db, 'UPDATE vendas SET cambio = ?, bruto = ?, liquido = ? WHERE id = ?', c, Math.round(v.bruto_moeda * c), Math.round(v.liquido_moeda * c), v.id), quantoSai(db, v.id)]);
  }
}
