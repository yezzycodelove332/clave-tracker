// Leitura da API oficial da Meta. Este arquivo só consulta: não pausa, não liga e não muda orçamento.
import { gravarVarias, linhas } from './banco.js';
import { somaDias } from './tempo.js';

export const BASE = 'https://graph.facebook.com/v26.0/';
const LIMITE = new Set([4, 17, 32, 613, 80000, 80003, 80004]);
// Nestas moedas a Meta conta orçamento e lance em unidades inteiras; nas outras, em centavos. Aqui dentro é sempre centavos.
const SEM_CENTAVOS = new Set(['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND']);
export const escala = (moeda) => (SEM_CENTAVOS.has(moeda) ? 100 : 1);

export class ErroMeta extends Error {
  constructor(mensagem, tipo) { super(mensagem); this.tipo = tipo; }
}

export async function consultar(token, caminho, params = {}, buscar = fetch) {
  // O token vai no cabeçalho, para não aparecer em endereço nem em registro.
  const pedir = async () => {
    const r = await buscar(BASE + caminho + '?' + new URLSearchParams(params), { headers: { Authorization: 'Bearer ' + token } });
    return [r, await r.json().catch(() => ({}))];
  };
  let [r, corpo] = await pedir();
  // Erros 1 e 2 são passageiros, a própria Meta manda tentar de novo.
  if ([1, 2].includes(corpo.error?.code)) { await new Promise((ok) => setTimeout(ok, 800)); [r, corpo] = await pedir(); }
  if (r.ok && !corpo.error) return corpo;
  falhou(corpo.error ?? {}, r.status);
}
export function falhou(e, status) {
  if (e.code === 190 || e.code === 102) throw new ErroMeta('O acesso à Meta venceu ou foi trocado.', 'token');
  if (LIMITE.has(e.code) || status === 429) throw new ErroMeta('A Meta pediu para esperar um pouco.', 'limite');
  // Na hora de mudar algo, a Meta costuma explicar o motivo: orçamento abaixo do mínimo, por exemplo.
  if (e.error_user_msg) throw new ErroMeta(`A Meta recusou: ${String(e.error_user_msg).slice(0, 200)}`, 'recusa');
  if (e.code === 10 || e.code === 200 || e.code === 100) throw new ErroMeta('Sem permissão nesta conta.', 'permissao');
  throw new ErroMeta(`A Meta respondeu com erro (${e.code ?? status}).`, 'outro');
}

export async function todas(token, caminho, params, buscar) {
  const saida = [];
  let after = null;
  for (let pagina = 0; pagina < 20; pagina++) {
    const r = await consultar(token, caminho, after ? { ...params, after } : params, buscar);
    saida.push(...(r.data ?? []));
    after = r.paging?.next ? r.paging.cursors?.after : null;
    if (!after) return saida;
  }
  throw new ErroMeta('Esta conta tem mais anúncios do que o previsto. Os números ficariam incompletos.', 'tamanho');
}

export const pixelsDaConta = async (token, conta, buscar) => (await consultar(token, `act_${conta}/adspixels`, { fields: 'id,name,last_fired_time', limit: 100 }, buscar)).data ?? [];

const acao = (lista, tipo) => Number((lista ?? []).find((a) => a.action_type === tipo)?.value ?? 0);
const inteiro = (v) => Math.round(Number(v ?? 0)) || 0;
const emReais = (gasto, cambio) => Math.round(Number(gasto) * 100 * cambio * 100) / 100;

// Usa a cotação do dia; em fim de semana e feriado, a última antes dele.
export function conversor(cotacoes, moeda) {
  if (moeda === 'BRL') return () => 1;
  const lista = cotacoes.filter((c) => c.moeda === moeda).sort((a, b) => (a.dia < b.dia ? 1 : -1));
  if (!lista.length) throw new ErroMeta(`Falta a cotação de ${moeda}.`, 'cotacao');
  return (dia) => (lista.find((c) => c.dia <= dia) ?? lista.at(-1)).valor;
}
// Da última cotação antes do período em diante.
const lerCotacoes = (db, moeda, de) => (moeda === 'BRL' ? [] : linhas(db, `SELECT dia, moeda, valor FROM cotacoes WHERE moeda = ?1
  AND dia >= COALESCE((SELECT MAX(dia) FROM cotacoes WHERE moeda = ?1 AND dia <= ?2), '')`, moeda, de));

