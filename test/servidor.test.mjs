import assert from 'node:assert/strict';
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { test } from 'node:test';
import { novoConvite } from '../nuvem.mjs';
import { ligar } from '../local.mjs';
import config from '../src/rotas-config.js';
import painel from '../src/rotas-painel.js';
import { linhas, preparar, rodar, uma } from '../src/banco.js';
import { anotarEvento } from '../src/pagina.js';
import { AGORA, ambiente, antiga, CELULAR, codigoDe, conta, contar, gastar, HOJE, objeto, TOKEN, UTMS, wiven } from './apoio.mjs';

const evento = (extra = {}) => ({ id: 'evento-0001', v: 'visitante-01', t: 'ic', p: '/', o: 'OFERTA1', b: 'Adquirir', m: 1,
  u: { utm_source: 'FB', utm_campaign: 'c|120000000000000001', utm_medium: 'j|120000000000000002', utm_content: 'a|120000000000000003' }, ...extra });
const paga = (extra = {}, t = {}) => wiven('TRANSACTION_PAID', { trackProps: UTMS, ...extra }, { status: 'COMPLETED', ...t });

test('visita: só entra com um código nosso, uma vez, e robô não conta', async () => {
  const a = await ambiente();
  const c = await codigoDe(a.db);
  const mandar = (corpo, cabecalhos = {}) => a.pedir('POST', '/e', { corpo, cabecalhos: { origin: 'https://loja.test', 'user-agent': CELULAR, ...cabecalhos } });
  for (const ruim of [undefined, 'codigo-de-outro', "' OR 1=1", '', 7, [c], c.toUpperCase() + 'A']) assert.equal((await mandar(evento({ c: ruim }))).status, 403, String(ruim));
  assert.equal(await contar(a.db, 'eventos'), 0);
  assert.deepEqual((await a.pegar('pagina')).sites, [], 'endereço de fora também não entra na lista');
  assert.equal((await mandar(evento({ c }))).status, 204, 'não precisa liberar nada antes');
  assert.equal((await mandar(evento({ c }))).status, 204);
  assert.deepEqual((await a.pegar('pagina')).sites, [{ site: 'loja.test', dash_id: null }], 'a página entra sozinha, uma vez');
  assert.equal((await mandar(evento({ id: 'evento-0002' }), { origin: 'https://outro.test' })).status, 403);
  assert.equal((await mandar(evento({ id: 'evento-0003' }), { origin: 'https://loja.test.golpe.com' })).status, 403);
  for (const origin of ['null', '', 'nada']) assert.equal((await mandar(evento({ id: 'evento-0009', c }), { origin })).status, 403, 'pedido sem endereço: ' + origin);
  for (const origin of ['http://localhost:3000', 'http://127.0.0.1:5500', 'http://192.168.0.7', 'http://[::1]:80']) assert.equal((await mandar(evento({ id: 'evento-0008', c }), { origin })).status, 403, 'página aberta no computador de quem a monta: ' + origin);
  assert.equal((await mandar(evento({ id: 'evento-0004', c }), { 'user-agent': 'facebookexternalhit/1.1' })).status, 204);
  for (const t of ['visita', 'ic']) for (const ip of ['2a03:2880:11ff:8::', '2A03:2887:ff00::1']) assert.equal((await mandar(evento({ id: 'robo-da-meta-' + t, t, c }), { 'cf-connecting-ip': ip })).status, 204, 'robô da Meta: ' + ip);
  const deRede = (id, rede, ip) => anotarEvento(a.env, evento({ id, c }), { origemDoPedido: 'https://loja.test', navegador: CELULAR, ip, rede }, Date.now());
  await deRede('robo-da-meta-2', 32934, '31.13.127.1');
  assert.equal(await contar(a.db, 'eventos'), 1, 'nada da rede da Meta entra');
  await deRede('gente-0001', 28573, '2804:14d:7e2::1');
  assert.equal(await contar(a.db, 'eventos'), 2, 'quem vem de operadora entra');
  await a.db.prepare("DELETE FROM eventos WHERE id = 'gente-0001'").run();
  assert.equal((await a.pedir('GET', '/e')).status, 405);
  for (const ruim of [evento({ t: 'compra' }), evento({ id: 'x' }), evento({ v: '<b>' }), evento({ id: ['evento-0001'] }), evento({ v: { a: 1 } }), evento({ t: ['ic'] }), 'texto solto', '[]', 'null']) assert.equal((await mandar(ruim)).status, 400);
  assert.equal((await mandar(evento({ id: 'evento-0005', p: 'x'.repeat(7000) }))).status, 413);
  const guardados = await linhas(a.db, 'SELECT * FROM eventos');
  assert.equal(guardados.length, 1);
  assert.deepEqual([guardados[0].anuncio_id, guardados[0].oferta, guardados[0].fonte, guardados[0].aparelho], ['120000000000000003', 'OFERTA1', 'FB', 'celular']);
  assert.equal(await contar(a.db, 'visitantes'), 0, 'sem pixel ligado, nada sobre o aparelho é guardado');
  assert.equal((await mandar(evento({ id: 'evento-0006' }))).status, 204, 'depois de vista uma vez, a página é reconhecida até sem o código');
  assert.equal(await contar(a.db, 'eventos'), 2);
});

test('webhook: chave certa registra, chave errada nem existe, desligado não grava', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  assert.match(w.caminho, /^\/w\/[0-9a-f]{40}$/);
  const mandar = (corpo, c = w.caminho) => a.pedir('POST', c, { corpo });
  for (const c of ['/w/', '/w/errada', w.caminho + 'a', w.caminho.slice(0, -1), '/w/' + '0'.repeat(40)]) assert.equal((await mandar(paga(), c)).status, 404, c);
  assert.equal(await contar(a.db, 'vendas'), 0);
  assert.equal((await mandar(paga())).status, 200);
  assert.equal((await mandar('isto não é um aviso')).status, 200, 'a plataforma não pode ficar repetindo por causa de um aviso ruim');
  assert.equal((await mandar('x'.repeat(300_001))).status, 413);
  assert.equal((await (await mandar({ event: 'SESSION_CREATED' })).json()).lido, 'ignorado');
  assert.equal((await a.pedir('GET', w.caminho)).status, 200, 'plataforma conferindo se o endereço existe');
  assert.equal((await uma(a.db, 'SELECT anuncio_id FROM vendas')).anuncio_id, '120000000000000003');
  const { avisos } = await a.pegar('avisos');
  assert.deepEqual(avisos.map((x) => [x.evento, x.tipo, x.tem_utm]), [['SESSION_CREATED', 'ignorado', null], [null, 'erro', null], ['TRANSACTION_PAID', 'venda', 1]]);
  const copia = await (await a.get('aviso?id=1')).text();
  assert.ok(!copia.includes('fulano@') && !copia.includes('segredo') && copia.includes('Produto A'));
  await a.mandar('webhooks', { id: w.id, ativo: false });
  assert.equal((await mandar(paga({}, { id: 'tx9' }))).status, 200);
  assert.equal(await contar(a.db, 'vendas'), 1);
  await a.mandar('webhooks/apagar', { id: w.id });
  assert.equal((await mandar(paga())).status, 404);
  assert.equal(await contar(a.db, 'vendas'), 1, 'apagar o webhook não apaga as vendas');
});

