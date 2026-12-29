// As contas do painel. Dinheiro sempre em centavos de real.
import { buscar, linhas, uma } from './banco.js';
import { despesasDe } from './dinheiro.js';
import { cambios } from './meta.js';
import { mesDe, mesesInteiros, quantosDias, somaDias, somaMeses } from './tempo.js';
import { motivo } from './utm.js';
import { DIVIDIDA } from './vendas.js';

const dividir = (a, b) => (b > 0 ? a / b : null);

export function derivar(l) {
  const custo = l.gasto + l.imposto;
  const lucro = l.receita - custo - (l.despesas ?? 0);
  return {
    ...l, custo, lucro,
    roas: dividir(l.receita, custo),
    roi: dividir(lucro, custo),
    margem: dividir(lucro, l.receita),
    cpa: dividir(custo, l.vendas),
    ticket: dividir(l.receita, l.vendas),
    aprovacao: dividir(l.vendas, l.pedidos),
    custo_ic: dividir(custo, l.ic),
    cpc: dividir(l.gasto, l.cliques),
    cpm: dividir(l.gasto * 1000, l.impressoes),
    ctr: dividir(l.cliques, l.impressoes),
    conexao: dividir(l.visitas, Math.max(l.cliques, l.visitas)), // em uma campanha só, a Meta às vezes diz mais visitas que cliques
    visita_ic: dividir(l.ic, l.visitas && Math.max(l.visitas, l.ic)), // o IC conta na hora, e a Meta solta a visita uns 20 minutos depois
    ic_venda: dividir(l.vendas, l.ic),
    visita_venda: dividir(l.vendas, l.visitas),
    gancho: dividir(l.video_3s, l.impressoes),
    segura: dividir(l.video_75, l.impressoes),
    corpo: dividir(l.vendas, l.video_75),
  };
}
const DA_META = ['gasto', 'impressoes', 'cliques', 'video_3s', 'video_75', 'visitas', 'ic_meta'];
const MEDIDAS = [...DA_META, 'ic', 'visitas_pagina', 'da_pagina'];
const NUMEROS = [...MEDIDAS, 'imposto', 'vendas', 'pedidos', 'receita', 'pendentes'];
const zerar = (l, semImposto) => {
  const s = { ...l };
  for (const n of NUMEROS) s[n] = Number(s[n] ?? 0);
  if (semImposto) s.imposto = 0;
  return s;
};

// ---------- De onde saem os números ----------
// f = { dash, conta, fonte, plataforma, produto, campanha, conjunto, anuncio, busca }. dash 'sem' = o que não é de nenhuma. Campanha e conjunto podem ser uma lista.
const recorte = (f) => ['conta', 'fonte', 'plataforma', 'produto', 'campanha', 'conjunto', 'anuncio'].some((k) => f[k]);
const juntar = (...partes) => partes.filter(Boolean).map((x) => ' AND ' + x).join('');
// A lista vai inteira em um valor só, porque o D1 aceita no máximo 100 por consulta.
const igual = (p, coluna, v) => v && (Array.isArray(v) ? `${coluna} IN (SELECT value FROM json_each(${p(JSON.stringify(v))}))` : `${coluna} = ${p(v)}`);
const daDash = (p, dash, coluna) => dash && (dash === 'sem' ? `NOT EXISTS (SELECT 1 FROM objetos od WHERE od.id = ${coluna} AND od.dash_id IS NOT NULL)`
  : `${coluna} IN (SELECT id FROM objetos WHERE dash_id = ${p(dash)})`);

// O gasto vem só da Meta: ele se divide por conta e campanha, mas não por produto nem por plataforma.
const doAnuncio = (p, f, a) => juntar(igual(p, `${a}.conta_id`, f.conta), igual(p, `${a}.campanha_id`, f.campanha),
  f.fonte && f.fonte !== 'FB' && '0', daDash(p, f.dash, a + '.campanha_id'));

// O que o nosso código contou na página: v é cada clique no anúncio que abriu a página; i, cada pessoa que foi ao checkout, uma vez por dia e anúncio.
// O dia que já fechou sai do total guardado; os outros, visita por visita.
const naPagina = (de, ate) => `SELECT dia, campanha_id, NULLIF(conjunto_id, '') AS conjunto_id, NULLIF(anuncio_id, '') AS anuncio_id, IIF(tipo = 'clique', pessoas, 0) AS v, IIF(tipo = 'ic', pessoas, 0) AS i
    FROM pagina_dia WHERE dia BETWEEN ${de} AND ${ate} AND tipo IN ('clique', 'ic') AND campanha_id <> ''
  UNION ALL SELECT dia, campanha_id, conjunto_id, anuncio_id, COUNT(clique), COUNT(DISTINCT IIF(tipo = 'ic', visitante, NULL)) FROM eventos
    WHERE dia >= MAX(${de}, COALESCE((SELECT valor FROM ajustes WHERE chave = 'pagina_aberta'), '')) AND dia <= ${ate} AND campanha_id IS NOT NULL GROUP BY 1, 2, 3, 4`;
const COM_PAGINA = "COALESCE((SELECT MIN(dia) FROM (SELECT MIN(dia) AS dia FROM pagina_dia UNION ALL SELECT MIN(dia) FROM eventos)), '9999')";

