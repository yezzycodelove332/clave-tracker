import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { linhas, rodar, uma } from '../src/banco.js';
import { girarPixel } from '../src/envio.js';
import { AGORA, ambiente, CELULAR, codigoDe, conta, contar, HOJE, objeto, UTMS, wiven } from './apoio.mjs';

const MIN = 60e3;
const ACESSO = 'ACESSO-DO-PIXEL-' + 'x'.repeat(40);
const NUMERO = '1234567890123';
const VISITANTE = 'visitante-01';
const CLIQUE = 'IwAR3xK9mP2qL8nR5vT7wY1zA4bC6dE8fG0hI2jK4lM6nO8pQ';
const FBC = `fb.1.${AGORA - 3600e3}.${CLIQUE}`;
const FBP = `fb.1.${AGORA - 3600e3}.123456789012`;
const sha = (t) => createHash('sha256').update(t).digest('hex');
const MARIA = { name: 'Maria das Dores', email: 'maria.dores@gmail.com', phone: '11999990000' };

// Uma Meta de mentira: guarda cada evento recebido e responde o que o teste mandar.
function meta() {
  const m = { eventos: [], pedidos: [], responder: () => ({ events_received: 1 }), ler: () => ({ data: [] }), async BUSCAR(url, op = {}) {
    if (op.method === 'POST') { const corpo = JSON.parse(op.body); m.pedidos.push({ url, corpo }); m.eventos.push(...corpo.data); }
    const c = op.method === 'POST' ? m.responder(url) : m.ler(new URL(url));
    if (c instanceof Error) throw c;
    return { ok: !c.error && !c.status, status: c.status ?? (c.error ? 400 : 200), headers: new Headers(), json: async () => c, text: async () => '' };
  } };
  return m;
}
async function cenario({ modo = 'ligado', ...pixel } = {}) {
  const m = meta();
  const a = await ambiente({ BUSCAR: (...x) => m.BUSCAR(...x) });
  await conta(a.db, '1');
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'bordado | teste');
  await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: ['bordado'] });
  const daOferta = await codigoDe(a.db, 'bordado');
  const { id } = await a.mandar('pixels', { nome: 'Pixel Bordado', numero: NUMERO, acesso: ACESSO, dash_id: 'bordado', ...pixel });
  if (modo !== 'ensaio') await a.mandar('pixels/modo', { id, modo, confirmado: true });
  const w = await a.webhook('wiven');
  const compras = () => m.eventos.filter((e) => e.event_name === 'Purchase');
  return { ...a, m, w, id, compras,
    vender: (tx, extra = {}, transacao = {}, agora = AGORA, caminho = w.caminho) => a.pedir('POST', caminho, { agora, corpo: wiven('TRANSACTION_PAID', { client: MARIA, trackProps: UTMS, ...extra }, { id: tx, status: 'COMPLETED', ...transacao }) }),
    pagina: async (t, x = {}, { agora = AGORA, site = 'loja.test', cf } = {}) => {
      const r = await a.pedir('POST', '/e', { agora, corpo: { id: `${t}-${agora}`, c: daOferta, v: VISITANTE, t, p: '/oferta?x=1', u: UTMS, fbp: FBP, fbc: FBC, x: [], ...x }, cabecalhos: { origin: 'https://' + site, 'user-agent': CELULAR, 'cf-connecting-ip': '203.0.113.9' } });
      return { status: r.status, corpo: r.status === 200 ? await r.json() : null };
    },
    girar: (minutos) => girarPixel(a.env, AGORA + minutos * MIN),
    envios: () => linhas(a.db, 'SELECT evento, chave, situacao, motivo, tentativas, detalhe FROM pixel_eventos ORDER BY id'),
    situacoes: async () => (await linhas(a.db, 'SELECT situacao, motivo FROM pixel_eventos ORDER BY id')).map((e) => [e.situacao, e.motivo].filter(Boolean).join(' ')) };
}

test('pixel novo entra em ensaio: monta e mostra tudo, e nada sai para a Meta', async () => {
  const c = await cenario({ modo: 'ensaio' });
  assert.equal((await c.pagina('visita')).status, 204, 'o navegador da pessoa não recebe pixel nenhum');
  await c.pagina('ic');
  await c.vender('p1');
  await c.girar(1); await c.girar(61); await c.girar(62);
  assert.equal(c.m.pedidos.length, 0);
  const t = await c.pegar('pixels');
  assert.equal(t.pixels[0].modo, 'ensaio');
  assert.deepEqual(Object.fromEntries(Object.entries(t.pixels[0].semana).map(([k, x]) => [k, [x.enviado, x.ensaio, x.travado, x.falhou]])), { InitiateCheckout: [0, 1, 0, 0], PageView: [0, 1, 0, 0], Purchase: [0, 1, 0, 0] });
  const { corpo } = await c.pegar('pixels/evento?id=' + t.ultimos.find((e) => e.evento === 'Purchase').id);
  assert.deepEqual([corpo.event_name, corpo.custom_data.value], ['Purchase', 29.9]);
  // Ligar depois não manda o que foi ensaiado: a outra ferramenta já mandou.
  await c.mandar('pixels/modo', { id: c.id, modo: 'ligado', confirmado: true }, { agora: AGORA + 63 * MIN });
  for (const n of [64, 130, 131, 132]) await c.girar(n);
  assert.equal(c.m.pedidos.length, 0);
});

