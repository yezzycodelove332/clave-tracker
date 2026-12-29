import { $, api, diaCurto, el, FONTES, icone, lembrar, mesCurto, METODO, nada, num, pct, pilulas, planilha, PLATAFORMA, plural, reais, sinal, vazio } from '../base.js';
import { barras, colunas as emPe, evolucao } from '../graficos.js';
import { app, avisar, consulta, est, foraDoAlcance, nomeDaDash, rota, semDetalhe, semNoticia } from '../nucleo.js';
import { organizar } from '../organizar.js';
import { COLUNAS } from './campanhas.js';

const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const TEMPO = ['dia', 'mes', 'hora', 'semana'];
const RELATORIOS = { dia: 'Dia', hora: 'Hora', semana: 'Dia da semana', mes: 'Mês', produto: 'Produto', metodo: 'Pagamento', plataforma: 'Plataforma', oferta: 'Oferta do checkout', dashboard: 'Dashboard', conta: 'Conta de anúncio' };
const UTMS = { campanha: 'utm_campaign', conjunto: 'utm_medium', anuncio: 'utm_content', posicionamento: 'utm_term', fonte: 'utm_source', src: 'src', sck: 'sck' };
const VAZIO = { campanha: 'Vendas sem campanha', conjunto: 'Vendas sem conjunto', anuncio: 'Vendas sem anúncio', conta: 'Vendas sem conta', fonte: 'Sem origem', dashboard: 'Sem dashboard' };
const rotulo = (por, l) => (nada(l.id) || l.id === '' ? VAZIO[por] ?? 'Sem informação'
  : { dia: () => diaCurto(l.id), mes: () => mesCurto(l.id), hora: () => `${l.id}h`, semana: () => SEMANA[Number(l.id)], metodo: () => METODO[l.id] ?? l.id, plataforma: () => PLATAFORMA.de(l.id), fonte: () => FONTES[l.id] ?? l.id, dashboard: () => nomeDaDash(l.id), posicionamento: () => l.id.replaceAll('_', ' ') }[por]?.() ?? l.nome ?? l.id);

const PADRAO = ['vendas', 'receita', 'custo', 'lucro', 'roas', 'cpa', 'margem', 'pedidos'];
const COLS = { ...Object.fromEntries(Object.entries(COLUNAS).filter(([k]) => !['orcamento', 'lance'].includes(k))), pedidos: ['Pedidos', num, null, 1], aprovacao: ['Aprovação', pct, 'Vendas aprovadas sobre todos os pedidos', 1], bruto: ['Bruto', reais, 'O que os clientes pagaram', 1], conexao: ['Conexão', pct, 'De quem clicou, quantos carregaram a página'] };
const DO_GASTO = ['custo', 'lucro', 'roas', 'roi', 'margem', 'cpa', 'ic', 'ic_meta', 'custo_ic', 'ic_venda', 'visitas', 'visitas_pagina', 'visita_venda', 'cliques', 'cpc', 'ctr', 'cpm', 'impressoes', 'gancho', 'segura', 'corpo', 'conexao'];
let cols = (() => { try { const c = JSON.parse(lembrar.ler('clave_cols_rel')).filter((k) => COLS[k]); return c.length ? c : PADRAO; } catch { return PADRAO; } })();
const visao = { relatorios: { por: 'dia', ver: 'lucro' }, utms: { por: 'anuncio', ver: 'vendas' } };
const ordem = { por: null, k: 'receita', desce: true };

