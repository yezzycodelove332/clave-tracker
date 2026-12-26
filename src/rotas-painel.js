// Consultas das telas de número. Cada função recebe { db, env, q, p, corpo, agora } e devolve o que vai para a tela.
import { ajustesDe, deJson, economizar, lerAjuste, linhas, rodar, todas, uma } from './banco.js';
import { cartoesDe, dashboards } from './dashboards.js';
import { metasDoDia } from './dinheiro.js';
import { TRAVAS } from './envio.js';
import { blocos, comeco, deFora, leitura, listarVendas, opcoes, porDashboard, relatorio, DIVIDIR_POR, resumo, SEM_DONA, serie, soNaGeral, tabela, umaVenda } from './painel.js';
import { Recusa } from './recusa.js';
import { rodada } from './tarefas.js';
import { diaDe, mesDe, somaDias } from './tempo.js';
import { ligarNaMao } from './vendas.js';

// De quando até quando se sabe das vendas. Fora disso o painel mostra "–", e não um prejuízo que não existe.
async function cobertura(db, { dash, de: inicio, ate: fim }, hoje) {
  const [r, juntos] = await Promise.all([uma(db, `SELECT (SELECT MAX(ultimo_em) FROM webhooks WHERE ativo = 1 AND (?1 IS NULL OR dash_id IS NULL OR dash_id = ?1)) AS aviso,
    (SELECT MIN(dia) FROM vendas) AS a, (SELECT MAX(dia) FROM vendas) AS b, (SELECT MIN(de) FROM passado) AS c, (SELECT MAX(ate) FROM passado) AS d`, dash && dash !== 'sem' ? dash : null), blocos(db, inicio, fim, dash)]);
  const de = [r.a, r.c].filter(Boolean).sort()[0] ?? null;
  return { de, ate: r.aviso ? hoje : [r.b, r.d].filter(Boolean).sort().at(-1) ?? null, aviso: r.aviso, blocos: juntos };
}
const nivelDe = (q) => {
  const nivel = q('nivel') ?? 'campanha';
  if (!['conta', 'campanha', 'conjunto', 'anuncio'].includes(nivel)) throw new Recusa('Nível inválido.');
  return nivel;
};

// "1,2,3": as campanhas ou os conjuntos marcados na tela.
const varios = (texto) => {
  const lista = texto?.split(',').filter(Boolean) ?? [];
  if (lista.length > 200) throw new Recusa('Marque até 200 de cada vez.');
  return lista.length ? lista : null;
};

// O pedido inteiro e o que aconteceu com ele em cada pixel.
async function vendaInteira(db, id) {
  const v = await umaVenda(db, id);
  if (!v) throw new Recusa('Venda não encontrada.', 404);
  const pixel = await linhas(db, `SELECT p.nome, e.evento, e.situacao, e.motivo, e.detalhe FROM pixels p CROSS JOIN pixel_eventos e ON e.pixel_id = p.id AND e.evento IN ('Purchase', 'AddPaymentInfo') AND e.chave IN (?, ?) ORDER BY e.id`, v.id, v.grupo);
  return { ...v, pixel: pixel.map(({ motivo, detalhe, ...e }) => ({ ...e, detalhe: TRAVAS[motivo]?.[0] ?? detalhe })) };
}

export const versao = async (db) => Object.values(await uma(db, `SELECT (SELECT MAX(MAX(COALESCE(gasto_em, 0), COALESCE(objetos_em, 0), COALESCE(passado_em, 0), COALESCE(meses_em, 0))) FROM contas) AS a,
  (SELECT MIN(historico_dia) FROM contas) AS b, (SELECT MAX(ultimo_em) FROM webhooks) AS c, (SELECT MAX(id) FROM notificacoes) AS d, (SELECT valor FROM ajustes WHERE chave = 'mexeu') AS e`)).join('.');

