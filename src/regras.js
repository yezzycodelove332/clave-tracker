// Regras automáticas. "Avisar" só escreve o que faria; "agir" muda a Meta e depende da trava em agir.js.
import { agir, anotar, liberado } from './agir.js';
import { avisar } from './avisar.js';
import { deJson, linhas, rodar, uma } from './banco.js';
import { naConta } from './meta.js';
import { resumo, tabela } from './painel.js';
import { Recusa } from './recusa.js';
import { inicioDiario } from './tarefas.js';
import { diaDe, horaDe, somaDias } from './tempo.js';
import { contem, emDinheiro } from './texto.js';

const MIN = 60e3;
// venda: depende dos avisos de venda chegarem. Sem aviso, a regra não decide nada.
export const METRICAS = {
  custo: ['Gasto', 'dinheiro'], vendas: ['Vendas aprovadas', 'numero', true], lucro: ['Lucro', 'dinheiro', true], receita: ['Faturamento líquido', 'dinheiro', true],
  roas: ['ROAS', 'vezes', true], roi: ['ROI', 'pct', true], margem: ['Margem', 'pct', true], cpa: ['CPA', 'dinheiro', true], pendentes: ['Vendas pendentes', 'numero', true],
  ic: ['IC', 'numero'], custo_ic: ['Custo por IC', 'dinheiro'], visitas: ['Visitas na página', 'numero'], cliques: ['Cliques', 'numero'], cpc: ['CPC', 'dinheiro'], ctr: ['CTR', 'pct'],
  cpm: ['CPM', 'dinheiro'], impressoes: ['Impressões', 'numero'], orcamento: ['Orçamento por dia', 'dinheiro'],
};
const COMPARAR = { maior: (a, b) => a > b, menor: (a, b) => a < b, igual: (a, b) => a === b, diferente: (a, b) => a !== b };
const CADA = [5, 10, 15, 30, 60, 120, 180, 360];
const PERIODOS = ['hoje', 'ontem', '2', '3', '4', '5', '6', '7', '14', '30', 'maximo'];
const entre = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;

export function conferirRegra(d) {
  const x = d ?? {};
  const erro = (m) => { throw new Recusa(m); };
  if (!['campanha', 'conjunto', 'anuncio'].includes(x.nivel)) erro('Escolha onde a regra vale: campanhas, conjuntos ou anúncios.');
  const condicoes = (Array.isArray(x.condicoes) ? x.condicoes : []).slice(0, 8).map((c) => {
    const valor = Number(c.valor);
    if (!Object.hasOwn(METRICAS, String(c.metrica)) || !Object.hasOwn(COMPARAR, String(c.op)) || c.valor === '' || c.valor === null || !Number.isFinite(valor)) erro('Complete todas as condições.');
    return { metrica: c.metrica, op: c.op, valor, de: c.de === 'dashboard' ? 'dashboard' : 'objeto' };
  });
  if (!condicoes.length) erro('Coloque pelo menos uma condição.');
  const a = x.acao ?? {};
  if (!['pausar', 'ligar', 'aumentar', 'diminuir', 'definir'].includes(a.tipo)) erro('Escolha o que a regra faz.');
  const acao = { tipo: a.tipo };
  if (!['pausar', 'ligar'].includes(a.tipo)) {
    if (x.nivel === 'anuncio') erro('Anúncio não tem orçamento nem lance. Use campanhas ou conjuntos.');
    acao.em = a.em === 'lance' ? 'lance' : 'orcamento';
    if (acao.em === 'lance' && x.nivel !== 'conjunto') erro('O lance fica no conjunto. Escolha conjuntos.');
    acao.modo = a.tipo !== 'definir' && a.modo === 'pct' ? 'pct' : 'valor';
    acao.valor = Number(a.valor);
    if (!(acao.valor > 0) || (acao.modo === 'pct' && acao.valor > 100)) erro(acao.modo === 'pct' ? 'A porcentagem vai de 1 a 100.' : 'Diga o valor da mudança.');
    for (const k of ['minimo', 'maximo']) if (Number(a[k]) > 0) acao[k] = Math.round(Number(a[k]));
    if (a.tipo === 'aumentar' && !acao.maximo) erro('Coloque o valor máximo que a regra pode chegar.');
  }
  if (!PERIODOS.includes(x.periodo)) erro('Escolha o período que a regra olha.');
  const cada = x.as === null || x.as === undefined || x.as === '' ? Number(x.cada) : null;
  const as = cada === null ? Number(x.as) : null;
  if (cada !== null ? !CADA.includes(cada) : !entre(as, 0, 23)) erro('Escolha de quanto em quanto tempo ela roda.');
  const horas = Array.isArray(x.entre) ? x.entre.map(Number) : null;
  if (horas && !(entre(horas[0], 0, 23) && entre(horas[1], 0, 23))) erro('Horário inválido.');
  const t = (v) => String(v ?? '').trim().slice(0, 80) || null;
  return {
    nivel: x.nivel, condicoes, acao, periodo: x.periodo, incluiHoje: x.incluiHoje !== false, cada, as, entre: horas, limite: entre(Number(x.limite), 1, 50) ? Number(x.limite) : 1,
    alvo: { situacao: ['ativas', 'pausadas', 'todas'].includes(x.alvo?.situacao) ? x.alvo.situacao : 'ativas', contas: (x.alvo?.contas ?? []).map(String).slice(0, 50), nome: t(x.alvo?.nome), naoContem: t(x.alvo?.naoContem) },
  };
}

