// O plano grátis deixa ler 5 milhões de linhas por dia e fazer 50 consultas por chamada. Passar disso pararia de guardar vendas.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { anotarLidas, linhas, rodar, uma } from '../src/banco.js';
import { blocos, resumo, tabela } from '../src/painel.js';
import { limpeza } from '../src/tarefas.js';
import { rotina } from '../src/worker.js';
import { AGORA, ambiente, amostra, CELULAR, codigoDe, conta, contarIdas, gastar, HOJE, novo, objeto, UTMS, wiven } from './apoio.mjs';

// Tabelas que crescem sem parar, e os índices que só têm o que foge do normal: esses podem ser lidos inteiros.
const GRANDES = new Set(['vendas', 'eventos', 'anuncio_dia', 'campanha_hora', 'objetos', 'avisos_recebidos', 'visitantes', 'pixel_eventos', 'pagina_dia', 'cotacoes']);
const PEQUENOS = /INDEX (vendas_extra|vendas_sem_dash|vendas_sem_cambio|avisos_atencao|pixel_fila)\b/;
async function varreduras(db, sql) {
  const donos = new Map([...sql.matchAll(/(?:\b(?:FROM|JOIN|UPDATE|INTO)|,)\s+(\w+)(?:\s+(?:AS\s+)?(\w+))?/gi)].flatMap(([, tabela, apelido]) => [[tabela, tabela], [apelido ?? tabela, tabela]]).filter(([, t]) => GRANDES.has(t)));
  const plano = (await linhas(db, 'EXPLAIN QUERY PLAN ' + sql)).map((x) => x.detail);
  if (/LIMIT \d+$/.test(sql.trim()) && !plano.some((d) => d.includes('TEMP B-TREE FOR ORDER'))) return []; // lista dos mais novos: para assim que enche
  return plano.filter((d) => donos.has(/^SCAN (\w+)/.exec(d)?.[1]) && !PEQUENOS.test(d));
}

