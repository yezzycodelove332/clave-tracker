// Tabelas. O mesmo SQL roda no computador (SQLite do Node) e na Cloudflare (D1).
// Dinheiro sempre em centavos de real; "original" e "moeda" são o valor na moeda da conta ou da venda.
const INICIO = [
  // ---------- Anúncios ----------
  'CREATE TABLE perfis (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, acesso TEXT NOT NULL, criado_em INTEGER NOT NULL)',
  `CREATE TABLE contas (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, moeda TEXT NOT NULL DEFAULT 'BRL', situacao INTEGER, perfil_id INTEGER,
    ativa INTEGER NOT NULL DEFAULT 0, imposto_pct REAL NOT NULL DEFAULT 0,
    gasto_em INTEGER, hora_em INTEGER, objetos_em INTEGER, passado_em INTEGER, meses_em INTEGER,
    historico_dia TEXT, historico_falha_em INTEGER, erro TEXT)`,
  `CREATE TABLE anuncio_dia (
    dia TEXT NOT NULL, anuncio_id TEXT NOT NULL, conjunto_id TEXT, campanha_id TEXT, conta_id TEXT NOT NULL,
    gasto REAL NOT NULL DEFAULT 0, gasto_original REAL NOT NULL DEFAULT 0,
    impressoes INTEGER NOT NULL DEFAULT 0, cliques INTEGER NOT NULL DEFAULT 0,
    visitas INTEGER NOT NULL DEFAULT 0, ic INTEGER NOT NULL DEFAULT 0,
    video_inicio INTEGER NOT NULL DEFAULT 0, video_3s INTEGER NOT NULL DEFAULT 0, video_75 INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (dia, anuncio_id)) WITHOUT ROWID`,
  `CREATE TABLE campanha_hora (
    dia TEXT NOT NULL, hora INTEGER NOT NULL, campanha_id TEXT NOT NULL, conta_id TEXT NOT NULL, gasto REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (dia, hora, campanha_id)) WITHOUT ROWID`,
  // Total do mês por campanha: é o histórico de antes de o dia a dia começar.
  `CREATE TABLE campanha_mes (
    mes TEXT NOT NULL, campanha_id TEXT NOT NULL, conta_id TEXT NOT NULL, gasto REAL NOT NULL DEFAULT 0,
    impressoes INTEGER NOT NULL DEFAULT 0, cliques INTEGER NOT NULL DEFAULT 0, visitas INTEGER NOT NULL DEFAULT 0, ic INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (mes, campanha_id)) WITHOUT ROWID`,
  // ligado: a chavinha do próprio item. situacao: o que vale na prática (parado porque a campanha está parada, em análise…).
  // orcamento e lance ficam como estão na Meta: na moeda da conta, em centavos. Quem mostra converte para real. dash_id só nas campanhas
  `CREATE TABLE objetos (
    id TEXT PRIMARY KEY, nivel TEXT NOT NULL, conta_id TEXT, campanha_id TEXT, conjunto_id TEXT,
    nome TEXT, ligado INTEGER, situacao TEXT, orcamento INTEGER, lance INTEGER, dash_id TEXT) WITHOUT ROWID`,
  'CREATE INDEX objetos_dash ON objetos (dash_id)',
  'CREATE INDEX objetos_campanha ON objetos (campanha_id)',
  'CREATE TABLE cotacoes (dia TEXT NOT NULL, moeda TEXT NOT NULL, valor REAL NOT NULL, PRIMARY KEY (dia, moeda)) WITHOUT ROWID',

  // ---------- Dashboards ----------
  // A "Geral" não fica aqui: ela é a soma de tudo. contas e palavras são listas em JSON.
  `CREATE TABLE dashboards (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, ordem INTEGER NOT NULL DEFAULT 0, contas TEXT NOT NULL DEFAULT '[]',
    palavras TEXT NOT NULL DEFAULT '[]', cartoes TEXT, criada_em INTEGER NOT NULL)`,
  // como: 'palavra' (pelo nome), 'campanha' (aprendido com uma venda) ou 'escolhido' (à mão)
  'CREATE TABLE produtos (nome TEXT PRIMARY KEY, dash_id TEXT, como TEXT, visto_em INTEGER) WITHOUT ROWID',
  'CREATE TABLE custos (produto TEXT NOT NULL, desde TEXT NOT NULL, valor INTEGER NOT NULL, PRIMARY KEY (produto, desde)) WITHOUT ROWID',
  `CREATE TABLE taxas (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL, base TEXT NOT NULL DEFAULT 'bruto', pct REAL NOT NULL DEFAULT 0,
    fixo INTEGER NOT NULL DEFAULT 0, metodo TEXT, plataforma TEXT, dash_id TEXT, desde TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE despesas (
    id INTEGER PRIMARY KEY, dash_id TEXT, nome TEXT NOT NULL, categoria TEXT NOT NULL, valor INTEGER NOT NULL,
    dia TEXT NOT NULL, mensal INTEGER NOT NULL DEFAULT 0, ate TEXT)`,
  'CREATE TABLE metas (dash_id TEXT NOT NULL, tipo TEXT NOT NULL, valor INTEGER NOT NULL, de TEXT NOT NULL, ate TEXT NOT NULL, PRIMARY KEY (dash_id, tipo, de)) WITHOUT ROWID',

  // ---------- Vendas ----------
  `CREATE TABLE webhooks (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, plataforma TEXT NOT NULL, chave TEXT NOT NULL UNIQUE, codigo TEXT, dash_id TEXT,
    ativo INTEGER NOT NULL DEFAULT 1, mapa TEXT NOT NULL DEFAULT '{}', unidade TEXT, teste_ate INTEGER, criado_em INTEGER NOT NULL, ultimo_em INTEGER)`,
  `CREATE TABLE avisos_recebidos (
    id INTEGER PRIMARY KEY, em INTEGER NOT NULL, webhook_id INTEGER, evento TEXT, venda_id TEXT, resultado TEXT NOT NULL,
    tipo TEXT NOT NULL, tem_utm INTEGER, duvidas TEXT, corpo TEXT)`,
  'CREATE INDEX avisos_webhook ON avisos_recebidos (webhook_id, id)',
  'CREATE INDEX avisos_venda ON avisos_recebidos (venda_id)',
  "CREATE INDEX avisos_atencao ON avisos_recebidos (webhook_id, tipo) WHERE tipo = 'duvida' OR duvidas IS NOT NULL",
  // grupo: o extra que chega como pedido separado (order bump) conta junto com a compra principal.
  // O que sobra da venda é liquido - imposto - taxas - custo.
  `CREATE TABLE vendas (
    id TEXT PRIMARY KEY, grupo TEXT NOT NULL, plataforma TEXT NOT NULL, webhook_id INTEGER, dash_id TEXT,
    situacao TEXT NOT NULL, peso INTEGER NOT NULL, fora INTEGER NOT NULL DEFAULT 0,
    criada_em INTEGER NOT NULL, paga_em INTEGER, dia TEXT NOT NULL, hora INTEGER NOT NULL, metodo TEXT,
    bruto INTEGER NOT NULL DEFAULT 0, liquido INTEGER NOT NULL DEFAULT 0, sem_taxa INTEGER NOT NULL DEFAULT 0,
    imposto INTEGER NOT NULL DEFAULT 0, taxas INTEGER NOT NULL DEFAULT 0, custo INTEGER NOT NULL DEFAULT 0,
    moeda TEXT NOT NULL DEFAULT 'BRL', cambio REAL, bruto_moeda INTEGER, liquido_moeda INTEGER,
    oferta TEXT, produto TEXT, itens TEXT NOT NULL DEFAULT '[]', cliente TEXT,
    utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, utm_term TEXT, src TEXT, sck TEXT, fonte TEXT,
    campanha_id TEXT, conjunto_id TEXT, anuncio_id TEXT, via TEXT, visitante TEXT, aviso TEXT, atualizada_em INTEGER NOT NULL)`,
  'CREATE INDEX vendas_dia ON vendas (dia)',
  'CREATE INDEX vendas_grupo ON vendas (grupo)',
  // Índices pequenos, só do que foge do normal: assim perguntar "tem algum?" não lê todas as vendas.
  'CREATE INDEX vendas_extra ON vendas (dia, grupo) WHERE id <> grupo',
  'CREATE INDEX vendas_sem_dash ON vendas (dia) WHERE dash_id IS NULL AND fora = 0',
  'CREATE INDEX vendas_sem_cambio ON vendas (cambio) WHERE cambio IS NULL',
  // Totais de antes da Clave Tracker. Cada linha vale por um pedaço do calendário (de..ate: um dia, um mês) e, quando se sabe, diz o anúncio.
  // vendas conta pedidos; unidades conta quantas vezes o produto saiu, inclusive como extra do pedido de outro produto.
  `CREATE TABLE passado (
    de TEXT NOT NULL, ate TEXT NOT NULL, produto TEXT NOT NULL, plataforma TEXT NOT NULL,
    campanha_id TEXT NOT NULL DEFAULT '', conjunto_id TEXT NOT NULL DEFAULT '', anuncio_id TEXT NOT NULL DEFAULT '',
    pedidos INTEGER NOT NULL DEFAULT 0, vendas INTEGER NOT NULL DEFAULT 0, unidades INTEGER NOT NULL DEFAULT 0, pendentes INTEGER NOT NULL DEFAULT 0, devolvidas INTEGER NOT NULL DEFAULT 0,
    bruto INTEGER NOT NULL DEFAULT 0, receita INTEGER NOT NULL DEFAULT 0, valor_pendente INTEGER NOT NULL DEFAULT 0, valor_devolvido INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (de, ate, produto, plataforma, campanha_id, conjunto_id, anuncio_id)) WITHOUT ROWID`,
  'CREATE INDEX passado_ate ON passado (ate)',

  // ---------- Página e pixel ----------
  // viu: ficou na página tempo bastante para olhar
  `CREATE TABLE eventos (
    id TEXT PRIMARY KEY, site TEXT, visitante TEXT NOT NULL, tipo TEXT NOT NULL, em INTEGER NOT NULL,
    dia TEXT NOT NULL, pagina TEXT, oferta TEXT, botao TEXT, fonte TEXT,
    campanha_id TEXT, conjunto_id TEXT, anuncio_id TEXT, aparelho TEXT, viu INTEGER) WITHOUT ROWID`,
  'CREATE INDEX eventos_dia ON eventos (dia, tipo, campanha_id, conjunto_id, anuncio_id, visitante)',
  'CREATE INDEX eventos_visitante ON eventos (visitante, em)',
  // O total de cada dia que já fechou, por anúncio: quantas pessoas visitaram e quantas foram ao checkout. Fica para sempre.
  `CREATE TABLE pagina_dia (
    dia TEXT NOT NULL, tipo TEXT NOT NULL, campanha_id TEXT NOT NULL DEFAULT '', conjunto_id TEXT NOT NULL DEFAULT '', anuncio_id TEXT NOT NULL DEFAULT '',
    pessoas INTEGER NOT NULL, PRIMARY KEY (dia, tipo, campanha_id, conjunto_id, anuncio_id)) WITHOUT ROWID`,
  // Só existe linha aqui com pixel em ensaio ou ligado. outros: quem mais manda eventos na página que a pessoa abriu.
  'CREATE TABLE visitantes (id TEXT PRIMARY KEY, fbp TEXT, fbc TEXT, ip TEXT, navegador TEXT, pais TEXT, pagina TEXT, outros TEXT, em INTEGER NOT NULL) WITHOUT ROWID',
  // O que o checkout contou do comprador, já cifrado. Sai depois de 8 dias, quando a Meta não aceita mais o evento.
  'CREATE TABLE contatos (venda_id TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL) WITHOUT ROWID',
  // modo: desligado, ensaio (anota e não manda) ou ligado. desde: quando entrou nesse modo; venda de antes não vai.
  // livre: pode mandar mesmo vendo a UTMify na página. nota: a última leitura do que a própria Meta diz deste pixel.
  `CREATE TABLE pixels (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, numero TEXT NOT NULL UNIQUE, acesso TEXT, perfil_id INTEGER, dash_id TEXT,
    modo TEXT NOT NULL DEFAULT 'ensaio', desde INTEGER NOT NULL DEFAULT 0, navegador INTEGER NOT NULL DEFAULT 1, livre INTEGER NOT NULL DEFAULT 0,
    eventos TEXT NOT NULL DEFAULT '["Purchase"]', valor TEXT NOT NULL DEFAULT 'bruto', produtos TEXT NOT NULL DEFAULT '[]', teste TEXT, nota TEXT, nota_em INTEGER, vigia_em INTEGER)`,
  // situacao: esperando, enviado, ensaio, travado ou falhou. quando: a próxima tentativa; vazio quando terminou.
  // chave é o código do evento na Meta: com ela, o mesmo evento nunca entra duas vezes.
  `CREATE TABLE pixel_eventos (
    id INTEGER PRIMARY KEY, em INTEGER NOT NULL, pixel_id INTEGER NOT NULL, evento TEXT NOT NULL, chave TEXT NOT NULL, venda_id TEXT,
    situacao TEXT NOT NULL DEFAULT 'esperando', quando INTEGER, tentativas INTEGER NOT NULL DEFAULT 0, motivo TEXT, detalhe TEXT, corpo TEXT,
    UNIQUE (pixel_id, evento, chave))`,
  'CREATE INDEX pixel_fila ON pixel_eventos (quando) WHERE quando IS NOT NULL',
  // Visita não ganha linha própria: só soma aqui. campos: em quantos eventos cada dado foi junto.
  `CREATE TABLE pixel_dia (
    pixel_id INTEGER NOT NULL, dia TEXT NOT NULL, evento TEXT NOT NULL, enviado INTEGER NOT NULL DEFAULT 0, ensaio INTEGER NOT NULL DEFAULT 0,
    travado INTEGER NOT NULL DEFAULT 0, falhou INTEGER NOT NULL DEFAULT 0, campos TEXT NOT NULL DEFAULT '{}', exemplo TEXT, PRIMARY KEY (pixel_id, dia, evento)) WITHOUT ROWID`,

  // ---------- Regras e avisos ----------
  `CREATE TABLE regras (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, dash_id TEXT, ativa INTEGER NOT NULL DEFAULT 1, modo TEXT NOT NULL DEFAULT 'avisar',
    regra TEXT NOT NULL, criada_em INTEGER NOT NULL, ultima_em INTEGER, resultado TEXT)`,
  // regra_id 0 = mudança feita à mão na tela de campanhas
  `CREATE TABLE registros (
    id INTEGER PRIMARY KEY, em INTEGER NOT NULL, dia TEXT NOT NULL, regra_id INTEGER NOT NULL, objeto_id TEXT, nome TEXT,
    texto TEXT NOT NULL, certo INTEGER NOT NULL DEFAULT 1)`,
  'CREATE INDEX registros_dia ON registros (dia, regra_id)',
  'CREATE TABLE notificacoes (id INTEGER PRIMARY KEY, em INTEGER NOT NULL, tipo TEXT NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL)',
  'CREATE TABLE aparelhos (endereco TEXT PRIMARY KEY, nome TEXT, criado_em INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE TABLE tentativas (ip TEXT NOT NULL, em INTEGER NOT NULL)',
];

