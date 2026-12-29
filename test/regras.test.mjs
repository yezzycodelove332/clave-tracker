import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { linhas, rodar, uma } from '../src/banco.js';
import { abrir, trancar } from '../src/cofre.js';
import { conferirRegra, janela, novoValor, rodarRegras, venceu } from '../src/regras.js';
import { relatorioDoDia } from '../src/avisar.js';
import { puxarObjetos } from '../src/meta.js';
import { agir } from '../src/agir.js';
import { emDinheiro } from '../src/texto.js';
import { AGORA, ambiente, conta, contar, gastar, HOJE, objeto, TOKEN, UTMS, wiven } from './apoio.mjs';

const regra = (x = {}) => ({ nivel: 'campanha', alvo: { situacao: 'ativas' }, periodo: 'hoje', cada: 30, limite: 1, condicoes: [{ metrica: 'custo', op: 'maior', valor: 5000 }, { metrica: 'vendas', op: 'igual', valor: 0 }], acao: { tipo: 'pausar' }, ...x });
const paga = (id, extra = {}) => wiven('TRANSACTION_PAID', { trackProps: UTMS, ...extra }, { id, status: 'COMPLETED' });

// Uma Meta de mentira que anota cada pedido de mudança.
function meta(responder = () => ({ success: true })) {
  const pedidos = [];
  return { pedidos, BUSCAR: async (url, op = {}) => {
    if (op.method === 'POST') pedidos.push({ url, metodo: op.method, corpo: op.body ? (typeof op.body === 'string' ? JSON.parse(op.body) : Object.fromEntries(op.body)) : null, cabecalhos: op.headers ?? {} });
    const c = responder(url, op);
    return { ok: !c.error, status: c.error ? 400 : 200, headers: new Headers(), json: async () => c, text: async () => '' };
  } };
}
async function cenario(m = meta()) {
  const a = await ambiente({ BUSCAR: m.BUSCAR });
  await conta(a.db, '1', 'Conta', { gasto_em: AGORA });
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'boa', { orcamento: 10000 });
  await objeto(a.db, '880002', 'campanha', '1', 'ruim', { orcamento: 20000 });
  await objeto(a.db, '880003', 'campanha', '1', 'parada', { situacao: 'PAUSED', orcamento: 5000 });
  await objeto(a.db, '770002', 'conjunto', '1', 'cj ruim', { campanha_id: '880002', conjunto_id: '770002', lance: 3000 });
  await gastar(a.db, HOJE, 'ad1', '120000000000000001', '1', 9000);
  await gastar(a.db, HOJE, 'ad2', '880002', '1', 8000);
  await gastar(a.db, HOJE, 'ad3', '880003', '1', 7000);
  const w = await a.webhook('wiven');
  await a.pedir('POST', w.caminho, { corpo: paga('v1') });
  return { ...a, m, w };
}

test('mudança na Meta: trancada até você destrancar, e sem aceitar valor que não existe', async () => {
  const c = await cenario();
  const pausar = () => c.post('objeto', { id: '880002', tipo: 'pausar' });
  assert.equal((await pausar()).status, 403);
  assert.equal(c.m.pedidos.length, 0, 'trancado não encosta na Meta');
  await c.mandar('acoes', { ligar: true });
  assert.equal((await pausar()).status, 200);
  assert.deepEqual([c.m.pedidos[0].url, c.m.pedidos[0].metodo, c.m.pedidos[0].corpo], ['https://graph.facebook.com/v26.0/880002', 'POST', { status: 'PAUSED' }]);
  assert.equal(c.m.pedidos[0].cabecalhos.Authorization, 'Bearer ' + TOKEN);
  assert.deepEqual(await uma(c.db, "SELECT ligado, situacao FROM objetos WHERE id = '880002'"), { ligado: 0, situacao: 'PAUSED' });
  const r = await c.mandar('objeto', { id: '880002', tipo: 'orcamento', reais: 25000 });
  assert.equal(r.texto, 'Orçamento de R$ 200,00 para R$ 250,00');
  assert.deepEqual(c.m.pedidos[1].corpo, { daily_budget: '25000' });
  const antes = c.m.pedidos.length;
  for (const ruim of [{ id: '880002', tipo: 'orcamento', reais: 50 }, { id: '880002', tipo: 'orcamento', reais: 'abc' }, { id: '770002', tipo: 'orcamento', reais: 5000 }, { id: 'nada', tipo: 'pausar' }, { id: '880002', tipo: 'apagar' }]) {
    assert.ok([400, 404].includes((await c.post('objeto', ruim)).status), JSON.stringify(ruim));
  }
  assert.equal(c.m.pedidos.length, antes);
  await c.mandar('objeto', { id: '770002', tipo: 'lance', reais: 3500 });
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { bid_amount: '3500' });
  await c.mandar('acoes', { ligar: false });
  assert.equal((await pausar()).status, 403);
});

