// Janela de dois lados: em um, tudo o que existe, com busca; no outro, o que aparece, na ordem, para arrastar.
import { andar, arrastar, deslizar } from './arrastar.js';
import { el, fazer, icone, janela, marcar, semAcento } from './base.js';

// itens: [id, nome, grupo?]. guardar recebe os escolhidos na ordem.
export function organizar({ titulo, nome, itens, usados, padrao, guardar }) {
  janela(titulo, ({ d, desenhar }) => {
    const nomes = new Map(itens);
    const conta = el('span', { class: 'fraco' });
    const lista = el('ul', { class: 'escolhidos', 'aria-label': nome });
    const achar = (id) => [...lista.children].find((n) => n.dataset.id === id);
    const caixinhas = new Map(itens.map(([id, n]) => [id, marcar(n, false, (sim) => ligar(id, sim))]));
    const contar = () => { conta.textContent = String(lista.children.length); for (const [id, m] of caixinhas) m.querySelector('input').checked = Boolean(achar(id)); };
    const linha = (id) => {
      const alca = el('button', { class: 'alca', type: 'button', 'aria-label': `Mudar de lugar: ${nomes.get(id)}`, title: 'Arraste. No teclado, use as setas.' }, icone('alca'));
      const n = el('li', { class: 'escolhido', 'data-id': id }, alca, el('span', {}, nomes.get(id)), el('button', { class: 'icone', type: 'button', 'aria-label': `Tirar: ${nomes.get(id)}`, title: 'Tirar', onclick: () => ligar(id, false) }, icone('fechar')));
      // Com o mouse, a linha inteira arrasta. Com o dedo, só a alça: o resto continua rolando a lista.
      n.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'mouse' ? !ev.target.closest('.icone') : ev.target.closest('.alca')) arrastar(ev, { caixa: lista, peca: n }); });
      alca.addEventListener('keydown', (ev) => { const passo = { ArrowUp: -1, ArrowDown: 1 }[ev.key]; if (passo) { ev.preventDefault(); andar(lista, n, passo); } });
      return n;
    };
    const ligar = (id, sim) => { deslizar(lista, () => { if (sim) lista.append(linha(id)); else achar(id)?.remove(); }); if (sim) lista.lastChild.scrollIntoView({ block: 'nearest' }); contar(); };
    const montar = (ids) => { lista.replaceChildren(...ids.filter((id) => nomes.has(id)).map(linha)); contar(); };
    const grupos = [...new Set(itens.map((i) => i[2]))].map((g) => el('div', { class: 'grupo' }, g ? el('h4', {}, g) : null, itens.filter((i) => i[2] === g).map(([id]) => caixinhas.get(id))));
    const nada = el('p', { class: 'fraco', hidden: true }, 'Nada com esse nome.');
    const busca = el('input', { type: 'search', placeholder: 'Buscar', 'aria-label': 'Buscar', oninput: () => {
      for (const [id, m] of caixinhas) m.hidden = !semAcento(nomes.get(id)).includes(semAcento(busca.value.trim()));
      for (const g of grupos) g.hidden = ![...g.querySelectorAll('.marcar')].some((m) => !m.hidden);
      nada.hidden = grupos.some((g) => !g.hidden);
    } });
    montar(usados);
    desenhar(el('div', { class: 'dois-lados' }, el('section', { class: 'lado-todas', 'aria-label': 'Tudo o que existe' }, busca, el('div', { class: 'todas' }, grupos, nada)),
      el('section', { class: 'lado-escolhidos' }, el('h3', {}, nome, conta), lista)),
    el('footer', {}, el('button', { class: 'botao ao-lado', type: 'button', onclick: () => montar(padrao) }, 'Voltar ao padrão'), el('button', { class: 'botao', type: 'button', onclick: () => d.close() }, 'Cancelar'),
      el('button', { class: 'botao forte', type: 'button', onclick: fazer(async () => {
        const ids = [...lista.children].map((n) => n.dataset.id);
        if (!ids.length) throw new Error('Deixe pelo menos um na lista.');
        await guardar(ids);
        d.close();
      }) }, 'Salvar')));
  }, { larga: true });
}