// Cada item roda uma vez, na ordem. Depois de ir para o ar, não se edita um item: cria-se outro.
const MUDANCAS = [INICIO,
  // pessoa: quem é o perfil na Meta, para reconhecer quando ele se conecta de novo. vence_em: até quando o acesso vale; vazio, não vence.
  ['ALTER TABLE perfis ADD COLUMN pessoa TEXT', 'ALTER TABLE perfis ADD COLUMN vence_em INTEGER'],
  // ve: as contas que o perfil enxerga, em JSON. A tela mostra todas embaixo dele, mesmo as que outro acesso lê. dashboards.perfis: os que foram ligados em cada uma.
  ['ALTER TABLE perfis ADD COLUMN ve TEXT', "ALTER TABLE dashboards ADD COLUMN perfis TEXT NOT NULL DEFAULT '[]'"],
  // comprador: código do e-mail de quem comprou, para reconhecer o upsell. Do código não se volta ao e-mail, e ele sai depois de uns dias.
  // permanente: 1 se o acesso principal também lê esta conta. Quando o do perfil vencer, ela continua por ele.
  ['ALTER TABLE vendas ADD COLUMN comprador TEXT', 'ALTER TABLE contas ADD COLUMN permanente INTEGER'],
  // codigo: vai no script da página e diz de qual oferta ela é. ic: o que conta como IC nela, em JSON; vazio, é o automático. Na Geral, os dois são ajustes.
  ['ALTER TABLE dashboards ADD COLUMN codigo TEXT', 'ALTER TABLE dashboards ADD COLUMN ic TEXT', 'UPDATE dashboards SET codigo = lower(hex(randomblob(6)))',
    "INSERT INTO ajustes (chave, valor) VALUES ('codigo_geral', lower(hex(randomblob(6)))) ON CONFLICT (chave) DO NOTHING"],
  // clique: na visita que veio de um clique novo no anúncio, qual foi. Vazio, a pessoa recarregou ou voltou. É por ele que "Vis. Página" se compara com os cliques da Meta. Em pagina_dia, é o tipo 'clique'.
  // As visitas do dia que ainda está aberto entram pela primeira de cada pessoa em cada anúncio.
  ['ALTER TABLE eventos ADD COLUMN clique TEXT', `UPDATE eventos SET clique = COALESCE(anuncio_id, campanha_id) || ':' || dia WHERE tipo = 'visita' AND campanha_id IS NOT NULL
      AND dia >= COALESCE((SELECT valor FROM ajustes WHERE chave = 'pagina_aberta'), '') AND NOT EXISTS (SELECT 1 FROM eventos x WHERE x.visitante = eventos.visitante AND x.tipo = 'visita'
        AND x.dia = eventos.dia AND x.anuncio_id IS eventos.anuncio_id AND (x.em < eventos.em OR (x.em = eventos.em AND x.id < eventos.id)))`,
    'DROP INDEX eventos_dia', 'CREATE INDEX eventos_dia ON eventos (dia, tipo, campanha_id, conjunto_id, anuncio_id, visitante, clique)'],
  // Para achar, sem ler a tabela toda, se o clique já abriu a página em outro navegador.
  ['CREATE INDEX eventos_clique ON eventos (clique) WHERE clique IS NOT NULL'],
  // chaves: as duas que o aparelho dá para trancar o texto do aviso. Vazio, o aviso vai sem texto e o aparelho busca aqui.
  ['ALTER TABLE aparelhos ADD COLUMN chaves TEXT']];