export function janela({ periodo, incluiHoje }, hoje) {
  if (periodo === 'hoje') return [hoje, hoje];
  if (periodo === 'ontem') return [somaDias(hoje, -1), somaDias(hoje, -1)];
  const fim = incluiHoje ? hoje : somaDias(hoje, -1);
  return periodo === 'maximo' ? [inicioDiario(hoje), fim] : [somaDias(fim, 1 - Number(periodo)), fim];
}
export function venceu(r, regra, agora) {
  const h = horaDe(agora);
  if (regra.entre) {
    const [a, b] = regra.entre; // 22 às 5 passa da meia-noite
    if (!(a <= b ? h >= a && h < b : h >= a || h < b)) return false;
  }
  if (regra.as !== null) return h === regra.as && (!r.ultima_em || diaDe(r.ultima_em) < diaDe(agora) || horaDe(r.ultima_em) < h);
  return agora - (r.ultima_em ?? 0) >= regra.cada * MIN - 20e3;
}

// O novo valor do orçamento ou lance, já dentro do mínimo e do máximo. Null = não há o que mudar.
export function novoValor(acao, atual) {
  if (!atual) return null;
  const passo = acao.modo === 'pct' ? atual * acao.valor / 100 : acao.valor;
  let v = acao.tipo === 'definir' ? acao.valor : acao.tipo === 'aumentar' ? atual + passo : atual - passo;
  if (acao.minimo) v = Math.max(v, acao.minimo);
  if (acao.maximo) v = Math.min(v, acao.maximo);
  v = Math.round(v);
  // O limite segura a mudança, não a inverte: "aumentar até 100" não baixa quem já está em 150.
  if ((acao.tipo === 'aumentar' && v <= atual) || (acao.tipo === 'diminuir' && v >= atual) || v === atual || v < 100) return null;
  return v;
}

const SITUACAO = { ativas: (s) => s === 'ACTIVE', pausadas: (s) => /PAUSED/.test(s ?? ''), todas: (s) => !/DELETED|ARCHIVED/.test(s ?? '') };
export async function avaliar(db, r, agora) {
  const regra = deJson(r.regra, null);
  const [de, ate] = janela(regra, diaDe(agora));
  const usaVenda = regra.condicoes.some((c) => METRICAS[c.metrica][2]);
  if (usaVenda) {
    const { ultimo } = await uma(db, 'SELECT MAX(ultimo_em) AS ultimo FROM webhooks WHERE ativo = 1');
    if (!ultimo || agora - ultimo > 24 * 60 * MIN) return { parada: 'Nenhum aviso de venda nas últimas 24 horas. Sem saber das vendas, a regra não decide nada.' };
  }
  const { velho } = await uma(db, 'SELECT MIN(COALESCE(gasto_em, 0)) AS velho FROM contas WHERE ativa = 1');
  if (!velho || agora - velho > 40 * MIN) return { parada: 'Os números da Meta estão atrasados. A regra espera atualizar.' };
  const lista = await tabela(db, regra.nivel, de, ate, { dash: r.dash_id });
  const geral = regra.condicoes.some((c) => c.de === 'dashboard') ? await resumo(db, de, ate, { dash: r.dash_id }) : null;
  const { alvo, acao } = regra;
  const passa = (l) => regra.condicoes.every((c) => {
    const v = (c.de === 'dashboard' ? geral : l)[c.metrica];
    return v !== null && v !== undefined && COMPARAR[c.op](v, c.valor);
  });
  const certos = lista.filter((l) => l.nome && SITUACAO[alvo.situacao](l.situacao) && (!alvo.contas.length || alvo.contas.includes(l.conta_id))
    && (!alvo.nome || contem(l.nome, alvo.nome)) && (!alvo.naoContem || !contem(l.nome, alvo.naoContem)) && passa(l));
  const feitos = new Map((await linhas(db, 'SELECT objeto_id, COUNT(*) AS n FROM registros WHERE dia = ? AND regra_id = ? AND certo = 1 GROUP BY 1', diaDe(agora), r.id)).map((x) => [x.objeto_id, x.n]));
  const saida = [];
  for (const l of certos) {
    if ((feitos.get(l.id) ?? 0) >= regra.limite) continue;
    if (acao.tipo === 'pausar' || acao.tipo === 'ligar') {
      if (acao.tipo === 'pausar' ? l.situacao === 'ACTIVE' : /PAUSED/.test(l.situacao ?? '')) saida.push({ objeto: l, mudanca: { id: l.id, tipo: acao.tipo }, texto: acao.tipo === 'pausar' ? 'Pausar' : 'Ligar' });
      continue;
    }
    const novo = novoValor(acao, l[acao.em]);
    // Na conta em dólar, uma diferença de centavos de real pode dar no mesmo valor que já está na Meta.
    if (novo && naConta(novo, l.cambio, l.moeda) !== l[acao.em + '_original']) saida.push({ objeto: l, mudanca: { id: l.id, tipo: acao.em, reais: novo }, texto: `${acao.em === 'lance' ? 'Lance' : 'Orçamento'} de ${emDinheiro(l[acao.em])} para ${emDinheiro(novo)}` });
  }
  return { saida, olhados: lista.length };
}

