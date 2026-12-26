import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agir } from '../src/agir.js';
import { linhas, rodar, uma } from '../src/banco.js';
import { consultar, conversor, falhou, puxarCotacao, puxarGasto, puxarMeses, puxarObjetos, todas } from '../src/meta.js';
import { inicioDiario, limpeza, pendentes, rodada } from '../src/tarefas.js';
import { AGORA, chegar, conta, contar, HOJE, novo, objeto, TOKEN, wiven } from './apoio.mjs';

const resposta = (corpo) => ({ ok: !corpo.error, status: corpo.error ? 400 : 200, json: async () => corpo });
const paginas = (lista) => async (url) => { const after = new URL(url).searchParams.get('after'); return resposta(lista[after ? Number(after) : 0]); };
const gastoDe = (ad, spend, dia = HOJE) => ({ date_start: dia, ad_id: ad, adset_id: 'cj', campaign_id: 'cp', spend, impressions: '1000', inline_link_clicks: '10',
  actions: [{ action_type: 'landing_page_view', value: '8' }, { action_type: 'omni_initiated_checkout', value: '2' }, { action_type: 'video_view', value: '300' }], video_p75_watched_actions: [{ action_type: 'video_view', value: '50' }] });
const env = (db, buscar, extra = {}) => ({ DB: db, META_TOKEN: TOKEN, BUSCAR: buscar, SEGREDO: 's', ...extra });

test('soma todas as páginas, converte dólar e não duplica ao repetir', async () => {
  const db = await novo();
  await conta(db, '1', 'Dolar', { moeda: 'USD' });
  await rodar(db, "INSERT INTO cotacoes VALUES ('2026-12-22', 'USD', 5.5), ('2026-12-10', 'USD', 5)");
  const c = await uma(db, 'SELECT * FROM contas');
  const busca = paginas([{ data: [gastoDe('1', '10.00')], paging: { next: 'x', cursors: { after: '1' } } }, { data: [gastoDe('2', '1.00')] }]);
  for (let i = 0; i < 2; i++) await puxarGasto(db, 't', c, HOJE, HOJE, busca);
  assert.deepEqual(await uma(db, 'SELECT COUNT(*) AS n, SUM(gasto) AS g, SUM(visitas) AS v, SUM(ic) AS ic, SUM(video_3s) AS v3 FROM anuncio_dia'), { n: 2, g: 6050, v: 16, ic: 4, v3: 600 }); // sem cotação no dia, usa a última anterior
  assert.throws(() => conversor([], 'EUR'), /cotação/);
  const semFim = async () => resposta({ data: [1], paging: { next: 'x', cursors: { after: '0' } } });
  await assert.rejects(todas('t', 'x', {}, semFim), /incompletos/, 'melhor avisar do que mostrar número pela metade');
});

test('recusa da Meta: mostra o motivo que ela deu, mas acesso vencido e limite vêm antes', () => {
  const motivo = { error_user_msg: 'O orçamento mínimo é R$ 5,90.' };
  assert.throws(() => falhou({ code: 100, ...motivo }, 400), { tipo: 'recusa', message: /R\$ 5,90/ });
  assert.throws(() => falhou({ code: 190, ...motivo }, 400), { tipo: 'token' });
  assert.throws(() => falhou({ code: 17, ...motivo }, 400), { tipo: 'limite' });
  assert.throws(() => falhou({ code: 100 }, 400), { tipo: 'permissao' });
});

test('total por mês: guarda campanha que já foi apagada na Meta', async () => {
  const db = await novo();
  await conta(db, '1');
  await objeto(db, 'viva', 'campanha', '1', 'Nome atual');
  const mes = (id, nome, m, spend) => ({ campaign_id: id, campaign_name: nome, date_start: m + '-01', date_stop: m + '-28', spend, impressions: '10', inline_link_clicks: '3' });
  await puxarMeses(db, 't', await uma(db, 'SELECT * FROM contas'), paginas([{ data: [mes('viva', 'Nome velho', '2026-08', '10'), mes('morta', 'bor apagada', '2026-07', '5.55')] }]));
  assert.deepEqual(await linhas(db, 'SELECT mes, campanha_id, gasto, cliques FROM campanha_mes ORDER BY mes'), [{ mes: '2026-07', campanha_id: 'morta', gasto: 555, cliques: 3 }, { mes: '2026-08', campanha_id: 'viva', gasto: 1000, cliques: 3 }]);
  assert.deepEqual(await linhas(db, 'SELECT id, nome, situacao FROM objetos ORDER BY id'), [{ id: 'morta', nome: 'bor apagada', situacao: null }, { id: 'viva', nome: 'Nome atual', situacao: 'ACTIVE' }]);
});