test('nada que roda o dia inteiro lê uma tabela grande de ponta a ponta', async () => {
  const consultas = new Map();
  let contagem = 0;
  const a = await ambiente({ BUSCAR: async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ data: [] }), text: async () => '' }) });
  const real = a.db;
  a.env.DB = { ...real, prepare: (sql) => { contagem++; consultas.set(sql, (consultas.get(sql) ?? new Set()).add(onde)); return real.prepare(sql); } };
  let onde = 'preparo';
  await conta(real, '1', 'Conta 1', { moeda: 'USD' });
  const { id: dash } = await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: ['bordado', 'Produto'] });
  await objeto(real, '120000000000000001', 'campanha', '1', 'bordado | teste', { dash_id: dash });
  await gastar(real, HOJE, '120000000000000003', '120000000000000001', '1', 500);
  const c = await codigoDe(real, dash);
  await a.mandar('pixels', { nome: 'P', numero: '1234567890123', dash_id: dash, eventos: ['PageView', 'ViewContent', 'InitiateCheckout', 'AddPaymentInfo', 'Purchase'] });
  await a.mandar('regras', { nome: 'CPA', modo: 'avisar', regra: { nivel: 'campanha', condicoes: [{ metrica: 'custo', op: 'maior', valor: 1 }], acao: { tipo: 'pausar' }, periodo: '7', cada: 15 } });
  const [w, cakto] = [await a.webhook('wiven'), await a.webhook('cakto')];
  await limpeza(a.env.DB, AGORA);

  const maximo = {};
  const medir = async (nome, fazer) => { onde = nome; contagem = 0; await fazer(); maximo[nome] = contagem; };
  const evento = (corpo) => a.pedir('POST', '/e', { corpo: JSON.stringify({ c, v: 'visitante-1', p: '/', u: UTMS, x: [], ...corpo }), cabecalhos: { origin: 'https://loja.test', 'user-agent': CELULAR } });
  await medir('visita', () => evento({ id: 'evento-001', t: 'visita' }));
  await medir('ficou', () => evento({ id: 'evento-001', t: 'viu' }));
  await medir('ic', () => evento({ id: 'evento-002', t: 'ic', o: 'OFERTA1' }));
  await medir('pix', () => a.pedir('POST', w.caminho, { corpo: wiven('TRANSACTION_CREATED') }));
  await medir('paga', () => a.pedir('POST', w.caminho, { corpo: wiven('TRANSACTION_PAID', {}, { status: 'APPROVED' }) }));
  await medir('outra plataforma', () => a.pedir('POST', cakto.caminho, { corpo: amostra('cakto') }));
  for (let i = 0; i < 6; i++) await medir('minuto ' + i, () => rotina(a.env, { agora: AGORA + i * 60e3 }));
  await medir('meia-noite', () => rotina(a.env, { agora: Date.parse('2026-12-25T03:12:00Z') }));
  for (const c of ['pulso', 'inicio', 'opcoes', 'painel', 'painel?de=2026-12-18&ate=2026-12-24', 'painel?dash=' + dash, 'painel?conta=1', 'pagina', 'pagina?dash=' + dash, 'tabela?nivel=campanha', 'tabela?nivel=anuncio&dash=' + dash, 'vendas', 'venda?id=wiven:tx1', 'webhooks', 'avisos', 'notificacoes', 'pixels', 'regras']) await medir(c, () => a.pegar(c));

  // Uma vez por dia pode: fechar os dias, tirar o que é velho e rever de quem é cada campanha.
  const ruins = [];
  for (const [sql, todos] of consultas) {
    const quem = [...todos].filter((x) => !['preparo', 'meia-noite'].includes(x));
    if (quem.length) for (const d of await varreduras(real, sql)) ruins.push(`${quem}: ${d} | ${sql.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
  assert.deepEqual(ruins, []);
  assert.ok(consultas.size > 60, 'o teste passou mesmo pelas consultas');
  for (const [nome, n] of Object.entries(maximo)) assert.ok(n <= 45, `${nome}: ${n} consultas`);
});

test('cada pedido vai poucas vezes ao banco: cada ida gasta processador, e o plano grátis dá 10 ms por pedido', async () => {
  let daMeta = [];
  const a = await ambiente({ BUSCAR: async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ data: daMeta, events_received: 1 }), text: async () => '' }) });
  await conta(a.db, '1');
  await objeto(a.db, '120000000000000001', 'campanha', '1', 'bordado | teste');
  await gastar(a.db, HOJE, '120000000000000003', '120000000000000001', '1', 500);
  const { id: dash } = await a.mandar('dashboards', { nome: 'Bordado', contas: ['1'], palavras: ['bordado'] });
  const c = await codigoDe(a.db, dash);
  const { id } = await a.mandar('pixels', { nome: 'P', numero: '1234567890123', dash_id: dash, acesso: 'x'.repeat(50) });
  const w = await a.webhook('wiven');
  const idas = contarIdas(a.env);
  await a.pegar('pulso'); // a primeira de todas ainda confere as tabelas
  const conferir = async (nome, maximo, fazer) => { const n = await idas(fazer); assert.ok(n <= maximo, `${nome}: ${n} idas, o máximo é ${maximo}`); };
  const evento = (t, n) => a.pedir('POST', '/e', { corpo: { id: 'evento-' + n, c, t, v: 'visitante-1', p: '/', u: UTMS, x: ['utmify'] }, cabecalhos: { origin: `https://loja-${n}.test`, 'user-agent': CELULAR } }); // endereço novo a cada vez: o pior caso, porque ele ainda entra na lista
  const vender = (tx, situacao, evento = 'TRANSACTION_PAID') => a.pedir('POST', w.caminho, { corpo: wiven(evento, { trackProps: UTMS }, { id: tx, status: situacao }) });
  for (const modo of ['ensaio', 'ligado']) {
    if (modo === 'ligado') await a.mandar('pixels/modo', { id, modo, confirmado: true });
    await conferir('visita ' + modo, 2, () => evento('visita', modo + '1'));
    await conferir('ficou ' + modo, 2, () => evento('viu', modo + '1'));
    await conferir('ic ' + modo, 2, () => evento('ic', modo + '2'));
    if (modo === 'ensaio') await conferir('produto novo', 6, () => vender('novo', 'PENDING', 'TRANSACTION_CREATED'));
    await conferir('pix ' + modo, 3, () => vender('pix' + modo, 'PENDING', 'TRANSACTION_CREATED'));
    await conferir('paga ' + modo, 6, () => vender('pix' + modo, 'COMPLETED'));
  }
  assert.equal((await linhas(a.db, "SELECT 1 FROM pixel_eventos WHERE evento = 'Purchase'")).length, 2, 'as duas compras passaram pelo pixel');
  for (const [c, maximo] of Object.entries({ pulso: 1, inicio: 1, opcoes: 1, pagina: 1, teste: 1, painel: 2, 'painel?de=2026-12-18&ate=2026-12-24': 2, 'tabela?nivel=campanha': 2, vendas: 1, notificacoes: 1, webhooks: 1, avisos: 1, pixels: 2, regras: 1, taxas: 1 })) await conferir(c, maximo, () => a.pegar(c));
  await a.mandar('atualizar', { desde: AGORA + 60e3, conta: '1', tipo: 'gasto' }, { agora: AGORA + 60e3 });
  daMeta = [{ date_start: HOJE, ad_id: '120000000000000003', adset_id: '120000000000000002', campaign_id: '120000000000000001', spend: '77.10', impressions: '10', inline_link_clicks: '1' }];
  await conferir('Atualizar uma conta', 2, () => a.mandar('atualizar', { desde: AGORA + 120e3, conta: '1', tipo: 'gasto' }, { agora: AGORA + 120e3 }));
  assert.equal((await uma(a.db, 'SELECT gasto FROM anuncio_dia WHERE anuncio_id = ? AND dia = ?', '120000000000000003', HOJE)).gasto, 7710, 'e gravou o gasto novo');
  daMeta = [];
  await conferir('rotina com a limpeza do dia', 14, () => rotina(a.env, { agora: AGORA }));
  for (let i = 1; i < 6; i++) await conferir('rotina ' + i, 8, () => rotina(a.env, { agora: AGORA + i * 60e3 }));
});