test('conta de país sem centavos: orçamento e lance entram e saem na escala da Meta', async () => {
  const c = await cenario(meta((url, op) => (op.method === 'POST' ? { success: true } : { data: url.includes('/campaigns') ? [{ id: '990001', name: 'bogotá', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '50000' }]
    : url.includes('/adsets') ? [{ id: '990002', name: 'cj', status: 'ACTIVE', effective_status: 'ACTIVE', campaign_id: '990001', bid_amount: 9000 }] : [] })));
  await conta(c.db, '9', 'Colômbia', { moeda: 'COP' });
  await puxarObjetos(c.db, 't', await uma(c.db, "SELECT * FROM contas WHERE id = '9'"), c.m.BUSCAR);
  assert.deepEqual(await linhas(c.db, "SELECT orcamento, lance FROM objetos WHERE conta_id = '9' ORDER BY id"), [{ orcamento: 5000000, lance: null }, { orcamento: null, lance: 900000 }]);
  await c.mandar('acoes', { ligar: true });
  await rodar(c.db, "INSERT INTO cotacoes VALUES ('2026-12-24', 'COP', 0.0014)");
  assert.equal((await c.mandar('objeto', { id: '990001', tipo: 'orcamento', reais: 8401 })).texto, 'Orçamento de R$ 70,00 para R$ 84,01 (COP 60.007,00)');
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { daily_budget: '60007' });
  assert.equal((await uma(c.db, "SELECT orcamento FROM objetos WHERE id = '990001'")).orcamento, 6000700);
});

// Campanha de US$ 20,00 por dia e conjunto com lance de US$ 4,00.
async function emDolar() {
  const c = await cenario();
  await conta(c.db, '9', 'Dólar', { moeda: 'USD', gasto_em: AGORA });
  await objeto(c.db, '990001', 'campanha', '9', 'dolar', { orcamento: 2000 });
  await objeto(c.db, '990002', 'conjunto', '9', 'cj dolar', { campanha_id: '990001', conjunto_id: '990002', lance: 400 });
  await gastar(c.db, HOJE, 'ad9', '990001', '9', 5000, { conjunto_id: '990002' });
  await c.mandar('acoes', { ligar: true });
  return c;
}
const COTAR = "INSERT INTO cotacoes VALUES ('2026-10-01', 'USD', 4), ('2026-12-22', 'USD', 5), ('2026-12-23', 'USD', 5.6779), ('2026-12-24', 'EUR', 6.6)";
test('conta em dólar: orçamento e lance aparecem e são digitados em real, e a Meta recebe em dólar', async () => {
  const c = await emDolar();
  const linha = async (nivel = 'campanha') => { const l = (await c.pegar('tabela?nivel=' + nivel)).linhas.find((x) => x.conta_id === '9'); return [l.orcamento, l.orcamento_original, l.lance, l.lance_original, l.cambio]; };
  assert.deepEqual(await linha(), [null, 2000, null, null, null], 'sem cotação, não inventa valor em real');
  assert.match((await (await c.post('objeto', { id: '990001', tipo: 'orcamento', reais: 9000 })).json()).erro, /cotação de USD/);
  assert.equal(c.m.pedidos.length, 0, 'nem manda nada para a Meta');
  await rodar(c.db, COTAR);
  assert.deepEqual(await linha(), [11356, 2000, null, null, 5.6779], 'vale a última cotação da moeda da conta');
  assert.deepEqual(await linha('conjunto'), [null, null, 2271, 400, 5.6779]);
  assert.deepEqual((await c.pegar('tabela?nivel=campanha')).linhas.filter((l) => l.moeda === 'BRL').map((l) => [l.orcamento, l.orcamento_original, l.cambio]), [[10000, 10000, 1], [20000, 20000, 1], [5000, 5000, 1]]);

  const r = await c.mandar('objeto', { id: '990001', tipo: 'orcamento', reais: 15000 });
  assert.deepEqual([r.texto, r.orcamento, r.orcamento_original], ['Orçamento de R$ 113,56 para R$ 150,01 (US$ 26,42)', 15001, 2642]);
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { daily_budget: '2642' });
  assert.equal((await uma(c.db, "SELECT orcamento FROM objetos WHERE id = '990001'")).orcamento, 2642, 'aqui dentro fica como está na Meta');
  await c.mandar('objeto', { id: '990002', tipo: 'lance', reais: 3000 });
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { bid_amount: '528' });

  await c.mandar('objeto', { id: '990001', tipo: 'orcamento', reais: 200000 });
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { daily_budget: '35224' }, 'à mão não há limite: vale o que você digitou');
  await c.mandar('objeto', { id: '990002', tipo: 'lance', reais: 30000 });
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { bid_amount: '5284' });

  const n = c.m.pedidos.length;
  await assert.rejects(agir(c.env, { id: '990001', tipo: 'orcamento', reais: 99999999 }, AGORA, 7), /no máximo 5 vezes o valor atual/, 'a regra automática continua com a trava');
  assert.match((await (await c.post('objeto', { id: '990001', tipo: 'orcamento', valor: 3000 })).json()).erro, /Recarregue a página/, 'tela aberta antes desta mudança mandava em dólar');
  assert.equal(c.m.pedidos.length, n);
});