test('webhook com código: aceita o código escrito e a assinatura, recusa o resto', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven', { codigo: 'segredo' });
  assert.equal((await a.pedir('POST', w.caminho, { corpo: paga() })).status, 200);
  assert.equal((await a.pedir('POST', w.caminho, { corpo: paga({ token: 'outro' }) })).status, 401);
  assert.equal((await a.pedir('POST', w.caminho, { corpo: paga({ token: undefined }) })).status, 401);
  // Kiwify: HMAC-SHA1 do corpo cru no endereço, com o exemplo publicado por ela.
  const k = await a.webhook('kiwify', { codigo: 'kiwify-token-de-teste' });
  const corpo = '{"order_id":"9b1c2d3e-0000-4000-8000-000000000001","order_status":"paid","webhook_event_type":"order_approved"}';
  assert.equal((await a.pedir('POST', k.caminho + '?signature=bf18f352a4f981b91dfa3f6d8742a81080ab8c86', { corpo })).status, 200);
  assert.equal((await a.pedir('POST', k.caminho + '?signature=bf18f352a4f981b91dfa3f6d8742a81080ab8c87', { corpo })).status, 401);
  // Stripe: data + corpo, com a data dentro do cabeçalho.
  const s = await a.webhook('stripe', { codigo: 'whsec_teste' });
  const st = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', amount_total: 2990, currency: 'brl', payment_status: 'paid' } } });
  const v1 = createHmac('sha256', 'whsec_teste').update('1766588400.' + st).digest('hex');
  assert.equal((await a.pedir('POST', s.caminho, { corpo: st, cabecalhos: { 'stripe-signature': `t=1766588400,v1=${v1}` } })).status, 200);
  assert.equal((await a.pedir('POST', s.caminho, { corpo: st, cabecalhos: { 'stripe-signature': `t=1766588401,v1=${v1}` } })).status, 401);
  // Shopify: HMAC-SHA256 em base64 no cabeçalho.
  const sh = await a.webhook('shopify', { codigo: 'chave-loja' });
  const pedido = JSON.stringify({ id: 1, total_price: '29.90', currency: 'BRL', financial_status: 'paid' });
  assert.equal((await a.pedir('POST', sh.caminho, { corpo: pedido, cabecalhos: { 'x-shopify-topic': 'orders/paid', 'x-shopify-hmac-sha256': createHmac('sha256', 'chave-loja').update(pedido).digest('base64') } })).status, 200);
  const tela = await a.pegar('webhooks');
  assert.ok(tela.webhooks.every((x) => x.tem_codigo === 1) && !/segredo|kiwify-token|whsec|chave-loja/.test(JSON.stringify(tela)), 'o código nunca volta para a tela');
});

test('webhook: formulário, multipart, endereço com parâmetros e aviso cifrado', async () => {
  const a = await ambiente();
  const w = await a.webhook('outra');
  const mandar = (o, c = w.caminho) => a.pedir('POST', c, o);
  await mandar({ corpo: new URLSearchParams({ 'venda[codigo]': 'F1', 'venda[status]': 'Aprovada', 'venda[valor]': '29,90', 'produto[nome]': 'Curso F' }) });
  const fd = new FormData();
  for (const [k, v] of Object.entries({ order_id: 'F2', status: 'paid', amount: '19.90', product_name: 'Curso M' })) fd.append(k, v);
  await mandar({ corpo: fd });
  await a.pedir('GET', w.caminho + '?' + new URLSearchParams({ order_id: 'F3', status: 'approved', amount: '9.90', product_name: 'Curso G' }));
  assert.deepEqual(await linhas(a.db, 'SELECT id, situacao, bruto, produto FROM vendas ORDER BY id'), [
    { id: 'outra1:F1', situacao: 'paga', bruto: 2990, produto: 'Curso F' }, { id: 'outra1:F2', situacao: 'paga', bruto: 1990, produto: 'Curso M' }, { id: 'outra1:F3', situacao: 'paga', bruto: 990, produto: 'Curso G' }]);
  const cb = await a.webhook('clickbank', { codigo: 'SEGREDO' });
  const cifrar = (segredo) => { const iv = randomBytes(16); const c = createCipheriv('aes-256-cbc', createHash('sha1').update(segredo).digest('hex').slice(0, 32), iv);
    return { iv: iv.toString('base64'), notification: c.update(JSON.stringify({ transactionType: 'SALE', receipt: 'CB1', totalOrderAmount: 47.5, currency: 'BRL', transactionTime: '2026-12-24T12:00:00Z', lineItems: [{ productTitle: 'Guide', accountAmount: 30.2 }] }), 'utf8', 'base64') + c.final('base64') }; };
  await mandar({ corpo: cifrar('ERRADO') }, cb.caminho);
  assert.equal(await contar(a.db, 'vendas', "plataforma = 'clickbank'"), 0);
  await mandar({ corpo: cifrar('SEGREDO') }, cb.caminho);
  assert.deepEqual(await uma(a.db, "SELECT situacao, bruto, produto FROM vendas WHERE plataforma = 'clickbank'"), { situacao: 'paga', bruto: 4750, produto: 'Guide' });
});

test('modo teste do webhook: aparece no aviso e não vira venda', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  await a.mandar('webhooks', { id: w.id, teste: true });
  assert.equal((await (await a.pedir('POST', w.caminho, { corpo: paga() })).json()).lido, 'teste');
  assert.equal(await contar(a.db, 'vendas'), 0);
  await a.pedir('POST', w.caminho, { corpo: paga({}, { id: 'tx2' }), agora: AGORA + 11 * 60e3 });
  assert.equal(await contar(a.db, 'vendas'), 1, 'depois de 10 minutos volta sozinho ao normal');
  for (let de = 0; de !== null;) de = (await a.mandar('aviso/reler', { webhook: w.id, depois_de: de })).ultimo;
  assert.deepEqual((await linhas(a.db, 'SELECT id FROM vendas')).map((v) => v.id), ['wiven:tx2'], 'reler não transforma o teste em venda');
});

test('arrumação da dashboard: o computador e o celular guardam cada um a sua, e a lista antiga vale para os dois', async () => {
  const a = await ambiente();
  const { id } = await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: [] });
  const ver = async () => { const i = await a.pegar('inicio'); return [i.cartoes_geral, i.celular_geral, i.dashboards[0].cartoes, i.dashboards[0].cartoes_celular]; };
  assert.deepEqual(await ver(), [null, null, null, null]);
  await rodar(a.db, "INSERT INTO ajustes (chave, valor) VALUES ('cartoes_geral', '[\"roi\"]')");
  await rodar(a.db, "UPDATE dashboards SET cartoes = '[\"cpm\"]'");
  assert.deepEqual(await ver(), [['roi'], ['roi'], ['cpm'], ['cpm']], 'o que já estava salvo continua aparecendo');
  await a.mandar('dashboards/cartoes', { onde: 'computador', cartoes: ['lucro:4', 'roi:12'] });
  assert.deepEqual(await ver(), [['lucro:4', 'roi:12'], ['roi'], ['cpm'], ['cpm']], 'arrumar no computador não mexe no celular nem nas outras');
  await a.mandar('dashboards/cartoes', { onde: 'celular', cartoes: ['roi:12'] });
  await a.mandar('dashboards/cartoes', { dash: id, onde: 'celular', cartoes: ['lucro:6'] });
  assert.deepEqual(await ver(), [['lucro:4', 'roi:12'], ['roi:12'], ['cpm'], ['lucro:6']]);
  await a.mandar('dashboards/cartoes', { dash: id, onde: 'computador', cartoes: [] });
  assert.deepEqual((await ver())[2], [], 'vazio é o padrão');
  const copia = await a.mandar('dashboards', { nome: 'Outra', copiar: id });
  assert.deepEqual((await a.pegar('inicio')).dashboards.find((d) => d.id === copia.id).cartoes_celular, ['lucro:6'], 'a cópia leva a arrumação');
});

