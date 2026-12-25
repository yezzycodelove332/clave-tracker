// Editar a dashboard no próprio lugar: as métricas ficam na esquerda, e os quadros se arrastam, alargam e saem ali mesmo.
import { andar, arrastar, deslizar } from '../arrastar.js';
import { $, el, fazer, icone, semAcento } from '../base.js';

let desfazer = null; // tira da tela o que a edição pôs
export const sairDaEdicao = () => { desfazer?.(); desfazer = null; };

// blocos: { id: { nome, grupo, menor } }. lista e padrao: [[id, largura]]. desenhar(id, largura) devolve o quadro pronto.
export function editar({ nome, blocos, lista, padrao, larguraDe, desenhar, guardar, cancelar }) {
  sairDaEdicao();
  const grade = el('div', { class: 'grade' });
  const metricas = new Map();
  const achar = (id) => [...grade.children].find((n) => n.dataset.bloco === id);
  const contar = () => { for (const [id, b] of metricas) { b.classList.toggle('usada', Boolean(achar(id))); b.title = achar(id) ? 'Já está na dashboard: clique para ver onde' : 'Arraste para a dashboard, ou clique para pôr no fim'; } };
  const mostrar = (n) => { n.scrollIntoView({ block: 'nearest' }); n.classList.remove('achou'); void n.offsetWidth; n.classList.add('achou'); };

  const dizer = (n) => n.setAttribute('aria-label', `${blocos[n.dataset.bloco].nome}, ${n.dataset.largura} de 12 de largura. As setas mudam de lugar, Shift com as setas muda a largura e Delete tira.`);
  function alargar(n, largura) {
    const { menor, alto } = blocos[n.dataset.bloco];
    const nova = Math.max(menor, Math.min(12, largura));
    if (nova === Number(n.dataset.largura)) return;
    deslizar(grade, () => { n.classList.replace('c' + n.dataset.largura, 'c' + nova); n.dataset.largura = nova; if (alto) n.firstChild.replaceWith(dentro(n.dataset.bloco, nova)); }, n);
    dizer(n);
  }
  const tirar = (n) => { const vizinho = n.nextSibling ?? n.previousSibling; deslizar(grade, () => n.remove()); contar(); vizinho?.focus({ preventScroll: true }); };
  // O quadro fica por baixo, sem receber clique nem teclado: aqui ele é só uma peça.
  const dentro = (id, largura) => { const q = desenhar(id, largura); q.inert = true; return q; };
  function peca(id, largura) {
    const n = el('div', { class: `peca c${largura}${blocos[id].alto ? ' alto' : ''}`, tabindex: '0', role: 'group', 'data-bloco': id, 'data-largura': String(largura) }, dentro(id, largura),
      el('button', { class: 'tirar', type: 'button', tabindex: '-1', title: 'Tirar da dashboard', 'aria-label': `Tirar: ${blocos[id].nome}`, onclick: () => tirar(n) }, icone('fechar')), el('i', { class: 'puxador', title: 'Puxe para alargar ou estreitar', onpointerdown: (ev) => puxar(ev, n) }));
    n.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.tirar, .puxador')) arrastar(ev, { caixa: grade, peca: n, aoFim: () => n.focus({ preventScroll: true }) }); });
    n.addEventListener('keydown', (ev) => {
      const passo = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[ev.key];
      if (passo) { ev.preventDefault(); if (ev.shiftKey) alargar(n, Number(n.dataset.largura) + passo); else andar(grade, n, passo); }
      if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); tirar(n); }
    });
    dizer(n);
    return n;
  }
  function puxar(ev, n) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const vao = parseFloat(getComputedStyle(grade).columnGap);
    const casa = (grade.clientWidth + vao) / 12;
    const cabem = 12 - Math.round(n.offsetLeft / casa); // até a borda direita: passar dela jogaria o quadro para a linha de baixo
    const [x0, largo] = [ev.clientX, n.offsetWidth];
    const mexer = (e) => alargar(n, Math.min(cabem, Math.round((largo + e.clientX - x0 + vao) / casa)));
    const parar = () => { document.body.classList.remove('puxando'); n.classList.remove('na-medida'); removeEventListener('pointermove', mexer); removeEventListener('pointerup', parar); removeEventListener('pointercancel', parar); };
    document.body.classList.add('puxando');
    n.classList.add('na-medida');
    addEventListener('pointermove', mexer);
    addEventListener('pointerup', parar);
    addEventListener('pointercancel', parar);
  }
  // Aproveita as peças que já estão na tela, para elas deslizarem até o lugar.
  const montar = (l) => { deslizar(grade, () => grade.replaceChildren(...l.map(([id, n]) => { const x = achar(id); if (!x) return peca(id, n); alargar(x, n); return x; }))); contar(); };

  const metrica = (id) => {
    const b = el('button', { class: 'metrica', type: 'button', onclick: () => { if (!achar(id)) { deslizar(grade, () => grade.append(peca(id, larguraDe(id)))); contar(); } mostrar(achar(id)); } }, icone(blocos[id].alto ? 'grafico' : 'dash'), el('span', {}, blocos[id].nome));
    b.addEventListener('pointerdown', (ev) => { if (!achar(id)) arrastar(ev, { caixa: grade, mostra: b, criar: () => peca(id, larguraDe(id)), aoFim: contar }); });
    metricas.set(id, b);
    return b;
  };
  const ids = Object.keys(blocos);
  const grupos = [...new Set(ids.map((id) => blocos[id].grupo))].map((g) => el('details', { open: true }, el('summary', {}, g), ids.filter((id) => blocos[id].grupo === g).map(metrica)));
  const nada = el('p', { class: 'fraco', hidden: true }, 'Nada com esse nome.');
  const busca = el('input', { type: 'search', placeholder: 'Buscar métrica', 'aria-label': 'Buscar métrica', oninput: () => {
    const t = semAcento(busca.value.trim());
    for (const [id, b] of metricas) b.hidden = !semAcento(blocos[id].nome).includes(t);
    for (const g of grupos) { g.hidden = ![...g.querySelectorAll('.metrica')].some((b) => !b.hidden); if (t) g.open = true; }
    nada.hidden = grupos.some((g) => !g.hidden);
  } });
  const painel = el('aside', { class: 'disponiveis', 'aria-label': 'Métricas disponíveis' }, el('h2', {}, 'Métricas disponíveis'), busca, el('div', { class: 'grupos' }, grupos, nada));
  const barra = el('section', { class: 'barra-editar', 'aria-label': 'Edição da dashboard' }, el('p', {}, 'Editando ', el('b', {}, nome), el('small', { class: 'fraco' }, 'Arraste para mudar de lugar e puxe o canto para alargar.')),
    el('button', { class: 'botao', type: 'button', onclick: () => montar(padrao) }, 'Voltar ao padrão'), el('button', { class: 'botao', type: 'button', onclick: () => { sairDaEdicao(); cancelar(); } }, 'Cancelar'),
    el('button', { class: 'botao forte', type: 'button', onclick: fazer(() => { const l = [...grade.children].map((n) => [n.dataset.bloco, Number(n.dataset.largura)]); if (!l.length) throw new Error('Deixe pelo menos um quadro.'); return guardar(l); }) }, 'Salvar'));

  grade.append(...lista.map(([id, n]) => peca(id, n)));
  $('sistema').append(painel);
  document.body.classList.add('editando');
  desfazer = () => { painel.remove(); document.body.classList.remove('editando', 'arrastando', 'puxando'); };
  $('tela').replaceChildren(barra, grade);
  // Os botões nascem embaixo do lápis: o segundo clique de um clique duplo não pode salvar nem fechar.
  barra.inert = true;
  setTimeout(() => { barra.inert = false; }, 400);
  contar();
  scrollTo(0, 0);
}