// Quanto vale agora cada moeda das contas: a última cotação conhecida, a mesma do gasto de hoje.
export const cambios = async (db) => new Map([['BRL', 1], ...(await linhas(db, `SELECT m.moeda, (SELECT q.valor FROM cotacoes q
  WHERE q.moeda = m.moeda AND q.dia >= date((SELECT MAX(dia) FROM cotacoes), '-30 day') ORDER BY q.dia DESC LIMIT 1) AS valor
  FROM (SELECT DISTINCT moeda FROM contas WHERE moeda <> 'BRL') m`)).map((c) => [c.moeda, c.valor])]);
// De real para a moeda da conta, no tamanho que a Meta aceita: centavo inteiro, ou unidade inteira onde não há centavo.
export const naConta = (reais, cambio, moeda) => Math.round(Number(reais) / cambio / escala(moeda)) * escala(moeda);

const CAMPOS = 'ad_id,adset_id,campaign_id,spend,impressions,inline_link_clicks,actions,video_play_actions,video_p75_watched_actions';

export async function puxarGasto(db, token, conta, de, ate, buscar, junto = []) {
  const [cotacoes, dados] = await Promise.all([lerCotacoes(db, conta.moeda, de), todas(token, `act_${conta.id}/insights`, {
    level: 'ad', time_increment: '1', time_range: JSON.stringify({ since: de, until: ate }), fields: CAMPOS, limit: '500',
  }, buscar)]);
  const paraReal = conversor(cotacoes, conta.moeda);
  await gravarVarias(db, 'anuncio_dia', ['dia', 'anuncio_id'],
    ['dia', 'anuncio_id', 'conjunto_id', 'campanha_id', 'conta_id', 'gasto', 'gasto_original', 'impressoes', 'cliques',
      'visitas', 'ic', 'video_inicio', 'video_3s', 'video_75'],
    dados.map((d) => ({
      dia: d.date_start, anuncio_id: d.ad_id, conjunto_id: d.adset_id, campanha_id: d.campaign_id, conta_id: conta.id,
      gasto: emReais(d.spend, paraReal(d.date_start)), gasto_original: Number(d.spend),
      impressoes: inteiro(d.impressions), cliques: inteiro(d.inline_link_clicks),
      visitas: acao(d.actions, 'landing_page_view'), ic: acao(d.actions, 'omni_initiated_checkout'),
      video_inicio: acao(d.video_play_actions, 'video_view'), video_3s: acao(d.actions, 'video_view'),
      video_75: acao(d.video_p75_watched_actions, 'video_view'),
    })), { junto });
  return dados.length;
}

// Por campanha, para o gráfico do dia acompanhar a dashboard escolhida.
export async function puxarHoras(db, token, conta, de, ate, buscar) {
  const paraReal = conversor(await lerCotacoes(db, conta.moeda, de), conta.moeda);
  const dados = await todas(token, `act_${conta.id}/insights`, {
    level: 'campaign', time_increment: '1', time_range: JSON.stringify({ since: de, until: ate }), fields: 'campaign_id,spend',
    breakdowns: 'hourly_stats_aggregated_by_advertiser_time_zone', limit: '500',
  }, buscar);
  await gravarVarias(db, 'campanha_hora', ['dia', 'hora', 'campanha_id'], ['dia', 'hora', 'campanha_id', 'conta_id', 'gasto'],
    dados.map((d) => ({
      dia: d.date_start, hora: Number(d.hourly_stats_aggregated_by_advertiser_time_zone.slice(0, 2)), campanha_id: d.campaign_id, conta_id: conta.id,
      gasto: emReais(d.spend, paraReal(d.date_start)),
    })));
  return dados.length;
}