test('desfazer volta ao valor exato, mesmo que o câmbio mude no meio ou o valor antigo fosse bem maior', async () => {
  const c = await emDolar();
  await rodar(c.db, COTAR);
  await c.mandar('objeto', { id: '990001', tipo: 'orcamento', reais: 1000 });
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { daily_budget: '176' });
  await rodar(c.db, "UPDATE cotacoes SET valor = 6.1 WHERE dia = '2026-12-23' AND moeda = 'USD'");
  assert.equal((await c.mandar('objeto', { id: '990001', tipo: 'orcamento', original: 2000 })).texto, 'Orçamento de R$ 10,74 para R$ 122,00 (US$ 20,00)');
  assert.deepEqual(c.m.pedidos.at(-1).corpo, { daily_budget: '2000' });
});

test('regra em conta em dólar: condição e máximo valem em real', async () => {
  const c = await emDolar();
  await rodar(c.db, COTAR);
  const { id } = await c.mandar('regras', { nome: 'Sobe', modo: 'agir', regra: regra({ alvo: { situacao: 'ativas', nome: 'dolar' }, condicoes: [{ metrica: 'orcamento', op: 'maior', valor: 10000 }], limite: 9, acao: { tipo: 'aumentar', em: 'orcamento', modo: 'pct', valor: 50, maximo: 18000 } }) });
  const feitas = [];
  for (let i = 0; i < 4; i++) feitas.push(...(await c.mandar('regras/rodar', { id })).feitas.map((f) => f.texto));
  assert.deepEqual(c.m.pedidos.map((p) => p.corpo.daily_budget), ['3000', '3170'], 'para em R$ 180, e não em US$ 180, e não repete o mesmo valor');
  assert.deepEqual(feitas, ['Orçamento de R$ 113,56 para R$ 170,34 (US$ 30,00)', 'Orçamento de R$ 170,34 para R$ 179,99 (US$ 31,70)']);
});

test('dinheiro escrito à mão sai igual ao da biblioteca de idiomas', () => {
  for (const moeda of ['BRL', 'USD', 'EUR', 'GBP', 'MXN', 'ARS']) for (const v of [0, 1, 99, 100, 2990, 99999, 100000, 123456, 98765432, 100000000000, -1, -2990, -123456, 29.6, -0.4]) {
    const certo = (Math.sign(v) * Math.round(Math.abs(v)) / 100 || 0).toLocaleString('pt-BR', { style: 'currency', currency: moeda }).replace(/\u00a0/g, ' ');
    assert.equal(emDinheiro(v, moeda), certo);
  }
});

test('ligar anúncio de campanha parada: mostra que ele segue parado', async () => {
  const c = await cenario(meta((url, op) => (op.method === 'POST' ? { success: true } : { status: 'ACTIVE', effective_status: 'CAMPAIGN_PAUSED' })));
  await c.mandar('acoes', { ligar: true });
  const r = await c.mandar('objeto', { id: '880003', tipo: 'ligar' });
  assert.deepEqual([r.ligado, r.situacao], [1, 'CAMPAIGN_PAUSED']);
  const marca = async () => (await uma(c.db, 'SELECT objetos_em FROM contas')).objetos_em;
  const primeira = await marca();
  assert.ok(primeira < 0, 'a conta fica marcada para ser lida de novo');
  await c.mandar('objeto', { id: '880003', tipo: 'ligar' });
  assert.ok(await marca() < primeira, 'cada mudança deixa a sua marca, mesmo no mesmo instante');
  assert.equal(await contar(c.db, 'registros'), 0, 'e nada do que se muda à mão fica guardado');
});

test('mudança recusada pela Meta: o painel não finge que mudou', async () => {
  const c = await cenario(meta((url, op) => (op.method === 'POST' ? { error: { code: 200 } } : { data: [] })));
  await c.mandar('acoes', { ligar: true });
  assert.equal((await c.post('objeto', { id: '880002', tipo: 'pausar' })).status, 502);
  assert.equal((await uma(c.db, "SELECT situacao FROM objetos WHERE id = '880002'")).situacao, 'ACTIVE');
  assert.equal(await contar(c.db, 'registros'), 0, 'o que se muda à mão não fica guardado');
});

