// O que todas as telas compartilham: dashboard aberta, período, filtros e quem redesenha.
import { $, api, diaClaro, diaDoMs, diaInteiro, el, hoje, plural } from './base.js';

export const FILTROS = ['conta', 'fonte', 'plataforma', 'produto'];
export const est = { dash: 'geral', tela: 'resumo', aba: null, periodo: 'hoje', de: hoje(), ate: hoje(), inicio: null, filtros: [] };
// Preenchidos por app.js. Ficam aqui para as telas não precisarem conhecer umas às outras.
export const app = { abrir: async () => {}, reiniciar: async () => {}, perguntar: async () => {} };

export const dashAtual = () => est.inicio?.dashboards.find((d) => d.id === est.dash) ?? null;
export const nomeDaDash = (id) => (id === 'geral' || !id ? est.inicio?.nome_geral || 'Geral' : id === 'sem' ? 'Sem dashboard' : est.inicio?.dashboards.find((d) => d.id === id)?.nome ?? 'Dashboard apagada');
export const rota = (tela, dash = est.dash, aba = null) => `#${dash}/${tela}${aba ? '/' + aba : ''}`;
export const naGeral = () => (est.inicio?.nome_geral ? `em ${est.inicio.nome_geral}` : 'na Geral');
export const paraDash = (com = `${nomeDaDash('geral')} (todas)`) => [['', com], ...(est.inicio?.dashboards ?? []).map((d) => [d.id, d.nome])];

export const escolhidos = () => est.filtros.filter((f) => $('f-' + f).value);
export function consulta(extra = {}) {
  const p = new URLSearchParams({ de: est.de, ate: est.ate, ...extra });
  if (est.dash !== 'geral') p.set('dash', est.dash);
  if (!$('imposto').checked) p.set('imposto', '0');
  for (const f of escolhidos()) p.set(f, $('f-' + f).value);
  return p;
}
export const daDash = (caminho, extra = {}) => api(caminho + '?' + new URLSearchParams({ ...(est.dash === 'geral' ? {} : { dash: est.dash }), ...extra }));
// Nas integrações: dentro de uma dashboard, só o que é dela.
export const soDela = (caminho) => api(caminho + (dashAtual() ? '?dash=' + est.dash : ''));

// Grava, atualiza menu e contas, e redesenha a tela.
export async function salvar(caminho, dados) {
  const r = await api(caminho, dados);
  await app.reiniciar();
  return r;
}

// Sem notícia de venda no período, zerar pintaria tudo de prejuízo: a tela mostra "–".
export const semNoticia = (v) => Boolean(v) && (!v.ate || est.de > v.ate || est.ate < v.de || v.blocos.some((b) => !b.dentro && b.de <= est.de && b.ate >= est.ate));
// Dia que só existe dentro de um total de vários dias somados.
export const semDetalhe = (v, dia) => v.blocos.some((b) => b.de <= dia && dia <= b.ate);
// Dia ou mês antes da primeira venda conhecida, ou depois da última.
export const foraDoAlcance = (v, ponto) => !v.ate || ponto > v.ate.slice(0, ponto.length) || ponto < v.de.slice(0, ponto.length);

const NA_META = { 2: 'desativada', 3: 'com pagamento pendente', 7: 'em análise', 9: 'com pagamento atrasado (ainda no prazo da Meta)', 100: 'fechando', 101: 'fechada' };
export function avisar(vendas, extras = []) {
  const { contas, avisos, dashboards } = est.inicio;
  const dela = dashAtual();
  const minhas = contas.filter((c) => c.ativa && (!dela || dela.contas.includes(c.id)));
  const a = [...extras];
  const ir = (texto, link, para) => a.push(el('span', {}, texto + ' ', el('a', { href: para }, link)));
  if (!minhas.length) ir(dela ? `${dela.nome} ainda não tem conta de anúncio.` : 'Nenhuma conta de anúncio ligada.', 'Conectar conta', rota('integracoes', est.dash, 'anuncios'));
  for (const c of minhas) {
    if (c.erro) a.push(`${c.nome}: ${c.erro}`);
    if (NA_META[c.situacao]) a.push(`${c.nome} está ${NA_META[c.situacao]} na Meta.`);
  }
  // O acesso que vem do Facebook dura uns 60 dias. Avisa uma semana antes, uma vez por perfil.
  for (const c of new Map(minhas.filter((x) => x.vence_em && x.vence_em - Date.now() < 7 * 864e5).map((x) => [x.perfil_id, x])).values()) ir(`O acesso do perfil ${c.perfil} ${c.vence_em < Date.now() ? 'venceu' : 'vence'} em ${diaClaro(diaDoMs(c.vence_em))}.`, 'Reconectar', rota('integracoes', est.dash, 'anuncios'));
  const lendo = minhas.filter((c) => !c.historico_dia || !c.meses_em || (c.historico_dia > est.de && c.historico_dia.slice(8) !== '01'));
  if (lendo.length && est.de < hoje()) a.push('Ainda estou puxando o histórico da Meta. O gasto dos dias mais antigos vai aparecendo aos poucos.');
  if (vendas) {
    if (!vendas.ate) ir('Nenhuma venda entrou ainda.', 'Ligar o checkout', rota('integracoes', est.dash, 'webhooks'));
    else if (est.ate > vendas.ate) ir(`As vendas vão até ${diaClaro(vendas.ate)}. Para as novas entrarem sozinhas, falta ligar o checkout.`, 'Ligar agora', rota('integracoes', est.dash, 'webhooks'));
    else if (vendas.aviso && Date.now() - vendas.aviso > 36 * 3600e3 && est.ate === hoje()) ir('Nenhum aviso de venda chega há mais de um dia. Confira se o webhook segue ligado no checkout.', 'Ver webhooks', rota('integracoes', est.dash, 'webhooks'));
    for (const b of vendas.blocos.filter((x) => !x.dentro)) a.push(`${plural(b.vendas, 'venda', 'vendas')} de ${diaInteiro(b.de)} a ${diaInteiro(b.ate)} só ${b.vendas === 1 ? 'existe somada' : 'existem somadas'}: escolha um período que pegue todos esses dias para ${b.vendas === 1 ? 'ela entrar' : 'elas entrarem'}.`);
    if (vendas.de && est.de < vendas.de) a.push(`As vendas começam em ${diaClaro(vendas.de)}. Antes disso só entra o gasto.`);
  }
  if (avisos.duvidas) ir(`${avisos.duvidas} ${avisos.duvidas === 1 ? 'aviso de venda precisa' : 'avisos de venda precisam'} da sua conferência.`, 'Conferir', rota('integracoes', est.dash, 'webhooks'));
  if (est.dash === 'geral' && dashboards.length && avisos.sem_dash) ir(`${avisos.sem_dash} ${avisos.sem_dash === 1 ? 'pedido' : 'pedidos'} dos últimos 30 dias não ${avisos.sem_dash === 1 ? 'entrou' : 'entraram'} em nenhuma dashboard.`, 'Organizar', rota('dashboards', 'geral'));
  if (escolhidos().some((f) => f === 'produto' || f === 'plataforma')) a.push('O gasto não se divide por produto nem por plataforma: aqui ele é o total dos anúncios.');
  $('avisos').replaceChildren(...a.map((t) => el('p', { class: 'aviso' }, t)));
}
