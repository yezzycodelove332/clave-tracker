// A página de vendas vista pelo painel: de quem ela é, o que conta como IC nela, e o exame antes de rodar anúncio.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lerAjuste, linhas, rodar } from '../src/banco.js';
import { resumo } from '../src/painel.js';
import { AGORA, ambiente, CELULAR, codigoDe, conta, contar, HOJE, objeto, paginasAntigas, semClique, UTMS } from './apoio.mjs';

async function comPagina(extra) {
  const a = await ambiente(extra);
  let n = 0;
  const chegar = async (t, { site = 'loja.com.br', agora = AGORA, ...corpo } = {}) => {
    const r = await a.pedir('POST', '/e', { agora, corpo: { id: 'evento-' + String(++n).padStart(4, '0'), v: 'visitante-01', t, p: '/', u: {}, x: [], ...corpo }, cabecalhos: { origin: 'https://' + site, 'user-agent': CELULAR } });
    return r.status === 200 ? r.json() : r.status;
  };
  return { ...a, chegar, sites: async () => (await a.pegar('pagina')).sites };
}

test('cada oferta tem o seu código, a Geral também, e nenhum muda sozinho', async () => {
  const a = await ambiente();
  await a.mandar('dashboards', { nome: 'Bordado' });
  await a.mandar('dashboards', { nome: 'Horta' });
  const ler = async () => { const i = await a.pegar('inicio'); return [i.codigo_geral, ...i.dashboards.map((d) => d.codigo)]; };
  const codigos = await ler();
  assert.equal(new Set(codigos).size, 3);
  codigos.forEach((c) => assert.match(c, /^[0-9a-f]{12}$/));
  await a.mandar('dashboards', { id: 'bordado', nome: 'Bordado Novo', palavras: ['x'] });
  assert.deepEqual(await ler(), codigos);
});

test('a página entra sozinha na lista, na primeira visita, e dá para bloquear a que não é sua', async () => {
  const a = await comPagina();
  await a.mandar('dashboards', { nome: 'Bordado' });
  const [c, geral] = [await codigoDe(a.db, 'bordado'), await codigoDe(a.db)];
  assert.deepEqual(await Promise.all([a.chegar('visita', { c }), a.chegar('visita', { c }), a.chegar('visita', { c, site: 'www.loja.com.br' })]), [204, 204, 204]);
  assert.deepEqual((await a.sites()).sort((x, y) => x.site.localeCompare(y.site)), [{ site: 'loja.com.br', dash_id: 'bordado' }, { site: 'www.loja.com.br', dash_id: 'bordado' }], 'ao mesmo tempo, nenhuma se perde nem se repete');

  await a.chegar('visita', { c, site: 'clone.com' });
  await a.chegar('ic', { c: geral, site: 'clone.com' });
  const n = await contar(a.db, 'eventos');
  assert.equal(n, 5);
  await a.mandar('pagina/site', { site: 'clone.com', fora: true });
  assert.deepEqual((await a.sites()).filter((s) => s.fora), [{ site: 'clone.com', dash_id: 'bordado', fora: 1 }, { site: 'clone.com', dash_id: null, fora: 1 }], 'bloqueia o endereço inteiro, em toda oferta');
  assert.deepEqual([await a.chegar('visita', { c, site: 'clone.com' }), await a.chegar('ic', { c: geral, site: 'clone.com' }), await a.chegar('ic', { site: 'clone.com' })], [403, 403, 403]);
  assert.deepEqual([await contar(a.db, 'eventos'), await a.chegar('ic', { c })], [n, 204], 'e as outras continuam contando');
  await a.mandar('pagina/site', { site: 'clone.com', fora: false });
  assert.equal(await a.chegar('visita', { c, site: 'clone.com' }), 204);
  assert.ok((await a.sites()).every((s) => !s.fora));
  assert.equal((await a.post('pagina/site', { site: 'nunca-vi.com', fora: true })).status, 404);
  assert.equal((await a.post('sites', { site: 'loja.com.br' })).status, 404, 'liberar site não existe mais');
});

test('a lista de endereços não cresce sem fim, e a visita continua contando', async () => {
  const a = await comPagina();
  await paginasAntigas(a.db, ...Array.from({ length: 200 }, (_, i) => [`pagina-${i}.com`]));
  assert.equal(await a.chegar('visita', { c: await codigoDe(a.db), site: 'mais-uma.com' }), 204);
  assert.deepEqual([(await a.sites()).length, await contar(a.db, 'eventos')], [200, 1]);
});