const prontos = new WeakSet();
export async function preparar(db, denovo = MUDANCAS.length) {
  if (prontos.has(db)) return;
  const [, esquema] = await juntas(db, [consulta(db, 'CREATE TABLE IF NOT EXISTS ajustes (chave TEXT PRIMARY KEY, valor TEXT) WITHOUT ROWID'), consulta(db, "SELECT chave, valor FROM ajustes WHERE chave = 'esquema'")]);
  for (let v = Number(ajustesDe(esquema).esquema ?? 0); v < MUDANCAS.length; v++) {
    // Tudo ou nada: se um comando falhar, a versão não muda e a próxima tentativa começa do mesmo ponto.
    try { await juntas(db, [...MUDANCAS[v].map((sql) => consulta(db, sql)), porAjuste(db, 'esquema', v + 1)]); } catch (e) {
      if (denovo) return preparar(db, denovo - 1); // outro pedido pode ter feito a mesma mudança neste instante: olha de novo onde está
      throw e;
    }
  }
  prontos.add(db);
}

// ---------- Ler e gravar ----------
// Cada ida ao banco gasta processador, e o plano grátis dá 10 ms por pedido. Por isso as consultas viajam juntas.
// lidas: quantas linhas este programa leu desde a última anotação. O plano grátis deixa ler 5 milhões por dia.
const lidas = { n: 0 };
const anotar = (r) => { lidas.n += r.meta?.rows_read ?? 0; return r; };
export const consulta = (db, sql, ...args) => db.prepare(sql).bind(...args);
// Uma ida só, na ordem. Se uma falhar, o banco desfaz todas.
export const juntas = async (db, lista) => (await db.batch(lista)).map(anotar);
export const rodar = async (db, sql, ...args) => anotar(await consulta(db, sql, ...args).run());