test('regra só de aviso escreve o que faria e não muda nada', async () => {
  const c = await cenario();
  await c.mandar('acoes', { ligar: true });
  const { id } = await c.mandar('regras', { nome: 'Corta ruim', regra: regra() });
  const r = await c.mandar('regras/rodar', { id });
  assert.deepEqual(r.feitas.map((f) => f.nome), ['ruim'], 'a boa vendeu e a parada já está parada');
  assert.equal(c.m.pedidos.length, 0);
  assert.equal((await c.mandar('regras/rodar', { id })).feitas.length, 0, 'não repete o mesmo aviso no mesmo dia');
  const g = await c.pegar('regras');
  assert.match(g.registros[0].texto, /Só aviso, nada mudou: pausar/);
  assert.match((await c.pegar('notificacoes')).lista[0].titulo, /só aviso.*Corta ruim/);
});

test('regra para agir: só age destrancada, respeita o limite do dia e o máximo', async () => {
  const c = await cenario();
  const { id } = await c.mandar('regras', { nome: 'Sobe a boa', modo: 'agir', regra: regra({ condicoes: [{ metrica: 'vendas', op: 'maior', valor: 0 }], limite: 2, acao: { tipo: 'aumentar', em: 'orcamento', modo: 'pct', valor: 50, maximo: 18000 } }) });
  await c.mandar('regras/rodar', { id });
  assert.equal(c.m.pedidos.length, 0, 'trancado: mesmo a regra de agir só avisa');
  await rodar(c.db, 'DELETE FROM registros');
  await c.mandar('acoes', { ligar: true });
  for (let i = 0; i < 4; i++) await c.mandar('regras/rodar', { id });
  assert.deepEqual(c.m.pedidos.map((p) => p.corpo.daily_budget), ['15000', '18000']);
});

test('regra com venda para sozinha se os avisos de venda sumirem ou a Meta atrasar', async () => {
  const c = await cenario();
  await c.mandar('acoes', { ligar: true });
  const { id } = await c.mandar('regras', { nome: 'Corta', modo: 'agir', regra: regra() });
  await rodar(c.db, 'UPDATE webhooks SET ultimo_em = ?', AGORA - 25 * 3600e3);
  assert.match((await c.mandar('regras/rodar', { id })).parada, /Nenhum aviso de venda/);
  await rodar(c.db, 'UPDATE webhooks SET ultimo_em = ?', AGORA);
  await rodar(c.db, 'UPDATE contas SET gasto_em = ?', AGORA - 3600e3);
  assert.match((await c.mandar('regras/rodar', { id })).parada, /atrasados/);
  assert.equal(c.m.pedidos.length, 0);
  // Regra só com número da Meta não depende de venda.
  await rodar(c.db, 'UPDATE contas SET gasto_em = ?', AGORA);
  await rodar(c.db, 'UPDATE webhooks SET ultimo_em = NULL');
  const { id: outra } = await c.mandar('regras', { nome: 'Gasto', regra: regra({ condicoes: [{ metrica: 'custo', op: 'maior', valor: 5000 }] }) });
  assert.equal((await c.mandar('regras/rodar', { id: outra })).feitas.length, 2);
});