// Dia a dia e, no período longo, o total dos meses antigos que cabem inteiros nele.
// A visita é a da Meta, para se comparar com os cliques, que também são dela. A que o nosso código contou fica em visitas_pagina.
// O IC é o da página, que chega na hora. A Meta demora, e só conta quem ela consegue ligar ao anúncio: o dela fica em ic_meta.
// A escolha do IC é por campanha e por dia. Se a Meta viu mais que o dobro, o nosso código não estava na página o dia todo, e vale o dela. O + 2 é para dia de pouca gente não ficar mudando de lado.
function anuncios(p, de, ate, f) {
  const [inicio, fim] = [p(de), p(ate)];
  const quem = (t) => ['dia', 'conta_id', 'campanha_id', 'conjunto_id', 'anuncio_id'].map((c) => t + c).join(', ');
  const colunas = `${quem('a.')}, a.gasto, a.impressoes, a.cliques, a.video_3s, a.video_75, a.visitas, a.ic AS ic_meta`;
  const lidos = `FROM anuncio_dia a WHERE a.dia BETWEEN ${inicio} AND ${fim}${doAnuncio(p, f, 'a')}`;
  const doItem = juntar(igual(p, 'conjunto_id', f.conjunto), igual(p, 'anuncio_id', f.anuncio));
  const vence = (nosso, dela) => `SUM(${nosso}) OVER w * 2 + 2 >= SUM(${dela}) OVER w`;
  const dias = `SELECT ${quem('')}, ${DA_META.join(', ')}, IIF(nosso AND nosso_ic, i, ic_meta) AS ic, v AS visitas_pagina, IIF(nosso, v + i, 0) AS da_pagina
    FROM (SELECT *, SUM(v + i) OVER w > 0 AND ${vence('v', 'visitas')} AS nosso, ${vence('i', 'ic_meta')} AS nosso_ic
      FROM (SELECT ${colunas}, 0 AS v, 0 AS i ${lidos} AND a.dia >= ${COM_PAGINA}
        UNION ALL SELECT ${quem('e.')}, 0, 0, 0, 0, 0, 0, 0, e.v, e.i FROM (SELECT n.*, o.conta_id FROM (${naPagina(inicio, fim)}) n JOIN objetos o ON o.id = n.campanha_id) e WHERE 1${doAnuncio(p, f, 'e')})
      WINDOW w AS (PARTITION BY dia, campanha_id)) WHERE 1${doItem}
    UNION ALL SELECT ${colunas}, a.ic, 0, 0 ${lidos} AND a.dia < ${COM_PAGINA}${doItem}`;
  const meses = mesesInteiros(de, ate);
  if (!meses || f.conjunto || f.anuncio) return dias;
  return `${dias} UNION ALL SELECT m.mes || '-01', m.conta_id, m.campanha_id, NULL, NULL, m.gasto, m.impressoes, m.cliques, 0, 0, m.visitas, m.ic, m.ic, 0, 0
    FROM campanha_mes m LEFT JOIN contas k ON k.id = m.conta_id
    WHERE m.mes BETWEEN ${p(meses[0])} AND ${p(meses[1])} AND m.mes < substr(COALESCE(k.historico_dia, '9999-12-31'), 1, 7)${doAnuncio(p, f, 'm')}`;
}
const AS_MEDIDAS = MEDIDAS.map((m) => `SUM(g.${m}) AS ${m}`).join(', ');
const SOMAS = `${AS_MEDIDAS}, SUM(g.gasto * COALESCE(c.imposto_pct, 0) / 100.0) AS imposto`;
const COM_CONTA = 'LEFT JOIN contas c ON c.id = g.conta_id';

export const RECEITA = '(v.liquido - v.imposto - v.taxas - v.custo)';
function doVenda(p, f, v = 'v') {
  const objeto = `COALESCE(${v}.campanha_id, ${v}.conjunto_id, ${v}.anuncio_id)`;
  return juntar(`${v}.fora = 0`, f.conta && `EXISTS (SELECT 1 FROM objetos ob WHERE ob.id = ${objeto} AND ${igual(p, 'ob.conta_id', f.conta)})`,
    f.dash && (f.dash === 'sem' ? `${v}.dash_id IS NULL` : `${v}.dash_id = ${p(f.dash)}`),
    f.fonte && (f.fonte === 'sem' ? `${v}.fonte IS NULL` : `${v}.fonte = ${p(f.fonte)}`),
    f.plataforma && `${v}.plataforma = ${p(f.plataforma)}`,
    igual(p, `${v}.campanha_id`, f.campanha), igual(p, `${v}.conjunto_id`, f.conjunto), igual(p, `${v}.anuncio_id`, f.anuncio),
    f.produto && `EXISTS (SELECT 1 FROM json_each(${v}.itens) it WHERE json_extract(it.value, '$.nome') = ${p(f.produto)})`);
}
const vendasDe = (p, de, ate, f) => `FROM vendas v WHERE v.dia BETWEEN ${p(de)} AND ${p(ate)}${doVenda(p, f)}`;
const PAGAS = "COUNT(DISTINCT CASE WHEN v.situacao = 'paga' THEN v.grupo END)";
const SOMAS_VENDAS = `${PAGAS} AS vendas, COUNT(DISTINCT v.grupo) AS pedidos, SUM(CASE WHEN v.situacao = 'paga' THEN ${RECEITA} ELSE 0 END) AS receita,
  SUM(CASE WHEN v.situacao = 'paga' THEN v.bruto ELSE 0 END) AS bruto, COUNT(DISTINCT CASE WHEN v.situacao IN ('pendente', 'expirada') THEN v.grupo END) AS pendentes`;

// Venda que só a Geral conta: ninguém disse ainda de qual dashboard ela é. Produto em que você escolheu "Nenhuma" já está decidido.
export const SEM_DONA = "v.dash_id IS NULL AND v.fora = 0 AND NOT EXISTS (SELECT 1 FROM produtos p WHERE p.nome = v.produto AND p.como = 'escolhido')";
export const soNaGeral = async (db, de, ate) => {
  const r = await uma(db, `SELECT COUNT(DISTINCT v.grupo) AS vendas, SUM(${RECEITA}) AS receita, json_group_array(DISTINCT v.produto) AS produtos
    FROM vendas v WHERE v.dia BETWEEN ? AND ? AND ${SEM_DONA} AND v.situacao = 'paga'`, de, ate);
  return r.vendas ? { ...r, produtos: JSON.parse(r.produtos) } : null;
};