test('aviso de venda: nome da dashboard no título, o que o cliente pagou embaixo, e a Geral com o nome que você der', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  let n = 0;
  const vender = async () => { await a.pedir('POST', w.caminho, { corpo: wiven('TRANSACTION_PAID', {}, { id: 'a' + ++n }), agora: AGORA + n }); const { titulo, texto } = await a.pegar('notificacoes/ultima'); return [titulo, texto]; };
  assert.deepEqual(await vender(), ['Venda aprovada! | Geral', 'Valor: R$ 29,90'], 'produto que não é de nenhuma');
  assert.equal((await a.pegar('inicio')).nome_geral, null);
  await a.mandar('dashboards', { id: 'geral', nome: '  Tudo   junto ' });
  assert.deepEqual([(await a.pegar('inicio')).nome_geral, await contar(a.db, 'dashboards')], ['Tudo junto', 0], 'muda só o nome, sem criar outra');
  assert.deepEqual(await vender(), ['Venda aprovada! | Tudo junto', 'Valor: R$ 29,90']);
  assert.equal((await a.post('dashboards', { id: 'geral', nome: ' ' })).status, 400);
  const { id } = await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: ['Produto'] });
  assert.equal(id, 'bordado');
  assert.deepEqual(await vender(), ['Venda aprovada! | Bordado', 'Valor: R$ 29,90']);
  await a.mandar('notificacoes', { paga: true, valor: 'liquido', produto: true, dashboard: false });
  assert.deepEqual(await vender(), ['Venda aprovada!', 'Valor: R$ 27,35\nProduto A']);
});

test('você escolhe de quais dashboards vem aviso: a marcada chega com o nome dela, o resto com o da Geral, e uma vez só', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  await a.mandar('dashboards', { id: 'geral', nome: '@tudo' });
  for (const [nome, palavra] of [['Bordado', 'Bordado'], ['Croche', 'Croche']]) await a.mandar('dashboards', { nome, contas: [palavra], palavras: [palavra] });
  let n = 0;
  const avisos = async (dashboards) => {
    const { preferencias } = await a.mandar('notificacoes', { paga: true, valor: 'bruto', dashboard: true, dashboards }).then(() => a.pegar('notificacoes'));
    const chegaram = [];
    for (const produto of ['Bordado', 'Croche', 'Avulso']) {
      const antes = await contar(a.db, 'notificacoes');
      await a.pedir('POST', w.caminho, { corpo: wiven('TRANSACTION_PAID', { offerCode: 'o-' + produto, client: { name: 'Pessoa ' + n, email: `p${n}@loja.com.br` }, orderItems: [{ price: 29.9, product: { id: 'p-' + produto, name: produto } }] }, { id: 'q' + ++n }), agora: AGORA + n });
      const quantos = await contar(a.db, 'notificacoes') - antes;
      assert.ok(quantos < 2, 'uma venda nunca avisa duas vezes');
      chegaram.push(quantos ? (await a.pegar('notificacoes/ultima')).titulo.split(' | ')[1] : null);
    }
    return [preferencias.dashboards, chegaram];
  };
  assert.deepEqual(await avisos(null), [null, ['Bordado', 'Croche', '@tudo']], 'sem escolher nada, avisa todas');
  assert.deepEqual(await avisos(['geral']), [['geral'], ['@tudo', '@tudo', '@tudo']], 'só a Geral: toda venda chega com o nome dela');
  assert.deepEqual(await avisos(['croche']), [['croche'], [null, 'Croche', null]], 'só uma: as outras ficam quietas');
  assert.deepEqual(await avisos(['geral', 'bordado']), [['geral', 'bordado'], ['Bordado', '@tudo', '@tudo']]);
  assert.deepEqual(await avisos([]), [[], [null, null, null]]);
  assert.deepEqual((await avisos('geral'))[0], null, 'coisa que não é lista vale como todas');
  assert.equal(await contar(a.db, 'vendas'), n, 'sem aviso, a venda entra igual');
});

test('botão de testar do checkout: chega no celular, toca o som e não entra em número nenhum', async () => {
  const envios = [];
  const a = await ambiente({ BUSCAR: async (url) => { envios.push(url); return { ok: true, status: 201, json: async () => ({}) }; } });
  const w = await a.webhook('wiven');
  await a.pegar('notificacoes/chave');
  await a.mandar('aparelhos', { endereco: 'https://web.push.apple.com/abc', nome: 'iPhone' });
  const testar = async (evento, status, agora, transacao = {}) => (await a.pedir('POST', w.caminho, { corpo: wiven(evento, { orderId: 'order-mock-123' }, { id: 'm' + agora, status, amount: 100, commissionAmount: 88, ...transacao }), agora })).json();
  const ultima = async () => { const { tipo, titulo, texto } = await a.pegar('notificacoes/ultima'); return [tipo, titulo, texto]; };
  const pulso = async () => (await a.pegar('pulso')).paga;
  assert.equal((await testar('TRANSACTION_PAID', 'COMPLETED', AGORA + 1)).lido, 'teste');
  assert.deepEqual([await ultima(), await pulso(), envios], [['teste', 'Venda aprovada! | Teste', 'Valor: R$ 100,00'], AGORA + 1, ['https://web.push.apple.com/abc']]);
  assert.deepEqual([await contar(a.db, 'vendas'), await contar(a.db, 'pixel_eventos'), (await a.pegar('painel')).resumo.receita], [0, 0, 0]);
  await testar('TRANSACTION_PAID', 'COMPLETED', AGORA + 2, { currency: 'USD' });
  assert.deepEqual((await ultima()).slice(1), ['Venda aprovada! | Teste', 'Clave Tracker'], 'valor em outra moeda não é mostrado como se fosse real');
  // Segue o que você escolheu em "Avisar quando", e só a aprovada toca dinheiro.
  await testar('TRANSACTION_CREATED', 'PENDING', AGORA + 3);
  assert.equal(await contar(a.db, 'notificacoes'), 2, 'Pix gerado está desligado');
  await a.mandar('notificacoes', { paga: false, pendente: true });
  await testar('TRANSACTION_PAID', 'COMPLETED', AGORA + 4);
  await testar('TRANSACTION_CREATED', 'PENDING', AGORA + 5);
  assert.deepEqual([await contar(a.db, 'notificacoes'), await ultima(), await pulso()], [3, ['venda', 'Venda pendente | Teste', 'Valor: R$ 100,00'], AGORA + 2]);
  // O exemplo que entrou como venda antes de ser reconhecido sai quando os avisos são lidos de novo.
  await a.pedir('POST', w.caminho, { corpo: paga() });
  await rodar(a.db, "INSERT INTO vendas (id, grupo, plataforma, webhook_id, situacao, peso, criada_em, dia, hora, liquido, atualizada_em) VALUES ('wiven:velho', 'wiven:velho', 'wiven', ?, 'paga', 4, ?, ?, 12, 8800, ?)", w.id, AGORA, HOJE, AGORA);
  await rodar(a.db, "UPDATE avisos_recebidos SET tipo = 'venda', venda_id = 'wiven:velho' WHERE id = 1");
  for (let de = 0; de !== null;) de = (await a.mandar('aviso/reler', { webhook: w.id, depois_de: de })).ultimo;
  assert.deepEqual([(await linhas(a.db, 'SELECT id FROM vendas')).map((v) => v.id), await contar(a.db, 'notificacoes')], [['wiven:tx1'], 3], 'e reler não avisa de novo');
});

