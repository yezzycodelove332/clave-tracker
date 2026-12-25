import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instante, lerAviso, quantia, semDadosPessoais, situacaoDe, folhear } from '../src/leitor.js';
import { DICAS, existe, PLATAFORMAS } from '../src/plataformas.js';
import { diaDe, ehDia, fimDoMes, horaDe, mesesInteiros, quantosDias, somaDias, somaMeses } from '../src/tempo.js';
import { acharUtms, nomeEId, origem, utmsDoEndereco } from '../src/utm.js';
import { AGORA, amostra, ler, UTMS, wiven } from './apoio.mjs';

test('datas seguem Brasília, inclusive na virada do dia e do mês', () => {
  assert.equal(diaDe(Date.parse('2026-12-24T02:59:59Z')), '2026-12-23');
  assert.equal(horaDe(Date.parse('2026-12-24T02:59:59Z')), 23);
  assert.equal(diaDe(Date.parse('2026-12-24T03:00:00Z')), '2026-12-24');
  assert.equal(somaDias('2026-12-31', 1), '2027-01-01');
  assert.ok(ehDia('2026-02-28') && !ehDia('2026-02-31') && !ehDia('24/12/2026') && !ehDia(null));
  assert.deepEqual([somaMeses('2026-01', -1), somaMeses('2026-12', 1), fimDoMes('2028-02'), quantosDias('2026-12-01', '2026-12-31')], ['2025-12', '2027-01', '2028-02-29', 31]);
  assert.deepEqual(mesesInteiros('2026-01-02', '2026-03-31'), ['2026-02', '2026-03']);
  assert.deepEqual(mesesInteiros('2026-01-01', '2026-03-30'), ['2026-01', '2026-02']);
  assert.equal(mesesInteiros('2026-01-02', '2026-01-31'), null);
});

test('UTM: separa nome e ID mesmo com barra no nome e código do clique no fim', () => {
  assert.deepEqual(nomeEId(UTMS.utm_content), { nome: 'ad 8', id: '120000000000000003' });
  assert.deepEqual(nomeEId(UTMS.utm_campaign), { nome: 'bordado | teste', id: '120000000000000001' });
  assert.deepEqual(nomeEId('120000000000000003'), { nome: null, id: '120000000000000003' });
  assert.deepEqual(nomeEId('link na bio'), { nome: 'link na bio', id: null });
  for (const v of [null, '', 'null', '{{ad.name}}', '{{ad.name}}|{{ad.id}}']) assert.equal(nomeEId(v).id, null);
  assert.equal(origem({ utm_source: 'FBqualquercoisa' }).fonte, 'FB');
});

test('UTM: acha com outro nome de campo, em par nome/valor e no link do checkout', () => {
  assert.equal(acharUtms(folhear({ a: { b: { utmSource: 'FB' } } })).utm_source, 'FB');
  assert.equal(acharUtms(folhear({ atributos: [{ name: 'utm_source', value: 'FB' }] })).utm_source, 'FB');
  assert.equal(utmsDoEndereco('https://x.com/c?offer=1&utm_source=FB&utm_content=ad%208%7C120000000000000003').utm_content, 'ad 8|120000000000000003');
  assert.equal(ler(wiven('TRANSACTION_PAID', { trackProps: UTMS })).venda.anuncio_id, '120000000000000003');
  const link = 'https://checkout.wiven.com.br/checkout/x?' + new URLSearchParams({ offer: 'OFERTA1', ...UTMS });
  assert.equal(ler(wiven('TRANSACTION_PAID', { checkoutUrl: link, trackProps: {} })).venda.campanha_id, '120000000000000001');
  // imagem do produto tem um campo "src" que não é origem de venda
  assert.equal(ler(wiven('TRANSACTION_PAID', { foto: { src: 'https://x/y.png' } })).venda.utms.src, undefined);
});

test('dinheiro: vírgula, ponto, milhar e arredondamento', () => {
  const v = (corpo) => ler(wiven('TRANSACTION_PAID', {}, corpo)).venda;
  assert.deepEqual([v({}).bruto, v({}).liquido], [2990, 2735]);
  // na conta do computador, 19.99 x 100 dá 1998,99: cortar em vez de arredondar perderia 1 centavo
  assert.deepEqual([v({ amount: 19.99 }).bruto, v({ amount: '1.234,56' }).bruto, v({ amount: '29,90' }).bruto, v({ amount: 1.15, commissionAmount: 1 }).bruto], [1999, 123456, 2990, 115]);
  assert.equal(quantia('abc'), null);
});