// Totais de antes da Clave Tracker. Cada um só entra se couber inteiro no período, e pedido de verdade dos mesmos dias vale mais.
// Na conta por campanha, o pedido de verdade só vale mais se ele disser a campanha: se não disser, o total importado é quem sabe.
const DONA_ANTIGA = 'COALESCE(ox.dash_id, px.dash_id)';
const deAntes = (quais = 'passado') => `FROM ${quais} x LEFT JOIN objetos ox ON ox.id = x.campanha_id LEFT JOIN produtos px ON px.nome = x.produto`;
const DE_ANTES = deAntes();
const daDona = (p, dash) => dash && (dash === 'sem' ? `${DONA_ANTIGA} IS NULL` : `${DONA_ANTIGA} = ${p(dash)}`);
const porObjeto = (f) => Boolean(f.conta || f.fonte || f.campanha || f.conjunto || f.anuncio);
const temPedido = (extra = '') => `EXISTS (SELECT 1 FROM vendas r WHERE r.plataforma = x.plataforma AND r.dia BETWEEN x.de AND x.ate AND r.fora = 0${extra})`;
function antigas(p, de, ate, f, porCampanha = porObjeto(f)) {
  return `${DE_ANTES} WHERE x.de >= ${p(de)} AND x.ate <= ${p(ate)}
      AND NOT ${temPedido(porCampanha ? " AND (x.campanha_id = '' OR r.via IS NOT NULL)" : '')}
      ${juntar(daDona(p, f.dash), igual(p, 'ox.conta_id', f.conta), f.fonte && (f.fonte === 'FB' ? "x.campanha_id <> ''" : f.fonte === 'sem' ? "x.campanha_id = ''" : '0'),
    f.plataforma && `x.plataforma = ${p(f.plataforma)}`, f.produto && `x.produto = ${p(f.produto)}`,
    igual(p, 'x.campanha_id', f.campanha), igual(p, 'x.conjunto_id', f.conjunto), igual(p, 'x.anuncio_id', f.anuncio))}`;
}
const DAS_ANTIGAS = ['vendas', 'pedidos', 'pendentes', 'devolvidas', 'receita', 'bruto', 'valor_pendente', 'valor_devolvido'];
// Olhando para um produto, o que conta é quantos pedidos tinham esse produto, não só os pedidos em que ele é o principal.
const DO_PRODUTO = { vendas: 'x.unidades', pedidos: 'x.pedidos - x.vendas + x.unidades' };
const somasAntigas = (f, doProduto = f.produto) => DAS_ANTIGAS.map((c) => `SUM(${(doProduto && DO_PRODUTO[c]) || 'x.' + c}) AS ${c}`).join(', ');
const UM_DIA = 'x.de = x.ate';
const UM_MES = 'substr(x.de, 1, 7) = substr(x.ate, 1, 7)';
const lerAntigas = (db, de, ate, f, campos, fim = '', porCampanha = undefined) => buscar(db, (p) => `SELECT ${campos} ${antigas(p, de, ate, f, porCampanha)} ${fim}`);

// Totais de vários dias somados que encostam no período: não aparecem dia a dia e, se o período cortar um deles, ele fica de fora.
// O + faz o banco procurar pelo fim (passado_ate): olhando para hoje, não lê nada. Pelo começo, leria o histórico inteiro a cada abertura do painel.
export const blocos = async (db, de, ate, dash = null) => (await buscar(db, (p) => `SELECT x.de, x.ate, SUM(x.vendas) AS vendas ${DE_ANTES}
  WHERE x.de < x.ate AND +x.de <= ${p(ate)} AND x.ate >= ${p(de)}${juntar(daDona(p, dash))} GROUP BY 1, 2 HAVING SUM(x.vendas) > 0 ORDER BY 1`)).map((b) => ({ ...b, dentro: b.de >= de && b.ate <= ate }));

// ---------- Uma leitura só ----------
// Os cartões, o gráfico e a divisão por dashboard saem das mesmas linhas: sem isto, cada abertura do painel leria tudo três vezes.
// Cada parte é lida na primeira vez que alguém precisa dela.
const pontoPadrao = (de, ate) => (de === ate ? 'hora' : quantosDias(de, ate) > 62 ? 'mes' : 'dia');
export function leitura(db, de, ate, f = {}, por = pontoPadrao(de, ate)) {
  const guardar = (ler) => { let r; return () => (r ??= ler()); };
  const ponto = (coluna) => ({ hora: 'NULL', dia: coluna, mes: `substr(${coluna}, 1, 7)` })[por];
  const impostos = guardar(async () => new Map((await linhas(db, 'SELECT id, imposto_pct FROM contas')).map((c) => [c.id, c.imposto_pct])));
  const comImposto = async (lista) => { const [l, pct] = await Promise.all([lista, impostos()]); return l.map((x) => ({ ...x, imposto: x.gasto * (pct.get(x.conta_id) ?? 0) / 100 })); };
  return {
    por,
    gasto: guardar(() => comImposto(buscar(db, (p) => `SELECT ${ponto('g.dia')} AS ponto, g.campanha_id, g.conta_id, ${AS_MEDIDAS} FROM (${anuncios(p, de, ate, f)}) g GROUP BY 1, 2, 3`))),
    horas: guardar(() => comImposto(buscar(db, (p) => `SELECT g.hora AS ponto, g.conta_id, g.gasto FROM campanha_hora g WHERE g.dia BETWEEN ${p(de)} AND ${p(ate)}${doAnuncio(p, f, 'g')}`))),
    // Pedido com extra separado (order bump) vem linha a linha, porque conta uma vez só. Os outros já vêm somados.
    pedidos: guardar(async () => {
      const quais = `${{ hora: 'v.hora', dia: 'v.dia', mes: 'substr(v.dia, 1, 7)' }[por]} AS ponto, v.situacao, v.metodo, v.via, v.dash_id`;
      const comExtra = (p) => `(SELECT e.grupo FROM vendas e WHERE e.id <> e.grupo AND e.dia BETWEEN ${p(de)} AND ${p(ate)})`;
      return (await Promise.all([
        buscar(db, (p) => `SELECT ${quais}, COUNT(*) AS n, ${DO_PEDIDO.map((c) => `SUM(v.${c}) AS ${c}`).join(', ')} ${vendasDe(p, de, ate, f)} AND v.grupo NOT IN ${comExtra(p)} GROUP BY 1, 2, 3, 4, 5`),
        buscar(db, (p) => `SELECT ${quais}, v.grupo, ${DO_PEDIDO.map((c) => 'v.' + c).join(', ')} ${vendasDe(p, de, ate, f)} AND v.grupo IN ${comExtra(p)}`)])).flat();
    }),
    // vale: nenhum pedido de verdade cobre esses dias. inteira: cabe em um ponto só do gráfico.
    antigas: guardar(() => lerAntigas(db, de, ate, f, `x.produto AS nome, ${ponto('x.de')} AS ponto, ${{ hora: '0', dia: UM_DIA, mes: UM_MES }[por]} AS inteira, ${DONA_ANTIGA} AS dona, x.campanha_id <> '' AS com_anuncio,
      ${porObjeto(f) ? '1' : `NOT ${temPedido()}`} AS vale, ${somasAntigas(f)}, SUM(x.unidades) AS unidades, MIN(x.de) AS de, MAX(x.ate) AS ate`, 'GROUP BY 1, 2, 3, 4, 5, 6', true)),
  };
}
const juntarPor = (lista, chave, campos) => {
  const saida = new Map();
  for (const l of lista) { const k = l[chave] ?? null; const alvo = saida.get(k) ?? {}; for (const c of campos) alvo[c] = (alvo[c] ?? 0) + Number(l[c] ?? 0); saida.set(k, alvo); }
  return saida;
};
const DO_GASTO = [...MEDIDAS, 'imposto'];
const DO_PEDIDO = ['bruto', 'liquido', 'imposto', 'taxas', 'custo', 'sem_taxa'];

