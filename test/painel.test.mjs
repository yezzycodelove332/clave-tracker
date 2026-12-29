import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linhas, rodar, uma } from '../src/banco.js';
import { aplicar, apagarDashboard, dashboards, escolherProduto, ordenar, previa, salvarDashboard } from '../src/dashboards.js';
import { cobrar, noPeriodo } from '../src/dinheiro.js';
import { blocos, comeco, deFora, DIVIDIR_POR, faturado, listarVendas, opcoes, porDashboard, relatorio, resumo, serie, tabela, umaVenda } from '../src/painel.js';
import { AGORA, ambiente, antiga, chegar, conta, gastar, HOJE, novo, objeto, UTMS, wiven } from './apoio.mjs';

const soma = (lista, k) => lista.reduce((s, x) => s + Number(x[k] ?? 0), 0);
const quase = (a, b, m) => assert.ok(Math.abs(a - b) < 0.01, `${m}: ${a} x ${b}`);

test('contas batem com a mão, com e sem imposto, e no nível de anúncio', async () => {
  const db = await novo();
  await conta(db, '1', 'Real', { imposto_pct: 12.15 });
  await objeto(db, 'cp', 'campanha', '1', 'Campanha');
  await objeto(db, '120000000000000003', 'anuncio', '1', 'ad 8', { campanha_id: 'cp', conjunto_id: 'cj' });
  await gastar(db, HOJE, '120000000000000003', 'cp', '1', 2000);
  await rodar(db, "INSERT INTO campanha_hora VALUES (?, 10, 'cp', '1', 2000)", HOJE);
  await chegar(db, wiven('TRANSACTION_PAID', { trackProps: UTMS }));
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'tx2' }));
  await chegar(db, wiven('TRANSACTION_CREATED', {}, { id: 'tx3' }));
  await chegar(db, wiven('TRANSACTION_REFUNDED', {}, { id: 'tx4', status: 'REFUNDED' }));
  const sem = await resumo(db, HOJE, HOJE, { semImposto: true });
  assert.deepEqual([sem.gasto, sem.receita, sem.lucro, sem.vendas, sem.pedidos, sem.origem.sem.n, sem.devolvidas.n, sem.esperando.n], [2000, 5470, 3470, 2, 4, 1, 1, 1]);
  assert.equal(sem.roas, 2.735);
  assert.equal(sem.faturamento, 5980);
  assert.equal(sem.taxas, 510);
  const com = await resumo(db, HOJE, HOJE);
  assert.deepEqual([com.imposto, com.lucro], [243, 3227]);
  const [ad] = await tabela(db, 'anuncio', HOJE, HOJE, { semImposto: true });
  assert.deepEqual([ad.nome, ad.vendas, ad.receita, ad.lucro, ad.cpa, ad.gancho, ad.campanha], ['ad 8', 1, 2735, 735, 2000, 0.3, 'Campanha']);
  const [camp] = await tabela(db, 'campanha', HOJE, HOJE);
  assert.deepEqual([camp.nome, camp.vendas], ['Campanha', 1], 'a campanha certa vem do anúncio, não da UTM');
  const [ct] = await tabela(db, 'conta', HOJE, HOJE);
  assert.deepEqual([ct.nome, ct.vendas, ct.receita, ct.gasto], ['Real', 1, 2735, 2000]);
  const s = await serie(db, HOJE, HOJE);
  assert.deepEqual([s.por, s.pontos.length, s.pontos[11].vendas, s.pontos[10].custo], ['hora', 24, 2, 2243]);
  const vazio = await resumo(db, '2026-01-01', '2026-01-01');
  assert.deepEqual([vazio.lucro, vazio.roas, vazio.cpa], [0, null, null]);
});

test('filtros: cartões, gráfico e lista de vendas dão sempre o mesmo número', async () => {
  const db = await novo();
  await conta(db, '1', 'Um');
  await conta(db, '2', 'Dois');
  await objeto(db, '880001', 'campanha', '1', 'c1');
  await objeto(db, '880002', 'campanha', '2', 'c2');
  await objeto(db, '990001', 'anuncio', '1', 'ad um', { campanha_id: '880001', conjunto_id: '770001' });
  await objeto(db, '990002', 'anuncio', '2', 'ad dois', { campanha_id: '880002', conjunto_id: '770002' });
  await rodar(db, "INSERT INTO campanha_hora VALUES (?1, 10, '880001', '1', 2000), (?1, 11, '880002', '2', 500)", HOJE);
  await gastar(db, HOJE, '990001', '880001', '1', 2000);
  await gastar(db, HOJE, '990002', '880002', '2', 500);
  const veio = (anuncio) => ({ trackProps: { utm_source: 'FB', utm_content: `ad|${anuncio}` } });
  const comExtra = { orderItems: [{ price: 29.9, product: { id: 'p1', name: 'Produto A' } }, { price: 10, product: { id: 'p2', name: 'Extra' } }] };
  await chegar(db, wiven('TRANSACTION_PAID', veio('990001'), { id: 'a' }));
  await chegar(db, wiven('TRANSACTION_PAID', { ...veio('990002'), ...comExtra }, { id: 'b', amount: 39.9, commissionAmount: 36 }));
  await chegar(db, wiven('TRANSACTION_CREATED', { trackProps: { utm_source: 'ig' } }, { id: 'c' }));
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'd' }));
  for (const [f, esperado] of [ // pedidos, vendas pagas, faturamento, gasto
    [{}, [4, 3, 9070, 2500]],
    [{ conta: '1' }, [1, 1, 2735, 2000]],
    [{ conta: '2' }, [1, 1, 3600, 500]],
    [{ fonte: 'FB' }, [2, 2, 6335, 2500]],
    [{ fonte: 'ig' }, [1, 0, 0, 0]],
    [{ fonte: 'sem' }, [1, 1, 2735, 0]],
    [{ plataforma: 'wiven' }, [4, 3, 9070, 2500]],
    [{ plataforma: 'outra' }, [0, 0, 0, 2500]],
    [{ produto: 'Extra' }, [1, 1, 3600, 2500]],
    [{ produto: 'Produto A', conta: '2' }, [1, 1, 3600, 500]],
    [{ produto: "' OR 1=1 --" }, [0, 0, 0, 2500]],
    [{ campanha: '880001' }, [1, 1, 2735, 2000]],
  ]) {
    const nome = JSON.stringify(f);
    const r = await resumo(db, HOJE, HOJE, f);
    assert.deepEqual([r.pedidos, r.vendas, r.receita, r.gasto], esperado, nome);
    for (const [de, por] of [[HOJE, 'hora'], ['2026-12-22', 'dia'], ['2026-10-01', 'mes']]) {
      const s = await serie(db, de, HOJE, f);
      assert.equal(s.por, por);
      assert.deepEqual([soma(s.pontos, 'vendas'), soma(s.pontos, 'receita'), soma(s.pontos, 'custo')], esperado.slice(1), `${nome} no gráfico por ${por}`);
    }
    assert.equal((await listarVendas(db, HOJE, HOJE, f)).total, r.pedidos, nome + ' na lista');
    assert.equal(r.metodos.reduce((s, m) => s + m.pagas, 0), r.vendas, nome + ' por pagamento');
    assert.equal(Object.values(r.origem).reduce((s, o) => s + o.n, 0), r.vendas, nome + ' por origem');
    // Em toda divisão que não mistura produtos, a soma das linhas fecha com os cartões.
    for (const por of DIVIDIR_POR.filter((p) => p !== 'produto')) {
      const linhas = await relatorio(db, por, HOJE, HOJE, f);
      assert.deepEqual([soma(linhas, 'vendas'), soma(linhas, 'receita')], [r.vendas, r.receita], `${nome} dividido por ${por}`);
      if (linhas.length && !linhas[0].sem_gasto) assert.equal(soma(linhas, 'gasto'), r.gasto, `${nome}: gasto por ${por}`);
    }
  }
  assert.deepEqual((await resumo(db, HOJE, HOJE)).produtos, [{ nome: 'Produto A', n: 3 }, { nome: 'Extra', n: 1 }]);
  assert.deepEqual((await tabela(db, 'anuncio', HOJE, HOJE, { conta: '2' })).map((l) => [l.nome, l.vendas]), [['ad dois', 1]]);
  assert.deepEqual(await opcoes(db, '2026-12-01'), { contas: [{ id: '2', nome: 'Dois' }, { id: '1', nome: 'Um' }], fontes: ['FB', 'ig'], sem_fonte: true, plataformas: ['wiven'], produtos: ['Extra', 'Produto A'] });
  assert.deepEqual((await opcoes(db, '2026-12-25')).produtos, []);
  const semProduto = await novo();
  await chegar(semProduto, wiven('TRANSACTION_PAID', { orderItems: [], trackProps: { utm_source: 'ig' } }));
  assert.deepEqual(await opcoes(semProduto, '2026-12-01'), { contas: [], fontes: ['ig'], sem_fonte: false, plataformas: ['wiven'], produtos: [] });
  // Produto: o líquido do pedido é dividido na proporção do preço.
  const produtos = Object.fromEntries((await relatorio(db, 'produto', HOJE, HOJE)).map((l) => [l.id, l]));
  quase(produtos['Produto A'].receita + produtos.Extra.receita, 9070, 'soma dos produtos');
  quase(produtos.Extra.receita, 3600 * 10 / 39.9, 'parte do extra');
  // Venda marcada como fora some de tudo, menos do filtro próprio.
  await rodar(db, "UPDATE vendas SET fora = 1 WHERE id = 'wiven:a'");
  assert.equal((await resumo(db, HOJE, HOJE)).vendas, 2);
  assert.equal((await listarVendas(db, HOJE, HOJE, {})).total, 3);
  assert.equal((await listarVendas(db, HOJE, HOJE, { filtro: 'fora' })).total, 1);
  assert.equal((await listarVendas(db, HOJE, HOJE, { busca: 'EXTRA' })).total, 1);
});