test('o que conta como IC: a página recebe a regra da oferta dela na visita', async () => {
  const a = await comPagina();
  await conta(a.db, '1');
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'horta | teste');
  await a.mandar('dashboards', { nome: 'Bordado' });
  await a.mandar('dashboards', { nome: 'Horta', contas: ['1'], palavras: ['horta'] });
  const [bordado, horta, geral] = [await codigoDe(a.db, 'bordado'), await codigoDe(a.db, 'horta'), await codigoDe(a.db)];
  assert.equal(await a.chegar('visita', { c: bordado }), 204, 'automático: a página já sabe o que fazer');

  await a.mandar('pagina/ic', { dash: 'bordado', por: 'texto', valor: ' Adquirir ,  quero   agora, adquirir,Adquirir, a' });
  const regra = { ic: ['texto', ['Adquirir', 'quero agora', 'adquirir']] };
  assert.deepEqual([await a.chegar('visita', { c: bordado }), await a.chegar('visita', { c: horta }), await a.chegar('visita', { c: geral })], [regra, 204, 204], 'só a da oferta dela');
  assert.equal(await a.chegar('ic', { c: bordado }), 204, 'só a visita precisa da regra');
  assert.deepEqual((await a.pegar('inicio')).dashboards.map((d) => d.ic), [regra.ic, null]);

  // Na Geral, é o anúncio que diz a oferta. Sem anúncio conhecido, vale a regra da Geral.
  await a.mandar('pagina/ic', { dash: 'horta', por: 'link', valor: 'pay.loja.com' });
  await a.mandar('pagina/ic', { dash: null, por: 'css', valor: '.comprar, #cta' });
  assert.deepEqual([await a.chegar('visita', { c: geral, site: 'x.com', u: UTMS }), await a.chegar('visita', { c: geral, site: 'x.com' })], [{ ic: ['link', ['pay.loja.com']] }, { ic: ['css', ['.comprar', '#cta']] }]);
  assert.deepEqual((await a.pegar('inicio')).ic_geral, ['css', ['.comprar', '#cta']]);

  // A mesma regra vale com o pixel ligado, junto da lista de pixels.
  const { id } = await a.mandar('pixels', { nome: 'P', numero: '1234567890123', dash_id: 'bordado', acesso: 'x'.repeat(50) });
  await a.mandar('pixels/modo', { id, modo: 'ligado', confirmado: true });
  assert.deepEqual(await a.chegar('visita', { c: bordado }), { x: [['1234567890123', ['PageView', 'ViewContent', 'InitiateCheckout']]], ...regra });

  await a.mandar('pagina/ic', { dash: 'bordado', por: 'auto' });
  await a.mandar('pagina/ic', { por: 'auto' });
  const i = await a.pegar('inicio');
  assert.deepEqual([i.dashboards[0].ic, i.ic_geral], [null, null]);
  for (const [corpo, erro] of [[{ por: 'texto', valor: ' , a' }, /palavra que está no botão/], [{ por: 'link' }, /pedaço do link/], [{ por: 'css', valor: '' }, /classe ou o ID/], [{ por: 'css', valor: 'a b' }, /sem espaço/], [{ por: 'css', valor: 'x{}' }, /sem espaço/], [{ por: 'css', valor: '*' }, /classe ou o ID/], [{ por: 'constructor', valor: 'abc' }, /Escolha/], [{}, /Escolha/]]) {
    const r = await a.post('pagina/ic', corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.match((await r.json()).erro, erro, JSON.stringify(corpo));
  }
  assert.equal((await a.post('pagina/ic', { dash: 'nao-existe', por: 'texto', valor: 'Comprar' })).status, 404);
});