test('regra: alvo, condição da dashboard, dashboard e horários', async () => {
  const c = await cenario();
  await c.mandar('dashboards', { nome: 'Boa', contas: ['1'], palavras: ['boa'] });
  const rodarCom = async (x, dash) => { const { id } = await c.mandar('regras', { nome: 'R', dash_id: dash, regra: regra({ limite: 9, condicoes: [{ metrica: 'custo', op: 'maior', valor: 0 }], ...x }) }); return (await c.mandar('regras/rodar', { id })).feitas.map((f) => f.nome); };
  assert.deepEqual(await rodarCom({}), ['boa', 'ruim']);
  assert.deepEqual(await rodarCom({}, 'boa'), ['boa']);
  assert.deepEqual(await rodarCom({ alvo: { nome: 'RU' } }), ['ruim']);
  assert.deepEqual(await rodarCom({ alvo: { naoContem: 'ru' } }), ['boa']);
  assert.deepEqual(await rodarCom({ alvo: { contas: ['2'] } }), []);
  assert.deepEqual(await rodarCom({ alvo: { situacao: 'pausadas' }, acao: { tipo: 'ligar' } }), ['parada']);
  assert.deepEqual(await rodarCom({ condicoes: [{ metrica: 'custo', op: 'maior', valor: 20000, de: 'dashboard' }] }), ['boa', 'ruim'], 'as três juntas passam de R$ 200');
  for (const op of ['maior', 'menor', 'diferente']) assert.deepEqual(await rodarCom({ condicoes: [{ metrica: 'cpa', op, valor: op === 'maior' ? 1 : 999999 }] }), ['boa'], 'sem venda não existe CPA: ' + op);

  const h = (hora, min = 0) => Date.parse(`2026-12-24T${String(hora).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-03:00`);
  assert.ok(venceu({ ultima_em: h(10) }, { cada: 30, as: null }, h(10, 30)) && !venceu({ ultima_em: h(10) }, { cada: 30, as: null }, h(10, 20)));
  assert.ok(venceu({}, { cada: 5, as: null, entre: [22, 5] }, h(23)) && venceu({}, { cada: 5, as: null, entre: [22, 5] }, h(4)) && !venceu({}, { cada: 5, as: null, entre: [22, 5] }, h(5)));
  const as8 = { cada: null, as: 8 };
  assert.ok(venceu({ ultima_em: h(8) - 864e5 }, as8, h(8, 1)) && !venceu({ ultima_em: h(8) }, as8, h(8, 1)) && !venceu({}, as8, h(9)));
  assert.deepEqual(janela({ periodo: '3', incluiHoje: true }, HOJE), ['2026-12-22', HOJE]);
  assert.deepEqual(janela({ periodo: '3', incluiHoje: false }, HOJE), ['2026-12-21', '2026-12-23']);
  assert.deepEqual(janela({ periodo: 'ontem' }, HOJE), ['2026-12-23', '2026-12-23']);
  assert.deepEqual([novoValor({ tipo: 'aumentar', modo: 'pct', valor: 20, maximo: 100 }, 150), novoValor({ tipo: 'diminuir', modo: 'valor', valor: 500, minimo: 1000 }, 1200), novoValor({ tipo: 'definir', valor: 700 }, 700)], [null, 1000, null]);
});

test('regra incompleta é recusada com explicação; rotina roda uma por vez', async () => {
  for (const x of [{ nivel: 'conta' }, { condicoes: [] }, { condicoes: [{ metrica: 'constructor', op: 'maior', valor: 1 }] }, { condicoes: [{ metrica: 'custo', op: 'maior', valor: '' }] }, { acao: { tipo: 'apagar' } }, { periodo: 'sempre' }, { cada: 1 }, { as: 25 },
    { acao: { tipo: 'aumentar', valor: 10, modo: 'pct' } }, { nivel: 'anuncio', acao: { tipo: 'definir', valor: 100 } }, { acao: { tipo: 'diminuir', em: 'lance', valor: 10 } }]) assert.throws(() => conferirRegra(regra(x)), (e) => e.status === 400, JSON.stringify(x));
  const c = await cenario();
  for (const nome of ['A', 'B']) await c.mandar('regras', { nome, regra: regra() });
  assert.equal(await rodarRegras(c.env, AGORA), 2);
  assert.equal(await rodarRegras(c.env, AGORA), 1);
  assert.equal(await rodarRegras(c.env, AGORA), 0);
});

test('cofre: cifra, abre e não abre com outra chave', async () => {
  const t = await trancar({ SEGREDO: 'a' }, 'acesso muito secreto');
  assert.ok(!t.includes('secreto'));
  assert.equal(await abrir({ SEGREDO: 'a' }, t), 'acesso muito secreto');
  assert.equal(await abrir({ SEGREDO: 'b' }, t), null);
  assert.equal(await abrir({ SEGREDO: 'a' }, 'lixo'), null);
  assert.notEqual(await trancar({ SEGREDO: 'a' }, 'x'), await trancar({ SEGREDO: 'a' }, 'x'));
});

test('som de venda: o painel aberto fica sabendo só da venda aprovada', async () => {
  const a = await ambiente();
  await a.mandar('notificacoes', { paga: true, pendente: true, devolvida: true });
  const w = await a.webhook('wiven');
  const chegou = async (evento, id, status, agora) => { await a.pedir('POST', w.caminho, { corpo: wiven(evento, {}, { id, status }), agora }); return (await a.pegar('pulso')).paga; };
  assert.equal(await chegou('TRANSACTION_CREATED', 's1', 'PENDING', AGORA + 1000), 0, 'Pix gerado não é dinheiro na conta');
  assert.equal(await chegou('TRANSACTION_PAID', 's1', 'COMPLETED', AGORA + 2000), AGORA + 2000);
  assert.equal(await chegou('TRANSACTION_PAID', 's1', 'COMPLETED', AGORA + 3000), AGORA + 2000, 'aviso repetido não toca de novo');
  assert.equal(await chegou('TRANSACTION_REFUNDED', 's1', 'REFUNDED', AGORA + 4000), AGORA + 2000, 'reembolso não toca');
  assert.equal((await a.pegar('notificacoes/ultima')).tipo, 'venda');
  await a.mandar('notificacoes/teste', {}, { agora: AGORA + 5000 });
  assert.equal((await a.pegar('pulso')).paga, AGORA + 5000, 'o botão "Mandar um teste" toca também no painel aberto');
  const { tipo, titulo, texto } = await a.pegar('notificacoes/ultima');
  assert.deepEqual([tipo, titulo, texto], ['teste', 'Venda aprovada! | Teste', 'Valor: R$ 29,90'], 'e chega escrito como uma venda de verdade');
});