test('conferir aviso: ensina o que a palavra significa e relê o que já tinha chegado', async () => {
  const a = await ambiente();
  const w = await a.webhook('outra');
  const chegar = (id, status) => a.pedir('POST', w.caminho, { corpo: { codigo: id, status, valor: '29,90', produto: 'Curso' } });
  for (const [id, s] of [['A1', 'etapa_final'], ['A2', 'etapa_final'], ['A3', 'etapa_final'], ['A4', 'pago']]) await chegar(id, s);
  assert.equal(await contar(a.db, 'vendas'), 1);
  const [{ id, resultado }] = (await a.pegar(`avisos?webhook=${w.id}&so=duvida`)).avisos;
  assert.match(resultado, /etapa_final/);
  const ensaio = await a.mandar('aviso', { id, ensaio: { situacoes: { etapa_final: 'paga' } } });
  assert.equal(ensaio.leituras[0].venda.situacao, 'paga');
  assert.equal(await contar(a.db, 'vendas'), 1, 'ensaio não grava');
  assert.equal((await a.pegar('webhooks')).webhooks[0].duvidas, 3);
  await a.mandar('aviso', { webhook: w.id, mapa: { situacoes: { etapa_final: 'paga', x: 'inventada' } } });
  let de = 0; let voltas = 0;
  while (de !== null && voltas++ < 10) de = (await a.mandar('aviso/reler', { webhook: w.id, depois_de: de })).ultimo;
  assert.deepEqual([await contar(a.db, 'vendas'), voltas, (await a.pegar('webhooks')).webhooks[0].duvidas], [4, 3, 0]);
  assert.deepEqual((await a.pegar('webhooks')).webhooks[0].mapa, { campos: {}, situacoes: { etapa_final: 'paga' } });
});

test('reler conserta o que foi lido errado: a situação e o código do pedido', async () => {
  const a = await ambiente();
  const w = await a.webhook('outra');
  const chegar = (n, status) => a.pedir('POST', w.caminho, { corpo: { codigo: 'loja-7', pedido_certo: 'P' + n, status, valor: '29,90', produto: 'Curso' } });
  await chegar(1, 'finalizado'); await chegar(2, 'finalizado');
  const vendas = () => linhas(a.db, 'SELECT id, situacao FROM vendas ORDER BY id');
  assert.deepEqual(await vendas(), [{ id: 'outra1:loja-7', situacao: 'paga' }], 'o código da loja foi lido como se fosse o do pedido');
  const reler = async () => { for (let de = 0; de !== null;) de = (await a.mandar('aviso/reler', { webhook: w.id, depois_de: de })).ultimo; };
  await a.mandar('aviso', { webhook: w.id, mapa: { campos: { id: 'pedido_certo' } } });
  await reler();
  assert.deepEqual(await vendas(), [{ id: 'outra1:P1', situacao: 'paga' }, { id: 'outra1:P2', situacao: 'paga' }], 'a venda com o código errado sai');
  await a.mandar('aviso', { webhook: w.id, mapa: { campos: { id: 'pedido_certo' }, situacoes: { finalizado: 'pendente' } } });
  await reler();
  assert.deepEqual((await vendas()).map((v) => v.situacao), ['pendente', 'pendente'], 'ensinar uma situação mais fraca também vale');
});

test('aviso que não é de venda pode ser dispensado, e só volta se passar a ser entendido', async () => {
  const a = await ambiente();
  const w = await a.webhook('outra');
  for (const n of [1, 2]) await a.pedir('POST', w.caminho, { corpo: { ficha: { n: 'F' + n, passo: 'quitadinho', total: { cheio: 2990 }, coisa: 'Curso' } } });
  const duvidas = async () => (await a.pegar(`avisos?webhook=${w.id}&so=duvida`)).avisos;
  const reler = async () => { for (let de = 0; de !== null;) de = (await a.mandar('aviso/reler', { webhook: w.id, depois_de: de })).ultimo; };
  const [{ id }] = await duvidas();
  await a.mandar('aviso', { id, dispensar: true });
  assert.equal((await a.post('aviso', { id, dispensar: true })).status, 404, 'já não está esperando');
  await reler();
  assert.deepEqual([(await duvidas()).length, (await a.pegar('webhooks')).webhooks[0].duvidas, await contar(a.db, 'vendas')], [1, 1, 0]);
  await a.mandar('aviso', { webhook: w.id, mapa: { campos: { id: 'ficha.n', situacao: 'ficha.passo', bruto: 'ficha.total.cheio', produto: 'ficha.coisa' }, situacoes: { quitadinho: 'paga' } } });
  await reler();
  assert.deepEqual([(await duvidas()).length, await contar(a.db, 'vendas')], [0, 2]);
});

test('formato de pedidos por API: a chave vai no cabeçalho', async () => {
  const a = await ambiente();
  const w = await a.webhook('api');
  const corpo = { orderId: 'Z1', platform: 'Minha Loja', paymentMethod: 'pix', status: 'paid', createdAt: '2026-12-24 14:00:00', approvedDate: '2026-12-24 14:01:00', customer: { name: 'A', email: 'a@loja.com.br' },
    products: [{ id: 'p', name: 'Curso', quantity: 1, priceInCents: 2990 }], trackingParameters: { utm_source: 'FB', utm_content: 'x|120000000000000003' }, commission: { totalPriceInCents: 2990, gatewayFeeInCents: 200, userCommissionInCents: 2790 } };
  assert.equal((await a.pedir('POST', '/api-credentials/orders', { corpo })).status, 404);
  assert.equal((await a.pedir('POST', '/api-credentials/orders', { corpo, cabecalhos: { 'x-api-token': w.chave } })).status, 200);
  const v = await uma(a.db, 'SELECT plataforma, situacao, bruto, liquido, hora, anuncio_id FROM vendas');
  assert.deepEqual(v, { plataforma: 'minhaloja', situacao: 'paga', bruto: 2990, liquido: 2790, hora: 11, anuncio_id: '120000000000000003' });
});

// Painel publicado: sem o modo do computador, com um link de criar senha já emitido.
async function publicado() {
  const a = await ambiente({ LOCAL: undefined });
  const convidar = async (agora = AGORA) => { const { codigo, sql } = novoConvite(agora); await rodar(a.db, sql); return codigo; };
  let n = 0; // cada tentativa vem de um lugar, para a trava de tentativas não entrar no meio
  const criar = (codigo, senha) => a.post('criar-senha', { codigo, senha }, { 'cf-connecting-ip': '10.0.0.' + ++n });
  const com = (cookie, agora) => a.get('painel', { cabecalhos: { cookie }, agora });
  return { ...a, convidar, criar, com };
}
const biscoito = (r) => r.headers.get('set-cookie').split(';')[0];

