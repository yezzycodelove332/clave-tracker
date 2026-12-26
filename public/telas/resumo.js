import { $, api, campo, diaCurto, dica, el, emCentavos, escolha, fazer, icone, janela, mesCurto, nada, num, pct, plural, reais, recado, semCentavos, sinal, tabela, tijolo, vezes, cabe } from '../base.js';
import { barras, colunas, evolucao, funil, progresso, quadro, rosca } from '../graficos.js';
import { avisar, consulta, dashAtual, escolhidos, est, foraDoAlcance, naGeral, nomeDaDash, rota, salvar, semDetalhe, semNoticia } from '../nucleo.js';
import { organizar } from '../organizar.js';
import { editar } from './editar.js';

// ---------- O que pode aparecer na dashboard ----------
// grupo, nome, formato, conta, explicação, tom (1: verde e vermelho; 2: idem, contra 1), depende de venda
const CARTOES = {
  lucro: ['Principais', 'Lucro', reais, (r) => r.lucro, (x) => `Faturamento líquido menos ${x.custo}.`, 1, 1], receita: ['Principais', 'Faturamento Líquido', reais, (r) => r.receita, 'O que cai para você nas vendas aprovadas, já sem as taxas.', 0, 1],
  gastos: ['Principais', 'Gastos com anúncios', reais, (r) => r.custo], roas: ['Principais', 'ROAS', vezes, (r) => r.roas, 'Faturamento líquido dividido pelo gasto. Acima de 1 dá lucro.', 2, 1],
  cpa: ['Principais', 'CPA', reais, (r) => r.cpa, 'Gasto com anúncios dividido pelas vendas aprovadas.', 0, 1], margem: ['Principais', 'Margem', pct, (r) => r.margem, 'Lucro dividido pelo faturamento líquido.', 1, 1],
  arpu: ['Principais', 'ARPU', reais, (r) => r.ticket, 'Faturamento líquido dividido pelas vendas aprovadas.', 0, 1], roi: ['Principais', 'ROI', pct, (r) => r.roi, 'Lucro dividido pelo gasto.', 1, 1],
  vendas: ['Vendas', 'Vendas Aprovadas', num, (r) => r.vendas, null, 0, 1], pendentes: ['Vendas', 'Vendas Pendentes', reais, (r) => r.esperando.liquido, null, 0, 1], pedidos: ['Vendas', 'Vendas Iniciadas', num, (r) => r.pedidos, null, 0, 1],
  recusadas: ['Vendas', 'Vendas Recusadas', num, (r) => r.recusadas.n, null, 0, 1], sem_anuncio: ['Vendas', 'Vendas sem anúncio', num, (r) => Math.max(0, r.vendas - r.com_campanha), 'Vendas aprovadas que chegaram sem dizer de qual anúncio vieram.', 0, 1],
  faturamento: ['Vendas', 'Faturamento Bruto', reais, (r) => r.faturamento, 'O que os clientes pagaram, antes das taxas.', 0, 1], aprovacao: ['Vendas', 'Taxa de Aprovação', pct, (r) => r.aprovacao, 'Vendas aprovadas divididas por todos os pedidos.', 0, 1],
  pix: ['Vendas', 'Pix pagos', (v) => pct(v, 0), (r, { pagas, antigas }) => (pagas.pix && antigas < r.vendas / 2 ? pagas.pix.pagas / pagas.pix.total : null), 'De todo Pix gerado, quanto foi pago. Venda de antes não diz a forma de pagamento.'],
  reembolsos: ['Vendas', 'Reembolsos', num, (r) => r.devolvidas.n, 'Vendas reembolsadas ou contestadas.', 0, 1], reembolso: ['Vendas', 'Taxa de Reembolso', pct, (r) => r.reembolso, null, 0, 1], valor_devolvido: ['Vendas', 'Valor Reembolsado', reais, (r) => r.devolvidas.liquido, null, 0, 1],
  contestadas: ['Vendas', 'Chargeback', num, (r) => r.contestadas.n, 'Compras contestadas no cartão.', 0, 1],
  cpc: ['Anúncios', 'CPC', reais, (r) => r.cpc, 'Custo por clique no link.'], ctr: ['Anúncios', 'CTR', (v) => pct(v, 2), (r) => r.ctr, 'Cliques divididos pelas impressões.'], cpm: ['Anúncios', 'CPM', reais, (r) => r.cpm, 'Custo por mil impressões.'],
  custo_ic: ['Anúncios', 'Custo por IC', reais, (r) => r.custo_ic, 'Gasto dividido pelas idas ao checkout.'], conexao: ['Anúncios', 'Conexão', pct, (r) => r.conexao, 'De quem clicou, quantos carregaram a página.'], visita_ic: ['Anúncios', 'Visita para IC', pct, (r) => r.visita_ic],
  ic_venda: ['Anúncios', 'IC para Venda', pct, (r) => r.ic_venda, null, 0, 1], visita_venda: ['Anúncios', 'Visita para Venda', pct, (r) => r.visita_venda, null, 0, 1], gancho: ['Anúncios', 'Gancho do Vídeo', pct, (r) => r.gancho, 'Quem viu 3 segundos, sobre as impressões.'], segura: ['Anúncios', 'Viu 75% do Vídeo', pct, (r) => r.segura], corpo: ['Anúncios', 'Conversão de Body', (v) => pct(v, 2), (r) => r.corpo, 'Vendas divididas por quem viu 75% do vídeo.', 0, 1],
  taxas: ['Custos', 'Taxas', reais, (r) => r.taxas, 'Taxa da plataforma mais as taxas que você cadastrou.', 0, 1], imposto_venda: ['Custos', 'Imposto sobre Vendas', reais, (r) => r.imposto_venda, null, 0, 1], custo_produto: ['Custos', 'Custo dos Produtos', reais, (r) => r.custo_produto, null, 0, 1],
  imposto: ['Custos', 'Imposto Meta Ads', reais, (r) => r.imposto, 'Porcentagem que você colocou em cada conta, na tela Taxas.'], despesas: ['Custos', 'Despesas', reais, (r) => r.despesas, 'O que você cadastrou na tela Despesas.'],
};
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const lista = (dados, nome) => barras(dados.filter((l) => l.vendas).slice(0, 8).map((l) => ({ nome: nome(l.id), n: l.vendas })));
// nome, menor largura, desenho (contexto, largura), explicação. por: o relatório de que ele precisa.
const QUADROS = {
  funil: ['Funil de Conversão (Meta Ads)', 5, ({ r }) => funil([{ nome: 'Cliques', valor: Math.max(r.cliques, r.visitas) }, { nome: 'Vis. Página', valor: r.visitas }, { nome: 'ICs', valor: r.ic }, { nome: 'Vendas Inic.', valor: r.pedidos }, { nome: 'Vendas Apr.', valor: r.vendas }]), ({ r }) => (r.da_pagina ? `Visitas e ICs são contados na hora, pelo código que está na sua página. Os cliques vêm da Meta, com uns 15 minutos de atraso. A porcentagem é sempre sobre os cliques. A Meta também demora para reconhecer quem passou: até agora foram ${plural(r.visitas_meta, 'visita', 'visitas')} e ${plural(r.ic_meta, 'IC', 'ICs')}.`
    : 'Cliques, visitas e ICs vêm da Meta. A porcentagem é sempre sobre os cliques. Com o código da Clave Tracker na página, visitas e ICs passam a contar na hora.')],
  pagamento: ['Vendas por Pagamento', 3, ({ pagas, outros, antigas }) => [rosca([{ nome: 'Pix', valor: pagas.pix?.pagas ?? 0, cor: 'var(--vivo)', traco: 'url(#tinta)' }, { nome: 'Cartão', valor: pagas.cartao?.pagas ?? 0, cor: '#f3b0ff' }, { nome: 'Boleto', valor: pagas.boleto?.pagas ?? 0, cor: 'var(--atencao)' }, { nome: 'Outros', valor: outros, cor: 'var(--perda)' }]),
    antigas ? el('p', { class: 'nota fraco' }, `${plural(antigas, 'venda de antes não diz como foi paga', 'vendas de antes não dizem como foram pagas')}.`) : null], () => 'Vendas aprovadas em cada forma de pagamento.'],
  evolucao: ['Faturamento e Gasto', 4, ({ d, doGrafico }, n) => [evolucao(d.serie, est.de, n), doGrafico ? el('p', { class: 'nota fraco' }, doGrafico) : null], (x) => (x.d.serie.por === 'hora' ? 'Valores somados ao longo do dia.' : null)],
  produtos: ['Vendas por Produto', 3, ({ r }) => barras(r.produtos.slice(0, 6)), () => 'Em quantas vendas aprovadas cada produto apareceu.'],
  q_hora: ['Vendas por Horário', 4, ({ rel }) => colunas(Array.from({ length: 24 }, (_, h) => ({ nome: `${h}h`, curto: h % 3 ? '' : `${h}h`, valor: rel.hora.find((l) => l.id === h)?.vendas ?? 0 }))), null, 'hora'],
  q_semana: ['Vendas por Dia da Semana', 3, ({ rel }) => colunas(SEMANA.map((nome, i) => ({ nome, curto: nome.slice(0, 3), valor: rel.semana.find((l) => Number(l.id) === i)?.vendas ?? 0 }))), null, 'semana'],
  q_fonte: ['Vendas por Fonte', 3, ({ rel }) => lista(rel.fonte, (id) => (id === 'FB' ? 'Meta Ads' : id ?? 'Sem origem')), null, 'fonte'], q_posicionamento: ['Vendas por Posicionamento', 3, ({ rel }) => lista(rel.posicionamento, (id) => (id ?? 'Sem informação').replaceAll('_', ' ')), null, 'posicionamento'],
};
const BLOCOS = { ...Object.fromEntries(Object.entries(CARTOES).map(([id, [grupo, nome]]) => [id, { nome, grupo, menor: 2 }])), ...Object.fromEntries(Object.entries(QUADROS).map(([id, [nome, menor, , , por]]) => [id, { nome, grupo: 'Gráficos', menor, por, alto: true }])) };

