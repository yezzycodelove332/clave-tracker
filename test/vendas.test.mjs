import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linhas, rodar, uma } from '../src/banco.js';
import { listarVendas } from '../src/painel.js';
import { diaDe } from '../src/tempo.js';
import { converterPendentes, ligarNaMao } from '../src/vendas.js';
import { AGORA, antiga, chegar, conta, contar, novo, objeto, UTMS, wiven } from './apoio.mjs';

test('aviso de venda: ciclo normal, repetido e fora de ordem', async () => {
  const db = await novo();
  let v = await chegar(db, wiven('TRANSACTION_CREATED', { trackProps: UTMS }));
  assert.deepEqual([v.id, v.situacao, v.mudou], ['wiven:tx1', 'pendente', true]);
  v = await chegar(db, wiven('TRANSACTION_PAID', {}, { status: 'COMPLETED', payedAt: '2026-12-24T14:05:00.000Z' }));
  assert.deepEqual([v.situacao, v.mudou, v.liquido], ['paga', true, 2735]);
  assert.equal(v.anuncio_id, '120000000000000003', 'pago sem UTM não pode apagar a UTM que já tinha');
  assert.equal(v.paga_em, Date.parse('2026-12-24T14:05:00.000Z'));
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID', {}, { status: 'COMPLETED' }))).mudou, false, 'repetido não vira aviso novo no celular');
  v = await chegar(db, wiven('TRANSACTION_CREATED'));
  assert.equal(v.situacao, 'paga', 'aviso atrasado não desfaz o pagamento');
  assert.equal(await contar(db, 'vendas'), 1);
  v = await chegar(db, wiven('TRANSACTION_CANCELED'));
  assert.equal(v.situacao, 'paga');
  assert.match(v.aviso, /cancelamento/);
  v = await chegar(db, wiven('TRANSACTION_REFUNDED', {}, { status: 'REFUNDED', amount: 0, commissionAmount: 0 }));
  assert.deepEqual([v.situacao, v.bruto, v.liquido], ['reembolsada', 2990, 2735], 'reembolso zerado guarda o valor que a venda tinha');
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID'))).situacao, 'reembolsada');
});

test('Pix que expirou e foi pago depois conta como venda', async () => {
  const db = await novo();
  assert.equal((await chegar(db, wiven('TRANSACTION_EXPIRED', {}, { status: 'EXPIRED' }))).situacao, 'expirada');
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID', {}, { status: 'COMPLETED' }))).situacao, 'paga');
});

const CRIADA = Date.parse('2026-12-24T14:00:00.000Z');
const clicar = (db, visitante, em, anuncio, oferta = 'OFERTA1') => rodar(db, `INSERT INTO eventos (id, visitante, tipo, em, dia, oferta, fonte, campanha_id, conjunto_id, anuncio_id)
  VALUES (?, ?, 'ic', ?, ?, ?, 'FB', ?, ?, ?)`, crypto.randomUUID(), visitante, em, diaDe(em), oferta, anuncio && '11', anuncio && '22', anuncio);