test('o que chegou desde ontem: visitas, quantas com a UTM do anúncio, IC e o último botão', async () => {
  const a = await comPagina();
  const c = await codigoDe(a.db);
  await a.chegar('visita', { c, u: UTMS }); await a.chegar('visita', { c });
  await a.chegar('ic', { c, b: 'Adquirir' }); await a.chegar('ic', { c, b: 'Quero o básico', u: UTMS });
  await rodar(a.db, "UPDATE eventos SET em = em + 1 WHERE botao = 'Quero o básico'");
  const p = await a.pegar('pagina');
  assert.deepEqual(p.chegando.map((x) => [x.site, x.tipo, x.n, x.de_anuncio, x.botao]), [['loja.com.br', 'ic', 2, 1, 'Quero o básico'], ['loja.com.br', 'visita', 2, 1, null]]);
  assert.deepEqual([p.script, p.vendas, p.pixels], ['https://clave.test/t.js', { n: 0, com_utm: 0 }, []]);
  assert.deepEqual((await a.pegar('pagina', { agora: AGORA + 3 * 864e5 })).chegando, []);
});

const pagina = (script) => `<html>${script}<script>fbq('init', '555000111222');</script><script src="https://cdn.utmify.com.br/x.js"></script>
  <a href="https://checkout.loja.com/abc?offer=1">Comprar</a><a href="https://checkout.loja.com/abc?offer=2">2</a><img src="https://x.com/checkout.png"></html>`;
test('testar página: diz de quem é o código, e mostra o que chegou sem sujar os números', async () => {
  const pedidos = [];
  let script = '';
  const a = await comPagina({ BUSCAR: async (url) => { pedidos.push(url); return url.includes('/r') ? { ok: false, status: 301, headers: new Headers({ location: 'https://loja.com.br/final' }) } : { ok: true, status: 200, headers: new Headers(), text: async () => pagina(script) }; } });
  for (const ruim of ['http://loja.com.br', 'https://127.0.0.1/', 'https://localhost', 'https://10.0.0.1/', 'https://intranet', 'https://loja.com.br:8080/', '', 'https://metadata.google.internal/']) assert.equal((await a.post('testar', { endereco: ruim })).status, 400, ruim);
  assert.equal(pedidos.length, 0);
  await a.mandar('dashboards', { nome: 'Bordado' });
  const [c, geral] = [await codigoDe(a.db, 'bordado'), await codigoDe(a.db)];
  const testar = async (tag) => { script = tag; return a.mandar('testar', { endereco: 'loja.com.br/r' }); };
  const posto = (codigo) => `<script async src="https://clave.test/t.js?c=${codigo}"></script>`;

  const t = await testar(posto(c));
  assert.deepEqual([t.script, t.de, t.links, t.checkouts, t.pixels, t.utmify, t.utmify_pixel, t.conhecido, t.fora, t.pagina], [1, 'bordado', 2, ['checkout.loja.com'], ['555000111222'], true, false, false, false, 'https://loja.com.br/final']);
  assert.deepEqual([(await testar('')).script, (await testar('')).de], [0, 'antigo']);
  for (const [tag, script, de] of [[posto(geral), 1, 'geral'], [posto('0123456789ab'), 1, 'outro'], ['<script src="https://clave.test/t.js" data-checkout="x.com" async></script>', 1, 'antigo'], [posto(c) + posto(c), 2, 'bordado'], [`<!-- https://clave.test/t.js?c=${c} -->`, 0, 'antigo'], ['<script src="https://outro.test/t.js?c=abc"></script>', 0, 'antigo']]) {
    const x = await testar(tag);
    assert.deepEqual([x.script, x.de], [script, de], tag);
  }

  await a.mandar('pagina/ic', { dash: 'bordado', por: 'texto', valor: 'Comprar' });
  const { codigo, abrir } = await testar(posto(c));
  const u = new URL(abrir);
  assert.equal(u.searchParams.get('clave_teste'), codigo);
  const veio = { c, k: codigo, u: { utm_content: u.searchParams.get('utm_content') } };
  assert.deepEqual(await a.chegar('visita', { ...veio, x: ['555000111222', '<b>', 'utmify'] }), { ic: ['texto', ['Comprar']] }, 'o teste usa a mesma regra da visita de verdade');
  assert.equal(await a.chegar('viu', { ...veio, x: ['utmify'], l: { links: 3, utm: 2, contam: ['Comprar', '<b>x</b>', 7, ''], faltam: Array.from({ length: 20 }, (_, i) => 'Botão ' + i), saem: 'errado' } }), 204);
  assert.equal(await a.chegar('ic', { ...veio, b: 'Comprar', o: 'OF1', l: { links: 1, utm: 1 } }), 204);
  const { teste, pixels } = await a.pegar('teste');
  assert.deepEqual(teste.passos.map((p) => [p.tipo, p.de, p.utm, p.links, p.com_utm, p.outros]), [['visita', 'bordado', true, 0, 0, ['555000111222', 'utmify']], ['viu', 'bordado', true, 3, 2, ['utmify']], ['ic', 'bordado', true, 1, 1, []]]);
  assert.deepEqual([teste.passos[1].contam, teste.passos[1].faltam.length, teste.passos[1].saem, teste.passos[2].botao, teste.passos[2].oferta, pixels], [['Comprar', '<b>x</b>', '7'], 8, [], 'Comprar', 'OF1', []]);
  assert.deepEqual([await contar(a.db, 'eventos'), await a.sites()], [0, []], 'o teste não entra nos números nem na lista');

  // Na página aberta no computador de quem a monta, só o teste funciona. E só com o código do teste em andamento.
  assert.deepEqual(await a.chegar('visita', { ...veio, site: 'localhost' }), { ic: ['texto', ['Comprar']] });
  assert.equal(await a.chegar('visita', { ...veio, k: 'outro-teste' }), 403);
  for (let i = 0; i < 30; i++) await a.chegar('ic', veio);
  assert.equal((await a.pegar('teste')).teste.passos.length, 20);

  // Depois da primeira visita de verdade a página é conhecida, e bloqueada o teste avisa.
  await a.chegar('visita', { c });
  assert.equal((await a.pegar('teste')).teste.conhecido, true);
  await a.mandar('pagina/site', { site: 'loja.com.br', fora: true });
  assert.equal((await a.pegar('teste')).teste.fora, true);
  await rodar(a.db, "UPDATE ajustes SET valor = json_set(valor, '$.em', ?) WHERE chave = 'teste_pagina'", AGORA - 31 * 60e3);
  assert.equal(await a.chegar('visita', veio), 403, 'o teste vale por meia hora');
});