// Quantos pedidos e quanto somam, em cada valor da chave. Linhas do mesmo pedido contam uma vez.
function contar(lista, chave = () => null) {
  const saida = new Map();
  for (const l of lista) {
    const k = chave(l);
    if (!saida.has(k)) saida.set(k, { n: 0, vistos: new Set(), ...Object.fromEntries(DO_PEDIDO.map((c) => [c, 0])) });
    const alvo = saida.get(k);
    if (!l.grupo) alvo.n += l.n;
    else if (!alvo.vistos.has(l.grupo)) { alvo.vistos.add(l.grupo); alvo.n++; }
    for (const c of DO_PEDIDO) alvo[c] += l[c];
  }
  return saida;
}
const sobra = (x) => (x ? x.liquido - x.imposto - x.taxas - x.custo : 0);
const pagos = (l) => l.situacao === 'paga';
const esperam = (l) => l.situacao === 'pendente' || l.situacao === 'expirada';
function pedidosPor(lista, chave) {
  const [certos, abertos] = [contar(lista.filter(pagos), chave), contar(lista.filter(esperam), chave)];
  return [...contar(lista, chave)].map(([k, x]) => [k, { pedidos: x.n, vendas: certos.get(k)?.n ?? 0, receita: sobra(certos.get(k)), bruto: certos.get(k)?.bruto ?? 0, pendentes: abertos.get(k)?.n ?? 0 }]);
}

// ---------- Cartões e quadros ----------
export async function resumo(db, de, ate, f = {}, lido = leitura(db, de, ate, f)) {
  const [gasto, pedidosLidos, itens, todas, lista] = await Promise.all([
    lido.gasto(), lido.pedidos(),
    buscar(db, (p) => `SELECT json_extract(i.value, '$.nome') AS nome, COUNT(DISTINCT v.grupo) AS n FROM vendas v, json_each(v.itens) i
      WHERE v.situacao = 'paga' AND v.dia BETWEEN ${p(de)} AND ${p(ate)}${doVenda(p, f)} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 60`),
    lido.antigas(),
    recorte(f) || f.dash === 'sem' ? [] : despesasDe(db, f.dash, de, ate),
  ]);
  const situacoes = contar(pedidosLidos, (l) => l.situacao);
  const ler = (s, campo) => situacoes.get(s)?.[campo] ?? 0;
  const receitaDe = (s) => sobra(situacoes.get(s));
  const vias = [...contar(pedidosLidos.filter(pagos), (l) => l.via ?? 'sem')].map(([via, x]) => ({ via, n: x.n, liquido: sobra(x) }));
  const metodos = pedidosPor(pedidosLidos, (l) => l.metodo).map(([metodo, x]) => ({ metodo, pagas: x.vendas, total: x.pedidos })).sort((x, y) => ((x.metodo ?? '') < (y.metodo ?? '') ? -1 : 1));
  const junta = (...s) => ({ n: s.reduce((t, k) => t + ler(k, 'n'), 0), liquido: s.reduce((t, k) => t + receitaDe(k), 0) });
  const antes = todas.filter((x) => x.vale);
  const a = Object.fromEntries(DAS_ANTIGAS.map((c) => [c, antes.reduce((s, x) => s + Number(x[c] ?? 0), 0)]));
  const ads = juntarPor(gasto, 'tudo', DO_GASTO).get(null);
  const produtos = new Map(itens.map((x) => [x.nome, x.n]));
  for (const x of antes) if (x.unidades) produtos.set(x.nome, (produtos.get(x.nome) ?? 0) + x.unidades);
  const pedidos = (contar(pedidosLidos).get(null)?.n ?? 0) + a.pedidos;
  const total = derivar(zerar({ ...ads, vendas: ler('paga', 'n') + a.vendas, pedidos, receita: receitaDe('paga') + a.receita, despesas: lista.reduce((s, d) => s + d.valor, 0) }, f.semImposto));
  const [esperando, devolvidas, contestadas] = [junta('pendente', 'expirada'), junta('reembolsada', 'contestada'), junta('contestada')];
  for (const [alvo, n, valor] of [[esperando, a.pendentes, a.valor_pendente], [devolvidas, a.devolvidas, a.valor_devolvido]]) { alvo.n += n; alvo.liquido += valor; }
  return {
    ...total, esperando, devolvidas, contestadas, recusadas: junta('recusada'),
    faturamento: ler('paga', 'bruto') + a.bruto, taxas: ler('paga', 'bruto') - ler('paga', 'liquido') + ler('paga', 'taxas'), imposto_venda: ler('paga', 'imposto'), custo_produto: ler('paga', 'custo'),
    sem_taxa: ler('paga', 'sem_taxa'), reembolso: dividir(devolvidas.n, total.vendas + devolvidas.n),
    lista_despesas: lista.map(({ nome, categoria, valor, dia }) => ({ nome, categoria, valor, dia })),
    metodos, produtos: [...produtos].map(([nome, n]) => ({ nome, n })).sort((x, y) => y.n - x.n || (x.nome > y.nome ? 1 : -1)).slice(0, 8), origem: Object.fromEntries(vias.map((x) => [x.via, { n: x.n, liquido: x.liquido }])),
    com_campanha: vias.reduce((s, x) => s + (x.via === 'sem' ? 0 : x.n), 0) + todas.reduce((s, x) => s + (x.com_anuncio ? x.vendas : 0), 0),
    importadas: a.pedidos ? { vendas: a.vendas, receita: a.receita, de: antes.map((x) => x.de).sort()[0], ate: antes.map((x) => x.ate).sort().at(-1) } : null,
  };
}

