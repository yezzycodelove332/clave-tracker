import { $, api, campo, chavinha, confirmar, copiar, diaClaro, diaCurto, el, emCentavos, icone, janela, lembrar, menu, mais, naMoeda, NA_META, nada, num, pct, pilulas, plural, reais, recado, semCentavos, sinal, tabela, tijolo, vezes } from '../base.js';
import { comparacao, evolucao } from '../graficos.js';
import { app, avisar, consulta, dashAtual, escolhidos, est, foraDoAlcance, rota, semDetalhe, semNoticia } from '../nucleo.js';
import { organizar } from '../organizar.js';
import { soSemAnuncio } from './vendas.js';

// nome, formato, explicação, depende de venda
export const COLUNAS = {
  orcamento: ['Orçamento', reais, 'Orçamento por dia, em real. Toque para mudar.'], vendas: ['Vendas', num, null, 1], cpa: ['CPA', reais, 'Gasto dividido pelas vendas', 1], custo: ['Gastos', reais], receita: ['Faturamento', reais, 'Líquido que cai para você', 1],
  lucro: ['Lucro', reais, null, 1], roas: ['ROAS', vezes, 'Faturamento dividido pelo gasto', 1], margem: ['Margem', pct, 'Lucro dividido pelo faturamento', 1], roi: ['ROI', pct, 'Lucro dividido pelo gasto', 1], ic: ['IC', num, 'Pessoas que foram ao checkout. Conta na hora, pelo código na sua página; sem ele, vale o da Meta'], custo_ic: ['Custo por IC', reais],
  ic_meta: ['IC pela Meta', num, 'Os ICs que a Meta já ligou ao anúncio. Ela demora e não reconhece todo mundo'], ic_venda: ['IC para venda', pct, null, 1], visitas: ['Visitas', num, 'Cliques que abriram a página, pela Meta. Chega uns 20 minutos depois'], visitas_pagina: ['Visitas na página', num, 'Cliques que abriram a página, contados na hora pelo código que está nela'], visita_venda: ['Visita para venda', pct, null, 1], cliques: ['Cliques', num], cpc: ['CPC', reais], ctr: ['CTR', (v) => pct(v, 2)],
  cpm: ['CPM', reais], impressoes: ['Impressões', num], gancho: ['Gancho', pct, 'Viu 3 segundos do vídeo, sobre as impressões'], segura: ['Viu 75%', pct, 'Viu 75% do vídeo, sobre as impressões'], corpo: ['Conv. body', (v) => pct(v, 2), 'Vendas divididas por quem viu 75% do vídeo: mostra se o body vende', 1], pendentes: ['Pendentes', num, 'Pedidos gerados e não pagos', 1], ticket: ['ARPU', reais, 'Faturamento por venda', 1], lance: ['Lance', null, 'Lance do conjunto, em real. Toque para mudar.'],
};
const deAntes = (k) => ({ ic_pagina: 'ic_meta', visitas_meta: 'visitas_pagina' }[k] ?? k); // o IC é o da página e a visita é a da Meta: quem tinha escolhido os dois para comparar continua vendo os dois
const PADRAO = ['orcamento', 'vendas', 'cpa', 'custo', 'receita', 'lucro', 'roas', 'ic', 'custo_ic', 'gancho', 'corpo', 'ctr', 'cpc'];
const ICONE = { conta: 'caixa', campanha: 'pasta', conjunto: 'grades', anuncio: 'telinha' };
const noCelular = () => matchMedia('(max-width: 760px)').matches;
const NIVEIS = [['conta', 'Contas'], ['campanha', 'Campanhas'], ['conjunto', 'Conjuntos'], ['anuncio', 'Anúncios']];
const UM = { conta: ['conta', 'contas'], campanha: ['campanha', 'campanhas'], conjunto: ['conjunto', 'conjuntos'], anuncio: ['anúncio', 'anúncios'] };
const PARADO = { CAMPAIGN_PAUSED: 'campanha pausada', ADSET_PAUSED: 'conjunto pausado', PENDING_REVIEW: 'em análise', DISAPPROVED: 'reprovado', WITH_ISSUES: 'com problema', IN_PROCESS: 'processando', PREAPPROVED: 'pré-aprovado', PENDING_BILLING_INFO: 'falta pagamento', DELETED: 'apagado', ARCHIVED: 'arquivado' };