test('orçamento e lance vêm no nível em que foram colocados', async () => {
  const db = await novo();
  await conta(db, '1');
  await puxarObjetos(db, 't', await uma(db, 'SELECT * FROM contas'), async (url) => resposta({ data: url.includes('/campaigns') ? [{ id: 'c1', name: 'C', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '60000' }]
    : url.includes('/adsets') ? [{ id: 'j1', name: 'J', effective_status: 'ACTIVE', campaign_id: 'c1', bid_amount: 2500 }] : [{ id: 'a1', name: 'A', status: 'ACTIVE', effective_status: 'ADSET_PAUSED', campaign_id: 'c1', adset_id: 'j1' }] }));
  assert.deepEqual(await linhas(db, 'SELECT id, nivel, campanha_id, conjunto_id, orcamento, lance FROM objetos ORDER BY id'), [
    { id: 'a1', nivel: 'anuncio', campanha_id: 'c1', conjunto_id: 'j1', orcamento: null, lance: null }, { id: 'c1', nivel: 'campanha', campanha_id: 'c1', conjunto_id: null, orcamento: 60000, lance: null },
    { id: 'j1', nivel: 'conjunto', campanha_id: 'c1', conjunto_id: 'j1', orcamento: null, lance: 2500 }]);
  assert.deepEqual(await uma(db, "SELECT ligado, situacao FROM objetos WHERE id = 'a1'"), { ligado: 1, situacao: 'ADSET_PAUSED' });
});

test('conta com erro não trava as outras e o limite da Meta pausa tudo', async () => {
  const db = await novo();
  await conta(db, '1', 'Ruim', { historico_dia: '2026-01-01', meses_em: 1 });
  await conta(db, '2', 'Boa', { historico_dia: '2026-01-01', meses_em: 1 });
  await conta(db, '3', 'Desligada', { ativa: 0 });
  const busca = async (url) => (url.includes('act_1/') ? resposta({ error: { code: 200 } }) : resposta({ data: [] }));
  const r = await rodada(env(db, busca), { agora: AGORA, maximo: 99 });
  assert.equal(r.faltam, 0);
  const c = await linhas(db, 'SELECT nome, erro, gasto_em FROM contas ORDER BY id');
  assert.match(c[0].erro, /permissão/);
  assert.deepEqual([c[1].erro, c[1].gasto_em, c[2].gasto_em], [null, AGORA, null]);
  assert.equal((await pendentes(db, AGORA)).length, 0);
  assert.match((await rodada(env(db, async () => resposta({ error: { code: 17 } })), { agora: AGORA + 36e5, maximo: 99 })).erro, /esperar/);
  assert.equal((await rodada(env(db, busca), { agora: AGORA + 36e5 + 60e3, maximo: 99 })).feitas, 0);
});