test('extra que vem em pedido separado: conta uma compra só em toda conta do painel, com o valor somado', async () => {
  const db = await novo();
  await conta(db, '1', 'Um');
  await objeto(db, '880001', 'campanha', '1', 'c1');
  await gastar(db, HOJE, '990001', '880001', '1', 1000);
  const cakto = (id, extra = {}) => chegar(db, { event: 'purchase_approved', data: { id, refId: id, status: 'paid', amount: 10, createdAt: '2026-12-24T14:00:00Z', paymentMethod: 'pix', product: { name: 'P' }, customer: { name: 'A', email: 'a@loja.com.br' }, offer: { id: 'x' }, utm_source: 'FB', utm_campaign: 'c1|880001', ...extra } }, { plataforma: 'cakto' });
  await cakto('A1');
  await cakto('B1', { offer_type: 'orderbump', parent_order: 'A1', amount: 5, product: { name: 'Extra' }, createdAt: '2026-12-24T14:01:00Z' });
  await cakto('B2', { offer_type: 'orderbump', parent_order: 'A1', amount: 7, product: { name: 'Extra 2' }, createdAt: '2026-12-24T14:01:00Z' });
  await cakto('A2');
  await chegar(db, wiven('TRANSACTION_EXPIRED', {}, { id: 'venceu', status: 'EXPIRED' }));
  await chegar(db, wiven('TRANSACTION_CREATED', {}, { id: 'aberto' }));
  const r = await resumo(db, HOJE, HOJE);
  assert.deepEqual([r.vendas, r.pedidos, r.faturamento, r.esperando.n, r.origem.utm.n, r.metodos.reduce((s, m) => s + m.pagas, 0)], [2, 4, 3200, 2, 2, 2]);
  const certo = [2, 4, r.receita, 3200, 2];
  const numeros = (l) => ['vendas', 'pedidos', 'receita', 'bruto', 'pendentes'].map((k) => soma(l, k));
  for (const de of [HOJE, '2026-12-22', '2026-10-01']) {
    const s = await serie(db, de, HOJE);
    assert.deepEqual(numeros(s.pontos), certo, 'gráfico por ' + s.por);
    assert.deepEqual(numeros(await porDashboard(db, de, HOJE)).filter((_, i) => i !== 3), certo.filter((_, i) => i !== 3), 'por dashboard desde ' + de); // o bruto não aparece nessa divisão
  }
  for (const por of DIVIDIR_POR.filter((p) => p !== 'produto')) assert.deepEqual(numeros(await relatorio(db, por, HOJE, HOJE)).slice(0, 2), [2, 4], por);
  assert.deepEqual((await tabela(db, 'campanha', HOJE, HOJE)).map((l) => [l.vendas, l.bruto, l.cpa]), [[2, 3200, 500]]);
});

async function duasOfertas() {
  const db = await novo();
  await conta(db, '1', 'Um');
  await conta(db, '2', 'Dois');
  await objeto(db, '880001', 'campanha', '1', '[BOR] escala');
  await objeto(db, '880002', 'campanha', '1', 'horta frio');
  await objeto(db, '880003', 'campanha', '2', 'bor conta dois');
  for (const [c, g] of [['880001', 1000], ['880002', 300], ['880003', 50]]) {
    await gastar(db, HOJE, 'ad' + c, c, c === '880003' ? '2' : '1', g);
    await rodar(db, 'INSERT INTO campanha_hora VALUES (?, 9, ?, ?, ?)', HOJE, c, c === '880003' ? '2' : '1', g);
  }
  const bor = await salvarDashboard(db, { nome: 'Bordado', contas: ['1', '2', 'inventada'], palavras: ['bor'] }, AGORA);
  const hor = await salvarDashboard(db, { nome: 'Horta', contas: ['1'], palavras: 'horta, ' }, AGORA);
  return { db, bor, hor };
}