function desenhar(id, largura, x) {
  if (QUADROS[id]) {
    const [nome, , desenho, explica, por] = QUADROS[id];
    return quadro('', id === 'evolucao' ? `${nome} por ${{ hora: 'Hora', dia: 'Dia', mes: 'Mês' }[x.d.serie.por]}` : nome, explica ? explica(x) : 'Vendas aprovadas.', ...[!por || x.rel[por] ? desenho(x, largura) : el('p', { class: 'fraco' }, 'Carregando…')].flat());
  }
  const [, nome, formato, conta, explica, cor, venda] = CARTOES[id];
  const v = venda && x.cega ? null : conta(x.r, x);
  return el('dl', { class: `painel cartao ${cor && !nada(v) ? sinal(cor === 2 ? v - 1 : v) : ''}` }, el('dt', {}, nome, dica(typeof explica === 'function' ? explica(x) : explica)), el('dd', {}, cabe(formato(v))));
}

// ---------- Onde cada um fica: "id:largura", em 12 partes ----------
// O computador e o celular têm cada um a sua arrumação. No celular, cartão de 12 é o grande.
const noCelular = () => matchMedia('(max-width: 760px)').matches;
const DE_FABRICA = {
  computador: 'receita:3 cpa:3 pendentes:3 margem:3 lucro:3 gastos:3 roas:2 arpu:4 funil:8 pagamento:4 evolucao:8 produtos:4 pix:3 custo_ic:3 reembolsos:3 sem_anuncio:3'.split(' '),
  celular: 'lucro:12 receita:12 gastos:12 roas:12 cpa:6 pendentes:6 margem:6 arpu:6 funil:12 pagamento:12 evolucao:12 produtos:12 pix:6 custo_ic:6 reembolsos:6 sem_anuncio:6'.split(' '),
};
const onde = () => (noCelular() ? 'celular' : 'computador');
const separar = (t) => { const [id, n] = t.split(':'); return [id, Number(n) || larguraDe(id)]; };
const larguraDe = (id) => Number(DE_FABRICA[onde()].find((t) => t.startsWith(id + ':'))?.split(':')[1] ?? (noCelular() ? 6 : 3) * (QUADROS[id] ? 2 : 1));
function arrumacao() {
  const dela = est.dash === 'geral' ? { cartoes: est.inicio.cartoes_geral, cartoes_celular: est.inicio.celular_geral } : dashAtual() ?? {};
  const salva = (noCelular() ? dela.cartoes_celular : dela.cartoes) ?? [];
  // A lista antiga, sem largura, era só a dos que entravam depois dos de fábrica.
  const l = salva.some((t) => t.includes(':')) ? salva : [...DE_FABRICA[onde()], ...salva];
  const certa = l.map(separar).filter(([id]) => BLOCOS[id]);
  return certa.length ? certa : DE_FABRICA[onde()].map(separar);
}
async function guardar(l) {
  const cartoes = l.map(([id, n]) => `${id}:${n}`);
  await salvar('dashboards/cartoes', { dash: est.dash === 'geral' ? null : est.dash, onde: onde(), cartoes: cartoes.join() === DE_FABRICA[onde()].join() ? [] : cartoes });
  recado('Dashboard salva.');
}