test('senha: sem ela nada abre, e a sessão não pode ser forjada', async () => {
  const a = await publicado();
  assert.equal((await a.get('painel')).status, 503, 'publicado sem senha fica fechado');
  assert.equal((await a.post('entrar', { senha: '' })).status, 503);
  const criou = await a.criar(await a.convidar(), 'senha boa');
  assert.equal(criou.status, 200);
  assert.match(criou.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; .*Secure/);
  assert.equal((await a.com(biscoito(criou))).status, 200, 'criar a senha já entra');
  const rotas = Object.keys({ ...painel, ...config });
  assert.ok(rotas.length > 45);
  for (const r of [...rotas, 'POST sair']) {
    const [metodo, caminho] = r.split(' ');
    assert.equal((await (metodo === 'GET' ? a.get(caminho) : a.post(caminho, {}))).status, 401, r);
  }
  assert.equal((await a.pedir('POST', '/api/entrar', { corpo: '{"senha":"senha boa"}', cabecalhos: { 'content-type': 'text/plain' } })).status, 415);
  for (const senha of ['senha bo', 'senha boa ', '', null, undefined]) assert.equal((await a.post('entrar', { senha })).status, 401, String(senha));
  const entrou = await a.post('entrar', { senha: 'senha boa' });
  assert.equal(entrou.status, 200);
  const cookie = biscoito(entrou);
  assert.equal((await a.com(cookie)).status, 200);
  const [ate, assinatura] = cookie.slice(6).split('.');
  assert.equal((await a.com(`clave=${Number(ate) + 1}.${assinatura}`)).status, 401);
  assert.equal((await a.com(`clave=${ate}.${'0'.repeat(64)}`)).status, 401);
  assert.equal((await a.com(cookie, AGORA + 31 * 864e5)).status, 401, 'vence em 30 dias');
  assert.equal((await a.criar(await a.convidar(), 'senha nova')).status, 200);
  assert.equal((await a.com(cookie)).status, 401, 'trocar a senha derruba quem estava dentro');
  assert.equal((await a.post('entrar', { senha: 'senha boa' })).status, 401, 'a antiga não entra mais');
});

test('link da senha: vale uma vez, vence, e sem ele ninguém cria', async () => {
  const a = await publicado();
  assert.equal((await a.criar('0'.repeat(32), 'senha boa')).status, 403, 'sem link emitido');
  const vencido = await a.convidar(AGORA - 24 * 3600e3 - 1);
  assert.equal((await a.criar(vencido, 'senha boa')).status, 403, 'passou de 24 horas');
  const codigo = await a.convidar();
  for (const errado of ['0'.repeat(32), '', null, codigo.slice(1)]) assert.equal((await a.criar(errado, 'senha boa')).status, 403, String(errado));
  for (const fraca of ['1234567', '', null, 12345678, ' senha boa']) assert.equal((await a.criar(codigo, fraca)).status, 400, String(fraca));
  assert.equal(await contar(a.db, 'ajustes', "chave = 'senha'"), 0, 'nada disso criou senha');
  // Dois cliques ao mesmo tempo: só um cria.
  const dois = await Promise.all([a.criar(codigo, 'senha um 1'), a.criar(codigo, 'senha dois 2')]);
  assert.deepEqual(dois.map((r) => r.status).sort(), [200, 403]);
  assert.equal((await a.criar(codigo, 'senha tres 3')).status, 403, 'usado não serve de novo');
  const certa = dois[0].status === 200 ? 'senha um 1' : 'senha dois 2';
  assert.equal((await a.post('entrar', { senha: certa })).status, 200);
  // Quem levar o banco não acha a senha nem o código do link, e sem o segredo a senha certa não abre.
  const outro = await a.convidar();
  const guardado = JSON.stringify(await linhas(a.db, 'SELECT * FROM ajustes'));
  for (const s of [certa, codigo, outro]) assert.ok(!guardado.includes(s));
  a.env.SEGREDO = 'outro segredo';
  assert.equal((await a.post('entrar', { senha: certa })).status, 401);
  a.env.SEGREDO = undefined;
  assert.equal((await a.post('entrar', { senha: certa })).status, 503);
  assert.equal((await a.criar(outro, 'senha boa')).status, 403, 'sem o segredo nem o link certo cria');
});

test('senha: letra com acento entra igual em qualquer teclado', async () => {
  const a = await publicado();
  await a.criar(await a.convidar(), 'coração'.normalize('NFD') + ' 1');
  assert.equal((await a.post('entrar', { senha: 'coração 1'.normalize('NFC') })).status, 200);
});

test('senha: depois de 8 erros trava aquele endereço por 15 minutos, no link também', async () => {
  for (const [rota, certo, errado] of [['entrar', async () => ({ senha: 'certa certa' }), { senha: 'chute' }], ['criar-senha', async (a) => ({ codigo: await a.convidar(), senha: 'outra outra' }), { codigo: 'chute', senha: 'outra outra' }]]) {
    const a = await publicado();
    await a.criar(await a.convidar(), 'certa certa');
    const tentar = (corpo, ip = '1.1.1.1', agora = AGORA) => a.post(rota, corpo, { 'cf-connecting-ip': ip }, { agora });
    for (let i = 0; i < 8; i++) assert.ok([401, 403].includes((await tentar(errado)).status));
    const bom = await certo(a);
    assert.equal((await tentar(bom)).status, 429, rota);
    assert.equal((await tentar(bom, '2.2.2.2')).status, 200, rota);
    assert.equal((await tentar(await certo(a), '1.1.1.1', AGORA + 16 * 60e3)).status, 200, rota);
  }
});

test('reembolso de venda antiga: avisa no celular, não vai para o pixel e não volta para as contas', async () => {
  const a = await ambiente();
  await antiga(a.db, '2026-12-10', { produto: 'Produto A', vendas: 5, receita: 15000, bruto: 16000 });
  await a.mandar('pixels', { nome: 'P', numero: '1234567890123', eventos: ['Purchase', 'AddPaymentInfo'] });
  const w = await a.webhook('wiven');
  const mandar = (evento, status) => a.pedir('POST', w.caminho, { corpo: wiven(evento, {}, { status, createdAt: '2026-12-10T14:00:00.000Z' }), cabecalhos: { 'content-type': 'application/json' } });
  assert.equal((await mandar('TRANSACTION_REFUNDED', 'REFUNDED')).status, 200);
  const v = await uma(a.db, 'SELECT id, fora, situacao FROM vendas');
  assert.deepEqual([v.fora, v.situacao], [2, 'reembolsada']);
  assert.deepEqual((await linhas(a.db, 'SELECT titulo FROM notificacoes')).map((n) => n.titulo), ['Venda reembolsada | Geral']);
  assert.equal(await contar(a.db, 'pixel_eventos'), 0);
  for (const fora of [false, true]) { await a.mandar('venda', { id: v.id, fora }); assert.equal((await uma(a.db, 'SELECT fora FROM vendas')).fora, 2); }
});

test('sem senha criada, venda e visita continuam entrando', async () => {
  const a = await publicado();
  const chave = 'c'.repeat(40);
  await rodar(a.db, "INSERT INTO webhooks (nome, plataforma, chave, ativo, criado_em) VALUES ('Wiven', 'wiven', ?, 1, 1)", chave);
  const r = await a.pedir('POST', '/w/' + chave, { corpo: wiven('TRANSACTION_PAID', {}, { status: 'COMPLETED' }), cabecalhos: { 'content-type': 'application/json' } });
  assert.equal(r.status, 200);
  assert.equal(await contar(a.db, 'vendas', "situacao = 'paga'"), 1);
  assert.notEqual((await a.pedir('POST', '/e', { corpo: '{}' })).status, 503);
});