const montar = (qual, divisoes) => async () => {
  const v = visao[qual];
  const { linhas, vendas, de_fora: deFora } = await api('relatorio?' + consulta({ por: v.por }));
  const cega = semNoticia(vendas) && !linhas.some((l) => l.pedidos);
  // Vendas que não dizem de onde vieram: as linhas da Meta mostram só o gasto, sem inventar prejuízo.
  const semDono = v.por in VAZIO && linhas.some((l) => nada(l.id) && l.vendas) && !linhas.some((l) => !nada(l.id) && l.pedidos);
  // Dia ou mês de que não se sabe a venda: mostra o gasto e deixa o resto em branco.
  const mudo = (l) => !l.pedidos && ((v.por === 'dia' && semDetalhe(vendas, l.id)) || (['dia', 'mes'].includes(v.por) && foraDoAlcance(vendas, l.id)));
  return () => {
    avisar(vendas, semDono && !cega ? ['As vendas deste período não dizem de qual anúncio vieram. Por isso cada linha mostra só o gasto.'] : []);
    const tempo = TEMPO.includes(v.por);
    if (ordem.por !== v.por) Object.assign(ordem, tempo ? { por: v.por, k: null, desce: v.por === 'dia' || v.por === 'mes' } : { por: v.por, k: 'receita', desce: true });
    const semGasto = linhas.length > 0 && linhas.every((l) => l.sem_gasto) || ['produto'].includes(v.por);
    const mostra = cols.filter((k) => !(semGasto && DO_GASTO.includes(k)));
    const valor = (l, k) => ((cega || (semDono && !nada(l.id)) || mudo(l)) && COLS[k][3] ? null : nada(l.id) && DO_GASTO.includes(k) && !tempo ? null : l[k]);
    const escolhas = Object.entries({ vendas: 'Vendas', receita: 'Faturamento', lucro: 'Lucro', custo: 'Gasto' }).filter(([k]) => !(semGasto && DO_GASTO.includes(k)));
    if (!escolhas.some(([k]) => k === v.ver)) v.ver = 'vendas';

    const grafico = el('div', { class: 'grafico' });
    const desenharGrafico = () => {
      const formato = COLS[v.ver][1];
      const pontos = linhas.map((l) => ({ nome: rotulo(v.por, l), valor: Math.max(0, valor(l, v.ver) ?? 0), n: Math.max(0, valor(l, v.ver) ?? 0) }));
      if (v.por === 'dia' && linhas.length > 1 && linhas.length <= 62) grafico.replaceChildren(evolucao({ por: 'dia', pontos: linhas.map((l) => ({ ...l, ponto: l.id, receita: valor(l, 'receita') })) }, est.de));
      else if (v.por === 'mes' && linhas.length > 1) grafico.replaceChildren(evolucao({ por: 'mes', pontos: linhas.map((l) => ({ ...l, ponto: l.id, receita: valor(l, 'receita') })) }, est.de));
      else if (v.por === 'hora' || v.por === 'semana') grafico.replaceChildren(pilulas('Mostrar', escolhas, v.ver, (k) => { v.ver = k; desenharGrafico(); }), emPe(pontos.map((p) => ({ ...p, curto: v.por === 'semana' ? p.nome.slice(0, 3) : p.nome })), formato));
      else if (!tempo && linhas.length > 1) grafico.replaceChildren(pilulas('Mostrar', escolhas, v.ver, (k) => { v.ver = k; desenharGrafico(); }), barras([...pontos].sort((a, b) => b.n - a.n).filter((p) => p.n).slice(0, 8), formato));
      else grafico.replaceChildren();
    };
    desenharGrafico();

    const somaDe = (k) => linhas.reduce((s, l) => s + Number(l[k] ?? 0), 0);
    const div = (a, b) => (b ? a / b : null);
    const s = Object.fromEntries(['vendas', 'receita', 'custo', 'pedidos', 'pendentes', 'bruto', 'ic', 'ic_meta', 'visitas', 'visitas_pagina', 'cliques', 'impressoes', 'video_3s', 'video_75'].map((k) => [k, somaDe(k)]));
    const total = { ...s, lucro: s.receita - s.custo, roas: div(s.receita, s.custo), cpa: div(s.custo, s.vendas), margem: div(s.receita - s.custo, s.receita), roi: div(s.receita - s.custo, s.custo), ticket: div(s.receita, s.vendas), aprovacao: div(s.vendas, s.pedidos), custo_ic: div(s.custo, s.ic), cpc: div(s.custo, s.cliques), ctr: div(s.cliques, s.impressoes), cpm: div(s.custo * 1000, s.impressoes), conexao: div(s.visitas, Math.max(s.cliques, s.visitas)), ic_venda: div(s.vendas, s.ic), visita_venda: div(s.vendas, s.visitas), gancho: div(s.video_3s, s.impressoes), segura: div(s.video_75, s.impressoes), corpo: div(s.vendas, s.video_75) };
    if (v.por === 'produto') { delete total.pedidos; delete total.vendas; total.ticket = null; total.aprovacao = null; } // uma compra com dois produtos conta nos dois

    const caixa = el('div');
    const cor = (k, x) => (nada(x) ? '' : ['lucro', 'margem', 'roi'].includes(k) ? sinal(x) : k === 'roas' ? sinal(x - 1) : '');
    const ordenadas = () => [...linhas].sort((a, b) => { const [x, y] = ordem.k ? [valor(a, ordem.k), valor(b, ordem.k)] : [a.id, b.id]; if (nada(x) || nada(y)) return nada(x) - nada(y); return (x > y ? 1 : x < y ? -1 : 0) * (ordem.desce ? -1 : 1); });
    const desenhar = () => {
      const cabeca = (k, nome, ajuda) => el('th', { scope: 'col', title: ajuda, 'aria-sort': ordem.k === k ? (ordem.desce ? 'descending' : 'ascending') : null }, el('button', { type: 'button', onclick: () => { ordem.desce = ordem.k === k ? !ordem.desce : true; ordem.k = k; desenhar(); } }, nome + (ordem.k === k ? (ordem.desce ? ' ↓' : ' ↑') : '')));
      const nomeDa = (l) => { const t = rotulo(v.por, l); return nada(l.id) && VAZIO[v.por] && !['fonte', 'dashboard'].includes(v.por) ? el('a', { href: rota('vendas') }, t) : t; };
      caixa.replaceChildren(linhas.length ? el('div', { class: 'rolagem' }, el('table', { class: 'grelha' }, el('thead', {}, el('tr', {}, cabeca(null, divisoes[v.por]), mostra.map((k) => cabeca(k, COLS[k][0], COLS[k][2])))),
        el('tbody', {}, ordenadas().map((l) => el('tr', {}, el('td', { title: l.nome ?? null }, nomeDa(l), v.por === 'conjunto' || v.por === 'anuncio' ? el('small', { class: 'fraco bloco' }, l.campanha) : null), mostra.map((k) => el('td', { class: cor(k, valor(l, k)) }, COLS[k][1](valor(l, k))))))),
        el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), mostra.map((k) => el('td', { class: cegaOu(k) ? '' : cor(k, total[k]) }, k in total && !cegaOu(k) ? COLS[k][1](total[k]) : '')))))) : vazio('Nada neste período.'));
    };
    const cegaOu = (k) => cega && COLS[k][3];
    desenhar();

    $('acoes-tela').replaceChildren(el('button', { class: 'icone', type: 'button', title: 'Escolher colunas', 'aria-label': 'Escolher colunas', onclick: () => escolher(() => app.abrir({ sozinho: true })) }, icone('ajustes')),
      el('button', { class: 'botao', type: 'button', disabled: !linhas.length, onclick: () => planilha(`${divisoes[v.por]} ${est.de} a ${est.ate}`, [[divisoes[v.por], ...mostra.map((k) => COLS[k][0])], ...ordenadas().map((l) => [rotulo(v.por, l), ...mostra.map((k) => { const x = valor(l, k); return nada(x) ? null : COLS[k][1] === reais ? x / 100 : x; })])]) }, icone('baixar'), el('span', { class: 'so-computador' }, 'Exportar')));
    $('tela').replaceChildren(el('section', { class: 'painel', 'aria-label': qual === 'utms' ? 'UTMs' : 'Relatório' }, el('div', { class: 'cabeca' }, pilulas('Dividir por', Object.entries(divisoes), v.por, (k) => { v.por = k; app.abrir(); })), grafico, caixa,
      v.por === 'produto' ? el('p', { class: 'nota fraco' }, 'Uma compra com dois produtos conta nos dois, e o líquido é dividido entre eles pelo preço.') : null,
      deFora ? el('p', { class: 'nota fraco' }, `${plural(deFora, 'venda de antes não tem', 'vendas de antes não têm')} essa informação e ${deFora > 1 ? 'ficaram' : 'ficou'} de fora daqui.`) : null));
  };
};
export const telaRelatorios = montar('relatorios', RELATORIOS);
export const telaUtms = montar('utms', UTMS);

const escolher = (depois) => organizar({ titulo: 'Colunas do relatório', nome: 'Na tabela', itens: Object.entries(COLS).map(([k, [nome]]) => [k, nome]), usados: cols, padrao: PADRAO,
  guardar: (l) => { cols = l; lembrar.guardar('clave_cols_rel', JSON.stringify(l)); depois(); } });