test('aviso no celular: com o painel na sua frente quem toca é ele, e o aviso aparece calado', async () => {
  const receber = async (ultima, telas) => {
    const [ouvintes, mostrados, recados] = [{}, [], []];
    const self = { addEventListener: (e, f) => { ouvintes[e] = f; }, skipWaiting() {}, registration: { showNotification: async (titulo, o) => { mostrados.push([titulo, o.silent]); } },
      clients: { claim() {}, matchAll: async () => telas.map((visibilityState) => ({ visibilityState, postMessage: (m) => recados.push(m) })) } };
    runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, AbortSignal, Response, caches: { open: async () => ({ match: async () => undefined, put: async () => {} }) }, fetch: async () => ({ ok: true, json: async () => ({ lista: [ultima] }) }) });
    let fim;
    ouvintes.push({ waitUntil: (p) => { fim = p; } });
    await fim;
    return [mostrados, JSON.parse(JSON.stringify(recados))];
  };
  const paga = { id: 7, tipo: 'paga', titulo: 'Venda aprovada! | Bordado', texto: 'x', em: 123 };
  assert.deepEqual(await receber(paga, ['visible']), [[[paga.titulo, true]], [{ paga: 123 }]]);
  assert.deepEqual(await receber(paga, ['hidden']), [[[paga.titulo, false]], [{ paga: 123 }]], 'painel em outra aba: os dois avisam');
  assert.deepEqual(await receber(paga, []), [[[paga.titulo, false]], []]);
  assert.deepEqual(await receber({ ...paga, tipo: 'teste' }, ['visible']), [[[paga.titulo, true]], [{ paga: 123 }]], 'o teste toca igual a uma venda');
  assert.deepEqual(await receber({ ...paga, tipo: 'venda' }, ['visible']), [[[paga.titulo, false]], []], 'Pix gerado e reembolso não tocam dinheiro');
});

test('celular sem sinal: quando a Apple entrega tudo junto, cada venda aparece uma vez, e nenhuma some', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  let n = 0;
  const vender = (amount) => { n++; return a.pedir('POST', w.caminho, { corpo: wiven('TRANSACTION_PAID', {}, { id: 'j' + n, status: 'COMPLETED', amount, commissionAmount: amount }), agora: AGORA + n * 1000 }); };
  const [ouvintes, mostrados, caixa] = [{}, new Map(), new Map()];
  let semRede = false;
  const self = { addEventListener: (e, f) => { ouvintes[e] = f; }, skipWaiting() {}, clients: { claim() {}, matchAll: async () => [] },
    registration: { showNotification: async (titulo, o) => { mostrados.set(o.tag ?? 'simples', [(mostrados.get(o.tag ?? 'simples')?.[0] ?? 0) + 1, o.body]); } } };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, AbortSignal, Response,
    caches: { open: async () => ({ match: async (k) => caixa.get(k)?.clone(), put: async (k, v) => { caixa.set(k, v); } }) },
    fetch: async (url) => { if (semRede) throw new Error('sem rede'); return a.get(url.replace('/api/', ''), { agora: AGORA + 60e3 }); } });
  const chegar = async () => { let fim; ouvintes.push({ waitUntil: (p) => { fim = p; } }); await fim; };
  const vistos = () => [...mostrados.values()].map(([, corpo]) => corpo);
  await vender(10); await vender(20);
  await chegar();
  assert.deepEqual(vistos(), ['Valor: R$ 20,00'], 'aparelho novo não recebe o que já passou');
  await vender(30); await vender(40); await vender(50);
  await chegar();
  assert.deepEqual(vistos(), ['Valor: R$ 20,00', 'Valor: R$ 30,00', 'Valor: R$ 40,00', 'Valor: R$ 50,00'], 'as três que ficaram presas, na ordem');
  await chegar(); await chegar();
  assert.equal(mostrados.size, 4, 'as outras entregas não inventam venda');
  semRede = true; await vender(60); await chegar();
  assert.deepEqual(mostrados.get('simples'), [1, 'Toque para abrir.']);
  semRede = false; await vender(70); await chegar();
  assert.deepEqual(vistos().slice(-2), ['Valor: R$ 60,00', 'Valor: R$ 70,00'], 'a que chegou sem rede aparece na próxima');
});