test('pedidos inválidos são recusados com mensagem, nunca com erro interno', async () => {
  const a = await ambiente();
  for (const c of ['painel?de=2026-02-31', 'painel?de=2026-12-24&ate=2026-12-01', 'painel?de=2020-01-01&ate=2026-12-24', "painel?de=' OR 1=1", 'tabela?nivel=x', 'relatorio?por=toString', 'relatorio']) assert.equal((await a.get(c)).status, 400, c);
  for (const c of ['nada', 'toString', '__proto__', 'constructor']) assert.equal((await a.get(c)).status, 404, c);
  await conta(a.db, '1');
  for (const v of [101, -1, 'abc']) assert.equal((await a.post('contas', { id: '1', imposto_pct: v })).status, 400);
  await a.mandar('contas', { id: '1', imposto_pct: '12.15', ativa: true });
  assert.deepEqual(await uma(a.db, 'SELECT ativa, imposto_pct FROM contas'), { ativa: 1, imposto_pct: 12.15 });
  // Toda rota que grava, chamada com lixo: pode recusar, não pode quebrar.
  const real = console.error; const internos = []; console.error = (...x) => internos.push(x);
  try {
    for (const r of Object.keys({ ...painel, ...config })) {
      const [metodo, caminho] = r.split(' ');
      for (const lixo of [{}, { id: 'x', nome: {}, dash_id: 'nada' }, { id: 999, webhook: 999, apagar: 'x' }, []]) {
        const resp = await (metodo === 'GET' ? a.get(caminho + '?id=%27&dash=%27&por=dia') : a.post(caminho, lixo));
        assert.notEqual(resp.status, 500, `${r} ${JSON.stringify(lixo)}: ${internos.at(-1)}`);
      }
    }
  } finally { console.error = real; }
  assert.equal((await a.post('regras', 'isto não é json')).status, 400);
});

test('contas: busca, liga e atualiza sem nunca devolver o token', async () => {
  const usados = [];
  const a = await ambiente({ BUSCAR: async (url, op) => {
    usados.push([url, op?.headers?.Authorization, op?.method]);
    const data = url.includes('adaccounts') ? [{ account_id: '1', name: 'Conta ', currency: 'BRL', account_status: 9 }] : [];
    return { ok: true, status: 200, json: async () => (/act_1\?/.test(url) ? { account_id: '1', name: 'Conta', currency: 'BRL', account_status: 1 } : { data }) };
  } });
  assert.equal((await a.mandar('contas/buscar', {})).achadas, 1);
  await a.mandar('contas', { id: '1', ativa: true });
  assert.deepEqual(await uma(a.db, 'SELECT nome, situacao FROM contas'), { nome: 'Conta', situacao: 9 });
  let r = { faltam: 1 };
  for (let i = 0; i < 40 && r.faltam > 0; i++) r = await a.mandar('atualizar', { desde: AGORA });
  assert.deepEqual([r.faltam, r.erro], [0, null]);
  assert.equal((await uma(a.db, 'SELECT situacao FROM contas')).situacao, 1, 'a situação da conta se atualiza sozinha');
  for (const [url, autorizacao, metodo] of usados) {
    assert.ok(!url.includes(TOKEN), 'token nunca vai no endereço');
    assert.equal(autorizacao, 'Bearer ' + TOKEN);
    assert.equal(metodo, undefined, 'só leitura na Meta');
  }
  for (const r2 of Object.keys({ ...painel, ...config }).filter((x) => x.startsWith('GET '))) assert.ok(!(await (await a.get(r2.slice(4))).text()).includes(TOKEN), r2);
});

test('botão Atualizar: cada pedido lê só a conta e o assunto pedidos', async () => {
  const lidas = [];
  const a = await ambiente({ BUSCAR: async (url) => { lidas.push(new URL(url).pathname.split('/').slice(2).join('/')); return { ok: true, status: 200, json: async () => ({ data: [] }) }; } });
  await conta(a.db, '1'); await conta(a.db, '2');
  const r = await Promise.all(['1', '2'].map((c) => a.mandar('atualizar', { desde: AGORA, conta: c, tipo: 'gasto' })));
  assert.deepEqual([r.map((x) => [x.feitas, x.faltam]), lidas.sort()], [[[1, 0], [1, 0]], ['act_1/insights', 'act_2/insights']]);
  assert.deepEqual(await a.mandar('atualizar', { desde: AGORA, conta: '1', tipo: 'gasto' }), { feitas: 0, faltam: 0, erro: null }, 'já está lido');
  const clicar = async (seg, tipo) => (await a.mandar('atualizar', { desde: AGORA + seg * 1000, conta: '2', tipo }, { agora: AGORA + seg * 1000 })).feitas;
  assert.deepEqual([await clicar(5, 'gasto'), await clicar(14, 'gasto'), await clicar(16, 'gasto'), await clicar(20, 'gasto')], [0, 0, 1, 0], 'cliques seguidos não gastam o que a Meta deixa consultar');
  await rodar(a.db, "UPDATE contas SET objetos_em = ?, hora_em = ? WHERE id = '2'", AGORA, AGORA);
  assert.deepEqual([await clicar(50, 'objetos'), await clicar(50, 'hora'), await clicar(61, 'objetos'), await clicar(61, 'hora')], [0, 0, 1, 1]);
  await rodar(a.db, "UPDATE contas SET objetos_em = -objetos_em WHERE id = '2'");
  assert.equal(await clicar(62, 'objetos'), 1, 'quem acabou de pausar ou ligar é relido na hora');
});

test('perfil extra: o acesso fica cifrado e só ele lê as contas dele', async () => {
  const outro = 'EAA' + 'x'.repeat(60);
  const quem = [];
  const a = await ambiente({ BUSCAR: async (url, op) => {
    quem.push([new URL(url).pathname, op.headers.Authorization.slice(7)]);
    return { ok: true, status: 200, json: async () => (url.includes('/me?') ? { id: '9', name: 'Perfil B' } : url.includes('me/adaccounts') ? { data: [{ account_id: '77', name: 'Conta B', currency: 'BRL' }] } : /act_77\?/.test(url) ? { account_id: '77', name: 'Conta B' } : { data: [] }) };
  } });
  assert.equal((await a.post('perfis', { acesso: 'curto' })).status, 400);
  const { id, achadas } = await a.mandar('perfis', { acesso: outro });
  assert.equal(achadas, 1);
  assert.ok(!(await uma(a.db, 'SELECT acesso FROM perfis')).acesso.includes('EAA'));
  assert.ok(!(await (await a.get('contas')).text()).includes('acesso'));
  await a.mandar('contas', { id: '77', ativa: true });
  quem.length = 0;
  await a.mandar('atualizar', {});
  assert.ok(quem.length && quem.every(([, t]) => t === outro));
  a.env.SEGREDO = 'trocado';
  await rodar(a.db, 'UPDATE contas SET gasto_em = NULL, erro = NULL');
  for (let i = 0; i < 9; i++) await a.mandar('atualizar', {});
  assert.match((await uma(a.db, 'SELECT erro FROM contas')).erro, /Conecte de novo/);
  await rodar(a.db, 'UPDATE contas SET gasto_em = 1');
  await rodar(a.db, "INSERT INTO contas (id, nome, ativa, perfil_id) VALUES ('78', 'Nunca lida', 1, ?)", id);
  await a.mandar('perfis/apagar', { id });
  assert.deepEqual((await a.pegar('contas')).contas.map((c) => [c.id, c.ativa, c.perfil_id]), [['77', 0, null]], 'a que tem número fica, desligada; a que nunca foi lida sai');
});