export default {
  // Uma pergunta barata, feita de tempos em tempos: mudou alguma coisa? Só então a tela recarrega.
  'GET pulso': async ({ db, env, agora }) => { const r = await todas({ versao: versao(db), paga: lerAjuste(db, 'paga_em'), economia: economizar(db, agora) }); return { ...r, paga: Number(r.paga ?? 0), hoje: diaDe(agora), codigo: env.VERSAO?.id ?? null }; },

  async 'GET inicio'({ db, env, agora }) {
    const hoje = diaDe(agora);
    const [lista, contas, desde, avisos, ajustes, v] = await Promise.all([dashboards(db),
      linhas(db, `SELECT c.id, c.nome, c.moeda, c.situacao, c.ativa, c.imposto_pct, c.gasto_em, c.erro, c.historico_dia, c.meses_em, c.perfil_id, c.permanente, p.nome AS perfil, p.vence_em
      FROM contas c LEFT JOIN perfis p ON p.id = c.perfil_id ORDER BY c.ativa DESC, c.nome`), comeco(db),
      uma(db, `SELECT (SELECT COUNT(DISTINCT v.grupo) FROM vendas v WHERE ${SEM_DONA} AND v.dia >= ?1) AS sem_dash, (SELECT COUNT(*) FROM avisos_recebidos WHERE tipo = 'duvida') AS duvidas,
        (SELECT COUNT(*) FROM notificacoes WHERE id > CAST(COALESCE((SELECT valor FROM ajustes WHERE chave = 'lidas'), '0') AS INTEGER)) AS novas,
        (SELECT COUNT(*) FROM webhooks) AS webhooks, (SELECT MAX(ultimo_em) FROM webhooks) AS ultimo_aviso`, somaDias(hoje, -30)),
      linhas(db, "SELECT chave, valor FROM ajustes WHERE chave IN ('cartoes_geral', 'nome_geral', 'codigo_geral', 'ic_geral', 'acoes')"), versao(db)]);
    const { cartoes_geral: geral, nome_geral: nome = null, codigo_geral: codigo, ic_geral: ic, acoes } = ajustesDe({ results: ajustes });
    const daGeral = cartoesDe(geral);
    return { hoje, comeco: desde, dashboards: lista, contas, avisos, cartoes_geral: daGeral.cartoes, celular_geral: daGeral.cartoes_celular, nome_geral: nome, codigo_geral: codigo, ic_geral: deJson(ic, null), acoes: acoes === '1', local: env.LOCAL === '1', tem_token: Boolean(env.META_TOKEN), versao: v };
  },

  async 'GET painel'({ db, p, agora }) {
    const hoje = diaDe(agora);
    const comFiltro = p.conta || p.fonte || p.plataforma || p.produto;
    const lido = leitura(db, p.de, p.ate, p);
    const [r, s, vendas, metas, ofertas, soltas] = await Promise.all([resumo(db, p.de, p.ate, p, lido), serie(db, p.de, p.ate, p, lido), cobertura(db, p, hoje),
      p.de === hoje && p.ate === hoje && !comFiltro ? metasDoDia(db, p.dash, hoje) : [], p.dash ? null : porDashboard(db, p.de, p.ate, p, lido),
      p.dash && p.dash !== 'sem' && !comFiltro ? soNaGeral(db, p.de, p.ate) : null]);
    return { hoje, resumo: r, serie: s, vendas, metas, ofertas, soltas };
  },
  // Tudo o que já aconteceu: o total e mês a mês.
  async 'GET historico'({ db, p, agora }) {
    const hoje = diaDe(agora);
    const de = await comeco(db) ?? hoje;
    const inicio = mesDe(de) + '-01';
    const lido = leitura(db, inicio, hoje, p, 'mes');
    const [total, meses, vendas] = await Promise.all([resumo(db, inicio, hoje, p, lido), serie(db, inicio, hoje, p, lido), cobertura(db, { ...p, de, ate: hoje }, hoje)]);
    return { de, ate: hoje, total, meses: meses.pontos.filter((m) => m.gasto || m.pedidos || m.despesas), vendas };
  },
  'GET opcoes': ({ db, p, agora }) => opcoes(db, somaDias(diaDe(agora), -90), p.dash),
  'GET tabela': async ({ db, q, p, agora }) => ({ linhas: await tabela(db, nivelDe(q), p.de, p.ate, { ...p, campanha: varios(q('campanha', 6000)), conjunto: varios(q('conjunto', 6000)), parados: q('parados'), rodou: p.ate >= diaDe(agora) ? somaDias(diaDe(agora), -3) : null }), vendas: await cobertura(db, p, diaDe(agora)) }),
  async 'GET serie'({ db, q, p, agora }) {
    const nivel = nivelDe(q);
    const [s, vendas] = await Promise.all([serie(db, p.de, p.ate, { semImposto: p.semImposto, [nivel]: q('id') ?? '-' }), cobertura(db, p, diaDe(agora))]);
    return { ...s, vendas };
  },
  async 'GET relatorio'({ db, q, p, agora }) {
    if (!DIVIDIR_POR.includes(q('por'))) throw new Recusa('Divisão inválida.');
    const [lista, vendas, fora] = await Promise.all([relatorio(db, q('por'), p.de, p.ate, p), cobertura(db, p, diaDe(agora)), deFora(db, q('por'), p.de, p.ate, p)]);
    return { linhas: lista, vendas, de_fora: fora };
  },
  'GET vendas': ({ db, q, p }) => listarVendas(db, p.de, p.ate, { ...p, filtro: q('filtro') ?? 'todas', pagina: Math.max(0, Math.floor(Number(q('pagina')) || 0)), busca: q('busca', 100) }),
  'GET venda': ({ db, q }) => vendaInteira(db, q('id', 200) ?? ''),
  async 'POST venda'({ db, corpo }) {
    const id = String(corpo.id ?? '');
    if (!(await uma(db, 'SELECT id FROM vendas WHERE id = ?', id))) throw new Recusa('Venda não encontrada.', 404);
    if (typeof corpo.fora === 'boolean') await rodar(db, 'UPDATE vendas SET fora = ? WHERE id = ? AND fora <> 2', Number(corpo.fora), id);
    if ('objeto' in corpo && !(await ligarNaMao(db, id, corpo.objeto ? String(corpo.objeto) : null))) throw new Recusa('Não achei esse ID nas suas contas ligadas. Confira se ele veio inteiro e se a conta do anúncio está ligada.');
    return vendaInteira(db, id);
  },
  async 'POST atualizar'({ env, corpo, agora }) {
    const desde = Number(corpo.desde);
    return rodada(env, { agora, desde: desde > 0 ? Math.min(desde, agora) : null, naTroca: corpo.naTroca === true, conta: corpo.conta ? String(corpo.conta) : null, tipo: corpo.tipo ? String(corpo.tipo) : null });
  },
};