test('compra paga: vai uma vez só, com valor, hora e dados certos, e nada aberto', async () => {
  const c = await cenario();
  await c.pagina('visita', {}, { agora: AGORA - 20 * MIN });
  await c.pagina('ic', { o: 'OFERTA1' }, { agora: AGORA - 15 * MIN });
  const venda = [{ trackProps: { ...UTMS, sck: 'cl-' + VISITANTE } }, { paidAt: new Date(AGORA - 5 * MIN).toISOString() }];
  for (let i = 0; i < 3; i++) await c.vender('p1', ...venda);
  for (const n of [1, 61, 62, 63]) await c.girar(n);
  assert.equal(c.compras().length, 1, 'aviso repetido não vira outra compra');
  const { url, corpo } = c.m.pedidos.at(-1);
  assert.equal(url, `https://graph.facebook.com/v26.0/${NUMERO}/events`);
  assert.deepEqual([corpo.access_token, 'test_event_code' in corpo], [ACESSO, false]);
  assert.deepEqual(corpo.data, [{
    event_name: 'Purchase', event_time: (AGORA - 5 * MIN) / 1000, event_id: 'wiven:p1', action_source: 'website', event_source_url: 'https://loja.test/oferta',
    user_data: { em: [sha('maria.dores@gmail.com')], ph: [sha('5511999990000')], fn: [sha('maria')], ln: [sha('dores'), sha('dasdores')], country: [sha('br')], external_id: [sha(VISITANTE)], client_ip_address: '203.0.113.9', client_user_agent: CELULAR, fbp: FBP, fbc: FBC },
    custom_data: { currency: 'BRL', value: 29.9, order_id: 'wiven:p1', content_name: 'Produto A' } }]);
  assert.ok(!/maria|dores|99999/i.test(JSON.stringify(corpo)));
  // O que fica guardado aqui também está cifrado, e o código de acesso não aparece em lugar nenhum.
  const guardado = JSON.stringify([await linhas(c.db, 'SELECT * FROM contatos'), await linhas(c.db, 'SELECT * FROM pixel_eventos'), await linhas(c.db, 'SELECT * FROM pixels'), await linhas(c.db, 'SELECT * FROM pixel_dia')]);
  assert.ok(!/maria|99999|ACESSO-DO/i.test(guardado));
  assert.ok(!JSON.stringify(await c.pegar('pixels')).includes('ACESSO-DO'));
});

test('Pix gerado não é compra; quando ele é pago, conta uma', async () => {
  const c = await cenario({ eventos: ['Purchase', 'AddPaymentInfo'] });
  const pix = (agora) => c.pedir('POST', c.w.caminho, { agora, corpo: wiven('TRANSACTION_CREATED', { client: MARIA, trackProps: UTMS }, { id: 'p1' }) });
  await pix(AGORA); await pix(AGORA);
  assert.deepEqual(c.m.eventos.map((e) => e.event_name), ['AddPaymentInfo']);
  await c.vender('p1', {}, {}, AGORA + 5 * MIN);
  await pix(AGORA + 6 * MIN); // aviso de "gerado" que chega atrasado
  assert.deepEqual(c.m.eventos.map((e) => e.event_name), ['AddPaymentInfo', 'Purchase']);

  const padrao = await cenario();
  await padrao.pedir('POST', padrao.w.caminho, { corpo: wiven('TRANSACTION_CREATED', { client: MARIA }, { id: 'p1' }) });
  await padrao.pedir('POST', padrao.w.caminho, { corpo: wiven('TRANSACTION_CANCELED', { client: MARIA }, { id: 'p2', status: 'CANCELED' }) });
  assert.equal(padrao.m.pedidos.length, 0, 'de fábrica, Pix gerado e venda recusada não mandam nada');
});