test('ativar todas: várias contas de uma vez, na Geral ou em uma dashboard, e nada muda se uma não existe', async () => {
  const a = await ambiente();
  for (const n of ['1', '2', '3']) await conta(a.db, n, 'Conta ' + n, { ativa: 0 });
  const { id } = await a.mandar('dashboards', { nome: 'Um', contas: ['1'] });
  const ligadas = async () => (await a.pegar('contas')).contas.filter((c) => c.ativa).map((c) => c.id);
  assert.equal((await a.post('contas', { ids: ['2', '99'], ativa: true })).status, 404);
  assert.equal((await a.post('contas', { ids: [], ativa: true })).status, 404);
  assert.deepEqual(await ligadas(), ['1']);
  await a.mandar('contas', { ids: ['1', '2', '2', '3'], dash: id, nela: true });
  const contas = async () => (await a.pegar('dashboards')).dashboards[0].contas;
  assert.deepEqual([await ligadas(), await contas()], [['1', '2', '3'], ['2', '3', '1'].sort()], 'sem repetir a que já estava');
  await a.mandar('contas', { ids: ['1', '3'], dash: id, nela: false });
  assert.deepEqual([await ligadas(), await contas()], [['1', '2', '3'], ['2']], 'sair da dashboard não desliga a conta');
  await a.mandar('contas', { ids: ['1', '2', '3'], ativa: false });
  assert.deepEqual(await ligadas(), []);
});

test('webhook de uma dashboard: a venda é dela, mesmo que o endereço da Geral avise antes, e a Geral aparece lá dentro', async () => {
  const a = await ambiente();
  await conta(a.db, '1');
  const { id } = await a.mandar('dashboards', { nome: 'Outra' });
  await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'] });
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'bordado | teste', { dash_id: 'bordado' });
  const [geral, dela] = [await a.webhook('wiven', { nome: 'Todos' }), await a.webhook('wiven', { nome: 'Só dela', dash_id: id })];
  const dona = async () => (await uma(a.db, 'SELECT dash_id, webhook_id FROM vendas'));
  await a.pedir('POST', geral.caminho, { corpo: paga() });
  assert.deepEqual(await dona(), { dash_id: 'bordado', webhook_id: geral.id }, 'pela campanha');
  await a.pedir('POST', dela.caminho, { corpo: paga() });
  assert.deepEqual(await dona(), { dash_id: id, webhook_id: dela.id });
  await a.pedir('POST', geral.caminho, { corpo: paga() });
  assert.deepEqual(await dona(), { dash_id: id, webhook_id: dela.id }, 'o da Geral não toma de volta');
  await a.pedir('POST', (await a.webhook('wiven', { nome: 'De outra', dash_id: 'bordado' })).caminho, { corpo: paga() });
  assert.deepEqual(await dona(), { dash_id: id, webhook_id: dela.id }, 'nem o de outra oferta: vale o primeiro que disse');
  assert.equal((await uma(a.db, 'SELECT COUNT(*) AS n FROM vendas')).n, 1, 'e conta uma vez só');
  const ver = async (dash) => (await a.pegar('webhooks' + (dash ? '?dash=' + dash : ''))).webhooks.map((w) => [w.nome, w.vendas_aqui, w.alheias]);
  await a.pedir('POST', geral.caminho, { corpo: wiven('TRANSACTION_PAID', { trackProps: UTMS }, { id: 'tx2', status: 'COMPLETED' }) });
  assert.deepEqual(await ver(id), [['Todos', 0, 0], ['Só dela', 1, 1]], 'a campanha é de outra dashboard: avisa');
  assert.deepEqual(await ver('bordado'), [['Todos', 1, 0], ['De outra', 0, 0]], 'o de uma não aparece na outra, e o da Geral diz quantas trouxe para esta');
  assert.deepEqual((await ver()).map(([n]) => n), ['Todos', 'Só dela', 'De outra']);
  assert.deepEqual((await a.pegar('webhooks')).plataformas.filter((p) => p.por_loja).map((p) => p.id).sort(), ['shopify', 'woocommerce']);
});

test('uma dashboard por oferta, do começo ao fim pelas telas', async () => {
  const a = await ambiente();
  await conta(a.db, '1'); await conta(a.db, '2', 'Dois', { ativa: 0 });
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'BOR 1');
  await gastar(a.db, HOJE, '120000000000000003', '120000000000000001', '1', 1000);
  const { id } = await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: ['bor'] });
  const w = await a.webhook('wiven');
  await a.pedir('POST', w.caminho, { corpo: paga() });
  await a.mandar('contas', { id: '2', dash: id, nela: true });
  assert.deepEqual((await a.pegar('inicio')).dashboards.map((d) => [d.id, d.contas]), [['bordado', ['1', '2']]]);
  assert.equal((await uma(a.db, "SELECT ativa FROM contas WHERE id = '2'")).ativa, 1, 'conta ligada na dashboard passa a ser lida');
  const p = await a.pegar('painel?dash=bordado');
  assert.deepEqual([p.resumo.vendas, p.resumo.gasto, p.ofertas, p.vendas.ate], [1, 1000, null, HOJE]);
  const g = await a.pegar('painel?dash=geral');
  assert.deepEqual(g.ofertas.map((o) => [o.nome, o.vendas]), [['Bordado', 1]]);
  await a.mandar('metas', { dash_id: id, tipo: 'lucro', valor: 50000, dias: 7 });
  assert.deepEqual((await a.pegar('painel?dash=bordado')).metas, [{ tipo: 'lucro', valor: 50000, ate: '2026-12-30' }]);
  assert.deepEqual((await a.pegar('painel')).metas, []);
  await a.mandar('metas', { dash_id: id, tipo: 'lucro', valor: null });
  assert.deepEqual((await a.pegar('painel?dash=bordado')).metas, []);
  await a.mandar('dashboards/cartoes', { dash: id, cartoes: ['roi:3', 'cpm:12', '<x>', 'cpc:1', 'ctr:13', 'cpa:3;'] });
  assert.deepEqual((await a.pegar('inicio')).dashboards[0].cartoes, ['roi:3', 'cpm:12'], 'só entra o que tem forma de quadro');
  await a.mandar('webhooks', { id: w.id, dash_id: id });
  assert.equal((await a.pegar('webhooks?dash=bordado')).webhooks.length, 1);
  const h = await a.pegar('historico');
  assert.deepEqual([h.total.vendas, h.meses.length, h.meses[0].ponto], [1, 1, '2026-12']);
  assert.deepEqual(await a.pegar('faturado'), { total: h.total.receita });
  assert.ok(h.total.receita > 0);
  const { itens: [v] } = await a.pegar('vendas');
  assert.equal(v.campanha, 'BOR 1');
  assert.equal((await a.mandar('venda', { id: v.id, fora: true })).fora, 1);
  assert.equal((await a.pegar('painel')).resumo.vendas, 0);
  assert.deepEqual(await a.pegar('faturado'), { total: 0 }, 'venda tirada das contas sai do total');
});