// arquivo, plataforma, situação, id, bruto, líquido, pagamento, moeda, produtos, começo da UTM de fonte
const OFICIAIS = [
  ['cakto', 'cakto', 'paga', '4852F91', 500, 236, 'cartao', 'BRL', 1, undefined],
  ['eduzz', 'eduzz', 'paga', '12345678', 30150, null, 'pix', 'BRL', 2, 'source'],
  ['hubla-criada', 'hubla', 'pendente', '7614b1bb-1d1a-43ba-890c-50d74216eb56', 112320, 86542, 'cartao', 'BRL', 1, 'email'],
  ['hubla-paga', 'hubla', 'paga', '7614b1bb-1d1a-43ba-890c-50d74216eb56', 112320, 86542, 'cartao', 'BRL', 1, 'email'],
  ['hubla-recusada', 'hubla', 'recusada', '7614b1bb-1d1a-43ba-890c-50d74216eb56', 112320, 86542, 'cartao', 'BRL', 1, 'email'],
  ['hubla-expirada', 'hubla', 'expirada', '7614b1bb-1d1a-43ba-890c-50d74216eb56', 112320, 86542, 'pix', 'BRL', 1, 'email'],
  ['hubla-reembolso', 'hubla', 'reembolsada', '7614b1bb-1d1a-43ba-890c-50d74216eb56', 112320, 86542, 'cartao', 'BRL', 1, 'email'],
  ['monetizze', 'monetizze', 'paga', 'a1b2c3d4e5f6a7b8c9d0', 9700, 7760, 'cartao', 'BRL', 1, 'facebook'],
  ['paradise', 'paradise', 'paga', 'PARADISE_9X2A1B8C', 1000, null, 'pix', 'BRL', 1, 'meta'],
  ['perfectpay', 'perfectpay', 'paga', 'PPCPMT000000000', 19790, null, 'cartao', 'BRL', 1, 'facebook'],
  ['systeme', 'systeme', 'paga', '12345', 1234, null, 'cartao', 'EUR', 1, undefined],
  ['appmax', 'appmax', 'paga', '99042', 33999, null, 'cartao', 'BRL', 1, undefined],
];
const abrir = (arquivo) => (arquivo === 'appmax' ? { environment: 'production', event: 'OrderPaid', data: amostra('appmax') } : amostra(arquivo));
test('avisos de exemplo da documentação oficial de cada plataforma', () => {
  for (const [arquivo, plataforma, situacao, id, bruto, liquido, metodo, moeda, itens, fonte] of OFICIAIS) {
    const r = lerAviso(plataforma, abrir(arquivo), AGORA, { topico: arquivo === 'systeme' ? 'SALE_NEW' : null })[0];
    assert.ok(r.venda, `${arquivo}: ${r.ignorar}`);
    const v = r.venda;
    assert.deepEqual([v.situacao, v.id, v.bruto, v.liquido, v.metodo, v.moeda, v.itens.length, v.utms.utm_source], [situacao, id, bruto, liquido, metodo, moeda, itens, fonte], arquivo);
    assert.equal(r.tipo, 'teste', arquivo + ': exemplo com e-mail de mentira não pode virar venda');
  }
});

test('botão de testar da Wiven: o pedido de exemplo nunca é venda, e o pedido de verdade nunca é exemplo', () => {
  const tipo = (extra, plataforma = 'wiven') => ler(wiven('TRANSACTION_PAID', extra, { status: 'COMPLETED' }), plataforma).tipo;
  // Como ela manda hoje: o código muda a cada clique, o pedido e os endereços não.
  assert.equal(tipo({ offerCode: 'ACBAS123', orderId: 'order-mock-123', orderUrl: 'https://gateway.teste.com/order/order-mock-123', orderItems: [{ price: 100, product: { id: '921', name: 'Nome do produto.' } }] }), 'teste');
  assert.deepEqual([tipo({ orderId: 'order-mock-9' }), tipo({ orderId: 'x1', orderUrl: 'https://gateway.teste.com/order/x1' })], ['teste', 'teste'], 'basta um dos dois sinais');
  for (const orderId of ['cmy1y6beeh4v801o9bj1ndxvo', 'cmmockbeeh4v801o9bj1ndx', '', undefined, null, 7]) assert.equal(tipo({ orderId, orderUrl: 'https://gateway.wiven.com.br/order/teste.com' }), 'venda', String(orderId));
});

