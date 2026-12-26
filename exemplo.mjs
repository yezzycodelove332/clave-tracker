// Um painel cheio de dados inventados, para ver como ele fica antes de instalar: node local.mjs --exemplo
// Nada aqui é de verdade nem fala com a internet. As mudanças em campanha só valem dentro do exemplo.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { PASTA } from './guardados.mjs';
import { abrirBanco } from './local-banco.mjs';
import { responder } from './src/app.js';
import { gravarVarias, preparar, rodar } from './src/banco.js';
import { aplicar } from './src/dashboards.js';
import { inicioDiario } from './src/tarefas.js';
import { diaDe, mesDe, somaDias, somaMeses } from './src/tempo.js';

const DIA = 864e5;
const DIAS = 40;
const SITE = 'https://loja-exemplo.com.br';
// Sorteio que dá sempre o mesmo resultado: o exemplo de hoje e o de amanhã contam a mesma história.
function sorteio(semente) {
  let s = semente;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const [REAL, DOLAR] = ['100000000000001', '100000000000002'];
const COTACAO = 5.4;
const id = (n) => '1200000000000' + String(n).padStart(5, '0');
// nome, conta, orçamento por dia em centavos da moeda da conta, gasto médio por dia em reais, retorno, ligada, conjuntos: [nome, [anúncios]]
const CAMPANHAS = [
  ['[BORDADO] Escala | Reels', REAL, 15000, 142, 2.3, true, [['Aberto 25 a 55', ['ad 1 | gancho da avó', 'ad 2 | antes e depois', 'ad 3 | mãos bordando']], ['Artesanato', ['ad 1 | gancho da avó', 'ad 4 | renda em casa']]]],
  ['[BORDADO] Teste de ganchos', REAL, 6000, 55, 1.4, true, [['Aberto', ['ad 5 | "não sei desenhar"', 'ad 6 | caixa de riscos', 'ad 7 | depoimento']]]],
  ['[HORTA] Escala | Aberto', REAL, 10000, 93, 1.9, true, [['Aberto 30 a 65', ['ad 1 | varanda pequena', 'ad 2 | primeira colheita']], ['Jardinagem', ['ad 3 | tempero o ano todo']]]],
  ['[HORTA] Público frio | conta em dólar', DOLAR, 1200, 61, 0.8, true, [['Interesses', ['ad 4 | terra ruim', 'ad 5 | preço da feira']]]],
  ['[HORTA] Remarketing', REAL, 3000, 0, 0, false, [['Quem viu a página', ['ad 6 | última chance']]]],
];
const OFERTAS = { bordado: { nome: 'Pacote 300 Riscos de Bordado', codigo: 'RISCOS', preco: 29.9, extra: ['Molduras de Natal', 9.9], pagina: '/bordado' }, horta: { nome: 'Horta em Casa: Guia Completo', codigo: 'HORTA1', preco: 37, extra: ['Calendário de Plantio', 12.9], pagina: '/horta' } };
const NOMES = ['Ana', 'Bruna', 'Carla', 'Denise', 'Elisa', 'Fátima', 'Gilda', 'Helena', 'Iara', 'Joana', 'Karina', 'Lúcia', 'Marta', 'Nair', 'Olga', 'Paula', 'Rita', 'Sônia', 'Tânia', 'Vera'];

export async function montarExemplo(db, agora) {
  const acaso = sorteio(7);
  const perto = (v, quanto = 0.25) => v * (1 - quanto + 2 * quanto * acaso());
  const sorteado = (lista) => lista[Math.floor(acaso() * lista.length)];
  const hoje = diaDe(agora);
  const agoraNoDia = (agora - Date.parse(hoje + 'T00:00:00-03:00')) / DIA; // quanto do dia de hoje já passou
  await preparar(db);
  const env = { DB: db, LOCAL: '1', SEGREDO: 'exemplo', BUSCAR: async () => new Response('{}', { status: 503 }) };
  const pedir = async (caminho, corpo, quando = agora, cabecalhos = {}) => {
    const r = await responder(new Request('http://127.0.0.1' + caminho, { method: corpo === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...cabecalhos }, body: corpo && JSON.stringify(corpo) }), env, quando);
    if (r.status >= 400) throw new Error(`${caminho}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json().catch(() => null);
  };

  // Contas, campanhas, conjuntos e anúncios
  for (const [conta, nome, moeda] of [[REAL, 'Conta Principal', 'BRL'], [DOLAR, 'Conta em Dólar', 'USD']]) await rodar(db, `INSERT INTO contas (id, nome, moeda, situacao, ativa, imposto_pct, gasto_em, hora_em, objetos_em, passado_em, meses_em, historico_dia)
    VALUES (?1, ?2, ?3, 1, 1, ?4, ?5, ?5, ?5, ?5, ?5, ?6)`, conta, nome, moeda, moeda === 'BRL' ? 12.15 : 0, agora - 2 * 60e3, inicioDiario(hoje));
  const dias = Array.from({ length: DIAS }, (_, i) => somaDias(hoje, i - DIAS + 1));
  await gravarVarias(db, 'cotacoes', ['dia', 'moeda'], ['dia', 'moeda', 'valor'], dias.map((dia) => ({ dia, moeda: 'USD', valor: Math.round(perto(COTACAO, 0.01) * 1e4) / 1e4 })));
  const [objetos, anuncios] = [[], []];
  CAMPANHAS.forEach(([nome, conta, orcamento, gasto, retorno, ligada, conjuntos], i) => {
    const campanha = id((i + 1) * 100);
    const base = { conta_id: conta, campanha_id: campanha, ligado: Number(ligada), situacao: ligada ? 'ACTIVE' : 'PAUSED' };
    objetos.push({ id: campanha, nivel: 'campanha', nome, orcamento, ...base });
    conjuntos.forEach(([doConjunto, lista], j) => {
      const conjunto = id((i + 1) * 100 + (j + 1) * 10);
      objetos.push({ id: conjunto, nivel: 'conjunto', nome: doConjunto, conjunto_id: conjunto, ...base });
      lista.forEach((doAnuncio, k) => {
        const anuncio = id((i + 1) * 100 + (j + 1) * 10 + k + 1);
        objetos.push({ id: anuncio, nivel: 'anuncio', nome: doAnuncio, conjunto_id: conjunto, ...base });
        const peso = [1.5, 1, 0.6][k] / lista.slice(0, 3).reduce((s, _, n) => s + [1.5, 1, 0.6][n], 0) / conjuntos.length;
        if (gasto) anuncios.push({ campanha, conjunto, anuncio, conta, gasto: gasto * peso, retorno: retorno * [1.15, 1, 0.75][k], oferta: nome.includes('BORDADO') ? 'bordado' : 'horta', nomes: { campanha: nome, conjunto: doConjunto, anuncio: doAnuncio } });
      });
    });
  });
  await gravarVarias(db, 'objetos', ['id'], ['id', 'nivel', 'conta_id', 'campanha_id', 'conjunto_id', 'nome', 'ligado', 'situacao', 'orcamento'], objetos);

  // As duas ofertas, e o que o painel tem para cada uma
  await rodar(db, "INSERT INTO ajustes (chave, valor) VALUES ('nome_geral', 'Exemplo'), ('acoes', '1')");
  const inicio = agora - DIAS * DIA;
  const bordado = (await pedir('/api/dashboards', { nome: 'Bordado Criativo', contas: [REAL], palavras: ['bordado'] }, inicio)).id;
  const horta = (await pedir('/api/dashboards', { nome: 'Horta em Casa', contas: [REAL, DOLAR], palavras: ['horta'] }, inicio)).id;
  await pedir('/api/webhooks', { nome: 'Vendas', plataforma: 'wiven' }, inicio);
  const chave = new URL((await pedir('/api/webhooks')).webhooks[0].endereco).pathname;
  await pedir('/api/taxas', { nome: 'Imposto da nota', tipo: 'imposto', pct: 6 });
  await pedir('/api/despesas', { nome: 'Edição de vídeo', categoria: 'Criativos', valor: 24000, dia: dias.at(-20), mensal: true, dash_id: bordado });
  await pedir('/api/metas', { tipo: 'lucro', valor: 30000, dias: 30 });
  await pedir('/api/regras', { nome: 'Gastou sem vender', modo: 'avisar', regra: { nivel: 'anuncio', periodo: 'hoje', cada: 30, condicoes: [{ metrica: 'custo', op: 'maior', valor: 4000 }, { metrica: 'vendas', op: 'igual', valor: 0 }], acao: { tipo: 'pausar' } } });
  await pedir('/api/pixels', { nome: 'Pixel do Bordado', numero: '100000000000009', dash_id: bordado, eventos: ['PageView', 'InitiateCheckout', 'Purchase'] }, agora - 3 * DIA);

  // Gasto de cada dia e cada hora, e as vendas que ele trouxe
  const [porDia, porHora, pedidos] = [[], new Map(), []];
  for (const [n, dia] of dias.entries()) {
    const parte = dia === hoje ? agoraNoDia : 1;
    const maisNoFim = 0.75 + 0.35 * (n / DIAS); // a operação foi crescendo
    for (const a of anuncios) {
      const gasto = Math.round(perto(a.gasto) * maisNoFim * parte * 100);
      const impressoes = Math.round(perto(gasto / 100 / 24, 0.15) * 1000);
      const cliques = Math.round(impressoes * perto(0.016));
      const visitas = Math.round(cliques * perto(0.8, 0.08));
      const oferta = OFERTAS[a.oferta];
      const quantas = Math.floor((gasto / 100 / oferta.preco) * a.retorno * perto(0.92, 0.3) + acaso());
      const ic = Math.max(quantas, Math.round(quantas * perto(2.3, 0.2) + acaso()));
      porDia.push({ dia, anuncio_id: a.anuncio, conjunto_id: a.conjunto, campanha_id: a.campanha, conta_id: a.conta, gasto, gasto_original: gasto / 100 / (a.conta === DOLAR ? COTACAO : 1), impressoes, cliques, visitas, ic, video_inicio: Math.round(impressoes * 0.82), video_3s: Math.round(impressoes * perto(0.34)), video_75: Math.round(impressoes * perto(0.05)) });
      const ate = Math.ceil(24 * parte);
      const pesos = Array.from({ length: ate }, (_, h) => (h < 6 ? 0.3 : h < 18 ? 1 : 1.5) * perto(1, 0.2));
      const soma = pesos.reduce((s, p) => s + p, 0);
      pesos.forEach((p, h) => { const c = `${dia} ${h} ${a.campanha}`; const l = porHora.get(c) ?? { dia, hora: h, campanha_id: a.campanha, conta_id: a.conta, gasto: 0 }; l.gasto += Math.round((gasto * p) / soma); porHora.set(c, l); });
      for (let v = 0; v < quantas; v++) {
        const hora = (6 + 17.8 * Math.sqrt(acaso())) / 24;
        pedidos.push({ a, oferta, em: Date.parse(dia + 'T00:00:00-03:00') + Math.floor((dia === hoje ? hora * parte : hora) * DIA) });
      }
    }
  }
  await gravarVarias(db, 'anuncio_dia', ['dia', 'anuncio_id'], Object.keys(porDia[0]), porDia);
  await gravarVarias(db, 'campanha_hora', ['dia', 'hora', 'campanha_id'], ['dia', 'hora', 'campanha_id', 'conta_id', 'gasto'], [...porHora.values()]);

  // As vendas entram pela mesma porta das de verdade: o aviso do checkout
  pedidos.sort((x, y) => x.em - y.em);
  for (const [n, { a, oferta, em }] of pedidos.entries()) {
    const semOrigem = acaso() < 0.06;
    const [pix, comExtra, sorte] = [acaso() < 0.72, acaso() < 0.3, acaso()];
    const valor = oferta.preco + (comExtra ? oferta.extra[1] : 0);
    const itens = [[oferta.nome, oferta.preco], ...(comExtra ? [oferta.extra] : [])];
    const utms = semOrigem ? {} : { utm_source: 'FB', utm_campaign: `${a.nomes.campanha}|${a.campanha}`, utm_medium: `${a.nomes.conjunto}|${a.conjunto}`, utm_content: `${a.nomes.anuncio}|${a.anuncio}`, utm_term: sorteado(['Instagram_Reels', 'Instagram_Reels', 'Instagram_Stories', 'Facebook_Mobile_Feed']) };
    const aviso = (event, status, paga) => pedir(chave, {
      event, offerCode: oferta.codigo, client: { name: sorteado(NOMES) + ' Exemplo', email: `compra${n}@loja-exemplo.com.br`, phone: '11900000000' }, trackProps: utms,
      orderItems: itens.map(([name, price], i) => ({ price, product: { id: 'p' + i, name } })),
      transaction: { id: 'exemplo' + n, status, paymentMethod: pix ? 'PIX' : 'CREDIT_CARD', amount: Math.round(valor * 100) / 100, commissionAmount: Math.round((valor * 0.945 - 1) * 100) / 100, currency: 'BRL', createdAt: new Date(em).toISOString(), ...(paga ? { payedAt: new Date(paga).toISOString() } : {}) },
    }, paga ?? em);
    if (pix) await aviso('TRANSACTION_CREATED', 'PENDING');
    // Para cada venda paga há Pix que ninguém pagou e cartão recusado.
    const pago = em + 90e3 + Math.floor(acaso() * 240e3);
    if (pago < agora) await aviso('TRANSACTION_PAID', 'COMPLETED', pago);
    if (sorte < 0.02 && pago < agora - 2 * DIA) await aviso('TRANSACTION_REFUNDED', 'REFUNDED', pago + DIA);
    if (acaso() < 0.42) await pedir(chave, { event: 'TRANSACTION_CREATED', offerCode: oferta.codigo, client: { name: sorteado(NOMES) + ' Exemplo', email: `parou${n}@loja-exemplo.com.br` }, trackProps: utms, orderItems: [{ price: oferta.preco, product: { id: 'p0', name: oferta.nome } }],
      transaction: { id: 'parado' + n, status: 'PENDING', paymentMethod: 'PIX', amount: oferta.preco, commissionAmount: Math.round((oferta.preco * 0.945 - 1) * 100) / 100, currency: 'BRL', createdAt: new Date(em).toISOString() } }, em);
  }

  // Quem passou pela página nos últimos dois dias, cada oferta com o código dela
  const codigos = Object.fromEntries((await pedir('/api/inicio')).dashboards.map((d) => [d.id === bordado ? 'bordado' : 'horta', d.codigo]));
  let visita = 0;
  for (const dia of dias.slice(-2)) for (const a of anuncios) for (let i = 0; i < 9; i++) {
    const quando = Date.parse(dia + 'T00:00:00-03:00') + Math.floor((dia === hoje ? agoraNoDia : 1) * acaso() * DIA);
    const quem = { c: codigos[a.oferta], v: `visitante-${String(++visita).padStart(5, '0')}`, p: OFERTAS[a.oferta].pagina, m: Number(acaso() < 0.9), u: { utm_source: 'FB', utm_campaign: `${a.nomes.campanha}|${a.campanha}`, utm_medium: `${a.nomes.conjunto}|${a.conjunto}`, utm_content: `${a.nomes.anuncio}|${a.anuncio}` } };
    const mandar = (t, em, mais = {}) => pedir('/e', { id: `evento-${t}-${visita}`, t, ...quem, ...mais }, em, { origin: SITE, 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
    await mandar('visita', quando);
    if (acaso() < 0.3 && quando + 60e3 < agora) await mandar('ic', quando + 60e3, { o: OFERTAS[a.oferta].codigo, b: 'Quero o meu' });
  }

  // Os meses de antes, que só existem somados
  const meses = [-7, -6, -5, -4].map((n) => somaMeses(mesDe(hoje), n));
  await gravarVarias(db, 'campanha_mes', ['mes', 'campanha_id'], ['mes', 'campanha_id', 'conta_id', 'gasto', 'impressoes', 'cliques', 'visitas', 'ic'], meses.map((mes, i) => ({ mes, campanha_id: id(100), conta_id: REAL, gasto: 90000 + i * 45000, impressoes: 40000 + i * 18000, cliques: 640 + i * 290, visitas: 510 + i * 230, ic: 90 + i * 40 })));
  for (const [i, mes] of meses.entries()) await pedir('/api/importar', { linhas: [{ dia: mes + '-01', ate: somaDias(somaMeses(mes, 1) + '-01', -1), produto: OFERTAS.bordado.nome, plataforma: 'wiven', vendas: 52 + i * 27, unidades: 52 + i * 27, pedidos: 80 + i * 40, receita: (52 + i * 27) * 2725, bruto: (52 + i * 27) * 2990 }] });
  await aplicar(db);
  await rodar(db, "INSERT INTO ajustes (chave, valor) SELECT 'lidas', CAST(COALESCE(MAX(id), 0) - 2 AS TEXT) FROM notificacoes WHERE true ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor");
  return { bordado, horta, pedidos: pedidos.length };
}

// Uma Meta de mentira: aceita ligar, pausar e mudar orçamento, e responde como ficou.
export function metaDeMentira() {
  const estado = new Map();
  const resposta = (o, status = 200) => new Response(JSON.stringify(o), { status });
  return async (endereco, opcoes = {}) => {
    const u = new URL(endereco);
    const qual = u.pathname.split('/').at(-1);
    if (u.hostname !== 'graph.facebook.com' || !/^\d+$/.test(qual)) return resposta({ error: { message: 'Isto é um exemplo.', error_user_msg: 'No exemplo não dá para fazer isso.' } }, 400);
    if (opcoes.method === 'POST') { const { status } = Object.fromEntries(new URLSearchParams(opcoes.body)); if (status) estado.set(qual, status); return resposta({ success: true }); }
    const status = estado.get(qual) ?? 'ACTIVE';
    return resposta({ id: qual, status, effective_status: status });
  };
}

// Sempre do zero: o que foi mexido no exemplo da última vez não fica.
export async function prepararExemplo(agora = Date.now(), banco = join(PASTA, 'dados', 'exemplo.db')) {
  mkdirSync(join(PASTA, 'dados'), { recursive: true });
  for (const f of [banco, banco + '-wal', banco + '-shm']) rmSync(f, { force: true });
  const db = abrirBanco(banco);
  try { await montarExemplo(db, agora); } finally { db.fechar(); }
  return { banco, token: 'exemplo', rotina: false, extra: { SEGREDO: 'exemplo', BUSCAR: metaDeMentira() } };
}