test('cada trava segura a compra errada e diz por quê', async () => {
  let c = await cenario();
  await c.vender('zero', { orderItems: [{ price: 0, product: { name: 'Produto A' } }] }, { amount: 0, commissionAmount: 0 });
  assert.deepEqual(await c.situacoes(), ['travado sem_valor']);
  await c.vender('moeda', {}, { currency: 'XYZ' });
  assert.equal((await c.situacoes())[1], 'travado moeda');
  await c.vender('ninguem', { client: { name: 'Cliente', email: 'naotem@gmail.com', phone: '11111111111' }, trackProps: UTMS });
  assert.equal((await c.situacoes())[2], 'travado anonima', 'dado inventado não vai');
  await c.vender('velha', {}, { createdAt: new Date(AGORA - 8 * 864e5).toISOString(), paidAt: new Date(AGORA - 8 * 864e5).toISOString() });
  assert.equal((await c.situacoes())[3], 'travado antiga');
  assert.equal(c.m.pedidos.length, 0);

  c = await cenario(); // muito longe do valor normal do produto
  for (let i = 0; i < 6; i++) await c.vender('n' + i, { client: { ...MARIA, email: `pessoa${i}@gmail.com`, phone: '1199999001' + i } });
  await c.vender('cara', {}, { amount: 2990, commissionAmount: 2700 });
  assert.deepEqual((await c.situacoes()).slice(-2), ['enviado', 'travado diferente']);
  assert.ok(c.compras().every((e) => e.custom_data.value === 29.9));

  c = await cenario(); // a página ainda tem a UTMify, que já mandou esta compra
  await c.pagina('ic', { x: ['utmify'] }, { agora: AGORA - 5 * MIN });
  await c.vender('p1', { trackProps: { ...UTMS, sck: 'cl-' + VISITANTE } });
  assert.deepEqual(await c.situacoes(), ['travado outra', 'travado outra']);
  assert.equal(c.m.pedidos.length, 0);
  await c.mandar('pixels', { id: c.id, livre: true }); // UTMify na página, mas sem o pixel: você libera
  await c.vender('p2', { trackProps: { ...UTMS, sck: 'cl-' + VISITANTE } });
  assert.equal(c.compras().length, 1);

  c = await cenario(); // na chegada a página ainda não carregou tudo: não ver a UTMify ali não prova que ela saiu
  const dela = { trackProps: { ...UTMS, sck: 'cl-' + VISITANTE } };
  await c.pagina('viu', { x: ['utmify'] }, { agora: AGORA - 9 * MIN });
  await c.pagina('visita', { x: ['utmify'] }, { agora: AGORA - 9 * MIN });
  await c.pagina('viu', { id: `visita-${AGORA - 9 * MIN}`, x: ['utmify'] }, { agora: AGORA - 8 * MIN });
  await c.pagina('visita', {}, { agora: AGORA - 5 * MIN });
  await c.vender('p1', dela);
  assert.deepEqual([await c.situacoes(), c.compras().length], [['travado outra'], 0]);
  await c.pagina('ic', {}, { agora: AGORA + MIN }); // já no botão, com a página toda carregada, ela não está mais lá
  await c.vender('p2', dela, {}, AGORA + 2 * MIN);
  assert.deepEqual(c.compras().map((e) => e.event_id), ['wiven:p2']);

  c = await cenario(); // a mesma venda chegando por dois webhooks
  const outro = await c.webhook('cakto');
  await c.vender('p1');
  await c.pedir('POST', outro.caminho, { corpo: { event: 'purchase_approved', data: { id: 'X1', refId: 'X1', status: 'paid', amount: 29.9, createdAt: '2026-12-24T14:03:00Z', paymentMethod: 'pix', product: { name: 'Produto A' }, customer: MARIA, offer: { id: 'x' }, utm_source: 'FB', utm_campaign: UTMS.utm_campaign } } });
  await c.girar(3); await c.girar(4);
  assert.deepEqual(await c.situacoes(), ['enviado', 'travado repetida']);
});

test('valor sem dizer se é real ou centavo fica segurado até você soltar', async () => {
  const c = await cenario();
  const w = await c.webhook('outra');
  await c.pedir('POST', w.caminho, { corpo: { event: 'paid', id: 'z1', status: 'paid', amount: 2990, product: { name: 'Coisa' }, customer: MARIA, utm_source: 'FB', utm_campaign: UTMS.utm_campaign } });
  const [e] = await linhas(c.db, 'SELECT * FROM pixel_eventos');
  assert.deepEqual([e.situacao, e.motivo], ['travado', 'valor']);
  assert.equal((await c.mandar('pixels/evento', { id: e.id })).situacao, 'enviado');
  assert.equal(c.compras().length, 1);
  assert.equal((await c.post('pixels/evento', { id: e.id })).status, 400, 'já foi: não sai de novo');
  await c.vender('zero', {}, { amount: 0, commissionAmount: 0 });
  const dura = await uma(c.db, "SELECT id FROM pixel_eventos WHERE motivo = 'sem_valor'");
  assert.equal((await c.post('pixels/evento', { id: dura.id })).status, 400, 'sem valor não sai nem na mão');
  assert.equal(c.compras().length, 1);
});

test('o que ficou do ensaio não sai depois de ligar, nem na mão', async () => {
  const c = await cenario({ modo: 'ensaio' });
  const [w, outra] = [await c.webhook('cakto'), await c.webhook('outra')];
  await c.girar(0);
  await c.pedir('POST', w.caminho, { corpo: cakto('A1') }); // esperando o extra
  await c.pedir('POST', outra.caminho, { corpo: { event: 'paid', id: 'z1', status: 'paid', amount: 2990, product: { name: 'Coisa' }, customer: MARIA, utm_source: 'FB', utm_campaign: UTMS.utm_campaign } });
  assert.deepEqual(await c.situacoes(), ['esperando', 'travado valor']);
  await c.mandar('pixels/modo', { id: c.id, modo: 'ligado', confirmado: true }, { agora: AGORA + MIN });
  const { id } = await uma(c.db, "SELECT id FROM pixel_eventos WHERE motivo = 'valor'");
  const r = await c.post('pixels/evento', { id }, {}, { agora: AGORA + 2 * MIN });
  assert.deepEqual([r.status, /antes de o pixel/.test((await r.json()).erro)], [400, true]);
  for (const n of [3, 4, 61, 62, 63]) await c.girar(n);
  assert.deepEqual([await c.situacoes(), c.m.pedidos.length], [['travado modo', 'travado valor'], 0]);
});

test('venda desfeita antes do envio não vai, e a reembolsada não vira compra nova', async () => {
  const c = await cenario();
  c.m.responder = () => ({ status: 503 });
  await c.vender('p1');
  assert.deepEqual(await c.situacoes(), ['esperando']);
  await c.pedir('POST', c.w.caminho, { corpo: wiven('TRANSACTION_REFUNDED', { client: MARIA }, { id: 'p1', status: 'REFUNDED' }), agora: AGORA + MIN / 2 });
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  await c.girar(60); await c.girar(61);
  assert.deepEqual([await c.situacoes(), c.m.eventos.length], [['travado desfeita'], 0]);
});