test('dashboards: cada venda e cada gasto em uma só, e a soma fecha com a geral', async () => {
  const { db, bor, hor } = await duasOfertas();
  assert.deepEqual([bor, hor], ['bordado', 'horta']);
  assert.deepEqual((await dashboards(db))[0].contas, ['1', '2'], 'conta que não existe fica de fora');
  const venda = (id, extra, produto) => chegar(db, wiven('TRANSACTION_PAID', { ...extra, client: { name: 'Cliente', email: id + '@loja.com.br' }, orderItems: [{ price: 29.9, product: { id: 'x', name: produto } }] }, { id }));
  await venda('a', { trackProps: { utm_source: 'FB', utm_campaign: 'x|880001' } }, 'Pacote sem nome claro');
  await venda('b', {}, 'Pacote sem nome claro'); // sem UTM: vale o que a primeira venda ensinou
  await venda('c', {}, 'Acervo de Bordado');
  await venda('d', { trackProps: { utm_source: 'FB', utm_campaign: 'x|880002' } }, 'Acervo de Bordado'); // a campanha manda mais do que o produto
  await venda('e', {}, 'Coisa avulsa');
  const geral = await resumo(db, HOJE, HOJE);
  const [d, s, resto] = [await resumo(db, HOJE, HOJE, { dash: bor }), await resumo(db, HOJE, HOJE, { dash: hor }), await resumo(db, HOJE, HOJE, { dash: 'sem' })];
  assert.deepEqual([d.vendas, d.gasto], [3, 1050]);
  assert.deepEqual([s.vendas, s.gasto], [1, 300]);
  assert.deepEqual([resto.vendas, resto.gasto], [1, 0]);
  const linhas = await porDashboard(db, HOJE, HOJE);
  assert.deepEqual(linhas.map((l) => [l.id, l.vendas, l.gasto]), [['bordado', 3, 1050], ['horta', 1, 300], ['sem', 1, 0]]);
  for (const k of ['vendas', 'receita', 'gasto', 'lucro', 'pedidos']) assert.equal(soma(linhas, k), geral[k], k);
  for (const dash of [bor, hor, 'sem']) {
    const [r, g] = [await resumo(db, HOJE, HOJE, { dash }), (await serie(db, HOJE, HOJE, { dash })).pontos];
    assert.deepEqual([soma(g, 'vendas'), soma(g, 'gasto')], [r.vendas, r.gasto], 'gráfico por hora da dashboard ' + dash);
  }
  assert.deepEqual((await tabela(db, 'campanha', HOJE, HOJE, { dash: bor })).map((l) => l.nome), ['[BOR] escala', 'bor conta dois']);
  assert.deepEqual((await opcoes(db, '2026-12-01', hor)).contas.map((c) => c.id), ['1']);

  // Produto escolhido à mão manda mais do que a palavra; "auto" volta a decidir sozinho.
  await escolherProduto(db, 'Coisa avulsa', hor);
  assert.equal((await resumo(db, HOJE, HOJE, { dash: hor })).vendas, 2);
  await escolherProduto(db, 'Coisa avulsa', undefined);
  assert.equal((await resumo(db, HOJE, HOJE, { dash: 'sem' })).vendas, 1);
  // Apagar uma dashboard não apaga número.
  await apagarDashboard(db, bor);
  assert.equal((await resumo(db, HOJE, HOJE)).vendas, 5);
  assert.deepEqual((await porDashboard(db, HOJE, HOJE)).map((l) => [l.id, l.vendas]), [['horta', 1], ['sem', 4]]);
});

test('venda sem dashboard: a tela da oferta diz quais ficaram só na Geral, até você decidir', async () => {
  const a = await ambiente();
  await conta(a.db, '1');
  const dash = (await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: ['bor'] })).id;
  const outra = (await a.mandar('dashboards', { nome: 'Horta', contas: ['1'], palavras: ['horta'] })).id;
  const w = await a.webhook('wiven');
  const vender = (id, produto, evento = 'TRANSACTION_PAID', status = 'COMPLETED') => a.pedir('POST', w.caminho, { corpo: wiven(evento, { client: { name: 'Cliente', email: id + '@loja.com.br' }, orderItems: [{ price: 29.9, product: { id: 'x', name: produto } }] }, { id, status }) });
  const soltas = async (q = 'dash=' + dash) => (await a.pegar('painel?' + q)).soltas;
  await vender('a', 'Acervo Bordado');
  await vender('b', 'Kit Horta');
  assert.equal(await soltas(), null, 'venda de outra dashboard não é assunto desta');
  await vender('c', 'Tabela de Gás');
  await vender('d', 'Tabela de Gás');
  await vender('e', 'Outro PDF');
  await vender('f', 'Outro PDF', 'TRANSACTION_CREATED', 'PENDING');
  const tres = { vendas: 3, receita: 2735 * 3, produtos: ['Tabela de Gás', 'Outro PDF'] };
  assert.deepEqual(await soltas(), tres, 'só as pagas');
  assert.deepEqual(await soltas('dash=' + outra), tres);
  assert.equal(await soltas('dash=' + dash + '&de=2026-12-23&ate=2026-12-23'), null, 'só as do período');
  assert.deepEqual([await soltas(''), await soltas('dash=sem'), await soltas('dash=' + dash + '&plataforma=wiven')], [null, null, null], 'a Geral já conta todas, e com filtro a comparação não vale');
  assert.equal((await a.pegar('inicio')).avisos.sem_dash, 4, 'a Geral conta também a pendente');
  await a.mandar('venda', { id: 'wiven:d', fora: true });
  assert.equal((await soltas()).vendas, 2, 'tirada das contas à mão não conta em lugar nenhum');
  await a.mandar('venda', { id: 'wiven:d', fora: false });
  // Disse que não é de nenhuma: está decidido, e o aviso some sem tirar a venda da Geral.
  await a.mandar('dashboards/produto', { nome: 'Outro PDF', dash_id: null });
  assert.deepEqual([await soltas(), (await a.pegar('inicio')).avisos.sem_dash], [{ vendas: 2, receita: 5470, produtos: ['Tabela de Gás'] }, 2]);
  await a.mandar('dashboards/produto', { nome: 'Tabela de Gás', dash_id: dash });
  assert.deepEqual([await soltas(), (await a.pegar('painel?dash=' + dash)).resumo.vendas, (await a.pegar('painel')).resumo.vendas], [null, 3, 5]);
});

test('campanha com nome que não diz a oferta: o gasto segue o que ela vende', async () => {
  const { db, bor, hor } = await duasOfertas();
  await objeto(db, '880009', 'campanha', '1', 'C1');
  await gastar(db, HOJE, 'ad9', '880009', '1', 700);
  const gasto = async (dash) => (await resumo(db, HOJE, HOJE, { dash })).gasto;
  const vender = (id, produto) => chegar(db, wiven('TRANSACTION_PAID', { trackProps: { utm_source: 'FB', utm_campaign: 'x|880009' }, orderItems: [{ price: 29.9, product: { id: 'x', name: produto } }] }, { id }));
  assert.equal(await gasto('sem'), 700);
  await vender('a', 'Acervo de Bordado');
  assert.deepEqual([await gasto('sem'), await gasto(bor)], [0, 1750], 'na hora em que a venda chega');
  await aplicar(db);
  assert.equal(await gasto(bor), 1750, 'e continua valendo quando tudo é refeito');
  await vender('b', 'Kit Horta');
  await aplicar(db);
  assert.deepEqual([await gasto(bor), await gasto(hor), await gasto('sem')], [1050, 300, 700], 'vendeu de duas ofertas: não dá para dizer de quem é');
  // Vale também para as vendas de antes.
  await objeto(db, '880010', 'campanha', '1', 'C2');
  await gastar(db, HOJE, 'ad10', '880010', '1', 40);
  await antiga(db, '2026-12-01', { campanha_id: '880010', produto: 'Kit Horta' });
  await aplicar(db);
  assert.equal(await gasto(hor), 340);
});

test('dashboards: ordem, conta inteira, nome repetido e prévia', async () => {
  const { db, bor } = await duasOfertas();
  // Sem palavra: pega a conta inteira, menos o que outra dashboard já reconhece pelo nome.
  const toda = await salvarDashboard(db, { nome: 'Conta 1', contas: ['1'] }, AGORA);
  await objeto(db, '880009', 'campanha', '1', 'qualquer coisa');
  await aplicar(db);
  assert.equal((await uma(db, "SELECT dash_id FROM objetos WHERE id = '880009'")).dash_id, toda);
  assert.equal((await uma(db, "SELECT dash_id FROM objetos WHERE id = '880001'")).dash_id, bor);
  assert.equal(await salvarDashboard(db, { nome: 'Bordado' }, AGORA), 'bordado2');
  await assert.rejects(salvarDashboard(db, { nome: '  ' }, AGORA), /nome/);
  await ordenar(db, ['horta', 'bordado']);
  assert.equal((await dashboards(db))[0].id, 'horta');
  const p = await previa(db, { contas: ['2'], palavras: ['bor'] });
  assert.equal(p.campanhas, 0, 'a campanha já é da Bordado, que vem antes no menu');
  assert.deepEqual((await previa(db, { id: bor, contas: ['1', '2'], palavras: ['bor'] })).campanhas, 2);
});