export async function rodarRegra(env, r, agora) {
  const db = env.DB;
  const marcar = (resultado) => rodar(db, 'UPDATE regras SET ultima_em = ?, resultado = ? WHERE id = ?', agora, resultado, r.id);
  const { parada, saida, olhados } = await avaliar(db, r, agora);
  if (parada) { await marcar(parada); return { parada, feitas: [] }; }
  const vai = r.modo === 'agir' && await liberado(db);
  const feitas = [];
  for (const s of saida.slice(0, 15)) {
    if (vai) {
      try { feitas.push({ nome: s.objeto.nome, texto: (await agir(env, s.mudanca, agora, r.id)).texto, certo: true }); } catch (e) { feitas.push({ nome: s.objeto.nome, texto: e.message, certo: false }); }
    } else {
      await anotar(db, agora, r.id, s.objeto, `Só aviso, nada mudou: ${s.texto[0].toLowerCase() + s.texto.slice(1)}`);
      feitas.push({ nome: s.objeto.nome, texto: s.texto, certo: true });
    }
  }
  await marcar(feitas.length ? `${feitas.length} ${feitas.length === 1 ? 'item' : 'itens'} na regra` : `Olhou ${olhados}, nenhum caiu na regra`);
  if (feitas.length) await avisar(env, { tipo: 'regra', titulo: `${vai ? 'Regra' : 'Regra (só aviso)'}: ${r.nome}`, texto: feitas.map((f) => `${f.nome}: ${f.texto}`).join('\n').slice(0, 400) }, agora);
  return { feitas, olhados };
}

// Na rotina: uma regra por vez, a mais atrasada primeiro.
export async function rodarRegras(env, agora) {
  const lista = (await linhas(env.DB, 'SELECT * FROM regras WHERE ativa = 1 ORDER BY COALESCE(ultima_em, 0)')).filter((r) => venceu(r, deJson(r.regra, {}), agora));
  if (lista[0]) await rodarRegra(env, lista[0], agora);
  return lista.length;
}

export async function salvarRegra(db, d, agora) {
  const nome = String(d.nome ?? '').trim().slice(0, 80);
  if (!nome) throw new Recusa('Dê um nome para a regra.');
  const regra = JSON.stringify(conferirRegra(d.regra));
  const dash = d.dash_id && await uma(db, 'SELECT id FROM dashboards WHERE id = ?', String(d.dash_id)) ? String(d.dash_id) : null;
  const modo = d.modo === 'agir' ? 'agir' : 'avisar';
  if (d.id) {
    if (!(await rodar(db, 'UPDATE regras SET nome = ?, dash_id = ?, modo = ?, regra = ?, ultima_em = NULL, resultado = NULL WHERE id = ?', nome, dash, modo, regra, Number(d.id))).meta.changes) throw new Recusa('Essa regra não existe mais.', 404);
    return Number(d.id);
  }
  return (await uma(db, 'INSERT INTO regras (nome, dash_id, ativa, modo, regra, criada_em) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', nome, dash, Number(d.ativa !== false), modo, regra, agora)).id;
}