test('Meta fora do ar: espera, tenta de novo e manda uma vez, com a hora verdadeira da compra', async () => {
  const c = await cenario();
  await c.girar(0); // a procura de hora em hora já passou
  c.m.responder = () => new Error('sem rede');
  await c.vender('p1');
  const tentativas = async () => (await c.envios())[0].tentativas;
  assert.equal(await tentativas(), 1);
  await c.girar(0.5); assert.equal(await tentativas(), 1, 'ainda não deu o minuto');
  await c.girar(1); assert.equal(await tentativas(), 2);
  await c.girar(4); assert.equal(await tentativas(), 2);
  await c.girar(6); assert.equal(await tentativas(), 3);
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  await c.girar(36); await c.girar(37); await c.girar(200);
  assert.deepEqual([await c.situacoes(), c.m.eventos.length, c.m.eventos[0].event_id], [['enviado'], 1, 'wiven:p1']);
  assert.ok(c.m.eventos[0].event_time * 1000 <= AGORA);

  c.m.responder = () => ({ error: { code: 100, message: 'Invalid parameter', error_user_msg: 'Falta um dado.' } });
  await c.vender('p2', { client: { ...MARIA, email: 'outra@gmail.com' } });
  assert.deepEqual((await c.envios())[1], { evento: 'Purchase', chave: 'wiven:p2', situacao: 'falhou', motivo: null, tentativas: 1, detalhe: 'Falta um dado.' }, 'erro do conteúdo não adianta repetir');
});

test('IC com a Meta fora do ar: fica na fila e vai depois, uma vez só', async () => {
  const c = await cenario();
  await c.girar(0);
  c.m.responder = () => new Error('sem rede');
  await c.pagina('ic', { id: 'ida-ao-checkout-1' });
  assert.deepEqual((await c.envios()).map((e) => [e.situacao, e.tentativas, e.detalhe]), [['esperando', 1, 'A Meta não respondeu.']]);
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  await c.girar(0.5);
  assert.equal(c.m.eventos.length, 0, 'ainda não deu o minuto');
  await c.girar(1); await c.girar(2); await c.girar(30);
  assert.deepEqual([c.m.eventos.map((e) => [e.event_id, e.event_time]), await c.situacoes()], [[['ida-ao-checkout-1', AGORA / 1000]], ['enviado']]);
});

test('no mesmo instante: Pix gerado e pago viram uma venda e uma compra, e duas rotinas mandam uma vez só', async () => {
  const c = await cenario();
  await c.girar(0);
  const aviso = (evento, status) => c.pedir('POST', c.w.caminho, { corpo: wiven(evento, { client: MARIA, trackProps: UTMS }, { id: 'p1', status }) });
  await Promise.all([aviso('TRANSACTION_CREATED', 'PENDING'), aviso('TRANSACTION_PAID', 'COMPLETED'), aviso('TRANSACTION_PAID', 'COMPLETED')]);
  assert.deepEqual([await contar(c.db, 'vendas', "situacao = 'paga'"), await contar(c.db, 'vendas'), c.compras().length], [1, 1, 1]);
  assert.deepEqual((await c.pegar('notificacoes')).lista.map((n) => n.titulo), ['Venda aprovada! | Bordado']);
  c.m.responder = () => new Error('sem rede');
  await c.vender('p2', { client: { ...MARIA, email: 'outra@gmail.com' } });
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  await Promise.all([c.girar(1), c.girar(1), c.girar(1)]);
  assert.deepEqual(c.m.eventos.map((e) => e.event_id), ['wiven:p2']);
});

test('acesso vencido: a compra espera, você é avisado uma vez, e ela vai quando troca o código', async () => {
  const c = await cenario();
  c.m.responder = () => ({ error: { code: 190, message: 'Token vencido' } });
  await c.vender('p1');
  await c.vender('p2', { client: { ...MARIA, email: 'outra@gmail.com' } });
  assert.deepEqual(await c.situacoes(), ['esperando', 'esperando']);
  const avisos = (await c.pegar('notificacoes')).lista.filter((n) => n.tipo === 'pixel');
  assert.deepEqual([avisos.length, avisos[0].titulo], [1, 'O Pixel Bordado parou de receber']);
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  await c.mandar('pixels', { id: c.id, acesso: ACESSO.replace('ACESSO', 'NOVO') });
  await c.girar(0); await c.girar(0.9);
  assert.deepEqual([await c.situacoes(), c.compras().length, c.m.pedidos.at(-1).corpo.access_token.slice(0, 4)], [['enviado', 'enviado'], 2, 'NOVO']);
});