function editarMeta(metas) {
  janela('Meta do dia', ({ d, desenhar }) => {
    const tipo = escolha([['lucro', 'Lucro'], ['receita', 'Faturamento líquido']], 'lucro');
    const de = (t) => metas.find((m) => m.tipo === t)?.valor;
    const valor = el('input', { type: 'text', inputmode: 'decimal', placeholder: '500', value: semCentavos(de('lucro')), required: true });
    tipo.addEventListener('change', () => { valor.value = semCentavos(de(tipo.value)); });
    const dias = escolha([[1, 'Só hoje'], [7, 'Próximos 7 dias'], [15, 'Próximos 15 dias'], [30, 'Próximos 30 dias']], '7');
    const mandar = async (v) => { await salvar('metas', { dash_id: est.dash === 'geral' ? null : est.dash, tipo: tipo.value, valor: v, dias: Number(dias.value) }); d.close(); };
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(() => { const v = emCentavos(valor.value); if (!(v > 0)) throw new Error('Diga o valor da meta.'); return mandar(v); }) },
      campo('Meta de', tipo), campo('Quanto por dia (R$)', valor), campo('Vale por', dias), el('footer', {}, metas.length ? el('button', { class: 'botao', type: 'button', onclick: fazer(() => mandar(null)) }, 'Tirar esta meta') : null, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
  });
}