const mundo = (gasto = () => []) => async (url) => {
  if (url.includes('olinda.bcb')) return resposta({ value: [{ cotacaoVenda: 5.5, dataHoraCotacao: '2026-08-31 13:00:00.0' }] });
  if (/act_1\?/.test(url)) return resposta({ account_id: '1', name: 'Conta', currency: 'USD', account_status: 1 });
  return resposta({ data: gasto(new URL(url)) });
};
test('conta em dólar recém-ligada: cotação primeiro, histórico até o dia 1º e depois só os prazos', async () => {
  const db = await novo();
  await conta(db, '1', 'Dolar', { moeda: 'USD' });
  const pedidos = [];
  const busca = mundo((u) => {
    if (u.searchParams.get('level') !== 'ad') return [];
    const { since, until } = JSON.parse(u.searchParams.get('time_range'));
    pedidos.push([since, until]);
    return until === HOJE && since === HOJE ? [gastoDe('1', '10.00')] : [];
  });
  let r; let voltas = 0;
  do { r = await rodada(env(db, busca), { agora: AGORA, maximo: 5 }); assert.equal(r.erro, null); } while (r.feitas && ++voltas < 20);
  assert.equal((await uma(db, 'SELECT SUM(gasto) AS g FROM anuncio_dia')).g, 5500);
  assert.equal(inicioDiario(HOJE), '2026-09-01');
  const c = await uma(db, 'SELECT historico_dia, meses_em FROM contas');
  assert.deepEqual([c.historico_dia, c.meses_em], ['2026-09-01', AGORA], 'para no dia 1º, onde começa o total por mês');
  const antigos = pedidos.filter(([, ate]) => ate <= '2026-12-17').sort();
  assert.equal(antigos[0][0], '2026-09-01');
  assert.deepEqual(await pendentes(db, AGORA + 60e3), []);
  assert.deepEqual((await pendentes(db, AGORA + 6 * 60e3)).map((t) => t.tipo), ['gasto']);
  const { a } = await uma(db, "SELECT COUNT(*) AS a FROM anuncio_dia WHERE dia < '2026-09-01'");
  assert.equal(a, 0);
});

test('histórico com erro espera meia hora em vez de insistir a cada minuto', async () => {
  let falhar = true;
  const db = await novo();
  await conta(db, '1', 'C', { historico_dia: '2026-12-18', meses_em: 1 });
  const busca = async (url) => (falhar && /since%22%3A%222026-1[012]/.test(url) && !url.includes(HOJE) ? resposta({ error: { code: 100 } }) : (await mundo())(url));
  const quais = async (agora) => (await pendentes(db, agora)).map((t) => t.tipo);
  await rodada(env(db, busca), { agora: AGORA, maximo: 99 });
  assert.ok(!(await quais(AGORA + 60e3)).includes('historico'));
  assert.ok((await quais(AGORA + 31 * 60e3)).includes('historico'));
  falhar = false;
  for (let i = 1; i < 20; i++) await rodada(env(db, mundo()), { agora: AGORA + (30 + i) * 60e3, maximo: 99 });
  assert.equal((await uma(db, 'SELECT historico_dia FROM contas')).historico_dia, '2026-09-01');
  assert.ok(!(await quais(AGORA + 55 * 60e3)).includes('historico'));
});

test('anúncio novo gastando sem nome adianta a leitura dos nomes', async () => {
  const db = await novo();
  await conta(db, '1', 'C', { historico_dia: '2026-01-01', meses_em: 1, objetos_em: AGORA - 12 * 60e3, hora_em: AGORA, passado_em: AGORA });
  await rodada(env(db, async () => resposta({ data: [gastoDe('novo', '1')] })), { agora: AGORA });
  assert.deepEqual((await pendentes(db, AGORA)).map((t) => t.tipo), ['objetos']);
});

test('trocar de tela lê quase na hora, e trocar várias vezes seguidas não repete a leitura', async () => {
  const db = await novo();
  await conta(db, '1', 'C', { historico_dia: '2026-01-01', meses_em: 1, gasto_em: AGORA, hora_em: AGORA, objetos_em: AGORA, passado_em: AGORA });
  const trocar = async (min, tipo, extra = { naTroca: true }) => (await rodada(env(db, mundo()), { agora: AGORA + min * 60e3, conta: '1', tipo, ...extra })).feitas;
  for (const [tipo, folga] of [['gasto', 1], ['objetos', 2], ['hora', 5]]) assert.deepEqual([await trocar(folga - 0.1, tipo), await trocar(folga, tipo), await trocar(folga + 0.5, tipo)], [0, 1, 0], tipo);
  assert.equal(await trocar(4, 'gasto', {}), 0, 'a rotina de sempre segue no prazo dela');
});

