// Desenhos do dashboard, em SVG próprio, sem biblioteca.
import { diaCurto, dica, el, hoje, mesCurto, nada, num, pct, reais, reais0, svg } from './base.js';

// O roxo é sempre um degradê, desenhado uma vez só no index.html. Linha usa outro: um traço deitado não tem altura para o degradê comum.
const CORES = { receita: 'var(--ganho)', custo: 'var(--vivo)' };
const BARRA = { receita: 'var(--ganho)', custo: 'url(#tinta-pe)' };
const LINHA = { receita: 'var(--ganho)', custo: 'url(#tinta-linha)' };
const marca = (cor, nome) => el('span', {}, el('i', { style: { background: cor } }), nome);

// ---------- Funil ----------
// Cada coluna começa na altura da própria etapa e desce em curva até a altura da próxima.
// A faixa nunca fica mais fina que o texto, senão ela parece um risco em cima da porcentagem.
export function funil(etapas) {
  const base = etapas[0].valor;
  const altura = etapas.map((e) => (base > 0 && e.valor > 0 ? Math.max(.066, Math.min(1, e.valor / base)) : 0) * 50);
  const n = etapas.length;
  let cima = `M0 ${50 - altura[0]}`;
  let baixo = '';
  for (let i = 0; i < n - 1; i++) {
    const [x, m, f] = [i * 100, i * 100 + 50, i * 100 + 100];
    cima += `C${m} ${50 - altura[i]} ${m} ${50 - altura[i + 1]} ${f} ${50 - altura[i + 1]}`;
    baixo = `C${m} ${50 + altura[i + 1]} ${m} ${50 + altura[i]} ${x} ${50 + altura[i]}` + baixo;
  }
  const desenho = `${cima}H${n * 100}V${50 + altura[n - 1]}H${(n - 1) * 100}${baixo}Z`;
  return el('div', { class: 'funil', role: 'img', 'aria-label': etapas.map((e) => `${e.nome}: ${num(e.valor)}`).join(', ') },
    svg('svg', { viewBox: `0 0 ${n * 100} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      svg('path', { d: desenho, fill: 'url(#tinta)' })),
    etapas.map((e) => el('div', { class: 'etapa', title: e.dica },
      el('b', {}, e.nome), el('strong', {}, base > 0 ? pct(e.valor / base) : '–'), el('span', {}, num(e.valor)))));
}

// ---------- Rosca de pagamentos ----------
export function rosca(partes, rotulo = 'Total') {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const [C, R, E] = [80, 60, 26];
  const volta = 2 * Math.PI * R;
  const desenho = svg('svg', { viewBox: '0 0 160 160', 'aria-hidden': 'true' }, svg('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: 'var(--linha)', 'stroke-width': E }));
  const textos = [];
  let inicio = 0;
  for (const p of partes) {
    if (!p.valor) continue;
    const parte = p.valor / total;
    desenho.append(svg('circle', { cx: C, cy: C, r: R, fill: 'none', stroke: p.traco ?? p.cor, 'stroke-width': E, transform: `rotate(-90 ${C} ${C})`,
      'stroke-dasharray': `${parte * volta} ${volta}`, 'stroke-dashoffset': -inicio * volta }));
    if (parte >= .07) {
      const giro = 2 * Math.PI * (inicio + parte / 2);
      textos.push(svg('text', { class: p.traco ? 'fatia clara' : 'fatia', x: C + R * Math.sin(giro), y: C - R * Math.cos(giro) + 3, 'text-anchor': 'middle' }, pct(parte, 0)));
    }
    inicio += parte;
  }
  desenho.append(...textos, svg('text', { class: 'miolo', x: C, y: C - 4, 'text-anchor': 'middle' }, rotulo), svg('text', { class: 'miolo forte', x: C, y: C + 16, 'text-anchor': 'middle' }, num(total)));
  return el('div', { class: 'rosca', role: 'img', 'aria-label': partes.map((p) => `${p.nome}: ${p.valor}`).join(', ') }, desenho,
    el('p', { class: 'legenda' }, partes.map((p) => marca(p.cor, p.nome))));
}

// ---------- Faturamento e gasto ----------
// colunas: quantas das 12 partes da tela ele ocupa. A largura do desenho acompanha a do lugar, para a letra não esticar.
export function evolucao({ por, pontos }, dia, colunas = 12) {
  const L = matchMedia('(max-width: 760px)').matches ? 380 : Math.round(colunas * 100 - 40);
  const [A, e, t, b] = [240, 8, 24, 26];
  let dados = pontos;
  if (por === 'hora') {
    const limite = dia === hoje() ? new Date(Date.now() - 3 * 3600e3).getUTCHours() : 23;
    let [c, r] = [0, 0];
    dados = pontos.filter((p) => p.ponto <= limite).map((p) => ({ ...p, custo: (c += p.custo), receita: nada(p.receita) ? null : (r += p.receita) }));
  }
  const teto = Math.max(1, ...dados.flatMap((p) => [p.custo, p.receita ?? 0]));
  const y = (v) => t + (A - t - b) * (1 - v / teto);
  const total = por === 'hora' ? 24 : dados.length;
  const passo = (L - 2 * e) / total;
  const meio = (i) => e + passo * (i + .5);
  const desenho = svg('svg', { viewBox: `0 0 ${L} ${A}`, role: 'img', 'aria-label': `Faturamento e gasto ${{ hora: 'acumulados por hora', dia: 'por dia', mes: 'por mês' }[por]}` });
  const nome = (p) => (por === 'mes' ? mesCurto(p) : diaCurto(p));
  for (const f of [0, .5, 1]) {
    desenho.append(svg('line', { class: 'grade', x1: e, x2: L - e, y1: y(teto * f), y2: y(teto * f) }));
    if (f) desenho.append(svg('text', { x: e, y: y(teto * f) - 5 }, reais0(teto * f)));
  }
  if (por === 'hora') {
    for (const k of ['custo', 'receita'].filter((x) => dados.every((p) => !nada(p[x])))) {
      desenho.append(svg('polyline', { points: dados.map((p, i) => `${meio(i)},${y(p[k])}`).join(' '), fill: 'none', stroke: LINHA[k], 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      if (dados.length) desenho.append(svg('circle', { cx: meio(dados.length - 1), cy: y(dados.at(-1)[k]), r: 4, fill: LINHA[k] }));
    }
  } else {
    const larg = Math.min(por === 'mes' ? 34 : 22, passo * .36);
    dados.forEach((p, i) => ['custo', 'receita'].forEach((k, j) => nada(p[k]) || desenho.append(svg('rect', { x: meio(i) + (j ? 1 : -larg - 1), y: y(p[k]), width: larg, height: Math.max(0, y(0) - y(p[k])), rx: 3, fill: BARRA[k] }))));
  }
  for (let i = 0; i < total; i += Math.ceil(total / (L / 63))) desenho.append(svg('text', { x: meio(i), y: A - 6, 'text-anchor': 'middle' }, por === 'hora' ? `${i}h` : nome(dados[i].ponto)));
  const texto = el('span', { class: 'leitura' });
  const regua = svg('line', { class: 'regua', y1: t, y2: A - b, visibility: 'hidden' });
  desenho.append(regua);
  desenho.addEventListener('pointermove', (ev) => {
    const c = desenho.getBoundingClientRect();
    const i = Math.min(dados.length - 1, Math.max(0, Math.floor(((ev.clientX - c.left) / c.width * L - e) / passo)));
    const p = dados[i];
    if (!p) return;
    for (const [k, v] of [['x1', meio(i)], ['x2', meio(i)], ['visibility', 'visible']]) regua.setAttribute(k, v);
    texto.textContent = `${por === 'hora' ? `Até ${p.ponto}h59` : nome(p.ponto)}: ${reais(p.custo)} gasto${nada(p.receita) ? '' : `, ${reais(p.receita)} faturado, ${reais(por === 'hora' ? p.receita - p.custo : p.lucro)} de lucro`}`;
  });
  desenho.addEventListener('pointerleave', () => { regua.setAttribute('visibility', 'hidden'); texto.textContent = ''; });
  return el('div', { class: 'evolucao' }, el('p', { class: 'legenda' }, marca(CORES.receita, 'Faturamento'), marca(CORES.custo, 'Gasto'), texto), desenho);
}

// ---------- Várias campanhas no mesmo gráfico ----------
// linhas: { nome, cor, valores }, um valor por dia. O zero aparece sempre: lucro também fica negativo.
export function comparacao(linhas, dias, formato) {
  const L = matchMedia('(max-width: 760px)').matches ? 380 : 900;
  const [A, e, t, b] = [280, 8, 24, 26];
  const todos = linhas.flatMap((l) => l.valores.filter((x) => !nada(x)));
  const [piso, teto] = [Math.min(0, ...todos), Math.max(0, ...todos)];
  const y = (v) => t + (A - t - b) * (1 - (v - piso) / (teto - piso || 1));
  const passo = (L - 2 * e) / dias.length;
  const meio = (i) => e + passo * (i + .5);
  const desenho = svg('svg', { viewBox: `0 0 ${L} ${A}`, role: 'img', 'aria-label': `Comparação dia a dia: ${linhas.map((l) => l.nome).join(', ')}` });
  for (const v of new Set([piso, 0, teto])) desenho.append(svg('line', { class: 'grade', x1: e, x2: L - e, y1: y(v), y2: y(v) }), svg('text', { x: e, y: y(v) - 5 }, formato(v)));
  for (const l of linhas) {
    const pontos = l.valores.map((v, i) => (nada(v) ? null : [meio(i), y(v)]));
    // Dia sem número abre um vão na linha, em vez de fingir que foi zero.
    const riscos = pontos.reduce((r, p) => { if (p) r.at(-1).push(p); else if (r.at(-1).length) r.push([]); return r; }, [[]]).filter((r) => r.length);
    for (const r of riscos) desenho.append(r.length > 1 ? svg('polyline', { points: r.map((p) => p.join(',')).join(' '), fill: 'none', stroke: l.cor, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }) : svg('circle', { cx: r[0][0], cy: r[0][1], r: 3.5, fill: l.cor }));
  }
  for (let i = 0; i < dias.length; i += Math.ceil(dias.length / (L / 63))) desenho.append(svg('text', { x: meio(i), y: A - 6, 'text-anchor': 'middle' }, diaCurto(dias[i])));
  const regua = svg('line', { class: 'regua', y1: t, y2: A - b, visibility: 'hidden' });
  const quando = el('span', {}, '');
  const lidos = linhas.map(() => el('b', {}));
  desenho.append(regua);
  desenho.addEventListener('pointermove', (ev) => {
    const c = desenho.getBoundingClientRect();
    const i = Math.min(dias.length - 1, Math.max(0, Math.floor(((ev.clientX - c.left) / c.width * L - e) / passo)));
    for (const [k, v] of [['x1', meio(i)], ['x2', meio(i)], ['visibility', 'visible']]) regua.setAttribute(k, v);
    quando.textContent = diaCurto(dias[i]);
    linhas.forEach((l, j) => { lidos[j].textContent = formato(l.valores[i]); });
  });
  desenho.addEventListener('pointerleave', () => { regua.setAttribute('visibility', 'hidden'); quando.textContent = ''; for (const n of lidos) n.textContent = ''; });
  return el('div', { class: 'evolucao comparacao' }, el('p', { class: 'legenda' }, linhas.map((l, j) => el('span', {}, el('i', { style: { background: l.cor } }), l.nome, ' ', lidos[j])), quando), desenho);
}

// ---------- Barras em pé: vendas por hora, por dia da semana ----------
export function colunas(lista, formato = num) {
  const maior = Math.max(1, ...lista.map((p) => p.valor));
  return el('div', { class: 'colunas', role: 'img', 'aria-label': lista.map((p) => `${p.nome}: ${formato(p.valor)}`).join(', ') },
    lista.map((p) => el('div', { title: `${p.nome}: ${formato(p.valor)}` }, el('b', {}, p.valor ? formato(p.valor) : ''), el('i', { style: { height: `${p.valor / maior * 100}%` } }), el('span', {}, p.curto ?? p.nome))));
}

// ---------- Vendas por produto ----------
export function barras(lista, formato = num) {
  if (!lista.length) return el('p', { class: 'vazio' }, 'Sem venda aprovada neste período.');
  const maior = Math.max(...lista.map((p) => p.n));
  return el('ul', { class: 'barras' }, lista.map((p) => el('li', {}, el('span', { title: p.nome }, p.nome ?? 'Produto sem nome'), el('b', {}, formato(p.n)),
    el('i', { style: { width: `${p.n / maior * 100}%` }, role: 'presentation' }))));
}

// Meta do dia: quanto já foi e quanto falta.
export function progresso(nome, valor, alvo, ate) {
  const parte = Math.max(0, Math.min(1, valor / alvo));
  return el('div', { class: 'progresso' + (valor >= alvo ? ' batida' : '') }, el('p', {}, el('span', {}, `Meta de ${nome}`), el('b', {}, reais(valor)), el('span', { class: 'fraco' }, `de ${reais(alvo)}${ate ? ` por dia, até ${diaCurto(ate)}` : ''}`), el('em', {}, pct(valor / alvo, 0))),
    el('div', { class: 'trilho', role: 'progressbar', 'aria-valuenow': Math.round(parte * 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': `Meta de ${nome}` }, el('i', { style: { width: `${parte * 100}%` } })));
}

export const quadro = (classe, titulo, explica, ...dentro) => el('section', { class: `painel ${classe}`, 'aria-label': titulo },
  el('div', { class: 'quadro-topo' }, el('h2', {}, titulo), dica(explica)), ...dentro);