test('impostos, taxas e custo de produto entram na conta, só a partir de quando valem', async () => {
  const db = await novo();
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'a' }));
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'b', paymentMethod: 'CREDIT_CARD' }));
  await rodar(db, "INSERT INTO taxas (nome, tipo, base, pct, fixo) VALUES ('Imposto', 'imposto', 'bruto', 10, 0), ('Antecipação', 'taxa', 'liquido', 2, 50)");
  await rodar(db, "UPDATE taxas SET metodo = 'cartao' WHERE nome = 'Antecipação'");
  await rodar(db, "INSERT INTO custos VALUES ('Produto A', '', 100), ('Produto A', '2026-12-25', 900)");
  await cobrar(db);
  const v = await uma(db, "SELECT imposto, taxas, custo FROM vendas WHERE id = 'wiven:b'");
  assert.deepEqual(v, { imposto: 299, taxas: 105, custo: 100 });
  const r = await resumo(db, HOJE, HOJE);
  assert.equal(r.receita, 2 * (2735 - 299 - 100) - 105);
  assert.deepEqual([r.imposto_venda, r.custo_produto, r.taxas], [598, 200, 2 * 255 + 105]);
  // Os números têm de fechar: bruto - taxas - imposto - custo = líquido.
  assert.equal(r.faturamento - r.taxas - r.imposto_venda - r.custo_produto, r.receita);
  // Taxa só para as vendas novas, e taxa de uma oferta só.
  await rodar(db, "INSERT INTO dashboards (id, nome, criada_em) VALUES ('dela', 'Dela', 1)");
  await rodar(db, "INSERT INTO taxas (nome, tipo, base, pct, fixo, desde, dash_id) VALUES ('Nova', 'taxa', 'bruto', 0, 7, '2026-12-25', NULL), ('Só dela', 'taxa', 'bruto', 0, 3, '', 'dela')");
  await cobrar(db);
  assert.deepEqual(await linhas(db, 'SELECT taxas FROM vendas ORDER BY id'), [{ taxas: 0 }, { taxas: 105 }], 'as vendas de antes ficam como estavam');
  const nova = await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'c', createdAt: '2026-12-25T14:00:00Z' }), { agora: AGORA + 864e5 });
  assert.deepEqual([nova.custo, nova.taxas], [900, 7]);
  await escolherProduto(db, 'Produto A', 'dela');
  await cobrar(db);
  assert.deepEqual((await linhas(db, 'SELECT taxas FROM vendas ORDER BY id')).map((v) => v.taxas), [3, 108, 10]);
});