// Uma conta com uma campanha rodando. "noMeio" acontece com a resposta da Meta a caminho: antes da lista chegar, ou só no fim, ao ler o nome da conta.
async function comCampanha() {
  const db = await novo();
  await rodar(db, "INSERT INTO ajustes (chave, valor) VALUES ('acoes', '1')");
  await conta(db, '1', 'C', { historico_dia: '2026-01-01', meses_em: 1, gasto_em: AGORA, hora_em: AGORA, passado_em: AGORA, objetos_em: AGORA - 40 * 60e3 });
  await objeto(db, '880001', 'campanha', '1', 'bor', { ligado: 1, situacao: 'ACTIVE', orcamento: 5000 });
  const pausar = (agora) => agir(env(db, async (url, op) => resposta(op?.method === 'POST' ? { success: true } : { status: 'PAUSED', effective_status: 'PAUSED' })), { id: '880001', tipo: 'pausar' }, agora);
  const ler = (agora, status, { naLista, noFim } = {}) => rodada(env(db, async (url) => {
    if (/act_1\?/.test(url)) { await noFim?.(); return resposta({ account_id: '1', name: 'Conta', currency: 'BRL', account_status: 1 }); }
    if (!url.includes('/campaigns')) return resposta({ data: [] });
    await naLista?.();
    return resposta({ data: [{ id: '880001', name: 'bor', status, effective_status: status, daily_budget: '5000' }] });
  }), { agora, conta: '1', tipo: 'objetos' });
  const ligado = async () => (await uma(db, "SELECT ligado FROM objetos WHERE id = '880001'")).ligado;
  const falta = async (agora) => (await pendentes(db, agora)).map((t) => t.tipo).includes('objetos');
  return { db, pausar, ler, ligado, falta };
}
test('pausou enquanto a lista da Meta vinha: a lista velha não religa na tela, e a conta é lida de novo', async () => {
  const c = await comCampanha();
  assert.equal((await c.ler(AGORA, 'ACTIVE', { naLista: () => c.pausar(AGORA + 500) })).erro, null);
  assert.deepEqual([await c.ligado(), await c.falta(AGORA + 1000)], [0, true]);
  // De novo, com a marca da primeira pausa ainda lá: a segunda mudança também conta.
  await c.ler(AGORA + 60e3, 'ACTIVE', { naLista: () => c.pausar(AGORA + 60e3) });
  assert.deepEqual([await c.ligado(), await c.falta(AGORA + 61e3)], [0, true]);
  await c.ler(AGORA + 120e3, 'PAUSED');
  assert.deepEqual([await c.ligado(), await c.falta(AGORA + 121e3)], [0, false], 'a leitura seguinte vale, e o pedido acaba');
});
test('pausou com a leitura já terminando: a mudança fica, e a conta ainda é lida de novo', async () => {
  const c = await comCampanha();
  await c.ler(AGORA, 'ACTIVE', { noFim: () => c.pausar(AGORA + 900) });
  assert.deepEqual([await c.ligado(), await c.falta(AGORA + 1000)], [0, true]);
});

test('leitura dos nomes: campanha nova já entra na dashboard, e a conta nova arruma também as vendas antigas', async () => {
  const db = await novo();
  await rodar(db, "INSERT INTO dashboards (id, nome, contas, palavras, criada_em) VALUES ('bor', 'Bor', '[\"1\"]', '[\"bor\"]', 1)");
  // Só a UTM do anúncio veio, e há mais de um mês: antes de ler os nomes não dá para saber a campanha.
  const vender = (id, anuncio, dia) => chegar(db, wiven('TRANSACTION_PAID', { trackProps: { utm_source: 'FB', utm_content: 'ad|' + anuncio }, orderItems: [{ price: 29.9, product: { name: 'Sem nome claro ' + id } }] }, { id, createdAt: dia + 'T14:00:00Z' }));
  await vender('velha', '990001', '2026-10-05');
  const nomes = (...lista) => async (url) => (/act_1\?/.test(url) ? resposta({ account_id: '1', name: 'Conta', currency: 'BRL', account_status: 1 })
    : resposta({ data: url.includes('/campaigns') ? lista.map(([c, nome]) => ({ id: c, name: nome, status: 'ACTIVE', effective_status: 'ACTIVE' })) : url.includes('/adsets') ? [] : lista.map(([c, , a]) => ({ id: a, name: 'ad', status: 'ACTIVE', effective_status: 'ACTIVE', campaign_id: c, adset_id: 'cj' + c })) }));
  await conta(db, '1', 'C', { historico_dia: '2026-01-01', meses_em: 1, gasto_em: AGORA, hora_em: AGORA, passado_em: AGORA });
  const ler = async (agora, ...lista) => { await rodar(db, 'UPDATE contas SET gasto_em = ?1, hora_em = ?1, passado_em = ?1', agora); assert.deepEqual(await rodada(env(db, nomes(...lista)), { agora }), { feitas: 1, faltam: 0, erro: null }); };
  const venda = (id) => uma(db, 'SELECT campanha_id, conjunto_id, dash_id FROM vendas WHERE id = ?', 'wiven:' + id);
  await ler(AGORA, ['880001', 'bor | um', '990001']);
  assert.deepEqual(await venda('velha'), { campanha_id: '880001', conjunto_id: 'cj880001', dash_id: 'bor' });
  await ler(AGORA + 31 * 60e3, ['880001', 'bor | um', '990001'], ['880002', 'bor | dois', '990002'], ['880003', 'outra', '990003']);
  const donas = async () => (await linhas(db, "SELECT dash_id FROM objetos WHERE nivel = 'campanha' ORDER BY id")).map((o) => o.dash_id);
  assert.deepEqual(await donas(), ['bor', 'bor', null]);
  await ler(AGORA + 62 * 60e3, ['880001', 'horta', '990001'], ['880002', 'bor | dois', '990002'], ['880003', 'agora é bor', '990003']);
  assert.deepEqual(await donas(), [null, 'bor', 'bor'], 'trocar o nome da campanha troca a dashboard');
});