test('plataforma desconhecida: lê pelos nomes dos campos', () => {
  for (const [arquivo, , situacao, , bruto, , , moeda] of OFICIAIS.filter((x) => x[0] !== 'systeme')) {
    const { venda: v } = lerAviso('outra', abrir(arquivo), AGORA)[0];
    assert.deepEqual([v.situacao, v.bruto, v.moeda], [situacao, bruto, moeda], arquivo);
  }
  // valor inteiro sem nenhuma pista: chuta e pede para você confirmar
  const solto = lerAviso('outra', { evento: 'venda_aprovada', pedido_id: 'P-77', valor: 1990, produto: 'Curso' }, AGORA)[0];
  assert.deepEqual([solto.venda.situacao, solto.venda.bruto, solto.duvidas], ['paga', 1990, ['valor']]);
  assert.equal(lerAviso('outra', { evento: 'venda_aprovada', pedido_id: 'P-77', valor: 1990, produto: 'Curso' }, AGORA, { unidade: 'reais' })[0].venda.bruto, 199000);
});

const kiwify = (extra = {}) => ({ order_id: '9b1c2d3e-0000-4000-8000-000000000001', order_status: 'paid', webhook_event_type: 'order_approved', payment_method: 'pix', created_at: '2026-12-24 10:00', approved_date: '2026-12-24 10:02',
  Product: { product_name: 'Produto K' }, Customer: { full_name: 'Cliente', email: 'cliente@loja.com.br' }, Commissions: { charge_amount: 2990, my_commission: 2512, currency: 'BRL' }, TrackingParameters: { utm_source: 'FB', utm_content: 'ad|120000000000000003' }, ...extra });
test('Kiwify e Yampi, pelo formato publicado por elas', () => {
  const k = ler(kiwify(), 'kiwify');
  assert.deepEqual([k.tipo, k.venda.situacao, k.venda.bruto, k.venda.liquido, k.venda.metodo, k.venda.anuncio_id], ['venda', 'paga', 2990, 2512, 'pix', '120000000000000003']);
  assert.equal(diaDe(k.venda.criada_em) + ' ' + horaDe(k.venda.criada_em), '2026-12-24 10', 'hora de Brasília');
  assert.equal(ler(kiwify({ order_status: 'waiting_payment', webhook_event_type: 'pix_created' }), 'kiwify').venda.situacao, 'pendente');
  assert.equal(ler(kiwify({ order_status: 'refunded', webhook_event_type: 'order_refunded' }), 'kiwify').venda.situacao, 'reembolsada');
  const y = (alias, event = 'order.status.updated') => ler({ event, resource: { id: 5501, value_total: 129.9, created_at: { date: '2026-12-24 09:00:00.000000' }, status: { data: { alias } }, payments: [{ alias: 'pix' }], items: { data: [{ sku: { data: { title: 'Kit' } }, price: 129.9 }] }, customer: { data: { name: 'Cliente' } } } }, 'yampi');
  assert.deepEqual([y('paid', 'order.paid').venda.situacao, y('paid', 'order.paid').venda.bruto, y('paid', 'order.paid').venda.metodo], ['paga', 12990, 'pix']);
  assert.equal(y('waiting_payment', 'order.created').venda.situacao, 'pendente');
});

test('situação pelo nome: o "não" vem antes do "sim", e pedido em andamento não desfaz venda', () => {
  const certo = {
    paga: ['paid', 'Pago', 'order_approved', 'compra aprovada', 'PaymentConfirmed', 'authorized', 'concluída', 'succeeded', 'captured', 'pagamento recebido'],
    pendente: ['unpaid', 'não pago', 'waiting_payment', 'aguardando pagamento', 'pending', 'processing', 'pix_created', 'boleto gerado', 'em análise', 'requires_action', 'partially open'],
    recusada: ['refused', 'not authorized', 'unauthorized', 'não autorizada', 'não aprovado', 'Pagamento negado', 'canceled', 'payment_failed', 'voided', 'sem saldo: recusado', 'card declined'],
    expirada: ['expired', 'Pix expirado', 'vencido', 'overdue'],
    reembolsada: ['refunded', 'reembolsada', 'estornado', 'devolvida'],
    contestada: ['chargeback', 'charge_back', 'disputed', 'contestação', 'MED'],
    ignorar: ['refund_requested', 'reembolso solicitado', 'pedido de reembolso', 'partially_refunded', 'refund_failed', 'refund pending', 'chargeback_won', 'disputa encerrada', 'abandoned_cart', 'carrinho abandonado', 'trial_started', 'chargeback protest'],
  };
  for (const [situacao, textos] of Object.entries(certo)) for (const t of textos) assert.equal(situacaoDe(t), situacao, t);
  for (const t of ['', 'etapa_xyz', null]) assert.equal(situacaoDe(t), null);
});