test('despesas: uma vez, todo mês e em mês curto', async () => {
  const d = (x) => ({ mensal: 0, ate: null, valor: 100, ...x });
  assert.equal(noPeriodo([d({ dia: '2026-12-10' })], '2026-12-01', '2026-12-31').length, 1);
  assert.equal(noPeriodo([d({ dia: '2026-11-30' })], '2026-12-01', '2026-12-31').length, 0);
  assert.deepEqual(noPeriodo([d({ dia: '2026-01-31', mensal: 1 })], '2026-02-01', '2026-04-30').map((x) => x.dia), ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual(noPeriodo([d({ dia: '2026-01-10', mensal: 1, ate: '2026-03-01' })], '2025-12-01', '2026-12-31').map((x) => x.dia), ['2026-01-10', '2026-02-10']);
  const { db, bor } = await duasOfertas();
  await rodar(db, 'INSERT INTO despesas (dash_id, nome, categoria, valor, dia, mensal) VALUES (?, ?, ?, ?, ?, 1), (NULL, ?, ?, ?, ?, 0)', bor, 'Ferramenta', 'Ferramentas', 5000, '2026-10-24', 'Curso', 'Outros', 700, HOJE);
  const [geral, dela] = [await resumo(db, HOJE, HOJE), await resumo(db, HOJE, HOJE, { dash: bor })];
  assert.deepEqual([geral.despesas, dela.despesas, geral.lucro], [5700, 5000, -1350 - 5700]);
  assert.equal((await resumo(db, HOJE, HOJE, { conta: '1' })).despesas, 0, 'com filtro de conta a despesa geral não entra');
  const s = await serie(db, '2026-10-01', HOJE);
  assert.deepEqual([s.por, soma(s.pontos, 'despesas')], ['mes', 5000 * 3 + 700]);
  assert.equal(soma(await porDashboard(db, HOJE, HOJE), 'despesas'), 5700);
});

// O que o nosso código conta na página: v cliques no anúncio que abriram ela, e i pessoas que foram ao checkout.
let quantos = 0;
const naPagina = async (db, dia, [campanha, conjunto, anuncio], v, i) => {
  for (let n = 0; n < v + i; n++) {
    const id = 'e' + ++quantos;
    await rodar(db, 'INSERT INTO eventos (id, visitante, tipo, em, dia, campanha_id, conjunto_id, anuncio_id, clique) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, 'pessoa-' + id, n < v ? 'visita' : 'ic', Date.parse(dia + 'T15:00:00Z'), dia, campanha, conjunto, anuncio, n < v ? 'k' + id : null);
  }
};

test('a visita é a da Meta; o IC é o da página, na hora, e onde ela não tem o nosso código, o da Meta', async () => {
  const db = await novo();
  await conta(db, '1'); await conta(db, '2');
  const ONTEM = '2026-12-23';
  // nome, conta, [cliques, visitas, IC] na Meta e [visitas, IC] na página, em cada anúncio; e quantas visitas e IC têm que aparecer.
  const casos = [
    ['a Meta ainda não soltou nada', '1', [[[0, 0, 0], [3, 2]]], [0, 2]],
    ['a Meta perdeu gente', '1', [[[10, 4, 0], [9, 3]], [[5, 3, 1], [0, 0]]], [7, 3]],
    ['página sem o nosso código', '1', [[[20, 18, 4], [0, 0]]], [18, 4]],
    ['página sem o nosso código, com pouca gente', '1', [[[3, 2, 1], [0, 0]]], [2, 1]],
    ['código colocado no meio do dia', '2', [[[20, 9, 4], [3, 1]]], [9, 4]],
    ['no limite, vale o nosso', '2', [[[20, 8, 3], [3, 1]]], [8, 1]],
    ['a regra do IC não pega nenhum botão, e outra ferramenta manda', '2', [[[10, 9, 3], [9, 0]]], [9, 3]],
    ['a Meta deu a esta campanha um ou dois ICs de outra', '2', [[[10, 9, 2], [9, 0]]], [9, 0]],
    ['pausada: a pessoa voltou e foi ao checkout', '2', [[null, [0, 1]]], [0, 1]],
  ];
  for (const [i, [nome, c, anuncios]] of casos.entries()) {
    const id = String(700 + i);
    await objeto(db, id, 'campanha', c, nome);
    for (const [j, [meta, nossa]] of anuncios.entries()) {
      const [cj, ad] = [`${id}5${j}`, `${id}9${j}`];
      if (meta) await gastar(db, HOJE, ad, id, c, 100, { conjunto_id: cj, cliques: meta[0], visitas: meta[1], ic: meta[2] });
      await naPagina(db, HOJE, [id, cj, ad], ...nossa);
    }
  }
  await naPagina(db, HOJE, ['999', '9995', '9999'], 5, 5); // anúncio de uma conta que não está aqui
  await naPagina(db, HOJE, [null, null, null], 4, 2); // quem não veio de anúncio
  await gastar(db, ONTEM, '70090', '700', '1', 100, { cliques: 7, visitas: 6, ic: 2 }); // esta campanha ainda ia para outra página
  await naPagina(db, '2026-12-22', ['701', '70150', '70190'], 1, 1);
  await gastar(db, '2026-12-20', '70090', '700', '1', 100, { cliques: 9, visitas: 8, ic: 1 }); // dia em que não havia código em página nenhuma
  const esperado = (quais) => quais.reduce(([v, i], [, , , [a, b]]) => [v + a, i + b], [0, 0]);
  const doOutro = casos.flatMap(([, , l]) => l).reduce(([v, i], [m, [nossa]]) => [v + nossa, i + (m?.[2] ?? 0)], [0, 0]);
  const doDia = (r) => [soma(r, 'visitas'), soma(r, 'ic')];

  const linhasDe = async (nivel, f) => tabela(db, nivel, HOJE, HOJE, f);
  const campanhas = await linhasDe('campanha');
  for (const [nome, , , certo] of casos) { const l = campanhas.find((x) => x.nome === nome); assert.deepEqual([l.visitas, l.ic], certo, nome); }
  assert.equal(campanhas.length, casos.length, 'anúncio de conta que não está aqui não vira linha sem nome');
  const total = await resumo(db, HOJE, HOJE);
  assert.deepEqual([total.visitas, total.ic, total.visitas_pagina, total.ic_meta], [...esperado(casos), ...doOutro]);
  for (const nivel of ['conta', 'campanha', 'conjunto', 'anuncio']) assert.deepEqual(doDia(await linhasDe(nivel)), esperado(casos), nivel);
  for (const c of ['1', '2']) { const r = await resumo(db, HOJE, HOJE, { conta: c }); assert.deepEqual([r.visitas, r.ic], esperado(casos.filter((x) => x[1] === c)), 'conta ' + c); }
  assert.deepEqual([(await resumo(db, HOJE, HOJE, { fonte: 'FB' })).visitas, (await resumo(db, HOJE, HOJE, { fonte: 'google' })).visitas], [total.visitas, 0]);

  // Olhando um anúncio só, a escolha continua sendo a da campanha inteira.
  const [perdeu, meio] = ['701', '704'];
  assert.deepEqual((await linhasDe('anuncio', { campanha: perdeu })).map((l) => [l.id, l.visitas, l.ic, l.visitas_pagina]), [['70191', 3, 0, 0], ['70190', 4, 3, 9]]);
  assert.deepEqual([soma((await serie(db, HOJE, HOJE, { anuncio: '70191' }, undefined)).pontos, 'ic'), (await resumo(db, HOJE, HOJE, { anuncio: '70191' })).ic, (await resumo(db, HOJE, HOJE, { conjunto: meio + '50' })).ic], [0, 0, 4]);

  // Dia a dia: no de antes do código, os da Meta; no outro, os da página.
  const dias = await relatorio(db, 'dia', '2026-12-20', HOJE);
  assert.deepEqual(dias.map((l) => [l.id, l.gasto, l.visitas, l.ic]), [['2026-12-20', 100, 8, 1], ['2026-12-22', 0, 0, 1], [ONTEM, 100, 6, 2], [HOJE, 900, ...esperado(casos)]]);
  assert.deepEqual((await relatorio(db, 'dia', '2026-12-20', HOJE, { anuncio: '70090' })).map((l) => [l.id, l.gasto, l.visitas, l.ic]), [['2026-12-20', 100, 8, 1], [ONTEM, 100, 6, 2], [HOJE, 100, 0, 2]]);
  assert.deepEqual(doDia((await serie(db, ONTEM, HOJE)).pontos), [6 + total.visitas, 2 + total.ic]);
  assert.deepEqual([(await resumo(db, ONTEM, ONTEM)).da_pagina, total.da_pagina > 0], [0, true]);

  // Os números da Meta chegando depois não somam nem trocam os nossos.
  await rodar(db, "UPDATE anuncio_dia SET visitas = 2, ic = 1, cliques = 3 WHERE campanha_id = '700' AND dia = ?", HOJE);
  const l = (await linhasDe('campanha')).find((x) => x.id === '700');
  assert.deepEqual([l.visitas, l.ic, l.visitas_pagina, l.ic_meta, l.custo_ic], [2, 2, 3, 1, 50]);

  // Uma dashboard, e a soma delas, com a Geral.
  await salvarDashboard(db, { nome: 'Perdeu', contas: ['1'], palavras: ['perdeu'] }, AGORA);
  await salvarDashboard(db, { nome: 'Resto', contas: ['1', '2'], palavras: ['código', 'limite', 'regra'] }, AGORA);
  const ofertas = await porDashboard(db, HOJE, HOJE);
  assert.deepEqual(doDia(ofertas), [total.visitas + 2, total.ic]); // as duas que a Meta acabou de soltar
  assert.deepEqual([(await resumo(db, HOJE, HOJE, { dash: 'perdeu' })).visitas, ofertas.find((o) => o.id === 'perdeu').ic], [7, 3]);
});

test('conexão e visita para IC nunca passam de 100%: a Meta solta clique e visita depois, e o IC conta na hora', async () => {
  const db = await novo();
  await conta(db, '1');
  await objeto(db, '700', 'campanha', '1', 'nova');
  await gastar(db, HOJE, '70090', '700', '1', 100, { conjunto_id: '70050', cliques: 4, visitas: 5, ic: 0 });
  await naPagina(db, HOJE, ['700', '70050', '70090'], 9, 6);
  const r = await resumo(db, HOJE, HOJE);
  assert.deepEqual([r.cliques, r.visitas, r.conexao, r.visita_ic], [4, 5, 1, 1], 'os cliques continuam os da Meta');
  await rodar(db, 'UPDATE anuncio_dia SET cliques = 10, visitas = 8');
  assert.deepEqual([(await resumo(db, HOJE, HOJE)).conexao, (await resumo(db, HOJE, HOJE)).visita_ic], [0.8, 0.75]);
  await rodar(db, 'UPDATE anuncio_dia SET cliques = 0, visitas = 0');
  assert.equal((await resumo(db, HOJE, HOJE)).visita_ic, null);
});

test('histórico: mês fechado, dia importado e venda de verdade não se somam duas vezes', async () => {
  const db = await novo();
  await conta(db, '1', 'Um', { historico_dia: '2026-09-01' });
  await objeto(db, '880001', 'campanha', '1', 'Bor velha');
  await rodar(db, "INSERT INTO campanha_mes (mes, campanha_id, conta_id, gasto, ic) VALUES ('2026-07', '880001', '1', 1000, 5), ('2026-08', '880001', '1', 2000, 7), ('2026-09', '880001', '1', 99999, 9)");
  await gastar(db, '2026-09-10', 'ad1', '880001', '1', 300);
  await antiga(db, '2026-07-01', { ate: '2026-07-31', produto: 'Antigo', plataforma: 'utmify', pedidos: 12, vendas: 10, pendentes: 1, devolvidas: 1, receita: 25000, bruto: 30000, valor_pendente: 700, valor_devolvido: 900 });
  await antiga(db, '2026-09-10', { pedidos: 5, vendas: 4, pendentes: 1, receita: 10940, bruto: 11960 });
  await antiga(db, HOJE, { vendas: 9, receita: 1 });
  await rodar(db, "INSERT INTO produtos (nome) VALUES ('Antigo'), ('Bordado A')");
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'hoje' }));
  await salvarDashboard(db, { nome: 'Bordado', contas: ['1'], palavras: ['bor'] }, AGORA);
  assert.equal(await comeco(db), '2026-07-01');
  const tudo = await resumo(db, '2026-07-01', HOJE);
  assert.deepEqual([tudo.gasto, tudo.vendas, tudo.receita, tudo.pedidos, tudo.ic], [3300, 10 + 4 + 1, 25000 + 10940 + 2735, 12 + 5 + 1, 14]);
  assert.deepEqual([tudo.importadas.vendas, tudo.importadas.de, tudo.importadas.ate], [14, '2026-07-01', '2026-09-10']);
  assert.deepEqual([tudo.esperando, tudo.devolvidas, tudo.faturamento], [{ n: 2, liquido: 700 }, { n: 1, liquido: 900 }, 30000 + 11960 + 2990]);
  assert.deepEqual(tudo.produtos, [{ nome: 'Antigo', n: 10 }, { nome: 'Bordado A', n: 4 }, { nome: 'Produto A', n: 1 }]);
  // Período que corta o mês no meio não usa o total do mês.
  const meio = await resumo(db, '2026-07-02', '2026-08-31');
  assert.deepEqual([meio.gasto, meio.vendas], [2000, 0]);
  const s = await serie(db, '2026-07-01', HOJE);
  assert.deepEqual([s.por, soma(s.pontos, 'gasto'), soma(s.pontos, 'vendas'), soma(s.pontos, 'receita')], ['mes', 3300, 15, 38675]);
  const bor = await resumo(db, '2026-07-01', HOJE, { dash: 'bordado' });
  assert.deepEqual([bor.gasto, bor.vendas], [3300, 4]);
  const linhas = await porDashboard(db, '2026-07-01', HOJE);
  assert.equal(soma(linhas, 'receita'), tudo.receita);
  for (const por of ['mes', 'dashboard', 'fonte', 'plataforma', 'produto', 'conta', 'campanha', 'conjunto', 'anuncio']) {
    const r = await relatorio(db, por, '2026-07-01', HOJE);
    assert.deepEqual([soma(r, 'vendas'), soma(r, 'receita')], [15, 38675], por);
    if (['mes', 'dashboard', 'fonte', 'campanha', 'conta'].includes(por)) assert.equal(soma(r, 'gasto'), 3300, por);
  }
  // O total de um mês inteiro não tem dia: por dia e por dia da semana ele fica de fora.
  for (const por of ['dia', 'semana']) assert.equal(soma(await relatorio(db, por, '2026-07-01', HOJE), 'vendas'), 5, por);
});