function cakto(id, extra = {}, cliente = MARIA) { return { event: 'purchase_approved', data: { id, refId: id, status: 'paid', amount: 10, createdAt: new Date(AGORA).toISOString(), paymentMethod: 'pix', product: { name: 'P ' + id }, customer: cliente, offer: { id: 'x' }, utm_source: 'FB', utm_campaign: UTMS.utm_campaign, ...extra } }; }
test('order bump em pedido separado: uma compra só, com o valor somado', async () => {
  const c = await cenario();
  const w = await c.webhook('cakto');
  const mandar = (corpo, n = 0) => c.pedir('POST', w.caminho, { corpo, agora: AGORA + n * MIN });
  await c.girar(0);
  await mandar(cakto('B1', { offer_type: 'orderbump', parent_order: 'A1', amount: 5 })); // o extra chega antes do principal
  await mandar(cakto('A1'));
  assert.equal(c.compras().length, 0, 'espera os extras chegarem');
  await c.girar(1); assert.equal(c.compras().length, 0);
  await c.girar(3); await c.girar(4);
  assert.deepEqual(c.compras().map((e) => [e.event_id, e.custom_data.value, e.custom_data.content_name]), [['cakto:A1', 15, 'P A1']]);
  // Extra atrasado: a compra já foi. Mandar mais uma contaria duas.
  await mandar(cakto('B2', { offer_type: 'orderbump', parent_order: 'A1', amount: 7 }), 10);
  for (const n of [11, 13, 14, 61, 62, 63, 64]) await c.girar(n);
  assert.deepEqual([c.compras().length, (await c.situacoes()).at(-1)], [1, 'travado extra']);
  // Duas pessoas com o mesmo código de pedido são duas compras.
  await mandar(cakto('B3', { offer_type: 'orderbump', parent_order: 'A1', amount: 9 }, { ...MARIA, email: 'joana@gmail.com', phone: '21988880000' }), 65);
  await c.girar(66); await c.girar(68); await c.girar(69);
  assert.deepEqual(c.compras().slice(1).map((e) => [e.event_id, e.custom_data.value]), [['cakto:B3', 9]]);
});

test('upsell minutos depois: a compra não vai de novo, e as próximas não passam a esperar', async () => {
  const c = await cenario({ eventos: ['Purchase', 'AddPaymentInfo'] });
  const upsell = (tx, minuto, situacao = 'COMPLETED') => c.pedir('POST', c.w.caminho, { agora: AGORA + minuto * MIN, corpo: wiven(situacao === 'PENDING' ? 'TRANSACTION_CREATED' : 'TRANSACTION_PAID', { client: MARIA, orderItems: [{ price: 27.9, product: { id: 'u', name: 'Upsell' } }] }, { id: tx, status: situacao, amount: 27.9, createdAt: new Date(AGORA + 3 * MIN).toISOString() }) });
  await c.vender('f1');
  await upsell('u1', 3, 'PENDING'); await upsell('u1', 6);
  assert.deepEqual((await c.envios()).map((e) => [e.evento, e.chave, e.situacao, e.motivo]), [['Purchase', 'wiven:f1', 'enviado', null], ['Purchase', 'wiven:u1', 'travado', 'extra']]);
  assert.equal(await contar(c.db, 'ajustes', "chave LIKE 'separa:%'"), 0);
  await c.vender('f2', { client: { name: 'Ana', email: 'ana.lima@gmail.com', phone: '21988880000' } });
  assert.deepEqual(c.compras().map((e) => e.event_id), ['wiven:f1', 'wiven:f2']);
});

test('upsell que foi sozinho não soma de novo na compra principal', async () => {
  const c = await cenario();
  const [front, upsell] = [['f', 'Front', 0], ['u', 'Upsell', 2]].map(([id, name, n]) => [id, { orderItems: [{ price: 10, product: { id, name } }] }, { amount: 10, createdAt: new Date(AGORA + n * MIN).toISOString() }]);
  await c.vender(...upsell, AGORA + 3 * MIN);
  await c.vender(...front, AGORA + 4 * MIN);
  assert.equal((await uma(c.db, 'SELECT COUNT(DISTINCT grupo) AS n FROM vendas')).n, 1);
  assert.deepEqual(c.compras().map((e) => [e.event_id, e.custom_data.value]), [['wiven:u', 10], ['wiven:f', 10]]);
});

test('visita que é só palpite não empresta os dados de uma pessoa para outra', async () => {
  const c = await cenario();
  await c.pagina('ic', { o: 'OFERTA1' }, { agora: Date.parse('2026-12-24T13:58:00Z') });
  await c.vender('p1', { trackProps: {}, checkoutUrl: undefined });
  assert.equal((await uma(c.db, "SELECT via FROM vendas WHERE id = 'wiven:p1'")).via, 'provavel');
  const [e] = c.compras();
  assert.deepEqual(['external_id', 'fbc', 'fbp', 'client_ip_address', 'client_user_agent'].filter((k) => k in e.user_data), []);
  assert.deepEqual([e.user_data.em, e.event_source_url], [[sha('maria.dores@gmail.com')], 'https://loja.test/']);
  // Sabendo quem é, vão os dados dela, e não os de quem também passou pela página.
  const dela = FBP.replace('123456789012', '987654321098');
  await c.pagina('visita', { v: 'visitante-02', fbp: dela, fbc: null }, { agora: Date.parse('2026-12-24T13:50:00Z') });
  await c.vender('p2', { trackProps: { sck: 'cl-visitante-02' } });
  assert.deepEqual([c.compras()[1].user_data.external_id, c.compras()[1].user_data.fbp], [[sha('visitante-02')], dela]);
});

test('e-mail que serve para todo mundo sai do envio depois do terceiro nome', async () => {
  const c = await cenario();
  for (const [i, nome] of ['Ana Lima', 'Bia Reis', 'Caio Melo', 'Davi Luz'].entries()) await c.vender('p' + i, { client: { name: nome, email: 'loja.vendas@gmail.com', phone: '1199999001' + i } });
  assert.deepEqual(c.compras().map((e) => 'em' in e.user_data), [true, true, false, false]);
  assert.ok(c.compras().every((e) => e.user_data.ph));
});