// Leituras pedidas ao mesmo tempo também vão em uma ida só: é o caso das telas, que pedem várias.
const filas = new WeakMap();
async function buscarFila(db, fila) {
  filas.delete(db);
  try {
    const r = fila.length > 1 ? await juntas(db, fila.map((x) => x.pergunta)) : [anotar(await fila[0].pergunta.all())];
    fila.forEach((x, i) => x.certo(r[i].results));
  } catch (e) { for (const x of fila) x.errado(e); }
}
export function linhas(db, sql, ...args) {
  return new Promise((certo, errado) => {
    const pergunta = consulta(db, sql, ...args);
    let fila = filas.get(db);
    if (!fila) { filas.set(db, fila = []); queueMicrotask(() => buscarFila(db, fila)); }
    fila.push({ pergunta, certo, errado });
  });
}
export const uma = async (db, sql, ...args) => (await linhas(db, sql, ...args))[0] ?? null;
// Pede tudo de uma vez e devolve com os mesmos nomes: todas({ a: linhas(…), b: uma(…) }).
export const todas = async (pedidos) => { const r = await Promise.all(Object.values(pedidos)); return Object.fromEntries(Object.keys(pedidos).map((k, i) => [k, r[i]])); };

// Para consultas montadas em pedaços: p(valor) guarda o valor e devolve ?1, ?2… O valor nunca entra no texto do SQL.
export async function buscar(db, montar) {
  const args = [];
  const sql = montar((v) => { args.push(v ?? null); return '?' + args.length; });
  return linhas(db, sql, ...args);
}