test('histórico por anúncio: campanha, conta e dashboard mostram as vendas de antes', async () => {
  const { db, bor, hor } = await duasOfertas();
  await objeto(db, '990001', 'anuncio', '1', 'ad 1', { campanha_id: '880001', conjunto_id: '770001' });
  const anuncio = { campanha_id: '880001', conjunto_id: '770001', anuncio_id: '990001' };
  const D = '2026-12-10';
  await gastar(db, D, '990001', '880001', '1', 1500);
  await antiga(db, D, { ...anuncio, pedidos: 4, vendas: 3, pendentes: 1, receita: 6000, bruto: 6600 });
  await antiga(db, D, { ...anuncio, produto: 'Horta', vendas: 1, receita: 500 });
  await antiga(db, D, { vendas: 2, receita: 900 });
  await antiga(db, D, { produto: 'Nunca visto', vendas: 1, receita: 70 });
  await rodar(db, "INSERT OR IGNORE INTO produtos (nome) VALUES ('Bordado A'), ('Horta'), ('Nunca visto')");
  await rodar(db, 'UPDATE produtos SET dash_id = CASE nome WHEN ? THEN ? WHEN ? THEN ? END WHERE nome IN (?1, ?3)', 'Bordado A', bor, 'Horta', hor);
  for (const nivel of ['conta', 'campanha', 'anuncio']) {
    const [l, ...resto] = await tabela(db, nivel, D, D);
    assert.deepEqual([l.vendas, l.pedidos, l.pendentes, l.receita, l.gasto, l.lucro, l.cpa, resto.length], [4, 5, 1, 6500, 1500, 5000, 375, 0], nivel);
  }
  assert.equal((await tabela(db, 'conjunto', D, D)).find((l) => l.id === '770001').vendas, 4);
  // A campanha manda mais que o produto; sem campanha, vale a oferta do produto.
  const [geral, dela, outra, sem] = await Promise.all([{}, { dash: bor }, { dash: hor }, { dash: 'sem' }].map((f) => resumo(db, D, D, f)));
  assert.deepEqual([geral.vendas, geral.com_campanha, dela.vendas, dela.com_campanha, outra.vendas, sem.vendas], [7, 4, 6, 4, 0, 1]);
  for (const [f, vendas] of [[{ conta: '1' }, 4], [{ conta: '2' }, 0], [{ campanha: '880001' }, 4], [{ conjunto: '770001' }, 4], [{ anuncio: '990001' }, 4], [{ anuncio: '1' }, 0], [{ fonte: 'FB' }, 4], [{ fonte: 'sem' }, 3], [{ fonte: 'ig' }, 0], [{ plataforma: 'wiven' }, 7], [{ plataforma: 'cakto' }, 0], [{ produto: 'Horta' }, 1]]) {
    assert.equal((await resumo(db, D, D, f)).vendas, vendas, JSON.stringify(f));
    assert.equal(soma((await serie(db, '2026-12-08', '2026-12-12', f)).pontos, 'vendas'), vendas, 'série ' + JSON.stringify(f));
  }
  const camp = (await relatorio(db, 'campanha', D, D));
  assert.deepEqual(camp.map((l) => [l.id, l.vendas, l.receita]), [['880001', 4, 6500], [null, 3, 970]]);
  const o = await opcoes(db, '2026-12-01');
  assert.deepEqual([o.fontes, o.sem_fonte, o.plataformas.includes('wiven'), o.produtos.includes('Nunca visto')], [['FB'], true, true, true]);
  assert.deepEqual((await opcoes(db, '2026-12-28')).produtos, [], 'o que é velho demais sai da lista');
});

test('histórico: extra do pedido conta para o produto, e não como outra venda', async () => {
  const db = await novo();
  await antiga(db, '2026-12-10', { vendas: 3, receita: 8000, valor_devolvido: 0 });
  await antiga(db, '2026-12-10', { produto: 'Extra', vendas: 0, unidades: 2, pedidos: 0, receita: 1500, bruto: 1600 });
  const r = await resumo(db, '2026-12-10', '2026-12-10');
  assert.deepEqual([r.vendas, r.pedidos, r.receita, r.produtos], [3, 3, 9500, [{ nome: 'Bordado A', n: 3 }, { nome: 'Extra', n: 2 }]]);
  const so = await resumo(db, '2026-12-10', '2026-12-10', { produto: 'Extra' });
  assert.deepEqual([so.vendas, so.pedidos, so.receita], [2, 2, 1500]);
  assert.deepEqual((await relatorio(db, 'produto', '2026-12-10', '2026-12-10')).map((l) => [l.id, l.vendas, l.pedidos, l.receita]), [['Bordado A', 3, 3, 8000], ['Extra', 2, 2, 1500]]);
});