test('Apple fora do ar por um instante: tenta mais uma vez, e só uma', async () => {
  for (const [respostas, vezes] of [[[503, 201], 2], [[0, 201], 2], [[503, 503, 201], 2], [[201], 1], [[400], 1]]) {
    let n = 0;
    const a = await ambiente({ BUSCAR: async (url) => { if (!url.includes('push.apple')) return { ok: true, status: 200, json: async () => ({}) }; const s = respostas[n++]; if (!s) throw new Error('caiu'); return { ok: s < 300, status: s }; } });
    await a.pegar('notificacoes/chave');
    await a.mandar('aparelhos', { endereco: 'https://web.push.apple.com/abc', nome: 'iPhone' });
    await a.mandar('notificacoes/teste', {});
    assert.deepEqual([n, await contar(a.db, 'aparelhos')], [vezes, 1], respostas.join());
  }
});

test('avisos: respeitam as escolhas, e o celular recebe um aviso assinado e sem conteúdo', async () => {
  const m = meta((url) => (url.includes('fcm') ? {} : { data: [] }));
  const c = await cenario(m);
  await c.mandar('notificacoes', { paga: true, pendente: false, valor: 'esconder', produto: false, campanha: true, dashboard: false, horas: [12, 99] });
  await c.pedir('POST', c.w.caminho, { corpo: paga('n1') });
  await c.pedir('POST', c.w.caminho, { corpo: wiven('TRANSACTION_CREATED', {}, { id: 'n2' }) });
  const { lista, preferencias } = await c.pegar('notificacoes');
  assert.deepEqual([lista[0].titulo, lista[0].texto, preferencias.horas], ['Venda aprovada!', 'boa', [12]]);
  assert.equal(lista.filter((x) => x.tipo === 'paga').length, 2, 'a do cenário e a n1; a pendente está desligada');
  assert.equal((await c.pegar('inicio')).avisos.novas, 2);
  await c.mandar('notificacoes/lidas', {});
  assert.equal((await c.pegar('inicio')).avisos.novas, 0);

  for (const ruim of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.golpe.com/x', 'https://127.0.0.1/x', '']) assert.equal((await c.post('aparelhos', { endereco: ruim })).status, 400, ruim);
  await c.mandar('aparelhos', { endereco: 'https://fcm.googleapis.com/fcm/send/abc', nome: 'Celular' });
  const { chave } = await c.pegar('notificacoes/chave');
  await c.mandar('notificacoes/teste', {});
  const envio = m.pedidos.at(-1);
  assert.deepEqual([envio.url, envio.corpo, envio.cabecalhos.TTL], ['https://fcm.googleapis.com/fcm/send/abc', null, '86400']);
  const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(envio.cabecalhos.Authorization);
  assert.equal(k, chave);
  const [h, p, s] = jwt.split('.');
  const pub = await webcrypto.subtle.importKey('raw', Buffer.from(chave, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(s, 'base64url'), Buffer.from(`${h}.${p}`)));
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'https://fcm.googleapis.com');
});

// Abre o aviso como o celular abre, com outra biblioteca (node:crypto), para não provar o código com ele mesmo.
const b64 = (t) => Buffer.from(t, 'base64url');
function destrancar(corpo, privada, publica, auth) {
  const c = Buffer.from(corpo);
  const [sal, dele] = [c.subarray(0, 16), c.subarray(21, 86)];
  const e = createECDH('prime256v1'); e.setPrivateKey(b64(privada));
  const hkdf = (m, s, i, n) => Buffer.from(hkdfSync('sha256', m, s, i, n));
  const m = hkdf(e.computeSecret(dele), b64(auth), Buffer.concat([Buffer.from('WebPush: info\0'), b64(publica), dele]), 32);
  const d = createDecipheriv('aes-128-gcm', hkdf(m, sal, 'Content-Encoding: aes128gcm\0', 16), hkdf(m, sal, 'Content-Encoding: nonce\0', 12));
  d.setAuthTag(c.subarray(-16));
  const aberto = Buffer.concat([d.update(c.subarray(86, -16)), d.final()]);
  assert.equal(aberto.at(-1), 2);
  return aberto.subarray(0, -1).toString();
}

