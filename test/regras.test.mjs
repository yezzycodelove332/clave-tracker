import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { linhas, rodar, uma } from '../src/banco.js';
import { abrir, trancar } from '../src/cofre.js';
import { conferirRegra, janela, novoValor, rodarRegras, venceu } from '../src/regras.js';
import { relatorioDoDia } from '../src/avisar.js';
import { puxarObjetos } from '../src/meta.js';
import { emDinheiro } from '../src/texto.js';
import { AGORA, ambiente, CELULAR, conta, contar, gastar, HOJE, objeto, TOKEN, UTMS, wiven } from './apoio.mjs';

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

test('mudança na Meta: trancada até você destrancar, e com trava de valor', async () => {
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
  for (const ruim of [{ id: '880002', tipo: 'orcamento', reais: 125001 }, { id: '880002', tipo: 'orcamento', reais: 50 }, { id: '880002', tipo: 'orcamento', reais: 'abc' }, { id: '770002', tipo: 'orcamento', reais: 5000 }, { id: 'nada', tipo: 'pausar' }, { id: '880002', tipo: 'apagar' }]) {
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

  const n = c.m.pedidos.length;
  assert.match((await (await c.post('objeto', { id: '990001', tipo: 'orcamento', reais: 76000 })).json()).erro, /5 vezes o valor atual \(R\$ 750,05\)/);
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
  assert.equal((await uma(c.db, 'SELECT objetos_em FROM contas')).objetos_em, null);
});

test('mudança recusada pela Meta: o painel não finge que mudou', async () => {
  const c = await cenario(meta((url, op) => (op.method === 'POST' ? { error: { code: 200 } } : { data: [] })));
  await c.mandar('acoes', { ligar: true });
  assert.equal((await c.post('objeto', { id: '880002', tipo: 'pausar' })).status, 502);
  assert.equal((await uma(c.db, "SELECT situacao FROM objetos WHERE id = '880002'")).situacao, 'ACTIVE');
  assert.deepEqual(await linhas(c.db, 'SELECT regra_id, certo FROM registros'), [{ regra_id: 0, certo: 0 }]);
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
    runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, fetch: async () => ({ ok: true, json: async () => ultima }) });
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
  assert.deepEqual([envio.url, envio.corpo, envio.cabecalhos.TTL], ['https://fcm.googleapis.com/fcm/send/abc', null, '3600']);
  const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(envio.cabecalhos.Authorization);
  assert.equal(k, chave);
  const [h, p, s] = jwt.split('.');
  const pub = await webcrypto.subtle.importKey('raw', Buffer.from(chave, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(s, 'base64url'), Buffer.from(`${h}.${p}`)));
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'https://fcm.googleapis.com');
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

const HTML = `<html><script async src="https://clave.test/t.js"></script><script>fbq('init', '555000111222');</script><script src="https://cdn.utmify.com.br/x.js"></script>
  <a href="https://checkout.loja.com/abc?offer=1">Comprar</a><a href="https://checkout.loja.com/abc?offer=2">2</a><img src="https://x.com/checkout.png"></html>`;
test('testar página: confere o código e mostra o que chegou, sem sujar os números', async () => {
  const pedidos = [];
  const c = await ambiente({ BUSCAR: async (url) => { pedidos.push(url); return url.includes('/r') ? { ok: false, status: 301, headers: new Headers({ location: 'https://loja.com.br/final' }) } : { ok: true, status: 200, headers: new Headers(), text: async () => HTML }; } });
  for (const ruim of ['http://loja.com.br', 'https://127.0.0.1/', 'https://localhost', 'https://10.0.0.1/', 'https://intranet', 'https://loja.com.br:8080/', '', 'https://metadata.google.internal/']) assert.equal((await c.post('testar', { endereco: ruim })).status, 400, ruim);
  assert.equal(pedidos.length, 0);
  await c.mandar('sites', { site: 'loja.com.br' });
  const t = await c.mandar('testar', { endereco: 'loja.com.br/r' });
  assert.deepEqual([t.script, t.links, t.checkouts, t.pixels, t.utmify, t.utmify_pixel, t.liberado, t.pagina], [1, 2, ['checkout.loja.com'], ['555000111222'], true, false, true, 'https://loja.com.br/final']);
  const u = new URL(t.abrir);
  assert.equal(u.searchParams.get('clave_teste'), t.codigo);
  await c.pedir('POST', '/e', { corpo: { id: 'evento-0001', v: 'visitante-01', t: 'visita', k: t.codigo, u: { utm_content: u.searchParams.get('utm_content') }, x: ['555000111222', '<b>', 'utmify'], l: { links: 2, utm: 2 } }, cabecalhos: { origin: 'https://loja.com.br', 'user-agent': CELULAR } });
  const { teste } = await c.pegar('pagina');
  assert.deepEqual([teste.passos.length, teste.passos[0].utm, teste.passos[0].com_utm, teste.passos[0].outros], [1, true, 2, ['555000111222', 'utmify']]);
  assert.equal(await contar(c.db, 'eventos'), 0);
  await c.mandar('sites', { site: 'loja.com.br', remover: true });
  assert.equal((await c.pegar('pagina')).teste.liberado, false);
});