test('venda sem UTM: liga pelo clique só quando sobra um visitante possível', async () => {
  let db = await novo();
  await clicar(db, 'v1', CRIADA - 5 * 60e3, '990001');
  let v = await chegar(db, wiven('TRANSACTION_PAID'));
  assert.deepEqual([v.via, v.anuncio_id, v.visitante], ['provavel', '990001', 'v1']);

  db = await novo(); // dois candidatos: não arrisca
  await clicar(db, 'v1', CRIADA - 5 * 60e3, '990001');
  await clicar(db, 'v2', CRIADA - 9 * 60e3, '990002');
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID'))).via, null);

  db = await novo(); // o clique já explica outra venda, que veio com UTM do mesmo anúncio
  await clicar(db, 'v1', CRIADA - 5 * 60e3, '120000000000000003');
  await chegar(db, wiven('TRANSACTION_PAID', { trackProps: UTMS }, { id: 'outra', createdAt: '2026-12-24T13:58:00.000Z' }));
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID'))).via, null);

  db = await novo(); // a mesma pessoa já comprou, e essa compra diz de quem é: o clique dela não vale para outra venda
  await clicar(db, 'visitante-01', CRIADA - 5 * 60e3, '990001');
  await chegar(db, wiven('TRANSACTION_PAID', { trackProps: { ...UTMS, sck: 'cl-visitante-01' } }, { id: 'outra', createdAt: '2026-12-24T13:58:00.000Z' }));
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID'))).via, null);

  db = await novo(); // clique de outra oferta, antigo demais ou sem anúncio
  await clicar(db, 'v1', CRIADA - 5 * 60e3, '990001', 'OUTRA');
  await clicar(db, 'v2', CRIADA - 45 * 60e3, '990002');
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID'))).via, null);
  await clicar(db, 'v3', CRIADA - 60e3, null);
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID'))).via, null);
});

test('checkout que devolve o nosso código do visitante: liga com certeza', async () => {
  const db = await novo();
  await clicar(db, 'visitante-01', CRIADA - 3 * 3600e3, '990001');
  await clicar(db, 'visitante-02', CRIADA - 60e3, '990002');
  const v = await chegar(db, wiven('TRANSACTION_PAID', { trackProps: { sck: 'cl-visitante-01' } }));
  assert.deepEqual([v.via, v.anuncio_id, v.fonte], ['clique', '990001', 'FB']);

  // Quem a gente sabe que veio por outro caminho não ganha o anúncio de outra pessoa, nem quando ela é a única que clicou há pouco.
  await rodar(db, "INSERT INTO eventos (id, visitante, tipo, em, dia, fonte) VALUES ('org', 'visitante-03', 'visita', ?, ?, 'google')", CRIADA - 2 * 60e3, diaDe(CRIADA));
  const o = await chegar(db, wiven('TRANSACTION_PAID', { trackProps: { sck: 'cl-visitante-03' } }, { id: 'tx2' }));
  assert.deepEqual([o.via, o.anuncio_id, o.fonte], [null, null, 'google']);
  // Clique de mais de sete dias não explica mais a venda.
  await clicar(db, 'visitante-04', CRIADA - 8 * 864e5, '990004');
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID', { offerCode: 'OUTRA', trackProps: { sck: 'cl-visitante-04' } }, { id: 'tx3' }))).anuncio_id, null);
});

test('UTM que chega depois substitui a dedução; a escolhida à mão nunca é trocada', async () => {
  const db = await novo();
  await conta(db, '1');
  await objeto(db, '880009', 'campanha', '1', 'Escolhida');
  await clicar(db, 'v1', CRIADA - 5 * 60e3, '990001');
  assert.equal((await chegar(db, wiven('TRANSACTION_CREATED'))).via, 'provavel');
  let v = await chegar(db, wiven('TRANSACTION_PAID', { trackProps: UTMS }));
  assert.deepEqual([v.via, v.anuncio_id], ['utm', '120000000000000003']);
  assert.equal(await ligarNaMao(db, v.id, '880009'), true);
  v = await chegar(db, wiven('TRANSACTION_PAID', { trackProps: UTMS }));
  assert.deepEqual([v.via, v.campanha_id, v.anuncio_id], ['manual', '880009', null]);
  assert.equal(await ligarNaMao(db, v.id, 'nao-existe'), false);
  await ligarNaMao(db, v.id, null);
  v = await uma(db, 'SELECT * FROM vendas');
  assert.deepEqual([v.via, v.anuncio_id], ['utm', '120000000000000003'], 'desfazer volta ao que a UTM dizia');

  const outro = await novo();
  await conta(outro, '1');
  await objeto(outro, '880009', 'campanha', '1', 'Escolhida');
  await clicar(outro, 'v1', CRIADA - 5 * 60e3, '990001');
  assert.equal((await chegar(outro, wiven('TRANSACTION_PAID'))).visitante, 'v1');
  await ligarNaMao(outro, 'wiven:tx1', '880009');
  assert.equal((await uma(outro, 'SELECT visitante FROM vendas')).visitante, null, 'o palpite de quem era a pessoa sai junto: senão ele passaria a valer como certeza');
});