test('hora sem fuso: é de Brasília; se cairia no futuro, é a de Londres que a plataforma usou', () => {
  const hora = (v, utc) => { const ms = instante(v, AGORA, utc); return ms && new Date(ms).toISOString().slice(0, 16); }; // agora são 15h em Londres, 12h aqui
  assert.deepEqual([hora('2026-12-24 11:30:00'), hora('24/12/2026 11:30'), hora('2026-12-24T11:30:00-03:00'), hora('2026-12-24T14:30:00Z'), hora(1766586600), hora('1766586600000')], Array(4).fill('2026-12-24T14:30').concat(Array(2).fill(new Date(1766586600000).toISOString().slice(0, 16))));
  assert.equal(hora('2026-12-24 14:30:00'), '2026-12-24T14:30', '14h30 ainda não chegou aqui: era hora de Londres');
  assert.equal(hora('2026-12-24 14:30:00', true), '2026-12-24T14:30');
  assert.equal(hora('2026-12-24'), '2026-12-24T15:00', 'só a data: meio-dia, para não cair no dia errado');
  for (const v of ['amanhã', '2031-01-01', '1999-01-01', '', null, {}]) assert.equal(hora(v), null, String(v));
});

test('eventos que não são venda são ignorados sem quebrar', () => {
  for (const c of [{ event: 'SUBSCRIPTION_CANCELED', transaction: { id: 'x' } }, { event: 'SESSION_CREATED' }, null, [], 'texto', 5]) assert.ok(ler(c).ignorar, JSON.stringify(c));
  assert.equal(ler({ event: 'TRANSACTION_PAID', transaction: {} }).tipo, 'duvida', 'parece venda mas falta o código: precisa aparecer para conferir');
});

test('situação ensinada na tela vale mais do que a leitura automática', () => {
  const corpo = { status: 'etapa_xyz', id: 'P1', valor: '10,00', produto: 'A' };
  assert.equal(ler(corpo, 'outra').tipo, 'duvida');
  assert.equal(ler(corpo, 'outra', { mapa: { situacoes: { etapa_xyz: 'paga' } } }).venda.situacao, 'paga');
  assert.equal(ler({ ...corpo, status: 'paid', ref: 'R9' }, 'outra', { mapa: { campos: { id: 'ref' } } }).venda.id, 'R9');
});

test('checkout desconhecido com formato estranho pede conferência, e não some calado', () => {
  const estranho = { pedido: { numero: 'Z1', estado: 'quitadinho', coisa: 'Curso Y', dinheiro: { cobrado: 4990, meu: 4500 } } };
  for (const p of ['outra', 'kirvano']) assert.deepEqual([ler(estranho, p).tipo, ler(estranho, p).duvidas], ['duvida', ['formato']], p);
  const mapa = { campos: { id: 'pedido.numero', situacao: 'pedido.estado', bruto: 'pedido.dinheiro.cobrado', liquido: 'pedido.dinheiro.meu', produto: 'pedido.coisa' }, situacoes: { quitadinho: 'paga' } };
  const v = ler(estranho, 'outra', { mapa, unidade: 'centavos' }).venda;
  assert.deepEqual([v.id, v.situacao, v.bruto, v.liquido, v.produto], ['Z1', 'paga', 4990, 4500, 'Curso Y']);
  const aula = { aviso: { tipo: 'aula', turma: 3, aluno: 7, nota: 9 } };
  assert.equal(ler(aula, 'outra', { mapa }).tipo, 'ignorado', 'depois de ensinado, o que não é venda não volta a incomodar');
  for (const [c, p] of [[{ event: 'ping', id: 12, created: 'x', hook: 3 }, 'outra'], [{ event: 'customer.created', numero: 1, nome: 'x', idade: 30 }, 'outra'], [{ ok: true }, 'outra'], [{ event: 'LOGIN', a: 1, b: 2, c: 3 }, 'wiven'], [{ type: 'price.updated', a: 1, b: 2, c: 3 }, 'stripe']]) assert.equal(ler(c, p).tipo, 'ignorado', JSON.stringify(c));
});