test('leituras pedidas ao mesmo tempo vão juntas, cada uma recebe a sua, e um erro não trava as próximas', async () => {
  const a = await ambiente();
  const idas = contarIdas(a.env);
  const db = a.env.DB;
  let r;
  assert.equal(await idas(async () => { r = await Promise.all([linhas(db, 'SELECT 1 AS n UNION SELECT 2'), uma(db, 'SELECT ? AS n', 'b'), uma(db, 'SELECT 1 AS n WHERE 0')]); }), 1);
  assert.deepEqual(r, [[{ n: 1 }, { n: 2 }], { n: 'b' }, null]);
  const ruins = await Promise.allSettled([linhas(db, 'SELECT 1 AS n'), linhas(db, 'SELECT * FROM nao_existe'), linhas(db, 'SELECT ?', undefined)]);
  assert.deepEqual(ruins.map((x) => x.status), ['rejected', 'rejected', 'rejected']);
  assert.deepEqual(await uma(db, 'SELECT 3 AS n'), { n: 3 });
});

test('dia fechado mostra o mesmo que o dia aberto, e fica depois que as visitas antigas saem', async () => {
  const db = await novo();
  await conta(db, '1');
  await rodar(db, "INSERT INTO dashboards (id, nome, contas, criada_em) VALUES ('bor', 'Bor', '[\"1\"]', 1)");
  await rodar(db, "UPDATE dashboards SET palavras = '[\"c11\"]'");
  for (const [c, dash] of [['11', 'bor'], ['12', null]]) await objeto(db, c, 'campanha', '1', 'c' + c, { dash_id: dash });
  let s = 5;
  const sorte = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * n); };
  const certo = new Map();
  for (let i = 0; i < 400; i++) {
    const [dias, tipo, v] = [sorte(4), sorte(3) ? 'visita' : 'ic', 'pessoa-' + sorte(25)];
    const dia = new Date(Date.parse(HOJE) - dias * 864e5).toISOString().slice(0, 10);
    const [c, cj, ad] = [['11', '21', '31'], ['11', '21', '32'], ['12', '22', '33'], ['11', null, null], [null, null, null]][sorte(5)];
    const clique = tipo === 'visita' && c && sorte(3) ? 'k' + i : null; // sem ele, a pessoa recarregou ou voltou: não é outra visita
    await rodar(db, 'INSERT INTO eventos (id, visitante, tipo, em, dia, campanha_id, conjunto_id, anuncio_id, clique) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 'e' + i, v, tipo, AGORA - dias * 864e5, dia, c, cj, ad, clique);
    const k = [dia, tipo, c, cj, ad].join('|');
    if (c && (tipo === 'ic' || clique)) certo.set(k, (certo.get(k) ?? new Set()).add(clique ?? v));
  }
  const DE = '2026-12-21';
  const naMao = (tipo, quais = () => true, de = DE) => [...certo].filter(([k]) => { const [dia, t, c, cj, ad] = k.split('|'); return t === tipo && dia >= de && quais({ c, cj, ad }); }).reduce((n, [, g]) => n + g.size, 0);
  const conferir = async (quando) => {
    for (const [f, quais] of [[{}, () => true], [{ dash: 'bor' }, (x) => x.c === '11'], [{ dash: 'sem' }, (x) => x.c === '12']]) {
      for (const de of [DE, '2026-12-23', HOJE]) {
        const r = await resumo(db, de, HOJE, f);
        assert.deepEqual([r.visitas_pagina, r.ic], [naMao('visita', quais, de), naMao('ic', quais, de)], `${quando}: ${JSON.stringify(f)} desde ${de}`);
      }
    }
    for (const [nivel, id, quais] of [['campanha', '11', (x) => x.c === '11'], ['conjunto', '21', (x) => x.cj === '21'], ['anuncio', '31', (x) => x.ad === '31']]) {
      const l = (await tabela(db, nivel, DE, HOJE)).find((x) => x.id === id);
      assert.deepEqual([l.visitas_pagina, l.ic], [naMao('visita', quais), naMao('ic', quais)], `${quando}: ${nivel}`);
    }
  };
  await conferir('aberto');
  await limpeza(db, Date.parse('2026-12-24T03:05:00Z')); // meia-noite e cinco: o dia 23 ainda pode receber a última visita
  assert.equal((await uma(db, "SELECT valor FROM ajustes WHERE chave = 'pagina_aberta'")).valor, '2026-12-23');
  await conferir('fechado até o dia 22');
  await limpeza(db, AGORA);
  await conferir('fechado até ontem');
  await rodar(db, 'DELETE FROM eventos WHERE dia < ?', HOJE);
  await conferir('sem as visitas antigas');
});