export async function lerAjuste(db, chave) {
  return (await uma(db, 'SELECT valor FROM ajustes WHERE chave = ?', chave))?.valor ?? null;
}
export const ajustesDe = ({ results }) => Object.fromEntries(results.map((a) => [a.chave, a.valor]));
export const porAjuste = (db, chave, valor) => consulta(db, `INSERT INTO ajustes (chave, valor) VALUES (?, ?)
    ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor WHERE valor IS NOT excluded.valor`, chave, String(valor));
export const salvarAjuste = (db, chave, valor) => juntas(db, [porAjuste(db, chave, valor)]);
// O limite vira à meia-noite de Londres. Anota de tanto em tanto, para a própria conta não gastar.
const diaDoLimite = (agora) => 'lidas:' + new Date(agora).toISOString().slice(0, 10);
export async function anotarLidas(db, agora) {
  if (lidas.n < 5_000) return; // a Cloudflare troca de máquina sem avisar, e o que não foi anotado some da conta
  const n = lidas.n;
  lidas.n = 0;
  await db.batch([consulta(db, "DELETE FROM ajustes WHERE chave LIKE 'lidas:%' AND chave <> ?", diaDoLimite(agora)),
    consulta(db, 'INSERT INTO ajustes (chave, valor) VALUES (?1, ?2) ON CONFLICT (chave) DO UPDATE SET valor = CAST(valor AS INTEGER) + ?2', diaDoLimite(agora), n)]);
}
// Passou de 60%: a tela para de recarregar sozinha, para os avisos de venda nunca ficarem sem espaço.
export const economizar = async (db, agora) => Number(await lerAjuste(db, diaDoLimite(agora)) ?? 0) > 3_000_000;
export const deJson = (texto, padrao) => { try { return JSON.parse(texto) ?? padrao; } catch { return padrao; } };

// Grava muitas linhas em uma consulta só e não regrava o que não mudou.
// É isso que mantém o uso dentro do limite diário do plano grátis.
export async function gravarVarias(db, tabela, chaves, colunas, registros, { soNovas = false, junto = [] } = {}) {
  if (!registros.length && !junto.length) return;
  const outras = colunas.filter((c) => !chaves.includes(c));
  const sql = `INSERT INTO ${tabela} (${colunas.join(', ')})
    SELECT ${colunas.map((c) => `json_extract(value, '$.${c}')`).join(', ')} FROM json_each(?) WHERE true
    ON CONFLICT (${chaves.join(', ')}) DO ${soNovas ? 'NOTHING' : `UPDATE SET ${outras.map((c) => `${c} = excluded.${c}`).join(', ')}
    WHERE ${outras.map((c) => `${tabela}.${c} IS NOT excluded.${c}`).join(' OR ')}`}`;
  // junto: o que se grava logo depois, na mesma ida do último pedaço.
  for (let i = 0; i === 0 || i < registros.length; i += 500) {
    await juntas(db, [...(registros.length ? [consulta(db, sql, JSON.stringify(registros.slice(i, i + 500)))] : []), ...(i + 500 >= registros.length ? junto : [])]);
  }
}