// Gasto, vendas e despesas em cada hora, dia ou mês do período.
export async function serie(db, de, ate, f = {}, lido = leitura(db, de, ate, f)) {
  const { por } = lido;
  const [ads, pedidos, antes, lista] = await Promise.all([
    por === 'hora' ? lido.horas() : lido.gasto(),
    lido.pedidos(),
    por === 'hora' ? [] : lido.antigas(),
    por === 'hora' || recorte(f) || f.dash === 'sem' ? [] : despesasDe(db, f.dash, de, ate),
  ]);
  const pontos = new Map();
  if (por === 'hora') for (let h = 0; h < 24; h++) pontos.set(h, {});
  if (por === 'dia') for (let d = de; d <= ate; d = somaDias(d, 1)) pontos.set(d, {});
  if (por === 'mes') for (let m = mesDe(de); m <= mesDe(ate); m = somaMeses(m, 1)) pontos.set(m, {});
  const somar = (chave, l, campos) => { const alvo = pontos.get(chave); if (alvo) for (const c of campos) alvo[c] = (alvo[c] ?? 0) + Number(l[c] ?? 0); };
  for (const l of ads) somar(l.ponto, l, DO_GASTO);
  for (const [ponto, l] of [...pedidosPor(pedidos, (x) => x.ponto), ...antes.filter((x) => x.vale && x.inteira).map((x) => [x.ponto, x])]) somar(ponto, l, ['vendas', 'pedidos', 'receita', 'bruto', 'pendentes']);
  for (const d of lista) somar(por === 'mes' ? mesDe(d.dia) : d.dia, { despesas: d.valor }, ['despesas']);
  return { por, pontos: [...pontos].map(([chave, l]) => ({ ponto: chave, ...derivar(zerar({ despesas: 0, bruto: 0, ...l }, f.semImposto)) })) };
}