test('cópia do aviso não guarda dado pessoal nem token', () => {
  const t = JSON.stringify(semDadosPessoais(wiven('TRANSACTION_PAID', { trackProps: UTMS, checkoutUrl: 'https://x/?email=fulano%40exemplo.com' }, { pixInformation: { qrCode: '000201' } })));
  for (const s of ['fulano', 'Fulano', '11999990000', 'segredo', '000201', '00000000000"']) assert.ok(!t.includes(s), s);
  assert.ok(t.includes('Produto A') && t.includes('ad 8|120000000000000003'));
});

test('lista de plataformas: sem nome repetido e com as que têm formato próprio', () => {
  assert.equal(new Set(PLATAFORMAS.map((p) => p.id)).size, PLATAFORMAS.length);
  for (const id of Object.keys(DICAS)) assert.ok(existe(id), id);
  assert.ok(existe('wiven') && existe('outra') && existe('api') && !existe('inventada'));
});

// Formato dos avisos da Wiven em dezembro de 2026, com outro rastreador na página. Cliente, pedido e clique são inventados.
test('aviso da Wiven: campanha, conjunto, anúncio, líquido e clique', () => {
  const clique = 'PAZXh0bgNhZW0BMABwZG9mAmFkaWQBcliqueInventadoParaTeste0123456789_aem_abcDEF-0123456789';
  const u = { utm_id: '120000000000000001', utm_source: 'FBjLj000000000000000000000000', utm_campaign: 'bor+6|120000000000000001', utm_medium: 'Novo+conjunto+de+anúncios+de+Vendas|120000000000000002',
    utm_content: `Gancho 2|120000000000000003::${clique}::`, utm_term: 'Instagram_Reels' };
  const corpo = {
    event: 'TRANSACTION_PAID', offerCode: 'OFERTA1', orderId: 'pedido', orderUrl: 'https://checkout.wiven.com.br/order/pedido', subscription: null, subscriptionRenewalUrl: null, token: 'xxxxxxxx',
    checkoutUrl: 'https://checkout.wiven.com.br/checkout/produto?' + new URLSearchParams({ session: '00000000-0000-4000-8000-000000000000', offer: 'OFERTA1', ...u }),
    client: { id: 'c1', name: 'Joana Prado', email: 'joana@comprador.com.br', phone: '11987654321', cpf: '00000000000', cnpj: null, address: null, internationalDocument: null },
    orderItems: [{ id: 'i1', price: 29.9, product: { id: 'p1', externalId: null, name: '300 Riscos de Bordado' } }],
    trackProps: { ...u, ip: '200.200.200.200', user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15', event_source_url: 'https://checkout.wiven.com.br/checkout/produto' },
    transaction: { id: 't1', amount: 29.9, boletoInformation: null, chargeAmount: 29.9, commissionAmount: 27.35, createdAt: '2026-12-24T15:10:20.100Z', currency: 'BRL', exchangeRate: 1, identifier: 'ordem', installments: 1,
      originalAmount: 29.9, originalCurrency: 'BRL', payedAt: '2026-12-24T15:11:30.200Z', paymentMethod: 'PIX', status: 'COMPLETED',
      pixInformation: { id: 'x', transactionId: 't1', image: '', qrCode: '', createdAt: '2026-12-24T15:10:20.100Z', updatedAt: '2026-12-24T15:11:30.200Z', description: null, endToEndId: null, expiresAt: null } },
  };
  const { venda, contato, duvidas } = ler(corpo);
  assert.deepEqual(duvidas, []);
  assert.deepEqual([venda.situacao, venda.bruto, venda.liquido, venda.metodo, venda.oferta, venda.itens], ['paga', 2990, 2735, 'pix', 'OFERTA1', [{ nome: '300 Riscos de Bordado', valor: 2990 }]]);
  assert.deepEqual([venda.fonte, venda.campanha_id, venda.conjunto_id, venda.anuncio_id], ['FB', '120000000000000001', '120000000000000002', '120000000000000003']);
  assert.equal(contato.fbclid, clique);
  // Com o nosso script, o código do visitante volta no endereço do checkout.
  const comNosso = structuredClone(corpo); comNosso.checkoutUrl += '&sck=cl-11111111-1111-4111-8111-111111111111';
  assert.equal(ler(comNosso).venda.visitante, '11111111-1111-4111-8111-111111111111');
});