test('order bump em pedido separado conta junto com a compra principal', async () => {
  const db = await novo();
  const cakto = (id, extra) => ({ event: 'purchase_approved', data: { id, refId: id, status: 'paid', amount: 10, createdAt: '2026-12-24T14:00:00Z', paymentMethod: 'pix', product: { name: 'P ' + id }, customer: { name: 'A', email: 'a@loja.com.br' }, offer: { id: 'x' }, ...extra } });
  await chegar(db, cakto('AAA', {}), { plataforma: 'cakto' });
  const v = await chegar(db, cakto('BBB', { offer_type: 'orderbump', parent_order: 'AAA' }), { plataforma: 'cakto' });
  assert.equal(v.grupo, 'cakto:AAA');
  assert.deepEqual(await uma(db, 'SELECT COUNT(DISTINCT grupo) AS pedidos, SUM(bruto) AS bruto FROM vendas'), { pedidos: 1, bruto: 2000 });
});

// O upsell da Wiven é um pedido novo, que não diz de qual compra saiu.
const pedir = (tx, produto, { minuto = 0, paga = true, cliente = {}, ...extra } = {}) => wiven(paga ? 'TRANSACTION_PAID' : 'TRANSACTION_CREATED', { client: { name: 'Maria das Dores', email: 'maria.dores@gmail.com', phone: '11999990000', ...cliente }, orderItems: [{ price: 10, product: { id: produto, name: produto } }], ...extra },
  { id: tx, status: paga ? 'COMPLETED' : 'PENDING', amount: 10, commissionAmount: 9, createdAt: new Date(CRIADA + minuto * 60e3).toISOString() });
const noMinuto = (db, minuto, corpo, x = {}) => chegar(db, corpo, { agora: CRIADA + minuto * 60e3, ...x });
const somas = (db) => uma(db, "SELECT COUNT(DISTINCT grupo) AS vendas, SUM(bruto) AS bruto FROM vendas WHERE situacao = 'paga'");

test('upsell é da mesma compra: uma venda só, com o dinheiro somado e o anúncio dela', async () => {
  const db = await novo();
  await noMinuto(db, 1, pedir('a', 'Front', { trackProps: UTMS }));
  const pix = await noMinuto(db, 4, pedir('b', 'Upsell', { minuto: 4, paga: false }));
  assert.deepEqual([pix.grupo, pix.upsell, pix.via, pix.campanha_id, pix.utm_campaign], ['wiven:a', true, 'utm', '120000000000000001', UTMS.utm_campaign]);
  assert.deepEqual(await somas(db), { vendas: 1, bruto: 1000 });
  assert.deepEqual([(await noMinuto(db, 9, pedir('b', 'Upsell', { minuto: 4 }))).upsell, (await noMinuto(db, 12, pedir('c', 'Outro upsell', { minuto: 12 }))).grupo], [true, 'wiven:a']);
  assert.deepEqual(await somas(db), { vendas: 1, bruto: 3000 });
  assert.equal((await uma(db, "SELECT comprador FROM vendas WHERE id = 'wiven:a'")).comprador.includes('@'), false, 'o e-mail não fica guardado');
  // O reembolso do front não desfaz a venda do upsell.
  await noMinuto(db, 20, { ...pedir('a', 'Front'), event: 'TRANSACTION_REFUNDED', transaction: { ...pedir('a', 'Front').transaction, status: 'REFUNDED' } });
  assert.deepEqual(await somas(db), { vendas: 1, bruto: 2000 });
});