test('quem instalou antes: as tabelas ganham os códigos, e a página antiga continua contando', async () => {
  const a = await comPagina();
  await a.mandar('dashboards', { nome: 'Bordado' });
  const { preparar } = await import('../src/banco.js');
  for (const c of ['codigo', 'ic']) await rodar(a.db, 'ALTER TABLE dashboards DROP COLUMN ' + c);
  await semClique(a.db);
  await rodar(a.db, 'ALTER TABLE aparelhos DROP COLUMN chaves');
  await rodar(a.db, "DELETE FROM ajustes WHERE chave = 'codigo_geral'");
  await rodar(a.db, "UPDATE ajustes SET valor = '4' WHERE chave = 'esquema'");
  await paginasAntigas(a.db, ['loja.com.br', 'bordado']);
  await preparar({ ...a.db }); // outro começo: esquece que já conferiu
  const [c, geral] = [await codigoDe(a.db, 'bordado'), await codigoDe(a.db)];
  assert.ok(/^[0-9a-f]{12}$/.test(c) && /^[0-9a-f]{12}$/.test(geral) && c !== geral);
  assert.deepEqual([await a.chegar('visita', { u: UTMS }), await a.chegar('ic'), await a.chegar('visita', { site: 'outra.com' })], [204, 204, 403]);
  assert.deepEqual([(await linhas(a.db, 'SELECT tipo, site FROM eventos ORDER BY id')).map((e) => e.tipo), await lerAjuste(a.db, 'sites')], [['visita', 'ic'], '[{"site":"loja.com.br","dash_id":"bordado"}]']);
});

