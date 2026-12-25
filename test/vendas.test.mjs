import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linhas, rodar, uma } from '../src/banco.js';
import { diaDe } from '../src/tempo.js';
import { converterPendentes, ligarNaMao } from '../src/vendas.js';
import { AGORA, chegar, conta, contar, novo, objeto, UTMS, wiven } from './apoio.mjs';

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