test('o texto vai trancado dentro do aviso, no formato que o iPhone mostra sozinho', async () => {
  // O exemplo oficial da RFC 8291 prova que quem abre, aqui no teste, abre certo.
  const rfc = { privada: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94', publica: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
  assert.equal(destrancar(b64('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'), rfc.privada, rfc.publica, rfc.auth), 'When I grow up, I want to be a watermelon');

  const enviados = [];
  const a = await ambiente({ BUSCAR: async (url, o = {}) => { if (url.includes('push.apple')) enviados.push(o); return { ok: true, status: 201, json: async () => ({}) }; } });
  await a.pegar('notificacoes/chave');
  const endereco = 'https://web.push.apple.com/abc';
  const chaves = { p256dh: rfc.publica, auth: rfc.auth };
  const testar = async () => { await a.mandar('notificacoes/teste', {}); return enviados.at(-1); };
  const guardadas = async () => (await linhas(a.db, 'SELECT chaves FROM aparelhos')).map((x) => x.chaves && JSON.parse(x.chaves));

  await a.mandar('aparelhos', { renovar: true, endereco, chaves });
  assert.deepEqual(await guardadas(), [], 'aparelho tirado da lista não volta sozinho');
  await a.mandar('aparelhos', { endereco, nome: 'iPhone' });
  assert.equal((await testar()).body, undefined, 'sem as chaves, vai sem texto, como antes');
  for (const ruim of [null, {}, { p256dh: 'x', auth: 'y' }]) await a.mandar('aparelhos', { renovar: true, endereco, chaves: ruim });
  assert.deepEqual(await guardadas(), [null]);
  await a.mandar('aparelhos', { renovar: true, endereco, chaves });
  await a.mandar('aparelhos', { endereco, nome: 'iPhone' });
  assert.deepEqual(await guardadas(), [chaves], 'cadastrar de novo sem as chaves não apaga as que tinha');

  const { body, headers } = await testar();
  assert.equal(headers['Content-Encoding'], 'aes128gcm');
  assert.ok(!Buffer.from(body).includes('Venda'), 'quem entrega não lê');
  const aviso = JSON.parse(destrancar(body, rfc.privada, rfc.publica, rfc.auth));
  const n = await a.pegar('notificacoes/ultima');
  assert.equal(aviso.web_push, 8030);
  assert.deepEqual([aviso.notification.title, aviso.notification.body, aviso.notification.tag, aviso.notification.navigate, aviso.notification.data], [n.titulo, n.texto, 'aviso-' + n.id, 'https://clave.test/', { id: n.id, tipo: 'teste', em: n.em }]);
  assert.equal(aviso.mutable, undefined, 'o iPhone não espera o painel acordar');
  assert.ok(!('chaves' in (await a.pegar('notificacoes')).aparelhos[0]));

  await rodar(a.db, "UPDATE aparelhos SET chaves = ?", JSON.stringify({ p256dh: 'A'.repeat(87), auth: rfc.auth }));
  assert.equal((await testar()).body, undefined, 'chave estragada: o aviso sai assim mesmo');

  // Nos outros celulares quem mostra é o sw.js, com o texto que veio dentro e sem usar a rede.
  const [ouvintes, mostrados] = [{}, []];
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { AbortSignal, Response, caches: { open: async () => ({ match: async () => undefined, put: async () => {} }) }, fetch: async () => { throw new Error('sem rede'); },
    self: { addEventListener: (e, f) => { ouvintes[e] = f; }, clients: { matchAll: async () => [] }, registration: { showNotification: async (t, o) => { mostrados.push([t, o.body, o.tag]); } } } });
  let fim; ouvintes.push({ data: { json: () => aviso }, waitUntil: (p) => { fim = p; } }); await fim;
  assert.deepEqual(mostrados, [[n.titulo, n.texto, 'aviso-' + n.id]]);
});

test('aparelho que desligou os avisos sai da lista sozinho', async () => {
  const a = await ambiente({ BUSCAR: async () => ({ ok: false, status: 410, json: async () => ({}) }) });
  await a.pegar('notificacoes/chave'); // o navegador pede a chave antes de se cadastrar
  await a.mandar('aparelhos', { endereco: 'https://web.push.apple.com/abc' });
  await a.mandar('notificacoes/teste', {});
  assert.equal(await contar(a.db, 'aparelhos'), 0);
});

test('resumo do dia: uma vez em cada horário escolhido', async () => {
  const c = await cenario();
  await c.mandar('notificacoes', { horas: [12], relatorio: 'completo' });
  assert.equal(await relatorioDoDia(c.env, AGORA), true);
  assert.equal(await relatorioDoDia(c.env, AGORA + 60e3), false);
  assert.equal(await relatorioDoDia(c.env, AGORA + 3600e3), false);
  const { lista: [n] } = await c.pegar('notificacoes');
  assert.equal(n.titulo, 'Hoje até as 12h');
  assert.match(n.texto, /Líquido R\$ 27,35\nGasto R\$ 240,00\nLucro -R\$ 212,65\n1 venda\n/);
});