test('cada oferta com o seu pixel: venda de outra oferta ou sem oferta não vai', async () => {
  const c = await cenario();
  await c.girar(0);
  await c.vender('p1', { trackProps: { utm_source: 'FB', utm_campaign: 'outra coisa|120000000000000099' }, orderItems: [{ price: 29.9, product: { name: 'Produto Z' } }] });
  assert.deepEqual([await contar(c.db, 'pixel_eventos'), (await c.pegar('pixels')).sem_dash], [0, 1], 'a tela conta quantas ficaram sem oferta');
  await c.mandar('dashboards', { nome: 'Outra', contas: ['1'], palavras: ['outra'] });
  await c.mandar('dashboards/produto', { nome: 'Produto Z', dash_id: 'bordado' }); // você diz de quem é: entra na próxima procura
  await c.girar(61); await c.girar(63);
  assert.deepEqual(c.compras().map((e) => e.event_id), ['wiven:p1']);
  // Venda de antes de ligar o pixel já foi mandada por outra ferramenta.
  await c.mandar('pixels/modo', { id: c.id, modo: 'desligado' });
  await c.vender('p2', { client: { ...MARIA, email: 'dois@gmail.com' } }, {}, AGORA + 70 * MIN);
  await c.mandar('pixels/modo', { id: c.id, modo: 'ligado', confirmado: true }, { agora: AGORA + 80 * MIN });
  for (const n of [125, 126, 127, 190, 191]) await c.girar(n);
  assert.equal(c.compras().length, 1);
});

test('servidor caiu entre guardar e mandar: a procura de hora em hora acha a compra', async () => {
  const c = await cenario();
  await c.vender('p1');
  await rodar(c.db, 'DELETE FROM pixel_eventos');
  c.m.eventos.length = 0;
  await c.girar(10); await c.girar(11); await c.girar(12); await c.girar(75); await c.girar(76);
  assert.deepEqual(c.compras().map((e) => [e.event_id, e.custom_data.value]), [['wiven:p1', 29.9]]);
});

test('página: IC sai uma vez, visita só soma, e o navegador recebe o mesmo código', async () => {
  const c = await cenario();
  const v = await c.pagina('visita', { id: 'chegada-0001' });
  assert.deepEqual([v.status, v.corpo], [200, { x: [[NUMERO, ['PageView', 'ViewContent', 'InitiateCheckout']]] }]);
  await c.pagina('visita', { id: 'chegada-0001' });
  await c.pagina('viu', { id: 'chegada-0001' }); await c.pagina('viu', { id: 'chegada-0001' });
  for (let i = 0; i < 3; i++) await c.pagina('ic', { id: 'ida-ao-checkout-1' });
  assert.deepEqual(c.m.eventos.map((e) => [e.event_name, e.event_id]), [['PageView', 'chegada-0001'], ['ViewContent', 'chegada-0001-v'], ['InitiateCheckout', 'ida-ao-checkout-1']]);
  assert.deepEqual(c.m.eventos.at(-1), { event_name: 'InitiateCheckout', event_time: AGORA / 1000, event_id: 'ida-ao-checkout-1', action_source: 'website', event_source_url: 'https://loja.test/oferta',
    user_data: { external_id: [sha(VISITANTE)], client_ip_address: '203.0.113.9', client_user_agent: CELULAR, fbp: FBP, fbc: FBC } });
  assert.deepEqual([await contar(c.db, 'pixel_eventos'), await contar(c.db, 'pixel_dia')], [1, 3], 'visita não ocupa linha própria');

  await c.mandar('pixels', { id: c.id, navegador: false });
  assert.equal((await c.pagina('visita', { id: 'chegada-0002' })).corpo, null, 'só pelo servidor');
  await c.mandar('pixels', { id: c.id, navegador: true });
  const antes = c.m.eventos.length;
  assert.equal((await c.pagina('visita', { id: 'chegada-0003', x: ['utmify'] })).corpo, null);
  assert.equal((await c.pagina('visita', { id: 'chegada-0004', x: [NUMERO] })).corpo, null, 'o mesmo pixel já está posto na página');
  assert.equal(c.m.eventos.length, antes, 'com outra ferramenta na página, nada sai daqui');
  assert.equal((await c.pagina('visita', { id: 'chegada-0005', x: ['555000111222'] })).status, 200, 'pixel de outro número não atrapalha');
  // As telas mostram quem mais está na página. Tirou o código de lá? O aviso some sozinho, mas só com a página já carregada.
  const vistos = async () => Object.keys((await c.pegar('pagina')).outros['loja.test']).sort().join();
  assert.equal(await vistos(), [NUMERO, '555000111222', 'utmify'].sort().join());
  await c.pagina('visita', { id: 'chegada-0008', x: [] });
  assert.equal(await vistos(), [NUMERO, '555000111222', 'utmify'].sort().join(), 'na chegada a página ainda está carregando');
  await c.pagina('viu', { id: 'chegada-0008', x: ['utmify'] });
  assert.equal(await vistos(), 'utmify');
  await c.pagina('ic', { id: 'ida-sem-ninguem', x: [] });
  assert.equal(await vistos(), '');
  assert.deepEqual((await c.pegar('pagina')).pixels.map((x) => [x.numero, x.modo, x.livre]), [[NUMERO, 'ligado', 0]]);

  const n = c.m.eventos.length; // script da Geral e visita sem anúncio conhecido: não dá para saber o pixel
  await c.pagina('visita', { id: 'chegada-0006', c: await codigoDe(c.db), u: {} }, { site: 'outra.test' });
  assert.equal(c.m.eventos.length, n);
  assert.equal((await c.pagina('visita', { id: 'chegada-0007', c: undefined }, { site: 'intruso.test' })).status, 403);
});