const ORDEM = NIVEIS.map(([n]) => n);
const semMarcas = () => Object.fromEntries(ORDEM.map((n) => [n, new Map()])); // o que está marcado em cada nível: id e nome
const v = { nivel: 'campanha', marcas: semMarcas(), ordem: deAntes(lembrar.ler('clave_ordem') ?? 'custo'), desce: true, busca: '', estado: 'todas', limite: 60, dash: null, so: false, ids: [], fila: null }; // so: a lista mostra só o que está marcado
// Número que chega sozinho não muda as linhas de lugar enquanto você mexe: a chavinha age na hora, e o clique cairia na campanha errada. Parou um minuto, a lista volta para a ordem.
let mexeu = 0;
for (const ev of ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown']) addEventListener(ev, () => { mexeu = Date.now(); }, { passive: true, capture: true });
const lugar = (l) => v.fila?.get(l.id) ?? Infinity; // fila: o lugar de cada linha, quando ela está presa
const nomeDe = (l) => l.nome ?? l.id;
const marcar = (l) => v.marcas[v.nivel].set(l.id, v.nivel === 'conjunto' && l.campanha ? `${l.campanha} › ${nomeDe(l)}` : nomeDe(l));
const aMarca = (l) => v.marcas[v.nivel].has(l.id);
// A lista mostra só o que é de quem está marcado no nível mais perto acima dela. Sem ninguém marcado, mostra tudo.
const dono = (nivel = v.nivel) => ORDEM.slice(1, ORDEM.indexOf(nivel)).reverse().find((n) => v.marcas[n].size);
// As fixadas ficam no alto da lista, em qualquer ordem. Guardadas neste aparelho.
const fixas = new Set((() => { try { return JSON.parse(lembrar.ler('clave_fixas')) ?? []; } catch { return []; } })());
const fixar = (lista, sim) => { v.fila = null; for (const l of lista) { fixas.delete(l.id); if (sim) fixas.add(l.id); } lembrar.guardar('clave_fixas', JSON.stringify([...fixas].slice(-200))); };
let colunas = (() => { try { const c = JSON.parse(lembrar.ler('clave_colunas')).map(deAntes).filter((k) => COLUNAS[k]); return c.length ? c : PADRAO; } catch { return PADRAO; } })();
// A conversão de body entra uma vez na lista de quem já tinha escolhido as colunas. Quem tirar depois não a recebe de volta.
if (!lembrar.ler('clave_corpo')) {
  lembrar.guardar('clave_corpo', '1');
  if (!colunas.includes('corpo')) { const i = colunas.findIndex((k) => k === 'gancho'); colunas = i < 0 ? [...colunas, 'corpo'] : colunas.toSpliced(i + 1, 0, 'corpo'); lembrar.guardar('clave_colunas', JSON.stringify(colunas)); }
}

export async function telaCampanhas({ automatico = false } = {}) {
  if (v.dash !== est.dash) Object.assign(v, { dash: est.dash, marcas: semMarcas(), limite: 60, busca: '', so: false });
  const de = dono();
  const recorte = { nivel: v.nivel, parados: v.estado === 'pausadas' ? 'pausados' : de ? 'todos' : 'ativos', ...(de ? { [de]: [...v.marcas[de].keys()].join() } : {}) };
  const [t, { resumo: r }] = await Promise.all([api('tabela?' + consulta(recorte)), api('painel?' + consulta())]);
  // Se nenhuma venda do período diz a campanha, zerar cada linha pintaria tudo de prejuízo: elas mostram "–".
  const semDono = r.vendas - r.com_campanha;
  const cega = !r.com_campanha && (semNoticia(t.vendas) || r.vendas > 0) && !t.linhas.some((l) => l.vendas || l.pendentes);
  if (cega) for (const l of t.linhas) for (const [k, c] of Object.entries(COLUNAS)) if (c[3]) l[k] = null;
  const nota = semNoticia(t.vendas) || !semDono ? null : cega ? 'As vendas deste período não dizem de qual campanha vieram. Por isso cada linha mostra só o gasto.'
    : `${plural(semDono, 'venda não diz', 'vendas não dizem')} de qual campanha ${semDono === 1 ? 'veio' : 'vieram'}: o lucro de cada linha está sem ${semDono === 1 ? 'ela' : 'elas'}.`;
  return () => {
    v.fila = automatico && Date.now() - mexeu < 60e3 ? new Map(v.ids.map((id, i) => [id, i])) : null;
    const comLink = nota && el('span', {}, nota + ' ', el('a', { href: rota('vendas', est.dash), onclick: soSemAnuncio }, 'Ver e dizer de onde vieram'));
    avisar(t.vendas, [comLink, soPorCampanha()].filter(Boolean));
    const caixa = Object.assign(el('div', { class: 'lista' }), { abas: el('div', { class: 'abas', role: 'group', 'aria-label': 'Nível' }), acoes: el('div', { class: 'acoes-marcadas' }) });
    const desenhar = () => desenharTabela(caixa, t.linhas, !de && !semNoticia(t.vendas) ? r : null);
    const engrenagem = el('button', { class: 'icone', type: 'button', title: 'Escolher colunas', 'aria-label': 'Escolher colunas', onclick: () => escolherColunas(desenhar) }, icone('ajustes'));
    if (noCelular()) $('acoes-tela').replaceChildren(engrenagem);
    $('tela').replaceChildren(caixa.abas, el('section', { class: 'painel', 'aria-label': 'Resultados por anúncio' },
      el('div', { class: 'cabeca' }, noCelular() ? null : el('div', { class: 'ferramentas' }, engrenagem, botaoDoAlto()),
        v.nivel === 'conta' ? null : pilulas('Situação', [['todas', 'Todas'], ['ativas', 'Ativas'], ['pausadas', 'Pausadas']], v.estado, (e) => { v.marcas[v.nivel].clear(); Object.assign(v, { estado: e, limite: 60 }); app.abrir(); }),
        caixa.acoes, r.vendas && !semDono && !semNoticia(t.vendas) ? el('span', { class: 'ficha ganho so-computador com-dono', title: 'Toda venda aprovada deste período diz de qual campanha veio' }, icone('certo'), '100% das vendas com campanha') : null,
        el('input', { type: 'search', placeholder: 'Buscar pelo nome', 'aria-label': 'Buscar pelo nome', value: v.busca, oninput: (ev) => { v.busca = ev.target.value; v.fila = null; desenhar(); } }),
        el('label', { class: 'ordenar so-celular' }, 'Ordenar por', (() => { const s = el('select', { onchange: () => { v.ordem = s.value; v.fila = null; desenhar(); } }, colunas.map((k) => el('option', { value: k }, COLUNAS[k][0]))); s.value = colunas.includes(v.ordem) ? v.ordem : colunas[0]; return s; })())),
      de ? trilha(de) : null, caixa));
    desenhar();
  };
}

// Esconde o título e os filtros, para sobrar mais lugar para a lista.
document.body.classList.toggle('sem-alto', lembrar.ler('clave_sem_alto') === '1');
function botaoDoAlto() {
  const b = el('button', { class: 'icone', type: 'button', onclick: () => { const sim = document.body.classList.toggle('sem-alto'); lembrar.guardar('clave_sem_alto', sim ? '1' : '0'); ver(); } });
  const ver = () => { const sim = document.body.classList.contains('sem-alto'); b.replaceChildren(icone(sim ? 'descer' : 'subir')); b.title = sim ? 'Mostrar os filtros' : 'Esconder os filtros'; b.setAttribute('aria-label', b.title); };
  ver();
  return b;
}
// As abas dizem onde há marcados e quantos são (o × desmarca) e, dali para baixo, de quem é a lista.
function desenharAbas(caixa, linhas, aqui, redesenhar) {
  const quantos = (n) => (n === v.nivel ? aqui : v.marcas[n].size);
  caixa.replaceChildren(...NIVEIS.map(([n, nome]) => {
    const de = ORDEM.slice(1, ORDEM.indexOf(n)).reverse().find(quantos);
    return el('div', { class: 'aba' }, el('button', { class: 'aba-nome', type: 'button', 'aria-pressed': String(n === v.nivel), onclick: () => { if (n !== v.nivel) irPara(n, linhas); } }, icone(ICONE[n]), el('span', {}, nome, de ? el('span', { class: 'so-computador' }, ` de ${plural(quantos(de), ...UM[de])}`) : null)),
      quantos(n) ? el('button', { class: 'aba-limpa', type: 'button', title: 'Desmarcar', 'aria-label': `Desmarcar ${plural(quantos(n), ...UM[n])}`, onclick: () => { v.marcas[n].clear(); if (n === v.nivel) redesenhar(true); else app.abrir({ sozinho: true }); } }, plural(quantos(n), 'item', 'itens'), icone('fechar')) : null);
  }));
}

// Trocar de nível, como no Gerenciador: quem desce leva o que marcou e vê só o que é dele; quem sobe acha a marca no lugar.
function irPara(nivel, linhas = []) {
  const [antes, depois] = [v.nivel, nivel].map((n) => ORDEM.indexOf(n));
  if (depois > antes) {
    // Vale o que está marcado à vista, que é o que a barra conta.
    const certas = naTela(linhas).filter(aMarca);
    v.marcas[v.nivel].clear();
    if (certas.length > 200) recado('Mais de 200 marcadas: mostrando tudo, sem separar.'); else certas.forEach(marcar);
  }
  for (const n of ORDEM.slice(Math.min(antes, depois) + 1)) v.marcas[n].clear();
  Object.assign(v, { nivel, busca: '', limite: 60, so: false });
  app.abrir();
}
// De quem é a lista, com um × em cada nome para tirar.
function trilha(de) {
  const nomes = [...v.marcas[de]];
  return el('div', { class: 'trilha' }, el('button', { class: 'botao', type: 'button', onclick: () => { v.marcas = semMarcas(); irPara('campanha'); } }, icone('voltar'), 'Todas as campanhas'),
    el('span', {}, `${NIVEIS[ORDEM.indexOf(v.nivel)][1]} de`),
    nomes.slice(0, 4).map(([id, nome]) => el('button', { class: 'filtro', type: 'button', title: nome, 'aria-label': `Tirar ${nome}`, onclick: () => { v.marcas[de].delete(id); app.abrir(); } }, el('span', {}, nome), icone('fechar'))),
    nomes.length > 4 ? el('span', { title: nomes.slice(4).map(([, nome]) => nome).join('\n') }, `e mais ${nomes.length - 4}`) : null);
}
// Os meses mais antigos foram lidos só por campanha: por conjunto e por anúncio, o gasto deles não existe.
function soPorCampanha() {
  const dela = dashAtual();
  const desde = est.inicio.contas.filter((c) => c.ativa && c.historico_dia?.endsWith('-01') && (!dela || dela.contas.includes(c.id))).map((c) => c.historico_dia).sort().at(-1);
  return ['conjunto', 'anuncio'].includes(v.nivel) && desde && est.de < desde ? `Por conjunto e por anúncio, o gasto começa em ${diaClaro(desde)}. O de antes só existe por campanha.` : null;
}

const somar = (lista) => {
  const s = Object.fromEntries(['custo', 'receita', 'vendas', 'ic', 'visitas', 'cliques', 'impressoes', 'pendentes', 'ic_meta', 'visitas_pagina', 'video_3s', 'video_75'].map((k) => [k, lista.some((l) => !nada(l[k])) ? lista.reduce((t, l) => t + Number(l[k] ?? 0), 0) : null]));
  const div = (a, b) => (nada(a) || !b ? null : a / b);
  const lucro = nada(s.receita) ? null : s.receita - s.custo;
  // Falta o de alguma (fica nos conjuntos)? Uma soma pela metade enganaria.
  const rodando = lista.filter((l) => l.ligado && !/PAUSED/.test(l.situacao)); // orçamento somado é o que vai rodar: pausada não entra
  return { ...s, ...(lista.some((l) => l.orcamento) && rodando.every((l) => l.orcamento) ? { orcamento: rodando.reduce((t, l) => t + l.orcamento, 0) } : {}), lucro, roas: div(s.receita, s.custo), cpa: nada(s.vendas) ? null : div(s.custo, s.vendas), margem: div(lucro, s.receita), roi: div(lucro, s.custo), custo_ic: div(s.custo, s.ic), cpc: div(s.custo, s.cliques), ctr: div(s.cliques, s.impressoes), cpm: div(s.custo * 1000, s.impressoes), ticket: div(s.receita, s.vendas), visita_venda: div(s.vendas, s.visitas), ic_venda: div(s.vendas, s.ic), gancho: div(s.video_3s, s.impressoes), segura: div(s.video_75, s.impressoes), corpo: div(s.vendas, s.video_75) };
};
const tomDe = (k, valor) => (nada(valor) ? '' : ['lucro', 'margem', 'roi'].includes(k) ? sinal(valor) : k === 'roas' ? sinal(valor - 1) : '');

const numerosDe = (t) => [tijolo('Gastos', reais(t.custo ?? 0)), tijolo('Faturamento', reais(t.receita)), tijolo('Lucro', reais(t.lucro), sinal(t.lucro)), tijolo('ROAS', vezes(t.roas), tomDe('roas', t.roas)), tijolo('Vendas', num(t.vendas)), tijolo('CPA', reais(t.cpa))];

// Logo depois de mudar o orçamento, a Meta deixa a campanha "processando" por um tempo. Ligada, ela continua entre as ativas.
const rodando = (l) => l.situacao === 'ACTIVE' || Boolean(l.ligado && l.situacao === 'IN_PROCESS');
// O que passa na busca e na situação, já na ordem.
const naTela = (linhas) => linhas.filter((l) => (!v.so || aMarca(l)) && nomeDe(l).toLowerCase().includes(v.busca.trim().toLowerCase()) && (v.nivel === 'conta' || v.estado === 'todas' || (v.estado === 'ativas' ? rodando(l) : !l.ligado)))
  .sort((a, b) => { const [x, z] = [a[v.ordem], b[v.ordem]]; return fixas.has(b.id) - fixas.has(a.id) || lugar(a) - lugar(b) || (nada(x) || nada(z) ? nada(x) - nada(z) : (x - z) * (v.desce ? -1 : 1)); });
const rotulo = (x) => (x.getAttribute('aria-label') ?? x.textContent).replace(/^(Pausar|Ligar) | [↓↑]$/g, '');
function desenharTabela(caixa, linhas, geral, deCima = false) {
  const termo = v.busca.trim();
  if (!v.marcas[v.nivel].size) v.so = false;
  if (deCima) v.fila = null;
  const lista = naTela(linhas);
  v.ids = lista.map((l) => l.id);
  const marcadas = lista.filter(aMarca);
  const base = marcadas.length ? marcadas : lista;
  const t = somar(base);
  // Venda que não diz a campanha entra no placar, para ele fechar com o Dashboard.
  const solta = geral && !termo && !marcadas.length && v.estado === 'todas' && !escolhidos().length ? { vendas: geral.vendas - (t.vendas ?? 0), receita: geral.receita - (t.receita ?? 0), pendentes: geral.esperando.n - (t.pendentes ?? 0) } : {};
  const redesenhar = (acima) => desenharTabela(caixa, linhas, geral, acima === true);
  const placar = el('dl', { class: 'numeros' }, numerosDe(somar([...base, { ...solta, custo: 0 }])));
  desenharAbas(caixa.abas, linhas, marcadas.length, redesenhar);
  caixa.acoes.replaceChildren();
  if (!lista.length) return caixa.replaceChildren(el('p', { class: 'vazio' }, termo ? 'Nada com esse nome.' : v.estado === 'pausadas' ? 'Nada pausado por aqui.' : dono() ? (v.estado === 'ativas' ? 'Nada rodando aqui dentro.' : 'Nada aqui dentro.') : 'Sem gasto nem venda neste período, e nada ligado.'));

  const visiveis = colunas.filter((k) => !(k === 'orcamento' && ['anuncio', 'conta'].includes(v.nivel)) && !(k === 'lance' && v.nivel !== 'conjunto'));
  // Conjunto com lance (bid cap) mostra o lance mesmo que a coluna não tenha sido escolhida.
  if (v.nivel === 'conjunto' && !visiveis.includes('lance') && lista.some((l) => l.lance_original)) visiveis.splice(visiveis.indexOf('orcamento') + 1, 0, 'lance');
  const proximo = { conta: 'campanha', campanha: 'conjunto', conjunto: 'anuncio' }[v.nivel];
  const entrar = (l) => {
    v.marcas[v.nivel].clear();
    if (v.nivel === 'conta') $('f-conta').value = l.id; else marcar(l);
    irPara(proximo, linhas);
  };
  const celula = (l, k) => {
    const [nome, formato] = COLUNAS[k];
    const valor = l[k];
    const dentro = k === 'orcamento' || k === 'lance' ? botaoDeValor(l, k, redesenhar)
      : k === 'lucro' || k === 'roas' ? el('span', { class: `ficha ${tomDe(k, valor)}` }, formato(valor))
        : k === 'vendas' ? el('b', { class: valor ? 'tem' : 'zero', title: l.provaveis ? `${l.provaveis} por dedução do clique` : null }, formato(valor) + (l.provaveis ? '*' : '')) : formato(valor);
    return el('td', { class: `k-${k} ${['margem', 'roi'].includes(k) ? tomDe(k, valor) : valor ? '' : 'nada'}`, 'data-nome': nome }, dentro);
  };
  const trocar = (l, sim) => { if (sim) marcar(l); else v.marcas[v.nivel].delete(l.id); v.mexeu = Date.now(); redesenhar(); };
  // Clicar no vazio da linha marca, como na caixinha. Quem está selecionando um texto não quer isso.
  const tocar = (ev, l) => { if (v.nivel !== 'conta' && !ev.target.closest('button, a, input') && !String(getSelection())) trocar(l, !aMarca(l)); };
  const linha = (l) => el('tr', { class: l.ligado || v.nivel === 'conta' ? null : 'desligada', onclick: (ev) => tocar(ev, l) },
    el('td', {}, el('div', { class: 'item' },
      v.nivel === 'conta' ? null : el('input', { type: 'checkbox', class: 'marca', checked: aMarca(l), 'aria-label': `Marcar ${nomeDe(l)}`, onchange: (ev) => trocar(l, ev.target.checked) }),
      v.nivel === 'conta' ? null : chavinha(l.ligado, `${l.ligado ? 'Pausar' : 'Ligar'} ${nomeDe(l)}`, async (novo) => { const certo = await mudar(l, { tipo: novo ? 'ligar' : 'pausar' }); if (certo) redesenhar(); return certo; }, { desligada: nada(l.ligado) }),
      fixas.has(l.id) ? el('button', { class: 'pino', type: 'button', title: 'Fixada no alto. Clique para soltar', 'aria-label': `Soltar ${nomeDe(l)} do alto`, onclick: () => { fixar([l], false); redesenhar(); } }, icone('pino')) : null,
      el('div', { class: 'item-nome', title: nomeDe(l) }, proximo ? el('button', { type: 'button', onclick: () => entrar(l) }, nomeDe(l)) : el('span', {}, nomeDe(l)),
        el('small', {}, [v.nivel === 'conta' ? NA_META[l.situacao] : PARADO[l.situacao], v.nivel === 'conta' ? l.moeda : v.nivel === 'campanha' ? l.conta : v.nivel === 'conjunto' ? l.campanha : [l.campanha, l.conjunto].filter(Boolean).join(' › ')].filter(Boolean).join(' · '))),
      el('button', { class: 'icone pontinhos passar', type: 'button', title: 'Ver evolução', 'aria-label': `Ver evolução de ${nomeDe(l)}`, onclick: () => evolucaoDe(l) }, icone('grafico')),
      el('button', { class: 'icone pontinhos', type: 'button', 'aria-label': `Mais opções de ${nomeDe(l)}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (ev) => opcoes(ev.currentTarget, l, redesenhar) }, icone('mais')))),
    visiveis.map((k) => celula(l, k)));
  const cabeca = el('tr', {}, el('th', { scope: 'col' }, el('div', { class: 'item' }, v.nivel === 'conta' ? null : el('input', { type: 'checkbox', class: 'marca', checked: marcadas.length > 0 && marcadas.length === lista.length, 'aria-label': 'Marcar todas', onchange: (ev) => { v.marcas[v.nivel].clear(); if (ev.target.checked) lista.forEach(marcar); v.mexeu = Date.now(); redesenhar(); } }), NIVEIS.find(([n]) => n === v.nivel)[1])),
    visiveis.map((k) => el('th', { scope: 'col', title: COLUNAS[k][2], 'aria-sort': v.ordem === k ? (v.desce ? 'descending' : 'ascending') : null },
      el('button', { type: 'button', onclick: () => { v.desce = v.ordem === k ? !v.desce : true; v.ordem = k; lembrar.guardar('clave_ordem', k); redesenhar(true); } }, COLUNAS[k][0] + (v.ordem === k ? (v.desce ? ' ↓' : ' ↑') : '')))));
  const total = somar([...base, { ...solta, custo: 0 }]);
  // Redesenhar (marcar, ligar, buscar) não tira a lista do lugar nem o foco do teclado.
  const foco = caixa.contains(document.activeElement) ? rotulo(document.activeElement) : null;
  const antes = caixa.querySelector('.rolagem');
  const onde = antes ? [antes.scrollLeft, deCima ? 0 : antes.scrollTop] : null;
  const [um, varios] = UM[v.nivel];
  // No computador, as ações ficam na linha dos botões: marcar não empurra a lista. No celular, viram uma barra que acompanha a tela.
  const barra = marcadas.length ? acoesDas(marcadas, redesenhar) : null;
  if (barra && !noCelular()) caixa.acoes.append(barra);
  caixa.replaceChildren(...[placar, noCelular() ? barra : null,
    el('div', { class: 'rolagem' }, el('table', { class: 'campanhas grelha em-cartao' }, el('thead', {}, cabeca), el('tbody', {}, lista.slice(0, v.limite).map(linha),
      solta.vendas > 0 || solta.pendentes > 0 ? el('tr', { class: 'solta' }, el('td', {}, el('a', { href: rota('vendas') }, 'Vendas sem campanha identificada')), visiveis.map((k) => el('td', { 'data-nome': COLUNAS[k][0] }, { vendas: num(solta.vendas), receita: reais(solta.receita), pendentes: num(solta.pendentes) }[k] ?? ''))) : null),
    el('tfoot', {}, el('tr', {}, el('td', {}, `Total de ${plural(base.length, um, varios)}`), visiveis.map((k) => el('td', { class: tomDe(k, total[k]) }, k in total ? COLUNAS[k][1](total[k]) : ''))))),
    lista.length > v.limite ? el('button', { class: 'botao mostrar-mais', type: 'button', onclick: () => { v.limite += 100; redesenhar(); } }, `Mostrar mais (${lista.length - v.limite})`) : null)].filter(Boolean));
  folgar(caixa.querySelector('.campanhas'));
  if (onde) caixa.querySelector('.rolagem').scrollTo(...onde);
  if (foco) [...caixa.querySelectorAll('button, input')].find((x) => rotulo(x) === foco)?.focus({ preventScroll: true });
  return undefined;
}

// O que dá para fazer com o que está marcado.
function acoesDas(marcadas, redesenhar) {
  const [um, varios] = UM[v.nivel];
  const presas = marcadas.every((l) => fixas.has(l.id));
  const com = (k) => marcadas.filter((l) => l[k] && l.cambio);
  const mais = el('button', { class: 'botao mais-acoes', type: 'button', title: 'Mais ações', 'aria-label': 'Mais ações', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => menu(mais, [
    marcadas.length > 1 ? { nome: 'Comparar no gráfico', icone: 'grafico', fazer: () => comparar(marcadas) } : { nome: 'Ver evolução', icone: 'grafico', fazer: () => evolucaoDe(marcadas[0]) },
    ...Object.entries(VALORES).map(([k, [nome]]) => (com(k).length ? { nome: `Alterar ${nome}`, icone: 'lapis', fazer: () => valorDeVarias(marcadas, com(k), k, redesenhar) } : null)),
    { nome: presas ? 'Soltar do alto' : 'Fixar no alto', icone: 'pino', fazer: () => { fixar(marcadas, !presas); redesenhar(true); } },
    { nome: v.so ? 'Mostrar todas' : 'Mostrar só as marcadas', icone: 'filtrar', fazer: () => { v.so = !v.so; redesenhar(true); } },
    { nome: marcadas.length > 1 ? 'Copiar IDs' : 'Copiar ID', icone: 'copiar', fazer: () => copiar(marcadas.map((l) => l.id).join('\n')) }]) }, el('span', { class: 'so-celular' }, 'Mais'), icone('abaixo'));
  return el('div', { class: 'marcados', 'data-marcados': String(v.mexeu ?? 0) }, el('b', { class: 'so-celular' }, `${plural(marcadas.length, um, varios)} ${v.nivel === 'campanha' ? 'marcada' : 'marcado'}${marcadas.length === 1 ? '' : 's'}`),
    el('button', { class: 'botao', type: 'button', onclick: () => varias(marcadas, 'ligar', redesenhar) }, 'Ligar'), el('button', { class: 'botao', type: 'button', onclick: () => varias(marcadas, 'pausar', redesenhar) }, 'Pausar'), mais,
    el('button', { class: 'botao so-celular tirar', type: 'button', 'aria-label': 'Desmarcar', onclick: () => { v.marcas[v.nivel].clear(); redesenhar(); } }, icone('fechar')),
    v.so ? el('button', { class: 'filtro', type: 'button', 'aria-label': 'Mostrar todas', onclick: () => { v.so = false; redesenhar(true); } }, el('span', {}, 'Só as marcadas'), icone('fechar')) : null, abrirNaMeta(marcadas));
}

// No celular cabem três números por linha do cartão. Se algum não couber, passam a ser dois.
const folgar = (t) => matchMedia('(max-width: 760px)').matches && requestAnimationFrame(() => t.classList.toggle('largos', [...t.querySelectorAll('td:not(:first-child)')].some((c) => c.scrollWidth > c.clientWidth)));

// ---------- Mudar de verdade na Meta ----------
// Na primeira vez, pede para destrancar. Depois disso a chavinha age na hora e dá para desfazer.
async function liberada() {
  if (est.inicio.acoes) return true;
  const sim = await confirmar('Liberar mudanças pela Clave Tracker?', ['Ligar, pausar e mudar orçamento ou lance aqui muda a campanha de verdade na Meta.', 'Você libera uma vez só. Dá para trancar de novo na tela Regras.'], 'Liberar e continuar');
  if (sim) { await api('acoes', { ligar: true }); est.inicio.acoes = true; }
  return sim;
}
async function mudar(l, mudanca, { calado = false } = {}) {
  if (!(await liberada())) return false;
  const antes = { ligado: l.ligado, orcamento: l.orcamento_original, lance: l.lance_original };
  const r = await api('objeto', { id: l.id, ...mudanca });
  for (const k of ['ligado', 'situacao', 'orcamento', 'orcamento_original', 'lance', 'lance_original']) if (k in r) l[k] = r[k];
  if (calado) return true;
  const volta = mudanca.tipo === 'orcamento' || mudanca.tipo === 'lance' ? { tipo: mudanca.tipo, original: antes[mudanca.tipo] } : { tipo: antes.ligado ? 'ligar' : 'pausar' };
  const parado = mudanca.tipo === 'ligar' && r.situacao !== 'ACTIVE' ? ` Continua sem rodar: ${PARADO[r.situacao] ?? 'a Meta ainda está processando'}.` : '';
  recado(`${l.nome ?? l.id}: ${r.texto[0].toLowerCase() + r.texto.slice(1)}.${parado}`, false, async () => { try { await mudar(l, volta, { calado: true }); recado('Desfeito.'); app.abrir({ sozinho: true }); } catch (e) { recado(e.message, true); } });
  return true;
}
async function varias(lista, tipo, depois) {
  const alvo = lista.filter((l) => (tipo === 'ligar' ? !l.ligado : l.ligado));
  if (!alvo.length) return recado(tipo === 'ligar' ? 'Todas já estão ligadas.' : 'Todas já estão pausadas.');
  if (!(await confirmar(`${tipo === 'ligar' ? 'Ligar' : 'Pausar'} ${plural(alvo.length, 'item', 'itens')} na Meta?`, el('ul', { class: 'nomes' }, alvo.slice(0, 12).map((l) => el('li', {}, l.nome ?? l.id)), alvo.length > 12 ? el('li', {}, `e mais ${alvo.length - 12}`) : null), tipo === 'ligar' ? 'Ligar' : 'Pausar', tipo === 'pausar'))) return undefined;
  if (!(await liberada())) return undefined;
  let certos = 0;
  for (const l of alvo) { try { if (await mudar(l, { tipo }, { calado: true })) certos++; } catch (e) { recado(`${l.nome}: ${e.message}`, true); } }
  recado(`${plural(certos, 'item', 'itens')} ${tipo === 'ligar' ? 'ligado' : 'pausado'}${certos === 1 ? '' : 's'}.`);
  v.marcas[v.nivel].clear();
  return depois();
}

// Você vê e digita em real. Na conta em dólar, a caixa mostra quanto vai para a Meta.
const MOEDA = { USD: 'o dólar', EUR: 'o euro' };
// nome, plural, como a caixa chama. O lance é pequeno: um centavo faz diferença. No orçamento, a porcentagem arredonda para real inteiro.
const VALORES = { orcamento: ['orçamento', 'orçamentos', 'Orçamento por dia', 100], lance: ['lance', 'lances', 'Lance', 1] };
const comPct = (l, k, p) => { const passo = VALORES[k][3]; return Math.round(l[k] * (1 + p / 100) / passo) * passo; };
function botaoDeValor(l, k, depois) {
  const original = l[k + '_original'];
  if (!l[k]) return el('span', { class: 'fraco' }, original ? naMoeda(original, l.moeda) : k === 'lance' ? '–' : { campanha: 'nos conjuntos', conjunto: 'na campanha' }[v.nivel] ?? '–');
  const deFora = l.moeda !== 'BRL';
  const naMeta = (n) => (n === l[k] ? original : Math.round(n / l.cambio));
  const b = el('button', { class: 'editavel', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: deFora ? `Mudar. Na Meta: ${naMoeda(original, l.moeda)}` : 'Mudar' }, reais(l[k]), icone('lapis'));
  b.addEventListener('click', () => {
    const entrada = el('input', { type: 'text', inputmode: 'decimal', value: semCentavos(l[k]), 'aria-label': 'Novo valor' });
    const [previa, convertido] = [el('span', { class: 'fraco' }), deFora ? el('p', { class: 'fraco' }) : null];
    const ver = () => {
      const n = emCentavos(entrada.value);
      const d = n / l[k] - 1;
      previa.textContent = n && n !== l[k] ? `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))}%` : '';
      convertido?.replaceChildren('Na Meta: ', el('b', {}, n > 0 ? naMoeda(naMeta(n), l.moeda) : '–'), `, com ${MOEDA[l.moeda] ?? l.moeda} a ${reais(l.cambio * 100)}`);
    };
    entrada.addEventListener('input', ver);
    ver();
    const f = el('form', { class: 'linha-editor' }, el('p', {}, el('b', {}, VALORES[k][2]), el('span', { class: 'fraco' }, ` hoje ${reais(l[k])}`)), el('div', { class: 'linha-form' }, entrada, previa), convertido,
      el('div', { class: 'atalhos' }, [-30, -20, -10, 10, 20, 30, 50].map((x) => el('button', { type: 'button', onclick: () => { entrada.value = semCentavos(comPct(l, k, x)); ver(); } }, `${x > 0 ? '+' : '−'}${Math.abs(x)}%`))),
      el('button', { class: 'botao forte', type: 'submit' }, 'Salvar na Meta'));
    const fechar = menu(b, [f]);
    entrada.select();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const n = emCentavos(entrada.value);
      if (!(n > 0)) return recado('Diga o novo valor.', true);
      if (naMeta(n) === original) return fechar();
      const salvar = f.querySelector('[type=submit]');
      salvar.disabled = true; salvar.textContent = 'Salvando…';
      if (!est.inicio.acoes) fechar();
      try { if (await mudar(l, { tipo: k, reais: n })) { fechar(); depois(); } } catch (e) { if (e.message !== 'entrar') recado(e.message, true); salvar.disabled = false; salvar.textContent = 'Salvar na Meta'; }
      return undefined;
    });
  });
  return b;
}

// Muda o orçamento ou o lance (k) de todos os marcados de uma vez, mostrando antes como cada um vai ficar.
function valorDeVarias(marcadas, lista, k, depois) {
  const [nome, muitos, titulo] = VALORES[k];
  const [um, varios] = UM[v.nivel];
  const fora = marcadas.length - lista.length;
  janela(`Alterar ${nome} de ${plural(lista.length, um, varios)}`, ({ d, desenhar }) => {
    let modo = 'pct';
    const entrada = el('input', { type: 'text', inputmode: 'decimal', value: '20', required: true });
    const nomes = el('ul', { class: 'antes-depois' });
    const novo = (l) => {
      if (modo === 'igual') return emCentavos(entrada.value);
      const p = Number(entrada.value.replace(/[%\s+]/g, '').replace('−', '-').replace(',', '.'));
      return entrada.value.trim() && Number.isFinite(p) ? comPct(l, k, p) : null;
    };
    const ver = () => nomes.replaceChildren(...lista.map((l) => { const n = novo(l); return el('li', {}, el('span', { title: nomeDe(l) }, nomeDe(l)), el('span', { class: 'fraco' }, reais(l[k])), icone('avancar'), el('b', { class: n > 0 ? sinal(n - l[k]) : '' }, n > 0 ? reais(n) : '–', n > 0 && l.moeda !== 'BRL' ? el('small', { class: 'fraco' }, naMoeda(n === l[k] ? l[k + '_original'] : n / l.cambio, l.moeda)) : null)); }));
    entrada.addEventListener('input', ver);
    const salvar = el('button', { class: 'botao forte', type: 'submit' }, 'Salvar na Meta');
    const montar = () => desenhar(el('form', { class: 'formulario', onsubmit: async (ev) => {
      ev.preventDefault();
      const alvo = lista.map((l) => [l, novo(l), l[k + '_original']]).filter(([l, n]) => n !== l[k]);
      if (!alvo.length || alvo.some(([, n]) => !(n > 0))) return recado(alvo.length ? 'Diga o novo valor.' : 'Os valores já são esses.', true);
      if (!(await liberada())) return undefined;
      const feitas = [];
      salvar.disabled = true;
      for (const [i, [l, n, original]] of alvo.entries()) { salvar.textContent = `Salvando ${i + 1} de ${alvo.length}…`; try { if (await mudar(l, { tipo: k, reais: n }, { calado: true })) feitas.push([l, original]); } catch (e) { recado(`${nomeDe(l)}: ${e.message}`, true); } }
      d.close();
      if (feitas.length) recado(`${plural(feitas.length, `${nome} mudado`, `${muitos} mudados`)}.`, false, async () => { try { for (const [l, original] of feitas) await mudar(l, { tipo: k, original }, { calado: true }); recado('Desfeito.'); } catch (e) { recado(e.message, true); } app.abrir({ sozinho: true }); });
      return depois();
    } }, pilulas('Como mudar', [['pct', 'Em porcentagem'], ['igual', v.nivel === 'conjunto' ? 'Mesmo valor para todos' : 'Mesmo valor para todas']], modo, (m) => { modo = m; entrada.value = m === 'pct' ? '20' : semCentavos(lista[0][k]); montar(); entrada.select(); }),
    campo(modo === 'pct' ? 'Quanto mudar (%)' : `${titulo} de cada ${v.nivel === 'conjunto' ? 'um' : 'uma'} (R$)`, entrada, modo === 'pct' ? 'Para diminuir, use o sinal de menos.' : null),
    modo === 'pct' ? el('div', { class: 'atalhos' }, [-30, -20, -10, 10, 20, 30, 50].map((x) => el('button', { type: 'button', onclick: () => { entrada.value = String(x); ver(); } }, `${x > 0 ? '+' : '−'}${Math.abs(x)}%`))) : null, nomes,
    fora ? el('p', { class: 'fraco' }, k === 'lance' ? `${plural(fora, 'marcado fica', 'marcados ficam')} de fora: não ${fora > 1 ? 'têm' : 'tem'} lance.` : `${plural(fora, 'fica', 'ficam')} de fora: o orçamento está em outro nível.`) : null,
    el('footer', {}, el('button', { class: 'botao', type: 'button', onclick: () => d.close() }, 'Cancelar'), salvar)));
    montar(); ver();
  });
}
// As marcadas lado a lado, dia a dia.
const TINTAS = ['#a855f7', '#35e09b', '#ffb84d', '#4cc9f0', '#ff6b9d', '#f4efff'];
function comparar(marcadas) {
  const [nivel, lista] = [v.nivel, marcadas.slice(0, TINTAS.length)];
  const METRICAS = ['lucro', 'receita', 'custo', 'vendas', 'cpa', 'roas', 'ic'];
  janela(`Comparar ${plural(lista.length, ...UM[nivel])}`, ({ desenhar }) => {
    let [k, dias, series] = ['lucro', 14, []];
    const fim = est.inicio.hoje;
    const ver = () => {
      const datas = Array.from({ length: dias }, (_, i) => mais(fim, i + 1 - dias));
      const linhas = lista.map((l, i) => {
        // Dia de que ainda não se sabe a venda fica sem ponto, menos no gasto e no IC, que vêm da Meta.
        const doDia = new Map(series[i].pontos.map((x) => [x.ponto, ['custo', 'ic'].includes(k) || x.pedidos || !(foraDoAlcance(series[i].vendas, x.ponto) || semDetalhe(series[i].vendas, x.ponto)) ? x[k] : null]));
        return { nome: nomeDe(l), cor: TINTAS[i], valores: datas.map((x) => doDia.get(x) ?? null) };
      });
      const totais = lista.map((_, i) => somar(series[i].pontos));
      desenhar(el('div', { class: 'cabeca' }, pilulas('Número', METRICAS.map((m) => [m, COLUNAS[m][0]]), k, (m) => { k = m; ver(); }), pilulas('Período', [[7, '7 dias'], [14, '14 dias'], [30, '30 dias']], dias, abrir)), comparacao(linhas, datas, COLUNAS[k][1]),
        tabela(['Nome', 'Gasto', 'Vendas', 'CPA', 'Faturamento', 'Lucro', 'ROAS', 'IC'], lista.map((l, i) => { const t = totais[i]; return [el('span', { class: 'com-cor' }, el('i', { style: { background: TINTAS[i] } }), el('span', { title: nomeDe(l) }, nomeDe(l))), reais(t.custo ?? 0), num(t.vendas), reais(t.cpa), reais(t.receita), [reais(t.lucro), sinal(t.lucro)], [vezes(t.roas), tomDe('roas', t.roas)], num(t.ic)]; })),
        marcadas.length > lista.length ? el('p', { class: 'nota fraco' }, `Aqui cabem ${TINTAS.length}: estas são as primeiras da lista.`) : null);
    };
    const abrir = async (n) => {
      dias = n;
      desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
      try { series = await Promise.all(lista.map((l) => api('serie?' + new URLSearchParams({ nivel, id: l.id, de: mais(fim, 1 - dias), ate: fim, ...($('imposto').checked ? {} : { imposto: '0' }) })))); ver(); } catch (e) { desenhar(el('p', { class: 'erro' }, e.message)); }
    };
    abrir(dias);
  }, { larga: true });
}

// O endereço leva junto a campanha e o conjunto: assim o Gerenciador abre já dentro deles, com o item marcado.
const GERENCIADOR = { conta: ['campaigns'], campanha: ['campaigns', 'selected_campaign_ids'], conjunto: ['adsets', 'selected_adset_ids'], anuncio: ['ads', 'selected_ad_ids'] };
function naMeta(lista) {
  const ids = ORDEM.slice(1, ORDEM.indexOf(v.nivel) + 1).map((n) => [GERENCIADOR[n][1], [...new Set(lista.map((l) => (n === v.nivel ? l.id : l[n + '_id'])).filter(Boolean))].join()]).filter(([, x]) => x);
  return `https://adsmanager.facebook.com/adsmanager/manage/${GERENCIADOR[v.nivel][0]}?${[...ids, ...(lista[0].conta_id ? [['act', lista[0].conta_id]] : [])].map((x) => x.join('=')).join('&')}`;
}
// O Gerenciador mostra uma conta por vez. Marcou de contas diferentes, você escolhe qual abrir.
function abrirNaMeta(marcadas) {
  const contas = [...new Set(marcadas.map((l) => l.conta_id).filter(Boolean))].map((id) => marcadas.filter((l) => l.conta_id === id));
  const dentro = [icone('fora'), el('span', {}, el('span', { class: 'so-computador' }, 'Abrir no '), 'Gerenciador')];
  if (contas.length < 2) return contas.length ? el('a', { class: 'botao forte abrir', href: naMeta(contas[0]), target: '_blank', rel: 'noopener' }, dentro) : null;
  const b = el('button', { class: 'botao forte abrir', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => menu(b, contas.map((c) => ({ nome: `${c[0].conta} (${c.length})`, icone: 'fora', nova: true, href: naMeta(c) }))) }, dentro);
  return b;
}
function opcoes(b, l, depois) {
  const presa = fixas.has(l.id);
  menu(b, [{ nome: 'Ver evolução', icone: 'grafico', fazer: () => evolucaoDe(l) },
    { nome: 'Abrir no Gerenciador', icone: 'fora', nova: true, href: naMeta([l]) },
    { nome: presa ? 'Soltar do alto' : 'Fixar no alto', icone: 'pino', fazer: () => { fixar([l], !presa); depois(true); } },
    { nome: 'Copiar ID', icone: 'copiar', fazer: () => copiar(l.id) }]);
}
function evolucaoDe(l) {
  const nivel = v.nivel;
  janela(l.nome ?? l.id, ({ desenhar }) => {
    const abrir = async (dias) => {
      desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
      const fim = est.inicio.hoje;
      const s = await api('serie?' + new URLSearchParams({ nivel, id: l.id, de: mais(fim, 1 - dias), ate: fim, ...($('imposto').checked ? {} : { imposto: '0' }) }));
      const t = somar(s.pontos);
      // Dia de que ainda não se sabe a venda mostra só o gasto.
      for (const x of s.pontos) if (!x.pedidos && (foraDoAlcance(s.vendas, x.ponto) || semDetalhe(s.vendas, x.ponto))) for (const k of ['vendas', 'receita', 'lucro', 'roas', 'cpa']) x[k] = null;
      desenhar(pilulas('Período', [[7, '7 dias'], [14, '14 dias'], [30, '30 dias']], dias, abrir),
        el('dl', { class: 'numeros' }, numerosDe(t)), evolucao(s, fim, 8),
        tabela(['Dia', 'Gasto', 'Vendas', 'CPA', 'Lucro', 'ROAS', 'IC', 'CTR'], [...s.pontos].reverse().filter((x) => x.gasto || x.pedidos)
          .map((x) => [diaCurto(x.ponto), reais(x.custo), num(x.vendas), reais(x.cpa), [reais(x.lucro), sinal(x.lucro)], vezes(x.roas), num(x.ic), pct(x.ctr, 2)])));
    };
    abrir(14).catch((e) => desenhar(el('p', { class: 'erro' }, e.message)));
  }, { larga: true });
}

const escolherColunas = (depois) => organizar({ titulo: 'Colunas da tabela', nome: 'Na tabela', itens: Object.entries(COLUNAS).map(([k, [nome]]) => [k, nome]), usados: colunas, padrao: PADRAO,
  guardar: (l) => { colunas = l; lembrar.guardar('clave_colunas', JSON.stringify(l)); depois(); } });