// Todo o passado da conta, um total por mês e campanha, em uma consulta. A Meta guarda até 37 meses.
export async function puxarMeses(db, token, conta, buscar) {
  const dados = await todas(token, `act_${conta.id}/insights`, {
    level: 'campaign', time_increment: 'monthly', date_preset: 'maximum', fields: 'campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions', limit: '500',
  }, buscar);
  if (!dados.length) return 0;
  if (conta.moeda !== 'BRL') {
    const dias = dados.map((d) => d.date_start).sort();
    await puxarCotacao(db, conta.moeda, dias[0], dados.map((d) => d.date_stop).sort().at(-1), buscar);
  }
  const paraReal = conversor(await lerCotacoes(db, conta.moeda, ''), conta.moeda);
  await gravarVarias(db, 'campanha_mes', ['mes', 'campanha_id'], ['mes', 'campanha_id', 'conta_id', 'gasto', 'impressoes', 'cliques', 'visitas', 'ic'],
    dados.map((d) => ({ mes: d.date_start.slice(0, 7), campanha_id: d.campaign_id, conta_id: conta.id, gasto: emReais(d.spend, paraReal(d.date_start.slice(0, 8) + '15')),
      impressoes: inteiro(d.impressions), cliques: inteiro(d.inline_link_clicks), visitas: acao(d.actions, 'landing_page_view'), ic: acao(d.actions, 'omni_initiated_checkout') })));
  // Campanha apagada some da lista da Meta, mas o nome dela ainda diz de qual oferta era.
  await gravarVarias(db, 'objetos', ['id'], ['id', 'nivel', 'conta_id', 'campanha_id', 'nome'],
    dados.map((d) => ({ id: d.campaign_id, nivel: 'campanha', conta_id: conta.id, campanha_id: d.campaign_id, nome: d.campaign_name })), { soNovas: true });
  return dados.length;
}

// Devolve se apareceu campanha nova ou com outro nome. Vazio: alguém ligou, pausou ou mudou um valor enquanto a Meta respondia. A lista já chegou velha, e gravá-la desfaria na tela o que a pessoa acabou de fazer.
export async function puxarObjetos(db, token, conta, buscar) {
  const valor = (v) => (v ? inteiro(v) * escala(conta.moeda) : null);
  const [campanhas, conjuntos, anuncios] = await Promise.all([
    todas(token, `act_${conta.id}/campaigns`, { fields: 'id,name,status,effective_status,daily_budget', limit: '200' }, buscar),
    todas(token, `act_${conta.id}/adsets`, { fields: 'id,name,status,effective_status,daily_budget,bid_amount,campaign_id', limit: '200' }, buscar),
    todas(token, `act_${conta.id}/ads`, { fields: 'id,name,status,effective_status,campaign_id,adset_id', limit: '200' }, buscar),
  ]);
  const guardadas = await linhas(db, 'SELECT c.objetos_em AS marca, o.id, o.nome FROM contas c LEFT JOIN objetos o ON o.id IN (SELECT value FROM json_each(?2)) WHERE c.id = ?1', conta.id, JSON.stringify(campanhas.map((c) => c.id)));
  const marca = guardadas[0]?.marca ?? null;
  if (marca < 0 && marca !== conta.objetos_em) return null;
  const nomes = new Map(guardadas.map((o) => [o.id, o.nome]));
  const colunas = ['id', 'nivel', 'conta_id', 'campanha_id', 'conjunto_id', 'nome', 'ligado', 'situacao', 'orcamento', 'lance'];
  const base = (o, nivel) => ({ id: o.id, nivel, conta_id: conta.id, nome: o.name, ligado: Number(o.status === 'ACTIVE'), situacao: o.effective_status });
  await gravarVarias(db, 'objetos', ['id'], colunas, [
    ...campanhas.map((o) => ({ ...base(o, 'campanha'), campanha_id: o.id, orcamento: valor(o.daily_budget) })),
    ...conjuntos.map((o) => ({ ...base(o, 'conjunto'), campanha_id: o.campaign_id, conjunto_id: o.id, orcamento: valor(o.daily_budget), lance: valor(o.bid_amount) })),
    ...anuncios.map((o) => ({ ...base(o, 'anuncio'), campanha_id: o.campaign_id, conjunto_id: o.adset_id })),
  ]);
  return campanhas.some((c) => nomes.get(c.id) !== c.name);
}

const comoConta = (c) => ({ id: c.account_id, nome: String(c.name ?? c.account_id).trim(), moeda: c.currency ?? 'BRL', situacao: c.account_status ?? null });