test('com o pixel desligado nada sobre a pessoa é guardado', async () => {
  const c = await cenario({ modo: 'desligado' });
  await c.pagina('visita'); await c.pagina('ic'); await c.vender('p1');
  assert.deepEqual([await contar(c.db, 'visitantes'), await contar(c.db, 'contatos'), await contar(c.db, 'pixel_eventos'), await contar(c.db, 'eventos')], [0, 0, 0, 2]);
});

test('cadastro: número repetido, acesso pela metade, oferta não dita e ligar sem confirmar são recusados', async () => {
  const c = await cenario({ modo: 'ensaio' });
  const recusado = async (corpo, texto, rota = 'pixels', status = 400) => { const r = await c.post(rota, corpo); assert.deepEqual([r.status, texto.test((await r.json()).erro)], [status, true], JSON.stringify(corpo)); };
  await recusado({ numero: NUMERO, dash_id: 'bordado' }, /já está cadastrado em Bordado/);
  await recusado({ numero: '999', dash_id: 'bordado' }, /só números/);
  await recusado({ numero: '9999999999', dash_id: 'bordado', acesso: 'curto' }, /inteiro/);
  await recusado({ numero: '9999999999' }, /oferta/);
  await recusado({ numero: '9999999999', dash_id: 'nenhuma' }, /não existe/);
  await recusado({ id: c.id, modo: 'ligado' }, /Confirme/, 'pixels/modo', 409);
  await recusado({ id: c.id, modo: 'turbo' }, /Escolha/, 'pixels/modo');
  await c.mandar('pixels', { id: c.id, eventos: [] });
  await recusado({ id: c.id, modo: 'ligado', confirmado: true }, /o que este pixel/, 'pixels/modo');
  assert.equal((await c.pegar('pixels')).pixels[0].modo, 'ensaio');
  await recusado({ numero: '9999999999', dash_id: null }, /misturaria/);
  await recusado({ id: c.id, dash_id: null }, /misturaria/);
  assert.deepEqual((await c.pegar('pixels')).pixels.map((x) => x.dash_id), ['bordado'], 'cada pixel é de uma oferta');
});

test('trocar o número ou a oferta não manda para o pixel novo o que era do antigo', async () => {
  const c = await cenario();
  c.m.responder = () => new Error('sem rede');
  await c.vender('p1');
  await c.mandar('pixels', { id: c.id, numero: '9876543210' });
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  for (const n of [60, 61, 62]) await c.girar(n);
  assert.deepEqual([await c.situacoes(), c.m.eventos.length], [['travado modo'], 0]);
});

const estatistica = (n) => (u) => (u.pathname.endsWith('/stats') ? { data: u.searchParams.get('event_source') === 'SERVER_ONLY' ? [{ data: [{ value: 'Purchase', count: n }, { value: 'PageView', count: 90 }] }] : [] }
  : u.pathname.endsWith('/dataset_quality') ? { web: [{ event_name: 'Purchase', event_match_quality: { composite_score: 9.3, match_key_feedback: [{ identifier: 'email', coverage: { percentage: 100 } }] } }, { event_name: 'X' }] } : { data: [] });
test('conferência: mostra a nota da Meta e compara as compras do dia; avisa quando sobra compra lá', async () => {
  const c = await cenario();
  await c.vender('p1');
  c.m.ler = estatistica(1);
  const r = await c.pegar('pixels/conferir?id=' + c.id);
  assert.deepEqual([r.erro, r.nota], [null, { Purchase: { nota: 9.3, campos: { email: 100 } } }]);
  assert.deepEqual(r.dias[0], { dia: HOJE, vendas: 1, meta: 1, enviado: 1, ensaio: 0, travado: 0, falhou: 0, esperando: 0 });
  assert.equal((await c.pegar('pixels')).pixels[0].nota.Purchase.nota, 9.3);
  await c.girar(120);
  const avisos = async () => (await c.pegar('notificacoes')).lista.filter((n) => n.titulo.startsWith('Compras a mais'));
  assert.equal((await avisos()).length, 0, 'bateu: silêncio');
  c.m.ler = estatistica(6);
  await c.girar(190); await c.girar(260);
  assert.deepEqual((await avisos()).map((n) => n.texto), ['Hoje, até as 15h, o pixel recebeu 6 compras e daqui saíram 1. Outra ferramenta ainda está mandando: desligue lá ou aqui.']);
  c.m.ler = () => ({ error: { code: 200, message: 'sem permissão' } });
  const falhou = await c.pegar('pixels/conferir?id=' + c.id);
  assert.ok(falhou.erro && falhou.dias[0].vendas === 1 && falhou.nota.Purchase, 'sem a Meta, mostra o que é nosso e a última nota');
});

test('apagar a dashboard não solta a taxa, a regra e o pixel dela para as outras ofertas', async () => {
  const c = await cenario();
  await c.mandar('taxas', { tipo: 'taxa', nome: 'Só dela', pct: 10, dash_id: 'bordado' });
  await c.mandar('regras', { nome: 'Só dela', dash_id: 'bordado', regra: { nivel: 'campanha', alvo: {}, periodo: 'hoje', cada: 30, limite: 1, condicoes: [{ metrica: 'custo', op: 'maior', valor: 5000 }], acao: { tipo: 'pausar' } } });
  c.m.responder = () => new Error('sem rede');
  await c.vender('p1');
  await c.mandar('dashboards/apagar', { id: 'bordado' });
  assert.deepEqual([await contar(c.db, 'taxas'), await contar(c.db, 'regras', 'ativa = 1'), await contar(c.db, 'pixels', "modo <> 'desligado'"), await contar(c.db, 'pixel_eventos', 'quando IS NOT NULL')], [0, 0, 0, 0]);
  c.m.responder = () => ({ events_received: 1 });
  c.m.eventos.length = 0;
  await c.vender('p2');
  for (const n of [60, 61]) await c.girar(n);
  assert.equal(c.m.eventos.length, 0);
});