// Uma linha por dashboard, mais o que não é de nenhuma. A soma das linhas fecha com a Geral.
export async function porDashboard(db, de, ate, f = {}, lido = leitura(db, de, ate, f)) {
  const [ads, pedidos, antes, lista, nomes] = await Promise.all([
    lido.gasto(), lido.pedidos(), lido.antigas(),
    recorte(f) ? [] : despesasDe(db, null, de, ate),
    linhas(db, 'SELECT id, nome FROM dashboards ORDER BY ordem, criada_em'),
  ]);
  const saida = new Map([...nomes.map((d) => [d.id, { ...d, despesas: 0 }]), [null, { id: 'sem', nome: 'Sem dashboard', despesas: 0 }]]);
  const somar = (id, l) => { const alvo = saida.get(id) ?? saida.get(null); for (const c of [...NUMEROS, 'despesas']) if (l[c]) alvo[c] = (alvo[c] ?? 0) + Number(l[c]); };
  const campanhas = [...new Set(ads.map((l) => l.campanha_id))];
  const dona = new Map((await linhas(db, 'SELECT id, dash_id FROM objetos WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(campanhas))).map((c) => [c.id, c.dash_id]));
  for (const l of ads) somar(dona.get(l.campanha_id) ?? null, l);
  for (const [id, l] of pedidosPor(pedidos, (x) => x.dash_id)) somar(id, l);
  for (const l of antes) if (l.vale) somar(l.dona, l);
  for (const d of lista) somar(d.dash_id, { despesas: d.valor });
  return [...saida.values()].map((l) => derivar(zerar(l, f.semImposto))).filter((l) => l.id !== 'sem' || l.gasto || l.pedidos || l.despesas);
}

// O que aparece nos filtros. Olha só os últimos 90 dias, para não varrer o banco inteiro.
export async function opcoes(db, desde, dash = null) {
  const f = { dash };
  const [contas, vendas, antes] = await Promise.all([
    linhas(db, `SELECT id, nome FROM contas WHERE ativa = 1 AND (?1 IS NULL OR ?1 = 'sem' OR id IN (SELECT i.value FROM dashboards d, json_each(d.contas) i WHERE d.id = ?1)) ORDER BY nome`, dash),
    buscar(db, (p) => `SELECT DISTINCT v.plataforma, v.fonte, json_extract(i.value, '$.nome') AS nome FROM vendas v LEFT JOIN json_each(v.itens) i WHERE v.dia >= ${p(desde)}${doVenda(p, f)}`),
    buscar(db, (p) => `SELECT DISTINCT x.plataforma, x.produto AS nome, CASE WHEN x.campanha_id <> '' THEN 'FB' END AS fonte
      ${deAntes(`(SELECT DISTINCT plataforma, produto, campanha_id FROM passado WHERE ate >= ${p(desde)})`)} WHERE 1${juntar(daDona(p, dash))}`),
  ]);
  const unicos = (c, ...listas) => [...new Set(listas.flat().map((x) => x[c]).filter(Boolean))].sort();
  return { contas, fontes: unicos('fonte', vendas, antes), sem_fonte: [...vendas, ...antes].some((x) => !x.fonte), plataformas: unicos('plataforma', vendas, antes), produtos: unicos('nome', vendas, antes) };
}

// ---------- Tabelas ----------
const NIVEIS = { conta: 'conta_id', campanha: 'campanha_id', conjunto: 'conjunto_id', anuncio: 'anuncio_id' };
// A Meta guarda orçamento e lance na moeda da conta. A tela e as regras só falam em real; "_original" é o que está na Meta.
const emReal = (l, cambio = null) => ({ cambio, ...Object.fromEntries(['orcamento', 'lance'].flatMap((k) => [[k, l[k] && cambio ? Math.round(l[k] * cambio) : null], [k + '_original', l[k]]])) });
// parados: quem entra na lista mesmo sem gasto nem venda no período. 'todos' é para quem abre os anúncios de uma campanha: aparecem também os desligados.
// rodou: com 'ativos', entra também o pausado que gastou desse dia para cá. É o que você pausa à noite e religa de manhã.
const EXISTE = "oo.situacao NOT IN ('DELETED', 'ARCHIVED')";
// IN_PROCESS é a ligada que a Meta está atualizando, como logo depois de mudar o orçamento: continua na lista das ativas.
const RODANDO = "(oo.situacao = 'ACTIVE' OR (oo.ligado = 1 AND oo.situacao = 'IN_PROCESS'))";
const rodando = (l) => l.situacao === 'ACTIVE' || (l.ligado === 1 && l.situacao === 'IN_PROCESS');
const PARADOS = { ativos: RODANDO, pausados: `oo.ligado = 0 AND ${EXISTE}`, todos: EXISTE };
const quemEntra = (p, col, f) => (['pausados', 'todos'].includes(f.parados) ? PARADOS[f.parados]
  : f.rodou ? `(${PARADOS.ativos} OR (${EXISTE} AND oo.id IN (SELECT r.${col} FROM anuncio_dia r WHERE r.dia >= ${p(f.rodou)} AND r.gasto > 0)))` : PARADOS.ativos);
export async function tabela(db, nivel, de, ate, f = {}) {
  const col = NIVEIS[nivel];
  if (!col) throw new Error('nível desconhecido');
  const daVenda = nivel === 'conta' ? '(SELECT oc.conta_id FROM objetos oc WHERE oc.id = COALESCE(v.campanha_id, v.conjunto_id, v.anuncio_id))' : `v.${col}`;
  const daAntiga = nivel === 'conta' ? 'ox.conta_id' : `NULLIF(x.${col}, '')`;
  // Mês antigo só existe por campanha: em conjunto e anúncio ele ficaria pela metade.
  const [dados, trocas] = await Promise.all([buscar(db, (p) => `WITH
    gastos AS (SELECT g.${col} AS id, MAX(g.conta_id) AS conta_id, ${SOMAS} FROM (${anuncios(p, de, ate, f)}) g ${COM_CONTA} WHERE g.${col} IS NOT NULL GROUP BY 1),
    vendidos AS (SELECT ${daVenda} AS id, ${SOMAS_VENDAS}, COUNT(DISTINCT CASE WHEN v.situacao = 'paga' AND v.via = 'provavel' THEN v.grupo END) AS provaveis ${vendasDe(p, de, ate, f)} AND ${daVenda} IS NOT NULL GROUP BY 1),
    antigos AS (SELECT ${daAntiga} AS id, ${somasAntigas(f)} ${antigas(p, de, ate, f, true)} AND ${daAntiga} IS NOT NULL GROUP BY 1),
    ids AS (SELECT id FROM gastos UNION SELECT id FROM vendidos UNION SELECT id FROM antigos${f.parados && nivel !== 'conta' ? ` UNION SELECT id FROM (SELECT oo.id FROM objetos oo WHERE oo.nivel = '${nivel}' AND ${quemEntra(p, col, f)}${juntar(
    igual(p, 'oo.conta_id', f.conta), igual(p, 'oo.campanha_id', f.campanha), igual(p, 'oo.conjunto_id', f.conjunto), daDash(p, f.dash, 'oo.campanha_id'))} ORDER BY ${RODANDO} DESC, oo.id DESC LIMIT 300)` : ''})
    SELECT ids.id, ${nivel === 'conta' ? 'ct.nome, ct.situacao, ct.ativa AS ligado, NULL AS orcamento, NULL AS lance, NULL AS campanha_id, NULL AS conjunto_id, NULL AS dash_id'
    : 'o.nome, o.situacao, o.ligado, o.orcamento, o.lance, o.campanha_id, o.conjunto_id, oc.dash_id, oc.nome AS campanha, oj.nome AS conjunto'}, ct.id AS conta_id, ct.nome AS conta, ct.moeda,
      ${DO_GASTO.map((c) => 'g.' + c).join(', ')}, ${['vendas', 'pedidos', 'receita', 'bruto', 'pendentes'].map((c) => `COALESCE(v.${c}, 0) + COALESCE(x.${c}, 0) AS ${c}`).join(', ')}, v.provaveis
    FROM ids LEFT JOIN gastos g ON g.id = ids.id LEFT JOIN vendidos v ON v.id = ids.id LEFT JOIN antigos x ON x.id = ids.id
      ${nivel === 'conta' ? 'LEFT JOIN contas ct ON ct.id = ids.id' : 'LEFT JOIN objetos o ON o.id = ids.id LEFT JOIN objetos oc ON oc.id = o.campanha_id LEFT JOIN objetos oj ON oj.id = o.conjunto_id LEFT JOIN contas ct ON ct.id = COALESCE(o.conta_id, g.conta_id)'}`), cambios(db)]);
  return dados.map((l) => derivar({ ...zerar(l, f.semImposto), ...emReal(l, trocas.get(l.moeda)), provaveis: Number(l.provaveis ?? 0) }))
    .sort((a, b) => b.gasto - a.gasto || b.receita - a.receita || rodando(b) - rodando(a) || (a.id < b.id ? 1 : -1)); // sem gasto: ligados primeiro, depois os mais novos
}

// Relatório por qualquer divisão. Gasto só existe nas divisões que a Meta também conhece.
const VALOR_DO_ITEM = "json_extract(i.value, '$.valor')";
const DIVISOES = {
  dia: { ads: 'g.dia', venda: 'v.dia', antes: 'x.de', so: UM_DIA },
  mes: { ads: 'substr(g.dia, 1, 7)', venda: 'substr(v.dia, 1, 7)', antes: 'substr(x.de, 1, 7)', so: UM_MES },
  semana: { ads: "strftime('%w', g.dia)", venda: "strftime('%w', v.dia)", antes: "strftime('%w', x.de)", so: UM_DIA },
  hora: { hora: true, venda: 'v.hora' },
  dashboard: { ads: '(SELECT od.dash_id FROM objetos od WHERE od.id = g.campanha_id)', venda: 'v.dash_id', antes: DONA_ANTIGA },
  fonte: { ads: "'FB'", venda: 'v.fonte', antes: "CASE WHEN x.campanha_id <> '' THEN 'FB' END" },
  plataforma: { venda: 'v.plataforma', antes: 'x.plataforma' },
  metodo: { venda: 'v.metodo' },
  oferta: { venda: 'v.oferta' },
  posicionamento: { venda: 'v.utm_term' },
  src: { venda: 'v.src' },
  sck: { venda: 'v.sck' },
};
export const DIVIDIR_POR = [...Object.keys(DIVISOES), ...Object.keys(NIVEIS), 'produto'];
export async function relatorio(db, por, de, ate, f = {}) {
  if (NIVEIS[por]) {
    const [t, r] = await Promise.all([tabela(db, por, de, ate, f), resumo(db, de, ate, f)]);
    const sobra = { vendas: r.vendas, pedidos: r.pedidos, receita: r.receita, bruto: r.faturamento, pendentes: r.esperando.n };
    for (const l of t) for (const c of Object.keys(sobra)) sobra[c] -= Number(l[c] ?? 0);
    return sobra.pedidos > 0 ? [...t, derivar(zerar({ id: null, ...sobra }))] : t;
  }
  if (por === 'produto') { // o líquido do pedido é dividido entre os produtos na proporção do preço de cada um
    const [dados, antes] = await Promise.all([buscar(db, (p) => `SELECT json_extract(i.value, '$.nome') AS id, COUNT(DISTINCT CASE WHEN v.situacao = 'paga' THEN v.grupo END) AS vendas, COUNT(DISTINCT v.grupo) AS pedidos,
        SUM(CASE WHEN v.situacao = 'paga' THEN ${VALOR_DO_ITEM} ELSE 0 END) AS bruto,
        SUM(CASE WHEN v.situacao = 'paga' THEN ${RECEITA} * 1.0 * ${VALOR_DO_ITEM} / NULLIF((SELECT SUM(json_extract(j.value, '$.valor')) FROM json_each(v.itens) j), 0) ELSE 0 END) AS receita
      FROM vendas v, json_each(v.itens) i WHERE v.dia BETWEEN ${p(de)} AND ${p(ate)}${doVenda(p, f)} GROUP BY 1`), lerAntigas(db, de, ate, f, `x.produto AS id, ${somasAntigas(f, true)}`, 'GROUP BY 1')]);
    const juntos = new Map(dados.map((l) => [l.id, { ...l }]));
    for (const l of antes) { const alvo = juntos.get(l.id) ?? { id: l.id }; for (const c of ['vendas', 'pedidos', 'bruto', 'receita']) alvo[c] = Number(alvo[c] ?? 0) + l[c]; juntos.set(l.id, alvo); }
    return [...juntos.values()].filter((l) => l.pedidos).map((l) => derivar(zerar(l))).sort((a, b) => b.receita - a.receita);
  }
  const d = DIVISOES[por];
  const [ads, vendas, antes, nomes] = await Promise.all([
    d.hora ? buscar(db, (p) => `SELECT g.hora AS id, SUM(g.gasto) AS gasto, SUM(g.gasto * COALESCE(c.imposto_pct, 0) / 100.0) AS imposto FROM campanha_hora g ${COM_CONTA} WHERE g.dia BETWEEN ${p(de)} AND ${p(ate)}${doAnuncio(p, f, 'g')} GROUP BY 1`)
      : d.ads ? buscar(db, (p) => `SELECT ${d.ads} AS id, ${SOMAS} FROM (${anuncios(p, de, ate, f)}) g ${COM_CONTA} GROUP BY 1`) : [],
    buscar(db, (p) => `SELECT ${d.venda} AS id, ${SOMAS_VENDAS} ${vendasDe(p, de, ate, f)} GROUP BY 1`),
    d.antes ? lerAntigas(db, de, ate, f, `${d.antes} AS id, ${somasAntigas(f)}`, `${d.so ? 'AND ' + d.so : ''} GROUP BY 1`) : [],
    por === 'dashboard' ? linhas(db, 'SELECT id, nome FROM dashboards') : [],
  ]);
  const saida = new Map();
  for (const l of [...ads, ...vendas, ...antes]) {
    const alvo = saida.get(l.id) ?? { id: l.id, nome: nomes.find((n) => n.id === l.id)?.nome, bruto: 0 };
    for (const c of [...NUMEROS, 'bruto']) alvo[c] = (alvo[c] ?? 0) + Number(l[c] ?? 0);
    saida.set(l.id, alvo);
  }
  const noTempo = ['dia', 'mes', 'hora', 'semana'].includes(por);
  return [...saida.values()].map((l) => ({ ...derivar(zerar(l, f.semImposto)), sem_gasto: !d.ads && !d.hora })).sort((a, b) => (noTempo ? (a.id > b.id ? 1 : -1) : b.receita - a.receita || b.gasto - a.gasto));
}

// Quantas vendas de antes não cabem na divisão: não dizem a hora nem a forma de pagamento, ou só existem somadas em vários dias.
export async function deFora(db, por, de, ate, f = {}) {
  const d = DIVISOES[por];
  if (!d || (d.antes && !d.so)) return 0;
  return Number((await lerAntigas(db, de, ate, f, 'SUM(x.vendas) AS n', d.so ? `AND NOT (${d.so})` : ''))[0].n ?? 0);
}

// ---------- Vendas ----------
const semOrigem = (v) => (v.via ? null : v.dividida ? 'Só no total do dia' : motivo(v));
const FILTROS = {
  todas: '1', pagas: "v.situacao = 'paga'", esperando: "v.situacao IN ('pendente', 'expirada')", recusadas: "v.situacao = 'recusada'",
  sem_anuncio: `v.situacao = 'paga' AND v.via IS NULL AND NOT ${DIVIDIDA}`, devolvidas: "v.situacao IN ('reembolsada', 'contestada')",
};
export async function listarVendas(db, de, ate, { filtro = 'todas', pagina = 0, busca = null, ...f } = {}) {
  const onde = (p) => `v.dia BETWEEN ${p(de)} AND ${p(ate)} AND ${filtro === 'fora' ? 'v.fora <> 0' : (FILTROS[filtro] ?? '1') + doVenda(p, f)}
    ${busca ? `AND instr(lower(COALESCE(v.cliente, '') || ' ' || v.itens || ' ' || v.id || ' ' || COALESCE(v.utm_content, '') || ' ' || COALESCE(v.utm_campaign, '')), lower(${p(busca)})) > 0` : ''}`;
  // somadas: as que entraram na importação só como total do dia, sem pedido para listar.
  const [[{ n: total }], [antes], itens] = await Promise.all([
    buscar(db, (p) => `SELECT COUNT(*) AS n FROM vendas v WHERE ${onde(p)}`), lerAntigas(db, de, ate, filtro === 'sem_anuncio' ? { ...f, fonte: 'sem' } : f, 'SUM(x.vendas) AS n'),
    buscar(db, (p) => `SELECT v.id, v.grupo, v.plataforma, v.criada_em, v.situacao, v.metodo, v.liquido, v.bruto, ${RECEITA} AS receita, v.itens, v.cliente, v.via, v.aviso, v.fora, v.sem_taxa, v.moeda, v.cambio, v.dash_id, ${DIVIDIDA} AS dividida,
        v.utm_source, v.utm_medium, v.utm_campaign, v.utm_content, v.utm_term, v.src, v.sck, o.nome AS anuncio, ca.nome AS campanha
      FROM vendas v LEFT JOIN objetos o ON o.id = v.anuncio_id LEFT JOIN objetos ca ON ca.id = v.campanha_id
      WHERE ${onde(p)} ORDER BY v.criada_em DESC, v.id LIMIT 50 OFFSET ${p(pagina * 50)}`),
  ]);
  return { total, pagina, somadas: antes?.n ?? 0, itens: itens.map((v) => ({ ...v, itens: JSON.parse(v.itens ?? '[]'), motivo: semOrigem(v) })) };
}

// A trilha: de qual anúncio veio, por onde passou e todos os avisos que chegaram daquela venda.
export async function umaVenda(db, id) {
  const v = await uma(db, `SELECT v.*, ${DIVIDIDA} AS dividida, ${RECEITA} AS receita, w.nome AS webhook, o.nome AS anuncio, cj.nome AS conjunto, ca.nome AS campanha, d.nome AS dashboard
    FROM vendas v LEFT JOIN webhooks w ON w.id = v.webhook_id LEFT JOIN objetos o ON o.id = v.anuncio_id LEFT JOIN objetos cj ON cj.id = v.conjunto_id
      LEFT JOIN objetos ca ON ca.id = v.campanha_id LEFT JOIN dashboards d ON d.id = v.dash_id WHERE v.id = ?`, id);
  if (!v) return null;
  const [avisos, passos, juntas] = await Promise.all([
    linhas(db, 'SELECT id, em, evento, resultado FROM avisos_recebidos WHERE venda_id = ? ORDER BY id LIMIT 30', id),
    v.visitante ? linhas(db, 'SELECT em, tipo, pagina, botao, site, aparelho FROM eventos WHERE visitante = ? AND em <= ? ORDER BY em DESC LIMIT 20', v.visitante, v.criada_em + 60e3) : [],
    linhas(db, 'SELECT id, produto, situacao, liquido FROM vendas WHERE grupo = ? AND id <> ? AND dia BETWEEN ? AND ?', v.grupo, id, somaDias(v.dia, -40), somaDias(v.dia, 40)),
  ]);
  return { ...v, itens: JSON.parse(v.itens ?? '[]'), motivo: semOrigem(v), avisos, passos: passos.reverse(), juntas };
}

// ---------- Histórico inteiro ----------
// Tudo o que já foi faturado, em todas as ofertas. É a mesma conta do Histórico da Geral, sem ler os anúncios.
export async function faturado(db) {
  const [r] = await buscar(db, (p) => `SELECT (SELECT COALESCE(SUM(${RECEITA}), 0) ${vendasDe(p, '0', '9', {})} AND v.situacao = 'paga') + (SELECT COALESCE(SUM(x.receita), 0) ${antigas(p, '0', '9', {})}) AS total`);
  return Math.round(Number(r.total));
}
export async function comeco(db) {
  const r = await uma(db, `SELECT (SELECT MIN(dia) FROM anuncio_dia) AS a, (SELECT MIN(mes) || '-01' FROM campanha_mes) AS b, (SELECT MIN(dia) FROM vendas) AS c, (SELECT MIN(de) FROM passado) AS d`);
  return Object.values(r).filter(Boolean).sort()[0] ?? null;
}