test('cada clique no anúncio que abriu a página é uma visita: recarregar e voltar não contam de novo', async () => {
  const a = await comPagina();
  await conta(a.db, '1');
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'bordado');
  const c = await codigoDe(a.db);
  const DIA = 864e5;
  const clique = (nome, fim = '') => `fb.1.${AGORA - 5000}.IwY2${'x'.repeat(30)}${nome.padEnd(12, '0')}${fim}`;
  const outro = { ...UTMS, utm_content: 'ad 9|120000000000000009' };
  const visita = async (extra) => { const antes = await contar(a.db, 'eventos', 'clique IS NOT NULL'); await a.chegar('visita', { c, u: UTMS, ...extra }); return await contar(a.db, 'eventos', 'clique IS NOT NULL') - antes; };
  const casos = [
    ['chegou pelo anúncio', { fbc: clique('um') }, 1], ['recarregou', { fbc: clique('um') }, 0], ['voltou no dia seguinte, sem clicar', { fbc: clique('um'), agora: AGORA + DIA }, 0],
    ['clicou de novo no mesmo anúncio', { fbc: clique('dois') }, 1], ['o mesmo clique, com o final que a Meta às vezes põe', { fbc: clique('dois', '.AQYBAQIA') }, 0], ['outro clique com o mesmo final', { fbc: clique('tres', '.AQYBAQIA') }, 1],
    ['outro anúncio, com o clique antigo guardado', { fbc: clique('um'), u: outro }, 1], ['o mesmo clique, aberto em outro navegador', { fbc: clique('um'), v: 'visitante-02' }, 0], ['outra pessoa, outro clique', { fbc: clique('quatro'), v: 'visitante-02' }, 1],
    ['sem o código do clique', { v: 'visitante-03' }, 1], ['sem o código, recarregou', { v: 'visitante-03' }, 0], ['sem o código, outro dia', { v: 'visitante-03', agora: AGORA + DIA }, 1],
    ['sem o código, outra pessoa no mesmo dia', { v: 'visitante-06' }, 1], ['código inventado vale como sem código', { v: 'visitante-04', fbc: 'x' }, 1], ['sem vir de anúncio', { v: 'visitante-05', u: {}, fbc: clique('um') }, 0],
  ];
  for (const [nome, extra, quantas] of casos) assert.equal(await visita(extra), quantas, nome);
  await a.chegar('ic', { c, u: UTMS, fbc: clique('novo') });
  assert.equal(await contar(a.db, 'eventos', "tipo = 'ic' AND clique IS NOT NULL"), 0, 'só a visita conta clique');
  assert.deepEqual([(await resumo(a.db, HOJE, HOJE)).visitas_pagina, (await resumo(a.db, HOJE, HOJE)).ic, (await resumo(a.db, '2026-12-25', '2026-12-25')).visitas_pagina], [8, 1, 1]);
});

test('quem atualiza no meio do dia: as visitas que já chegaram hoje continuam valendo, uma por pessoa em cada anúncio', async () => {
  const a = await comPagina();
  await conta(a.db, '1');
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'bordado');
  const c = await codigoDe(a.db);
  for (const [v, u, agora] of [['visitante-01', UTMS, AGORA], ['visitante-01', UTMS, AGORA + 5000], ['visitante-02', UTMS, AGORA], ['visitante-02', UTMS, AGORA], ['visitante-03', {}, AGORA], ['visitante-01', UTMS, AGORA - 864e5]]) await a.chegar('visita', { c, v, u, agora });
  await a.chegar('ic', { c, u: UTMS });
  await semClique(a.db);
  await rodar(a.db, 'ALTER TABLE aparelhos DROP COLUMN chaves');
  await rodar(a.db, "UPDATE ajustes SET valor = '5' WHERE chave = 'esquema'");
  await rodar(a.db, "INSERT INTO ajustes (chave, valor) VALUES ('pagina_aberta', ?)", HOJE);
  const { preparar } = await import('../src/banco.js');
  await preparar({ ...a.db });
  assert.deepEqual((await linhas(a.db, 'SELECT visitante, dia, tipo, clique FROM eventos ORDER BY em, id')).map((e) => [e.visitante.slice(-1), e.dia.slice(-2), e.tipo, e.clique]),
    [['1', '23', 'visita', null], ['1', '24', 'visita', '120000000000000003:2026-12-24'], ['2', '24', 'visita', '120000000000000003:2026-12-24'], ['2', '24', 'visita', null], ['3', '24', 'visita', null], ['1', '24', 'ic', null], ['1', '24', 'visita', null]]);
  assert.deepEqual([(await resumo(a.db, HOJE, HOJE)).visitas_pagina, (await resumo(a.db, HOJE, HOJE)).ic], [2, 1]);
});

test('abrir o painel baixa todos os arquivos de uma vez, sem um esperar pelo outro', () => {
  const pasta = new URL('../public/', import.meta.url);
  const pagina = readFileSync(new URL('index.html', pasta), 'utf8');
  const adiantados = [...pagina.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((x) => x[1]);
  const modulos = [...readdirSync(pasta).filter((f) => f.endsWith('.js') && !['intro.js', 'sw.js', 't.js'].includes(f)), ...readdirSync(new URL('telas/', pasta)).map((f) => 'telas/' + f)];
  assert.deepEqual(adiantados.toSorted(), modulos.toSorted());
});