test('cotação que o Banco Central não tem ou não entrega vem do Banco Central Europeu', async () => {
  const db = await novo();
  const enderecos = [];
  assert.equal(await puxarCotacao(db, 'MXN', '2026-12-01', '2026-12-02', async (u) => { enderecos.push(u); return resposta({ rates: { '2026-12-01': { BRL: 0.3 } } }); }), 1);
  assert.match(enderecos[0], /frankfurter.*2026-12-01\.\.2026-12-02.*base=MXN/);
  assert.equal((await uma(db, 'SELECT valor FROM cotacoes')).valor, 0.3);
  // Dólar com o Banco Central recusando, ou fora do ar: o dia que já tem a cotação oficial fica com ela.
  const dolar = async () => (await linhas(db, "SELECT valor FROM cotacoes WHERE moeda = 'USD' ORDER BY dia")).map((c) => c.valor);
  const sem = (recusa, rates) => async (u) => (u.includes('olinda.bcb') ? recusa() : resposta({ rates }));
  await puxarCotacao(db, 'USD', '2026-12-01', '2026-12-01', async () => resposta({ value: [{ cotacaoVenda: 5.4, dataHoraCotacao: '2026-12-01 10:00:00.0' }, { cotacaoVenda: 5.5, dataHoraCotacao: '2026-12-01 13:00:00.0' }] }));
  await puxarCotacao(db, 'USD', '2026-12-01', '2026-12-02', sem(() => ({ ok: false, status: 403 }), { '2026-12-01': { BRL: 5.6 }, '2026-12-02': { BRL: 5.7 } }));
  assert.deepEqual(await dolar(), [5.5, 5.7]);
  await puxarCotacao(db, 'USD', '2026-12-03', '2026-12-03', sem(() => { throw new Error('fora do ar'); }, { '2026-12-03': { BRL: 5.8 } }));
  assert.deepEqual(await dolar(), [5.5, 5.7, 5.8]);
});