// Em 26/12/2026 o histórico importado, lido inteiro a cada troca de número, foi 42% do que o plano grátis deixa ler no dia.
test('quem olha para hoje não lê o histórico importado', async () => {
  const a = await ambiente();
  const planos = [];
  const espia = { ...a.db, prepare: (sql) => { if (/FROM passado x/.test(sql)) planos.push(sql); return a.db.prepare(sql); } };
  await blocos(espia, HOJE, HOJE);
  await blocos(espia, HOJE, HOJE, 'uma');
  assert.equal(planos.length, 2);
  for (const sql of planos) assert.match((await linhas(a.db, 'EXPLAIN QUERY PLAN ' + sql)).map((x) => x.detail).join(' | '), /SEARCH x USING INDEX passado_ate/);
});

test('avisos e mudanças das regras ficam dois dias, e o último aviso fica sempre', async () => {
  const { db } = await ambiente();
  const [dia, velho] = [864e5, AGORA - 3 * 864e5];
  for (const em of [velho, AGORA - dia, AGORA]) { await rodar(db, "INSERT INTO notificacoes (em, tipo, titulo, texto) VALUES (?, 'paga', 'x', 'x')", em); await rodar(db, "INSERT INTO registros (em, dia, regra_id, texto) VALUES (?, 'x', 1, 'x')", em); }
  await limpeza(db, AGORA);
  assert.deepEqual([(await linhas(db, 'SELECT id FROM notificacoes')).map((x) => x.id), (await linhas(db, 'SELECT id FROM registros')).map((x) => x.id)], [[2, 3], [2, 3]]);
  await limpeza(db, AGORA + 9 * dia);
  assert.deepEqual([(await linhas(db, 'SELECT id FROM notificacoes')).map((x) => x.id), (await linhas(db, 'SELECT id FROM registros')).length], [[3], 0], 'sem ele a numeração recomeçaria, e o sino contaria errado');
});

test('a conta do consumo só pausa a tela, e recomeça quando o limite vira', async () => {
  const a = await ambiente();
  const pulso = async (agora) => (await a.pegar('pulso', { agora })).economia;
  const ler = (n) => linhas({ prepare: () => ({ bind: () => ({ all: async () => ({ results: [], meta: { rows_read: n } }) }) }) }, 'x');
  await ler(4_900);
  await anotarLidas(a.db, AGORA);
  assert.equal((await linhas(a.db, "SELECT * FROM ajustes WHERE chave LIKE 'lidas:%'")).length, 0, 'pouca coisa: nem anota');
  await ler(2_900_000);
  await anotarLidas(a.db, AGORA);
  assert.equal(await pulso(AGORA), false);
  await ler(100_000);
  await anotarLidas(a.db, AGORA);
  assert.equal(await pulso(AGORA), true);
  assert.equal((await a.get('painel')).status, 200, 'o painel continua abrindo');
  const amanha = Date.parse('2026-12-25T00:00:30Z'); // 21h no Brasil
  assert.equal(await pulso(amanha), false);
  await ler(50_000);
  await anotarLidas(a.db, amanha);
  assert.deepEqual((await linhas(a.db, "SELECT chave FROM ajustes WHERE chave LIKE 'lidas:%'")).map((x) => x.chave), ['lidas:2026-12-25']);
});

test('nada no servidor liga a biblioteca de idiomas: ela sozinha passa dos 10 ms de processador do plano grátis', () => {
  const pasta = new URL('../src/', import.meta.url);
  const arquivos = readdirSync(pasta).filter((f) => f.endsWith('.js'));
  assert.ok(arquivos.length > 25);
  assert.deepEqual(arquivos.filter((f) => /toLocale|\bIntl\.|localeCompare/.test(readFileSync(new URL(f, pasta), 'utf8'))), []);
});