test('dia com pedido de verdade: vale o pedido, e a campanha só vem do histórico se ele não souber dizer', async () => {
  const { db } = await duasOfertas();
  const D = '2026-12-10';
  const quando = '2026-12-10T14:00:00.000Z';
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'real', createdAt: quando }));
  await antiga(db, D, { campanha_id: '880001', conjunto_id: '770001', anuncio_id: '990001', vendas: 5, receita: 5000 });
  await antiga(db, D, { vendas: 1, receita: 100 });
  const [geral, porCampanha] = [await resumo(db, D, D), async () => (await tabela(db, 'campanha', D, D)).map((l) => [l.id, l.vendas])];
  assert.deepEqual([geral.vendas, geral.com_campanha], [1, 5], 'o total é o do pedido de verdade');
  assert.deepEqual([soma((await serie(db, '2026-12-08', D)).pontos, 'vendas'), soma((await serie(db, '2026-10-01', HOJE)).pontos, 'vendas'), soma(await porDashboard(db, D, D), 'vendas')], [1, 1, 1], 'no gráfico e por dashboard também');
  assert.deepEqual(await porCampanha(), [['880001', 5]]);
  assert.deepEqual([(await resumo(db, D, D, { campanha: '880001' })).vendas, (await resumo(db, D, D, { fonte: 'sem' })).vendas], [5, 1]);
  // Assim que um pedido daquele dia disser a campanha, o histórico sai também da conta por campanha.
  await chegar(db, wiven('TRANSACTION_PAID', { trackProps: { utm_source: 'FB', utm_campaign: 'x|880001' } }, { id: 'real2', createdAt: quando }));
  assert.deepEqual(await porCampanha(), [['880001', 1]]);
  assert.equal((await resumo(db, D, D)).vendas, 2);
});

test('pedido antigo que chega atrasado: não conta de novo, não apaga o total do dia, e o reembolso sai uma vez só', async () => {
  const { db } = await duasOfertas();
  const D = '2026-12-10';
  const velho = (id, evento, situacao, mais = {}) => chegar(db, wiven(evento, {}, { id, status: situacao, createdAt: '2026-12-10T14:00:00.000Z', ...mais }));
  const dia = async () => { const r = await resumo(db, D, D); return [r.vendas, r.receita, r.devolvidas.n, r.devolvidas.liquido]; };
  await antiga(db, D, { produto: 'Produto A', campanha_id: '880001', conjunto_id: '770001', anuncio_id: '990001', vendas: 5, receita: 15000, bruto: 16000 });
  await antiga(db, D, { produto: 'Outro', vendas: 8, receita: 20000, bruto: 22000 });
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'de-hoje' }));
  assert.deepEqual(await dia(), [13, 35000, 0, 0]);
  const v = await velho('r1', 'TRANSACTION_REFUNDED', 'REFUNDED');
  assert.deepEqual([v.fora, v.mudou], [2, true]);
  assert.deepEqual(await dia(), [12, 35000 - 2735, 1, 2735], 'só a venda devolvida sai');
  assert.deepEqual((await linhas(db, "SELECT produto, vendas, receita, bruto, devolvidas FROM passado WHERE de = ? ORDER BY produto", D)), [{ produto: 'Outro', vendas: 8, receita: 20000, bruto: 22000, devolvidas: 0 }, { produto: 'Produto A', vendas: 4, receita: 12265, bruto: 13010, devolvidas: 1 }]);
  await velho('r1', 'TRANSACTION_REFUNDED', 'REFUNDED');
  await velho('r1', 'TRANSACTION_CHARGED_BACK', 'CHARGED_BACK');
  assert.deepEqual(await dia(), [12, 32265, 1, 2735], 'aviso repetido não desconta de novo');
  await velho('r2', 'TRANSACTION_REFUNDED', 'REFUNDED', { amount: 0, commissionAmount: 0 });
  assert.deepEqual(await dia(), [11, 32265 - 3066, 2, 2735 + 3066], 'sem valor no aviso, vale a média do produto');
  await velho('p1', 'TRANSACTION_PAID', 'COMPLETED');
  assert.deepEqual((await dia())[0], 11, 'pago que já estava no total não soma');
  assert.equal((await tabela(db, 'campanha', D, D)).find((l) => l.id === '880001').vendas, 3);
  assert.deepEqual((await listarVendas(db, D, D, { filtro: 'fora' })).itens.map((x) => x.fora), [2, 2, 2]);
  assert.equal((await listarVendas(db, D, D, {})).total, 0);
  // Hoje conta sempre, mesmo que você já tenha colado o total de hoje.
  await rodar(db, 'DELETE FROM vendas');
  await antiga(db, HOJE, { vendas: 9, receita: 1 });
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'agora' }))).fora, 0);
  assert.equal((await resumo(db, HOJE, HOJE)).vendas, 1);
  // Dia sem total importado, ou de outra plataforma, também conta.
  assert.equal((await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'x', createdAt: '2026-12-09T14:00:00.000Z' }))).fora, 0);
});

test('total faturado: tudo o que foi pago até hoje, igual ao histórico, sem repetir o dia da troca', async () => {
  const { db } = await duasOfertas();
  await rodar(db, 'DELETE FROM vendas');
  assert.equal(await faturado(db), 0, 'painel novo começa do zero');
  await antiga(db, '2025-04-01', { ate: '2025-04-30', plataforma: 'utmify', vendas: 3, receita: 9000 });
  await antiga(db, HOJE, { vendas: 9, receita: 70000 }); // o mesmo dia que os pedidos de verdade
  await chegar(db, wiven('TRANSACTION_PAID', {}, { id: 'a' }));
  await chegar(db, wiven('TRANSACTION_CREATED', {}, { id: 'b' }));
  await chegar(db, wiven('TRANSACTION_REFUNDED', {}, { id: 'c', status: 'REFUNDED' }));
  assert.equal(await faturado(db), 9000 + 2735);
  assert.equal((await resumo(db, '2025-01-01', HOJE)).receita, 9000 + 2735);
});

test('total de vários dias: só entra inteiro, e a tela fica sabendo quando foi cortado', async () => {
  const { db, bor, hor } = await duasOfertas();
  await antiga(db, '2026-11-01', { ate: '2026-11-24', campanha_id: '880001', vendas: 200, receita: 600000 });
  await antiga(db, '2026-12-10', { ate: '2026-12-12', campanha_id: '880001', vendas: 0, pedidos: 30, pendentes: 30, receita: 0 });
  assert.deepEqual(await blocos(db, '2026-11-01', '2026-11-30'), [{ de: '2026-11-01', ate: '2026-11-24', vendas: 200, dentro: true }]);
  assert.deepEqual((await blocos(db, '2026-11-20', '2026-12-31')).map((b) => b.dentro), [false], 'pedaço sem venda não vira aviso');
  assert.deepEqual([(await blocos(db, '2026-11-01', '2026-11-30', bor)).length, (await blocos(db, '2026-11-01', '2026-11-30', hor)).length, (await blocos(db, '2026-11-25', '2026-12-31')).length], [1, 0, 0]);
  assert.deepEqual([(await resumo(db, '2026-11-01', '2026-11-30')).vendas, (await resumo(db, '2026-11-02', '2026-11-30')).vendas], [200, 0]);
  assert.equal(soma((await serie(db, '2026-11-01', '2026-11-30')).pontos, 'vendas'), 0, 'por dia não dá para dividir');
  // O relatório diz quantas vendas não couberam na divisão pedida; com elas, a conta fecha.
  await antiga(db, '2026-11-25', { vendas: 3 });
  for (const [por, fora] of [['dia', 200], ['semana', 200], ['hora', 203], ['metodo', 203], ['oferta', 203], ['src', 203], ['mes', 0], ['plataforma', 0], ['campanha', 0], ['produto', 0]]) {
    assert.equal(await deFora(db, por, '2026-11-01', '2026-11-30'), fora, por);
    assert.equal(soma(await relatorio(db, por, '2026-11-01', '2026-11-30'), 'vendas') + fora, 203, 'fecha: ' + por);
  }
  await rodar(db, "DELETE FROM passado WHERE de = '2026-11-25'");
  const ano = await serie(db, '2026-10-01', '2026-12-31');
  assert.deepEqual(ano.pontos.map((x) => [x.ponto, x.vendas]), [['2026-10', 0], ['2026-11', 200], ['2026-12', 0]]);
});