test('navegar pelo painel não grava nada, e o pulso diz só se entrou venda e qual versão está no ar', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  await a.pedir('POST', w.caminho, { corpo: paga(), agora: AGORA + 5000 });
  const gravou = [];
  a.env.DB = { ...a.db, prepare: (sql) => { if (!/^\s*(select|with)\b/i.test(sql)) gravou.push(sql); return a.db.prepare(sql); } };
  await preparar(a.env.DB); gravou.length = 0;
  for (const c of ['inicio', 'pulso', 'opcoes', 'painel', 'historico', 'faturado', 'tabela?nivel=campanha', 'vendas', 'venda?id=wiven:tx1', 'relatorio?por=dia', 'pagina', 'regras', 'taxas', 'despesas', 'notificacoes']) await a.pegar(c, { agora: AGORA + 6000 });
  assert.deepEqual(gravou, []);
  a.env.DB = a.db;
  assert.deepEqual(await a.pegar('pulso'), { paga: AGORA + 5000, economia: false, hoje: HOJE, codigo: null });
  // Diz qual versão do programa está no ar, para a tela aberta perceber quando sai outra. No computador não há versão.
  assert.equal((await a.pegar('pulso')).codigo, null);
  a.env.VERSAO = { id: 'versao-2' };
  assert.equal((await a.pegar('pulso')).codigo, 'versao-2');
});

test('importar: repetir troca, não soma; data ruim é recusada inteira', async () => {
  const a = await ambiente();
  const linha = { dia: '2026-12-01', produto: 'Bordado A', plataforma: 'Cakto', vendas: 3, pedidos: 5, receita: 9000 };
  for (let i = 0; i < 2; i++) await a.mandar('importar', { linhas: [linha, { dia: '2026-10', vendas: 20, receita: 60000, plataforma: 'utmify' }] });
  const p = await a.pegar('painel?de=2026-10-01&ate=2026-12-24');
  assert.deepEqual([p.resumo.vendas, p.resumo.receita, p.vendas.ate], [23, 69000, '2026-12-01']);
  for (const ruim of [{ ...linha, dia: '2026-13-01' }, { ...linha, dia: '2027-01-01' }, { ...linha, dia: '2026-12' }, { ...linha, ate: '2026-11-30' }, { ...linha, ate: '2026-12-25' }, { ...linha, anuncio: "1' OR 1" }, { ...linha, vendas: 'x' }, { ...linha, receita: -1 }]) assert.equal((await a.post('importar', { linhas: [linha, ruim] })).status, 400, JSON.stringify(ruim));
  assert.equal((await a.pegar('importar')).blocos.length, 2);
  await a.mandar('importar/apagar', { plataforma: 'utmify', por: 'periodo' });
  assert.equal((await a.pegar('painel?de=2026-10-01&ate=2026-12-24')).resumo.vendas, 3);
});

test('importar por anúncio e por pedaço: a tela recebe o que caiu dentro e o que ficou cortado', async () => {
  const a = await ambiente();
  await objeto(a.db, '880001', 'campanha', '1', 'Bor');
  const anuncio = { campanha: '880001', conjunto: '770001', anuncio: '990001', produto: 'Bordado A', plataforma: 'utmify' };
  await a.mandar('importar', { linhas: [{ ...anuncio, dia: '2026-11-01', ate: '2026-11-24', vendas: 6, pendentes: 2, pedidos: 8, receita: 12000 }, { ...anuncio, dia: '2026-12-02', vendas: 1, receita: 2000 }] });
  const inteiro = await a.pegar('painel?de=2026-11-01&ate=2026-12-02');
  assert.deepEqual([inteiro.resumo.vendas, inteiro.resumo.com_campanha, inteiro.vendas.blocos], [7, 7, [{ de: '2026-11-01', ate: '2026-11-24', vendas: 6, dentro: true }]]);
  const cortado = await a.pegar('painel?de=2026-11-10&ate=2026-12-02');
  assert.deepEqual([cortado.resumo.vendas, cortado.vendas.blocos[0].dentro], [1, false]);
  const { linhas } = await a.pegar('tabela?nivel=campanha&de=2026-11-01&ate=2026-12-02');
  assert.deepEqual(linhas.map((l) => [l.nome, l.vendas, l.receita]), [['Bor', 7, 14000]]);
});

test('no computador: só atende o próprio computador e só entrega a pasta pública', async () => {
  const s = await ligar({ porta: 0, banco: ':memory:', token: TOKEN, rotina: false, extra: { SEGREDO: 'x' } });
  try {
    const cru = (path, host) => new Promise((ok, falha) => {
      const u = new URL(s.endereco);
      request({ host: u.hostname, port: u.port, path, headers: { host: host ?? u.host } }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => ok({ status: r.statusCode, texto: t })); }).on('error', falha).end();
    });
    assert.equal((await cru('/')).status, 200);
    assert.equal((await cru('/api/painel')).status, 200);
    assert.equal((await cru('/api/painel', 'site-malicioso.com')).status, 403);
    for (const c of ['/../package.json', '/..%2fpackage.json', '/..%5cpackage.json', '/%2e%2e/package.json', '/..\\package.json', '/_headers', '/dados/clave.db', '/dados/segredo.txt']) {
      const r = await cru(c);
      assert.equal(r.status, 404, c);
      assert.ok(!r.texto.includes('"private"'), c);
    }
  } finally { await s.desligar(); }
});

test('filtros escolhidos na tela chegam até a conta', async () => {
  const a = await ambiente();
  const w = await a.webhook('wiven');
  await a.pedir('POST', w.caminho, { corpo: paga() });
  await a.pedir('POST', w.caminho, { corpo: paga({ trackProps: {}, client: { name: 'Outra', email: 'outra@loja.com.br' }, orderItems: [{ price: 10, product: { id: 'q', name: 'Outro & Cia' } }] }, { id: 'tx2' }) });
  const vendas = async (f) => (await a.pegar('painel?de=2026-12-24&' + new URLSearchParams(f))).resumo.vendas;
  assert.deepEqual([await vendas({}), await vendas({ produto: 'Outro & Cia' }), await vendas({ fonte: 'FB' }), await vendas({ fonte: 'sem' }), await vendas({ plataforma: 'x' }), await vendas({ conta: '9' })], [2, 1, 1, 1, 0, 0]);
  // Uma conta ou várias de uma vez.
  await conta(a.db, '1'); await conta(a.db, '2'); await conta(a.db, '3');
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'A'); await objeto(a.db, '880002', 'campanha', '2', 'B');
  await gastar(a.db, '2026-12-24', 'ad1', '120000000000000001', '1', 500); await gastar(a.db, '2026-12-24', 'ad2', '880002', '2', 300); await gastar(a.db, '2026-12-24', 'ad3', '880003', '3', 100);
  const de = async (c) => { const { resumo: r } = await a.pegar('painel?de=2026-12-24&conta=' + c); return [r.vendas, r.gasto, (await a.pegar('tabela?nivel=conta&de=2026-12-24&conta=' + c)).linhas.length, (await a.pegar('vendas?de=2026-12-24&conta=' + c)).total]; };
  assert.deepEqual([await de('1'), await de('2'), await de('1,2'), await de('1,2,3')], [[1, 500, 1, 1], [0, 300, 1, 0], [1, 800, 2, 1], [1, 900, 3, 1]]);
  assert.equal((await a.pegar('vendas?de=2026-12-24&fonte=sem')).itens[0].id, 'wiven:tx2');
  const o = await a.pegar('opcoes');
  assert.deepEqual([o.fontes, o.sem_fonte, o.produtos], [['FB'], true, ['Outro & Cia', 'Produto A']]);
});