test('na Cloudflare a cotação oficial dos últimos dias chega pela BrasilAPI e corrige a europeia', async () => {
  const db = await novo();
  const dolar = async () => Object.fromEntries((await linhas(db, "SELECT dia, valor FROM cotacoes WHERE moeda = 'USD' ORDER BY dia")).map((c) => [c.dia.slice(8), c.valor]));
  const boletins = (dia, fechamento) => ({ data: dia, cotacoes: [{ cotacao_venda: 9, data_hora_cotacao: dia + ' 10:05:16.1', tipo_boletim: 'ABERTURA' }, { cotacao_venda: 9, data_hora_cotacao: dia + ' 11:04:15.0', tipo_boletim: 'INTERMEDIÁRIO' },
    ...(fechamento ? [{ cotacao_venda: fechamento, data_hora_cotacao: dia + ' 13:09:22.1', tipo_boletim: 'FECHAMENTO PTAX' }] : [])] });
  const pedidos = [];
  const europa = { '2026-12-21': { BRL: 5.61 }, '2026-12-22': { BRL: 5.62 }, '2026-12-23': { BRL: 5.63 }, '2026-12-24': { BRL: 5.64 } };
  const nuvem = (dias, rates = europa) => async (u) => {
    if (u.includes('olinda.bcb')) return { ok: false, status: 403 };
    if (u.includes('frankfurter')) return rates ? resposta({ rates }) : { ok: false, status: 500 };
    const dia = u.split('/').at(-1);
    pedidos.push(u);
    if (!dias?.[dia]) throw new Error('fora do ar');
    return resposta(boletins(...dias[dia]));
  };
  const pegar = (busca, ate = '2026-12-24') => puxarCotacao(db, 'USD', '2026-12-21', ate, busca);
  assert.equal(await pegar(nuvem(null)), 4, 'fora do ar: fica a europeia');
  assert.deepEqual(await dolar(), { 21: 5.61, 22: 5.62, 23: 5.63, 24: 5.64 });
  assert.deepEqual(pedidos.splice(0), ['23', '22', '21'].map((d) => 'https://brasilapi.com.br/api/cambio/v1/cotacao/USD/2026-12-' + d), 'nunca pede a de hoje, que ela recusa');
  await pegar(nuvem({ '2026-12-23': ['2026-12-23', 5.73], '2026-12-22': ['2026-12-22', null], '2026-12-21': ['2026-12-21', 5.71] }));
  assert.deepEqual(await dolar(), { 21: 5.71, 22: 5.62, 23: 5.73, 24: 5.64 }, 'só o fechamento vale; dia sem ele continua com a europeia');
  await pegar(nuvem(null));
  assert.deepEqual(await dolar(), { 21: 5.71, 22: 5.62, 23: 5.73, 24: 5.64 }, 'a europeia não volta por cima');
  // Segunda-feira: sábado e domingo devolvem a sexta.
  const sexta = ['2026-12-25', 5.75];
  assert.equal(await pegar(nuvem({ '2026-12-27': sexta, '2026-12-26': sexta, '2026-12-25': sexta }, null), '2026-12-28'), 1, 'e funciona mesmo com a europeia fora do ar');
  assert.deepEqual(await dolar(), { 21: 5.71, 22: 5.62, 23: 5.73, 24: 5.64, 25: 5.75 });
  await assert.rejects(pegar(nuvem(null, null)), /cotação de USD/, 'nenhuma respondeu');
  // No computador o Banco Central responde, e ninguém mais é chamado. Moeda que ele não publica também não passa pela BrasilAPI.
  pedidos.length = 0;
  const chamados = [];
  await pegar(async (u) => { chamados.push(u); return resposta({ value: [{ cotacaoVenda: 5.7, dataHoraCotacao: '2026-12-24 13:00:00.0' }] }); });
  assert.deepEqual([chamados.length, (await dolar())[24]], [1, 5.7]);
  await puxarCotacao(db, 'MXN', '2026-12-21', '2026-12-24', nuvem(null));
  assert.deepEqual(pedidos, []);
});

test('limpeza tira só o que é antigo, uma vez por dia', async () => {
  const db = await novo();
  await rodar(db, "INSERT INTO avisos_recebidos (em, resultado, tipo) VALUES (?, 'x', 'venda'), (?, 'y', 'venda')", AGORA - 16 * 864e5, AGORA);
  await rodar(db, "INSERT INTO visitantes (id, em) VALUES ('a', ?), ('b', ?)", AGORA - 31 * 864e5, AGORA);
  await limpeza(db, AGORA);
  assert.deepEqual([await contar(db, 'avisos_recebidos'), await contar(db, 'visitantes')], [1, 1]);
});

// Fica por último porque espera de verdade.
test('erro passageiro da Meta é tentado de novo uma vez, e só uma', async () => {
  let n = 0;
  assert.deepEqual(await consultar('t', 'x', {}, async () => resposta(++n === 1 ? { error: { code: 2 } } : { data: 1 })), { data: 1 });
  n = 0;
  await assert.rejects(consultar('t', 'x', {}, async () => { n++; return resposta({ error: { code: 2 } }); }), /erro \(2\)/);
  assert.equal(n, 2);
});