// ---------- Resultado de cada oferta, na Geral ----------
const oferta = (o, cega) => el(o.id === 'sem' ? 'div' : 'a', { class: 'painel oferta', href: o.id === 'sem' ? null : rota('resumo', o.id) },
  el('h3', {}, o.nome, o.id === 'sem' ? null : icone('grafico')), el('p', { class: 'oferta-lucro ' + (cega ? '' : sinal(o.lucro)) }, el('small', {}, 'Lucro'), el('b', {}, reais(cega ? null : o.lucro))),
  el('dl', {}, [['Faturamento', reais(cega ? null : o.receita)], ['Gasto', reais(o.custo)], ['ROAS', vezes(cega ? null : o.roas)], ['Vendas', num(cega ? null : o.vendas)], ['CPA', reais(cega ? null : o.cpa)]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))));

// ---------- Tudo o que já aconteceu ----------
const guardado = new Map(); // o histórico só é pedido quando você chega nele, e vale por 10 minutos
function historico() {
  const chave = `${est.dash}|${$('imposto').checked}`;
  const caixa = el('section', { class: 'painel historico', 'aria-label': 'Histórico' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Histórico'), dica('Tudo o que já rodou até hoje. Não muda com o período escolhido lá em cima.')), el('p', { class: 'fraco' }, 'Carregando…'));
  const montar = (h) => {
    const t = h.total;
    const cegoEm = (m) => foraDoAlcance(h.vendas, m);
    caixa.replaceChildren(el('div', { class: 'quadro-topo' }, el('h2', {}, `Histórico desde ${mesCurto(h.de)}`), dica('Tudo o que já rodou até hoje. Não muda com o período escolhido lá em cima.')),
      el('dl', { class: 'numeros' }, tijolo('Faturamento Líquido', reais(t.receita)), tijolo('Gastos com anúncios', reais(t.custo)), tijolo('Lucro', reais(t.lucro), sinal(t.lucro)), tijolo('ROAS', vezes(t.roas), nada(t.roas) ? '' : sinal(t.roas - 1)), tijolo('Vendas', num(t.vendas)), tijolo('CPA', reais(t.cpa))),
      h.meses.length > 1 ? evolucao({ por: 'mes', pontos: h.meses.map((m) => ({ ...m, receita: cegoEm(m.ponto) ? null : m.receita })) }) : null,
      tabela(['Mês', 'Faturamento', 'Gasto', 'Lucro', 'ROAS', 'Vendas', 'CPA', 'IC'], [...h.meses].reverse().map((m) => {
        const c = cegoEm(m.ponto);
        const v = (x, f) => f(c ? null : x);
        return [mesCurto(m.ponto), v(m.receita, reais), reais(m.custo), [v(m.lucro, reais), c ? '' : sinal(m.lucro)], v(m.roas, vezes), v(m.vendas, num), v(m.cpa, reais), num(m.ic)];
      })));
  };
  const pronto = guardado.get(chave);
  if (pronto && Date.now() - pronto.em < 600e3) { montar(pronto.dados); return caixa; }
  const olho = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return;
    olho.disconnect();
    const p = new URLSearchParams(est.dash === 'geral' ? {} : { dash: est.dash });
    if (!$('imposto').checked) p.set('imposto', '0');
    try { const dados = await api('historico?' + p); guardado.set(chave, { em: Date.now(), dados }); montar(dados); } catch (erro) { caixa.lastChild.textContent = `Não deu para carregar. ${erro.message}`; }
  }, { rootMargin: '300px' });
  olho.observe(caixa);
  return caixa;
}