// Junta as contas liberadas direto para o acesso e as que estão nos gerenciadores dele.
export async function buscarContas(token, buscar) {
  const campos = { fields: 'account_id,name,currency,account_status', limit: '200' };
  const achadas = new Map();
  const juntar = (lista) => lista.forEach((c) => achadas.set(c.account_id, c));
  juntar(await todas(token, 'me/adaccounts', campos, buscar));
  const negocios = await todas(token, 'me/businesses', { fields: 'id', limit: '50' }, buscar).catch(() => []);
  for (const n of negocios.slice(0, 10)) {
    for (const lista of ['owned_ad_accounts', 'client_ad_accounts']) {
      juntar(await todas(token, `${n.id}/${lista}`, campos, buscar).catch(() => []));
    }
  }
  return [...achadas.values()].map(comoConta);
}

export async function lerConta(token, id, buscar) {
  const c = await consultar(token, `act_${id}`, { fields: 'account_id,name,currency,account_status' }, buscar);
  return comoConta(c);
}

// Cotação de cada dia: a oficial do Banco Central (PTAX, venda). Ele não publica todas as moedas e recusa pedido que sai da Cloudflare.
// Lá, a BrasilAPI repassa a oficial, um dia por pedido e nunca a de hoje. Os três últimos dias bastam: a releitura da semana acerta o gasto deles.
// No resto vale a do Banco Central Europeu, só nos dias que ainda não têm a oficial.
const DO_BANCO_CENTRAL = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'CHF', 'DKK', 'JPY', 'NOK', 'SEK'];
async function daOficial(moeda, de, ate, buscar) {
  const data = (d) => `'${d.slice(5, 7)}-${d.slice(8, 10)}-${d.slice(0, 4)}'`;
  const r = await buscar('https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/'
    + 'CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)'
    + `?@moeda='${moeda}'&@dataInicial=${data(de)}&@dataFinalCotacao=${data(ate)}&$format=json&$select=cotacaoVenda,dataHoraCotacao`);
  return r.ok ? new Map(((await r.json()).value ?? []).map((c) => [c.dataHoraCotacao.slice(0, 10), c.cotacaoVenda])) : null; // a última do dia é a de fechamento
}
async function daEuropeia(moeda, de, ate, buscar) {
  const r = await buscar(`https://api.frankfurter.dev/v1/${de}..${ate}?` + new URLSearchParams({ base: moeda, symbols: 'BRL' }));
  if (!r.ok) throw new ErroMeta(`Não achei a cotação de ${moeda}.`, 'cotacao');
  return new Map(Object.entries((await r.json()).rates ?? {}).filter(([, v]) => v.BRL).map(([dia, v]) => [dia, v.BRL]));
}
async function repassada(moeda, ate, buscar) {
  const lidas = await Promise.all([1, 2, 3].map(async (n) => {
    try {
      const r = await buscar(`https://brasilapi.com.br/api/cambio/v1/cotacao/${moeda}/${somaDias(ate, -n)}`);
      const c = r.ok ? ((await r.json()).cotacoes ?? []).find((x) => /^FECHAMENTO/.test(x.tipo_boletim) && x.cotacao_venda > 0) : null;
      return c ? [c.data_hora_cotacao.slice(0, 10), c.cotacao_venda] : null; // no fim de semana e no feriado ela devolve a do último dia útil
    } catch { return null; }
  }));
  return new Map(lidas.filter(Boolean));
}
export async function puxarCotacao(db, moeda, de, ate, buscar = fetch) {
  const gravar = (porDia, opcoes) => gravarVarias(db, 'cotacoes', ['dia', 'moeda'], ['dia', 'moeda', 'valor'], [...porDia].map(([dia, valor]) => ({ dia, moeda, valor })), opcoes);
  const brasileira = DO_BANCO_CENTRAL.includes(moeda);
  let oficial = brasileira ? await daOficial(moeda, de, ate, buscar).catch(() => null) : null;
  let europeia = new Map();
  if (!oficial) {
    let falha = null;
    [oficial, europeia] = await Promise.all([brasileira ? repassada(moeda, ate, buscar) : new Map(), daEuropeia(moeda, de, ate, buscar).catch((e) => { falha = e; return new Map(); })]);
    if (falha && !oficial.size) throw falha;
  }
  await gravar(europeia, { soNovas: true });
  await gravar(oficial);
  return new Set([...europeia.keys(), ...oficial.keys()]).size;
}