test('várias campanhas ou conjuntos de uma vez: gasto, venda e desligados só dos escolhidos', async () => {
  const c = await ambiente();
  await conta(c.db, '1');
  for (const n of ['1', '2', '3']) {
    await objeto(c.db, '88000' + n, 'campanha', '1', 'c' + n);
    await objeto(c.db, '99000' + n, 'anuncio', '1', 'ad' + n, { campanha_id: '88000' + n, conjunto_id: '77000' + n });
    await objeto(c.db, '99100' + n, 'anuncio', '1', 'parado' + n, { campanha_id: '88000' + n, conjunto_id: '77000' + n, situacao: 'PAUSED', ligado: 0 });
    await gastar(c.db, HOJE, '99000' + n, '88000' + n, '1', 1000 * n, { conjunto_id: '77000' + n });
    await chegar(c.db, wiven('TRANSACTION_PAID', { trackProps: { utm_source: 'FB', utm_content: 'ad|99000' + n } }, { id: 'v' + n }));
  }
  const ver = async (q) => (await c.pegar(`tabela?nivel=anuncio&${q}`)).linhas.map((l) => [l.nome, l.gasto, l.vendas]);
  assert.deepEqual(await ver('campanha=880001,880003&parados=todos'), [['ad3', 3000, 1], ['ad1', 1000, 1], ['parado3', 0, 0], ['parado1', 0, 0]]);
  assert.deepEqual(await ver('conjunto=770002'), [['ad2', 2000, 1]]);
  assert.equal((await ver('campanha=')).length, 3);
  const muitas = Array.from({ length: 201 }, (_, i) => 120200000000000000 + i).join();
  assert.equal((await c.get('tabela?nivel=anuncio&campanha=' + muitas)).status, 400);
  assert.deepEqual(await ver('campanha=' + [...muitas.split(',').slice(0, 199), '880002'].join()), [['ad2', 2000, 1]], 'a lista comprida não é cortada no meio');
});

test('Todas traz também quem rodou nos últimos três dias: é o que se pausa à noite e religa de manhã', async () => {
  const c = await ambiente();
  await conta(c.db, '1');
  await c.mandar('dashboards', { nome: 'Bor', contas: ['1'], palavras: ['bor'] });
  const criar = async (n, nome, diaDoGasto, extra = { situacao: 'PAUSED', ligado: 0 }) => {
    await objeto(c.db, '88000' + n, 'campanha', '1', nome, { dash_id: /bor/.test(nome) ? 'bor' : null, ...extra });
    await objeto(c.db, '99000' + n, 'anuncio', '1', 'ad ' + nome, { campanha_id: '88000' + n, conjunto_id: '77000' + n, ...extra });
    if (diaDoGasto) await gastar(c.db, diaDoGasto, '99000' + n, '88000' + n, '1', 500);
  };
  await criar(1, 'ligada bor', null, { situacao: 'ACTIVE', ligado: 1 });
  await criar(2, 'pausada ontem bor', '2026-12-23');
  await criar(3, 'pausada há três dias', '2026-12-21');
  await criar(4, 'pausada antes', '2026-12-20');
  await criar(5, 'apagada', '2026-12-23', { situacao: 'DELETED', ligado: 0 });
  const nomes = async (q) => (await c.pegar('tabela?nivel=campanha&' + q)).linhas.map((l) => l.nome);
  assert.deepEqual(await nomes('parados=ativos'), ['ligada bor', 'pausada há três dias', 'pausada ontem bor'], 'ligadas primeiro, depois as mais novas');
  assert.deepEqual(await nomes('parados=ativos&dash=bor'), ['ligada bor', 'pausada ontem bor']);
  const processando = (ligado) => rodar(c.db, "UPDATE objetos SET situacao = 'IN_PROCESS', ligado = ? WHERE id = '880001'", ligado);
  await processando(1);
  assert.deepEqual(await nomes('parados=ativos'), ['ligada bor', 'pausada há três dias', 'pausada ontem bor'], 'mudou o orçamento e a Meta está processando: não some');
  await processando(0);
  assert.ok(!(await nomes('parados=ativos')).includes('ligada bor'), 'pausada que a Meta está processando não é ativa');
  await rodar(c.db, "UPDATE objetos SET situacao = 'ACTIVE', ligado = 1 WHERE id = '880001'");
  assert.deepEqual(await nomes('parados=ativos&de=2026-11-01&ate=2026-11-30'), ['ligada bor'], 'período que já passou não ganha linha vazia');
  assert.deepEqual((await c.pegar('tabela?nivel=anuncio&parados=ativos')).linhas.map((l) => l.nome), ['ad ligada bor', 'ad pausada há três dias', 'ad pausada ontem bor']);
});

test('trilha da venda e lista de campanhas paradas', async () => {
  const { db } = await duasOfertas();
  await objeto(db, '880010', 'campanha', '1', 'bor parada', { situacao: 'PAUSED', ligado: 0, dash_id: 'bordado' });
  await objeto(db, '880011', 'campanha', '1', 'bor apagada', { situacao: 'DELETED', ligado: 0, dash_id: 'bordado' });
  await objeto(db, '880012', 'campanha', '1', 'bor sem gasto', { ligado: 1, dash_id: 'bordado' });
  const nomes = async (parados) => (await tabela(db, 'campanha', HOJE, HOJE, { dash: 'bordado', parados })).map((l) => l.nome).sort();
  assert.deepEqual(await nomes(null), ['[BOR] escala', 'bor conta dois']);
  assert.deepEqual(await nomes('ativos'), ['[BOR] escala', 'bor conta dois', 'bor sem gasto']);
  assert.deepEqual(await nomes('pausados'), ['[BOR] escala', 'bor conta dois', 'bor parada']);
  assert.deepEqual(await nomes('todos'), ['[BOR] escala', 'bor conta dois', 'bor parada', 'bor sem gasto']);
  assert.deepEqual(await nomes('toString'), await nomes('ativos'));
  const v = await chegar(db, wiven('TRANSACTION_PAID', { trackProps: { utm_source: 'FB', utm_campaign: 'x|880001', sck: 'cl-visitante-01' } }));
  await rodar(db, "INSERT INTO eventos (id, visitante, tipo, em, dia, pagina) VALUES ('e2', 'visitante-01', 'ic', ?1, ?2, '/'), ('e1', 'visitante-01', 'visita', ?1 - 60000, ?2, '/')", v.criada_em, HOJE);
  const t = await umaVenda(db, v.id);
  assert.deepEqual([t.campanha, t.dashboard, t.passos.map((p) => p.tipo), t.receita], ['[BOR] escala', 'Bordado', ['visita', 'ic'], 2735]);
  assert.equal(await umaVenda(db, 'nada'), null);
});