test('integrações por dashboard: cada uma só vê os seus pixels, páginas e testes, e nada se mistura', async () => {
  const c = await cenario();
  await conta(c.db, '2');
  await objeto(c.db, '120000000000000009', 'campanha', '2', 'horta | teste');
  const { id: horta } = await c.mandar('dashboards', { nome: 'Horta', contas: ['2'] });
  c.m.ler = (u) => ({ data: u.pathname.endsWith('/adspixels') ? [{ id: u.pathname.includes('act_2') ? '2222222222' : '1111111111', name: 'Pixel' }] : [] });
  const achados = async (dash) => (await c.pegar('pixels/lista' + (dash ? '?dash=' + dash : ''))).achados.map((x) => x.numero).sort();
  assert.deepEqual([await achados(), await achados('bordado'), await achados(horta)], [['1111111111', '2222222222'], ['1111111111'], ['2222222222']], 'só os das contas dela');

  const DELA = { ...UTMS, utm_campaign: 'horta | teste|120000000000000009' };
  await c.mandar('pixels/modo', { id: (await c.mandar('pixels', { nome: 'Pixel Horta', numero: '2222222222', acesso: ACESSO, dash_id: horta })).id, modo: 'ligado', confirmado: true });
  const foi = async (fazer) => { const n = c.m.pedidos.length; await fazer(); return c.m.pedidos.slice(n).map((p) => /\/(\d+)\/events/.exec(p.url)[1]); };
  let n = 0;
  const [daHorta, daGeral] = [await codigoDe(c.db, horta), await codigoDe(c.db)];
  const visita = (u, x = {}, site = 'loja.test') => foi(() => c.pagina('visita', { id: 'porta-000' + ++n, u, ...x }, { site }));
  assert.deepEqual([await visita(UTMS), await visita({}), await visita(DELA)], [[NUMERO], [NUMERO], [NUMERO]], 'quem diz a oferta é o código da página, até na visita sem anúncio');
  assert.deepEqual([await visita(UTMS, { c: undefined }), await visita({}, { c: undefined })], [[NUMERO], [NUMERO]], 'página com o script antigo, de um endereço de uma oferta só');

  // O mesmo endereço nas duas ofertas: cada página com o código dela. No script antigo, sem código, quem diz é o anúncio de cada visita.
  assert.deepEqual(await visita({}, { c: daHorta }), ['2222222222']);
  assert.deepEqual((await c.pegar('pagina')).sites, [{ site: 'loja.test', dash_id: 'bordado' }, { site: 'loja.test', dash_id: horta }]);
  assert.deepEqual([await visita({}), await visita(UTMS, { c: daHorta })], [[NUMERO], ['2222222222']]);
  assert.deepEqual([await visita(UTMS, { c: undefined }), await visita(DELA, { c: undefined }), await visita({}, { c: undefined })], [[NUMERO], ['2222222222'], []], 'e a visita que não diz de onde veio não vai para pixel nenhum');

  // Script da Geral: também é o anúncio que diz.
  assert.deepEqual([await visita(UTMS, { c: daGeral }, 'nova.test'), await visita(DELA, { c: daGeral }, 'nova.test'), await visita({}, { c: daGeral }, 'nova.test')], [[NUMERO], ['2222222222'], []]);

  // As últimas da lista são só as dela.
  await c.vender('p1');
  await c.vender('p2', { trackProps: DELA });
  const ultimos = async (dash) => (await c.pegar('pixels' + (dash ? '?dash=' + dash : ''))).ultimos.map((u) => u.nome).sort();
  assert.deepEqual([await ultimos(), await ultimos('bordado'), await ultimos(horta)], [['Pixel Bordado', 'Pixel Horta'], ['Pixel Bordado'], ['Pixel Horta']]);

  // O teste de página de uma não aparece na outra.
  const real = c.env.BUSCAR;
  c.env.BUSCAR = async (u, op) => (String(u).startsWith('https://loja.com.br') ? new Response('<html></html>') : real(u, op));
  await c.mandar('testar', { endereco: 'https://loja.com.br', dash: horta });
  const teste = async (dash) => Boolean((await c.pegar('teste' + (dash ? '?dash=' + dash : ''))).teste);
  assert.deepEqual([await teste(), await teste(horta), await teste('bordado')], [true, true, false]);

  // Apagar a dashboard: a página dela continua contando na Geral, e a que também é de outra oferta fica só na outra.
  await visita({}, { c: daHorta }, 'horta.test');
  await c.mandar('dashboards/apagar', { id: horta });
  assert.deepEqual((await c.pegar('pagina')).sites, [{ site: 'loja.test', dash_id: 'bordado' }, { site: 'nova.test', dash_id: null }, { site: 'horta.test', dash_id: null }]);
  const antes = await contar(c.db, 'eventos');
  assert.deepEqual([await visita(UTMS, { c: daHorta }, 'horta.test'), await contar(c.db, 'eventos')], [[NUMERO], antes + 1], 'o código dela já não existe, mas a página é reconhecida pelo endereço');
});