test('upsell que chega antes do aviso da compra principal também junta', async () => {
  const db = await novo();
  await noMinuto(db, 0, pedir('a', 'Front', { paga: false, trackProps: UTMS }));
  assert.equal((await noMinuto(db, 3, pedir('b', 'Upsell', { minuto: 3 }))).grupo, 'wiven:b', 'a principal ainda não está paga');
  assert.equal((await noMinuto(db, 5, pedir('b2', 'Upsell', { minuto: 4 }))).grupo, 'wiven:b2');
  assert.equal((await noMinuto(db, 6, pedir('a', 'Front'))).upsell, false);
  assert.deepEqual(await linhas(db, 'SELECT id, grupo, campanha_id FROM vendas ORDER BY id'), [['a', 'a', true], ['b', 'a', true], ['b2', 'b2', false]].map(([id, g, tem]) => ({ id: 'wiven:' + id, grupo: 'wiven:' + g, campanha_id: tem ? '120000000000000001' : null })), 'o mesmo produto duas vezes são duas compras');
});

test('Pix pago no meio da gravação do Pix gerado: cada aviso fala só da situação dele', async () => {
  const db = await novo();
  let paga = null;
  const lento = { ...db, batch: async (l) => { const r = await db.batch(l); if (!paga && await contar(db, 'vendas')) { paga = 1; paga = await noMinuto(db, 2, pedir('a', 'Novo')); } return r; } };
  const gerado = await noMinuto(lento, 1, pedir('a', 'Novo', { paga: false }));
  assert.deepEqual([gerado.situacao, paga.situacao, paga.mudou], ['pendente', 'paga', true]);
});

test('dia importado já dividido por campanha: a venda não é ligada de novo', async () => {
  const db = await novo();
  await conta(db, '1'); await objeto(db, '880009', 'campanha', '1', 'Escolhida');
  await noMinuto(db, 1, pedir('a', 'Front'));
  await antiga(db, '2026-12-24', { campanha_id: '' });
  assert.equal((await listarVendas(db, '2026-12-24', '2026-12-24', { filtro: 'sem_anuncio' })).total, 1, 'total sem campanha não diz nada');
  await antiga(db, '2026-12-24', { campanha_id: '880009' });
  await assert.rejects(ligarNaMao(db, 'wiven:a', '880009'), /já dividido por campanha/);
  assert.equal((await listarVendas(db, '2026-12-24', '2026-12-24', { filtro: 'sem_anuncio' })).total, 0);
  assert.equal((await listarVendas(db, '2026-12-24', '2026-12-24')).itens[0].motivo, 'Só no total do dia');
});

test('dizer de onde veio a compra vale também para o upsell dela', async () => {
  const db = await novo();
  await conta(db, '1');
  await objeto(db, '880009', 'campanha', '1', 'Escolhida');
  await noMinuto(db, 1, pedir('a', 'Front')); await noMinuto(db, 5, pedir('b', 'Upsell', { minuto: 5 }));
  const origens = () => linhas(db, 'SELECT campanha_id, via FROM vendas ORDER BY id');
  await ligarNaMao(db, 'wiven:a', '880009');
  assert.deepEqual(await origens(), [{ campanha_id: '880009', via: 'manual' }, { campanha_id: '880009', via: 'manual' }]);
  await ligarNaMao(db, 'wiven:a', null);
  assert.deepEqual(await origens(), [{ campanha_id: null, via: null }, { campanha_id: null, via: null }]);
});

