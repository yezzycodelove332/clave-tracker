// Calendário próprio, igual em todo navegador. No intervalo, o primeiro clique marca o começo e o segundo, o fim.
import { diaCurto, diaInteiro, el, hoje, icone, mais, menu, plural } from './base.js';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const porExtenso = (d) => `${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()} de ${d.slice(0, 4)}`;
const outroMes = (mes, n) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
export const datasEscritas = (de, ate) => (de === ate ? diaInteiro(de) : `${diaInteiro(de)} - ${diaInteiro(ate)}`);

// ultimo: o dia mais novo que dá para escolher. escolher(de, ate) só é chamado quando a escolha termina.
export function calendario(botao, { de, ate = de, intervalo = false, ultimo = null, escolher }) {
  let mes = ate.slice(0, 7);
  let comeco = null; // o primeiro dia já foi clicado e falta o último
  const seta = (nome, desenho, n) => el('button', { class: 'icone', type: 'button', 'aria-label': nome, onclick: () => abrirMes(outroMes(mes, n)) }, icone(desenho));
  const [voltar, avancar] = [seta('Mês anterior', 'recolher', -1), seta('Próximo mês', 'avancar', 1)];
  const [primeiroAno, ultimoAno] = [Math.min(Number(hoje().slice(0, 4)) - 3, Number(mes.slice(0, 4))), Math.max(Number((ultimo ?? mais(hoje(), 365)).slice(0, 4)), Number(mes.slice(0, 4)))];
  const meses = el('select', { 'aria-label': 'Mês', onchange: () => abrirMes(`${anos.value}-${meses.value}`) }, MESES.map((nome, i) => el('option', { value: String(i + 1).padStart(2, '0') }, nome)));
  const anos = el('select', { 'aria-label': 'Ano', onchange: () => abrirMes(`${anos.value}-${meses.value}`) }, Array.from({ length: ultimoAno - primeiroAno + 1 }, (_, i) => el('option', { value: String(primeiroAno + i) }, String(primeiroAno + i))));
  const dias = el('div', { class: 'dias' });
  const dica = intervalo ? el('p', { class: 'fraco', role: 'status' }) : null;

  // Pinta as pontas e o meio. Enquanto falta o último dia, o meio acompanha o mouse.
  function pintar(ateAqui = null) {
    const [a, b] = comeco ? [comeco, ateAqui ?? comeco].sort() : [de, ate];
    for (const x of dias.children) {
      const d = x.dataset.dia;
      for (const [classe, vale] of Object.entries({ inicio: d === a, fim: d === b, meio: d > a && d < b })) x.classList.toggle(classe, vale);
      x.setAttribute('aria-pressed', String(d >= a && d <= b));
    }
    if (dica) dica.textContent = !comeco ? 'Clique no primeiro dia e no último' : a === b ? 'Agora o último dia (ou o mesmo)' : `${diaCurto(a)} a ${diaCurto(b)}, ${plural((Date.parse(b) - Date.parse(a)) / 864e5 + 1, 'dia', 'dias')}`;
  }
  function abrirMes(novo, foco = null) {
    mes = ultimo && novo > ultimo.slice(0, 7) ? ultimo.slice(0, 7) : novo < `${primeiroAno}-01` ? `${primeiroAno}-01` : novo > `${ultimoAno}-12` ? `${ultimoAno}-12` : novo;
    [anos.value, meses.value] = mes.split('-');
    voltar.disabled = mes === `${primeiroAno}-01`;
    avancar.disabled = mes === (ultimo?.slice(0, 7) ?? `${ultimoAno}-12`);
    for (const o of meses.options) o.disabled = Boolean(ultimo) && `${anos.value}-${o.value}` > ultimo.slice(0, 7);
    const dia1 = mes + '-01';
    const antes = new Date(dia1 + 'T12:00:00Z').getUTCDay();
    dias.replaceChildren(...Array.from({ length: 42 }, (_, i) => { // sempre seis semanas: a caixa não muda de tamanho
      const d = mais(dia1, i - antes);
      return el('button', { type: 'button', 'data-dia': d, class: [d.slice(0, 7) !== mes && 'fora', d === hoje() && 'hoje'].filter(Boolean).join(' ') || null, 'aria-label': porExtenso(d), disabled: Boolean(ultimo) && d > ultimo }, String(Number(d.slice(8))));
    }));
    pintar(foco);
    if (foco) dias.querySelector(`[data-dia="${foco}"]`)?.focus({ preventScroll: true });
  }
  function clicar(d) {
    if (intervalo && !comeco) {
      comeco = d;
      if (d.slice(0, 7) === mes) pintar(); else abrirMes(d.slice(0, 7), d);
      return;
    }
    const [a, b] = [comeco ?? d, d].sort();
    comeco = null;
    fechar();
    botao.focus({ preventScroll: true });
    escolher(a, b);
  }
  const doDia = (ev) => ev.target.closest('[data-dia]')?.dataset.dia;
  dias.addEventListener('click', (ev) => { const d = doDia(ev); if (d) clicar(d); });
  dias.addEventListener('pointerover', (ev) => { const d = doDia(ev); if (d && comeco) pintar(d); });
  dias.addEventListener('pointerleave', () => { if (comeco) pintar(); });
  const caixa = el('div', { class: 'calendario', role: 'dialog', 'aria-label': intervalo ? 'Escolher datas' : 'Escolher o dia', onkeydown: (ev) => {
    const passo = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
    if (!passo) return;
    ev.stopPropagation(); // as setas andam nos dias, e não nos itens do menu
    const d = doDia(ev);
    if (!d) return;
    ev.preventDefault();
    const novo = mais(d, passo);
    if (ultimo && novo > ultimo) return;
    if (novo.slice(0, 7) !== mes) abrirMes(novo.slice(0, 7), novo); else dias.querySelector(`[data-dia="${novo}"]`).focus({ preventScroll: true });
    if (comeco) pintar(novo);
  } }, el('header', {}, voltar, el('div', {}, meses, anos), avancar), el('div', { class: 'semana', 'aria-hidden': 'true' }, SEMANA.map((x) => el('span', {}, x))), dias, dica);
  abrirMes(mes);
  // Clicou em um dia e saiu: vale aquele dia. No Esc, nada muda.
  const fechar = menu(botao, [caixa], { fica: true, aoFechar: (desistiu) => { if (comeco && !desistiu) escolher(comeco, comeco); } });
  dias.querySelector('.fim')?.focus({ preventScroll: true });
}

// Campo de um dia só. O valor fica em .value, como em um campo comum.
export function campoDeDia(valor) {
  const b = el('button', { class: 'data', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => calendario(b, { de: b.value, escolher: por }) }, el('span', {}), icone('calendario'));
  const por = (dia) => { b.value = dia; b.firstElementChild.textContent = diaInteiro(dia); };
  por(valor);
  return b;
}