// O que os quadros precisam para se desenhar.
const relatorio = async (por) => (await api('relatorio?' + consulta({ por }))).linhas;

export async function telaResumo() {
  const daqui = arrumacao();
  const precisa = [...new Set(daqui.map(([id]) => BLOCOS[id].por).filter(Boolean))];
  const [d, ...relatorios] = await Promise.all([api('painel?' + consulta()), ...precisa.map(relatorio)]);
  const r = d.resumo;
  const cega = semNoticia(d.vendas) && !r.pedidos;
  const pagas = Object.fromEntries(r.metodos.map((m) => [m.metodo, m]));
  const outros = r.metodos.filter((m) => !['pix', 'cartao', 'boleto'].includes(m.metodo)).reduce((s, m) => s + m.pagas, 0);
  const antigas = r.importadas?.vendas ?? 0;
  const custo = [r.imposto ? 'o gasto com anúncios e o imposto' : 'o gasto com anúncios', r.despesas ? ' e as despesas' : ''].join('');
  const { por } = d.serie;
  // Venda antiga que só existe como total: o ponto do gráfico fica com o gasto, sem inventar um dia de prejuízo.
  const horas = por === 'hora' && r.importadas && !d.serie.pontos.some((p) => p.pedidos);
  const mudos = por === 'dia' ? d.serie.pontos.filter((p) => !p.pedidos && semDetalhe(d.vendas, p.ponto)) : [];
  if (horas || cega) for (const p of d.serie.pontos) p.receita = null;
  for (const p of mudos) p.receita = null;
  if (por !== 'hora') for (const p of d.serie.pontos) if (!p.pedidos && foraDoAlcance(d.vendas, p.ponto)) p.receita = null;
  const doGrafico = horas ? 'As vendas importadas não dizem a hora: aqui aparece só o gasto.' : mudos.length ? `De ${diaCurto(mudos[0].ponto)} a ${diaCurto(mudos.at(-1).ponto)} as vendas só existem somadas: entram no total, mas não dia a dia.` : null;
  const x = { d, r, cega, pagas, outros, antigas, custo, doGrafico, rel: Object.fromEntries(precisa.map((por, i) => [por, relatorios[i]])) };
  // Tela grande edita no próprio lugar. Nas menores, uma janela com a lista para arrastar.
  const abrirEdicao = () => {
    const ids = Object.keys(BLOCOS);
    if (!matchMedia('(min-width: 1101px)').matches) {
      const larguras = new Map(daqui);
      organizar({ titulo: `Editar ${nomeDaDash(est.dash)}`, nome: 'Na dashboard', itens: ids.map((id) => [id, BLOCOS[id].nome, BLOCOS[id].grupo]), usados: daqui.map(([id]) => id), padrao: DE_FABRICA[onde()].map((t) => separar(t)[0]), guardar: (l) => guardar(l.map((id) => [id, larguras.get(id) ?? larguraDe(id)])) });
      return;
    }
    // Gráfico que ainda não estava na tela: aparece vazio e se completa quando os números chegam.
    const pedidos = {};
    const comNumeros = (id, n) => {
      const q = desenhar(id, n, x);
      const { por } = BLOCOS[id];
      if (por && !x.rel[por]) (pedidos[por] ??= relatorio(por)).then((l) => { x.rel[por] = l; q.replaceChildren(...desenhar(id, n, x).childNodes); }).catch((e) => { delete pedidos[por]; q.lastChild.textContent = `Não deu para carregar. ${e.message}`; });
      return q;
    };
    editar({ nome: nomeDaDash(est.dash), blocos: BLOCOS, lista: daqui, padrao: DE_FABRICA.computador.map(separar), larguraDe, desenhar: comNumeros, guardar, cancelar: mostrar });
  };
  const mostrar = () => {
    // Dia com gasto e nenhum pedido no meio do período costuma ser aviso de venda que não chegou.
    const buracos = por === 'dia' && !escolhidos().length ? d.serie.pontos.filter((p) => p.gasto > 5000 && !p.pedidos && !semDetalhe(d.vendas, p.ponto) && p.ponto >= (d.vendas.de ?? '9') && p.ponto < (d.vendas.ate ?? '')).map((p) => p.ponto.slice(8) + '/' + p.ponto.slice(5, 7)) : [];
    // Sem dizer isto, o total da oferta parece ter perdido uma venda que o checkout mostra.
    const s = d.soltas;
    const nomes = s ? s.produtos.slice(0, 3).join(', ') + (s.produtos.length > 3 ? ` e mais ${s.produtos.length - 3}` : '') : '';
    avisar(d.vendas, [s ? el('span', {}, `${plural(s.vendas, 'venda deste período entrou', 'vendas deste período entraram')} só ${naGeral()}, porque ${s.vendas === 1 ? 'não é' : 'não são'} de nenhuma dashboard: ${nomes} (${reais(s.receita)}). `, el('a', { href: rota('dashboards', 'geral') }, 'Organizar')) : null, r.sem_taxa ? `${plural(r.sem_taxa, 'venda veio', 'vendas vieram')} sem dizer a taxa da plataforma. Se ela cobra, cadastre em Taxas para o lucro ficar certo.` : null, buracos.length ? `Dias com gasto e nenhum pedido: ${buracos.slice(0, 8).join(', ')}. Confira se os avisos de venda chegaram.` : null].filter(Boolean));
    $('acoes-tela').replaceChildren(el('button', { class: 'icone', type: 'button', title: 'Meta do dia', 'aria-label': 'Meta do dia', onclick: () => editarMeta(d.metas) }, icone('meta')), el('button', { class: 'icone', type: 'button', title: 'Editar a dashboard', 'aria-label': 'Editar a dashboard', onclick: abrirEdicao }, icone('lapis')));
    const metas = d.metas.map((m) => progresso(m.tipo === 'lucro' ? 'lucro' : 'faturamento', r[m.tipo], m.valor, m.ate > est.ate ? m.ate : null));
    const soltas = d.ofertas?.length ? [el('h2', { class: 'separa' }, 'Suas ofertas'), el('div', { class: 'ofertas' }, d.ofertas.map((o) => oferta(o, cega)))] : est.dash === 'geral' && !est.inicio.dashboards.length ? [el('section', { class: 'painel chamada' }, el('div', {}, el('h2', {}, 'Separe por oferta'), el('p', { class: 'fraco' }, 'Crie uma dashboard para cada oferta e compare todas aqui.')), el('a', { class: 'botao forte', href: rota('dashboards', 'geral') }, 'Criar dashboard'))] : [];
    const quadros = daqui.map(([id, n]) => { const q = desenhar(id, n, x); q.classList.add('c' + n, ...(BLOCOS[id].alto ? ['alto'] : noCelular() && n > 6 ? ['chefe'] : [])); return q; });
    $('tela').replaceChildren(...[metas.length ? el('div', { class: 'metas' }, metas) : null, el('div', { class: 'grade' }, quadros), ...soltas, historico()].filter(Boolean));
  };
  return mostrar;
}
export const esquecerHistorico = () => guardado.clear();