test('só junta o que é da mesma pessoa, da mesma oferta e logo depois', async () => {
  const separado = async (o, extra = {}) => {
    const db = await novo();
    await noMinuto(db, 1, pedir('a', 'Front', { trackProps: UTMS, ...o.antes }));
    await noMinuto(db, o.minuto ?? 5, pedir('b', o.produto ?? 'Upsell', { minuto: o.minuto ?? 5, ...extra }), o.x);
    return (await somas(db)).vendas;
  };
  assert.equal(await separado({}), 1);
  assert.equal(await separado({ minuto: 120 }), 1);
  assert.equal(await separado({ minuto: 122 }), 2, 'mais de duas horas');
  assert.equal(await separado({ minuto: -122 }), 2, 'pedido de muito antes');
  assert.equal(await separado({ produto: 'FRONT' }), 2, 'comprou o mesmo de novo');
  assert.equal(await separado({}, { cliente: { email: 'joana@gmail.com' } }), 2, 'outro e-mail');
  assert.equal(await separado({}, { cliente: { name: 'Joana Lima' } }), 2, 'mesmo e-mail com outro nome');
  assert.equal(await separado({}, { trackProps: { ...UTMS, utm_campaign: 'x|120000000000000009' } }), 2, 'outra campanha');
  assert.equal(await separado({ antes: { paga: false } }), 1, 'só o que foi pago conta');
  const semContato = { cliente: { email: 'sememail@teste.com', phone: '' } };
  assert.equal(await separado({ antes: semContato }, semContato), 2, 'sem saber quem é, não junta');
  assert.equal(await separado({ antes: { cliente: { email: '' } } }, { cliente: { email: '' } }), 1, 'sem e-mail, vale o telefone');
});

test('o upsell fica na dashboard da compra principal', async () => {
  const db = await novo();
  await rodar(db, "INSERT INTO dashboards (id, nome, criada_em) VALUES ('of', 'Oferta', 1), ('ou', 'Outra', 1)");
  await rodar(db, "INSERT INTO produtos (nome, dash_id, como, visto_em) VALUES ('Front', 'of', 'escolhido', 1), ('De outra', 'ou', 'escolhido', 1)");
  await noMinuto(db, 1, pedir('a', 'Front'));
  assert.deepEqual([(await noMinuto(db, 5, pedir('b', 'Upsell', { minuto: 5 }))).dash_id, (await noMinuto(db, 6, pedir('c', 'De outra', { minuto: 6 }))).grupo], ['of', 'wiven:c']);
});

test('venda em outra moeda: usa a cotação do dia, ou espera por ela', async () => {
  const db = await novo();
  await rodar(db, "INSERT INTO cotacoes VALUES ('2026-12-22', 'USD', 5.5)");
  const dolar = (id, moeda) => wiven('TRANSACTION_PAID', {}, { id, currency: moeda, amount: 10, commissionAmount: 8 });
  let v = await chegar(db, dolar('d1', 'USD'));
  assert.deepEqual([v.bruto, v.liquido, v.bruto_moeda, v.cambio], [5500, 4400, 1000, 5.5]);
  v = await chegar(db, dolar('d2', 'EUR'));
  assert.deepEqual([v.bruto, v.cambio, v.bruto_moeda], [0, null, 1000]);
  await rodar(db, "INSERT INTO cotacoes VALUES ('2026-12-24', 'EUR', 6)");
  await converterPendentes(db);
  assert.deepEqual(await linhas(db, "SELECT bruto, liquido, cambio FROM vendas WHERE id = 'wiven:d2'"), [{ bruto: 6000, liquido: 4800, cambio: 6 }]);
});

test('venda à mão ou por UTM de anúncio conhecido: o conjunto e a campanha vêm do anúncio', async () => {
  const db = await novo();
  await conta(db, '1');
  await objeto(db, '120000000000000003', 'anuncio', '1', 'ad 8', { campanha_id: 'cp', conjunto_id: 'cj' });
  const v = await chegar(db, wiven('TRANSACTION_PAID', { trackProps: UTMS }));
  assert.deepEqual([v.campanha_id, v.conjunto_id], ['cp', 'cj']);
  assert.equal(diaDe(AGORA), v.dia);
});
