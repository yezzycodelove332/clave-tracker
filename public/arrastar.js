// Arrastar para mudar de lugar, em lista ou em grade, com o mouse ou com o dedo. A caixa precisa ter position: relative.
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
const SUAVE = 'cubic-bezier(.2, .8, .2, 1)';

// Faz a mudança e as peças deslizam de onde estavam até o lugar novo. Se nada mudou, a mudança devolve false.
export function deslizar(caixa, mudanca, menos = null) {
  const antes = new Map([...caixa.children].map((n) => [n, n.getBoundingClientRect()]));
  if (mudanca() === false || calmo.matches) return;
  for (const n of caixa.children) {
    for (const a of n.getAnimations()) if (a.id === 'desliza') a.cancel();
    if (n === menos || !antes.has(n)) continue;
    const [de, para] = [antes.get(n), n.getBoundingClientRect()];
    const [x, y] = [de.left - para.left, de.top - para.top];
    if (Math.abs(x) + Math.abs(y) > 1) n.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { id: 'desliza', duration: 240, easing: SUAVE });
  }
}

// Pelo teclado: uma casa para trás ou para a frente, sem perder o foco.
export function andar(caixa, peca, passo) {
  const todas = [...caixa.children];
  const i = todas.indexOf(peca) + passo;
  if (i < 0 || i >= todas.length) return;
  const foco = document.activeElement;
  deslizar(caixa, () => caixa.insertBefore(peca, passo > 0 ? todas[i].nextSibling : todas[i]));
  foco?.focus({ preventScroll: true });
  peca.scrollIntoView({ block: 'nearest' });
}

const quemRola = (n) => { for (let x = n; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) return x; return document.scrollingElement; };

// Chamado no pointerdown. peca: quem já está na caixa. Ou criar: faz a peça quando o ponteiro entra na caixa.
// mostra: o que acompanha o ponteiro. aoFim recebe true quando a peça ficou na caixa.
export function arrastar(ev, { caixa, peca = null, criar = null, mostra = peca, aoFim = () => {} }) {
  if (ev.button !== 0 || !ev.isPrimary) return;
  const [x0, y0] = [ev.clientX, ev.clientY];
  const de = mostra.getBoundingClientRect();
  const seguinte = peca?.nextSibling ?? null; // para voltar, se desistir
  const nova = !peca;
  const rola = quemRola(caixa);
  let [x, y, copia, quadro] = [x0, y0, null, 0];

  // Onde a peça está de verdade, sem contar o deslizar em andamento: a que distância do ponteiro, e a nota do lugar (menor é melhor).
  const medir = (n) => {
    const c = caixa.getBoundingClientRect();
    const [e, t] = [c.left + caixa.clientLeft - caixa.scrollLeft + n.offsetLeft, c.top + caixa.clientTop - caixa.scrollTop + n.offsetTop];
    const fora = Math.hypot(Math.max(e - x, 0, x - e - n.offsetWidth), Math.max(t - y, 0, y - t - n.offsetHeight));
    return { fora, nota: fora * 4 + Math.hypot(e + n.offsetWidth / 2 - x, t + n.offsetHeight / 2 - y) };
  };
  // Experimenta antes e depois da peça mais perto do ponteiro e fica com o melhor lugar. Trocar à toa faria a grade tremer.
  const colocar = () => {
    if (nova) {
      const c = caixa.getBoundingClientRect();
      if (x < c.left - 30 || x > c.right + 30 || y < c.top - 60 || y > Math.max(c.bottom, innerHeight)) { if (peca?.parentNode === caixa) deslizar(caixa, () => peca.remove()); return; }
      if (!peca) { peca = criar(); peca.classList.add('vaga'); }
    }
    const esta = peca.parentNode === caixa;
    if (esta && medir(peca).fora === 0) return;
    let [perto, menor] = [null, Infinity];
    for (const n of caixa.children) { const { fora } = n === peca ? { fora: Infinity } : medir(n); if (fora < menor) [perto, menor] = [n, fora]; }
    const agora = esta ? peca.nextSibling : undefined;
    deslizar(caixa, () => {
      let [lugar, nota] = [agora, esta ? medir(peca).nota - 6 : Infinity];
      const lugares = perto ? [perto, perto.nextSibling === peca ? peca.nextSibling : perto.nextSibling] : [null];
      for (const l of lugares) { caixa.insertBefore(peca, l); const n = medir(peca).nota; if (n < nota) [lugar, nota] = [l, n]; }
      if (peca.nextSibling !== lugar) caixa.insertBefore(peca, lugar);
      return lugar !== agora;
    }, peca);
  };
  // Perto da borda, a tela rola sozinha.
  const rolar = () => {
    const [cima, baixo] = rola === document.scrollingElement ? [0, innerHeight] : [rola.getBoundingClientRect().top, rola.getBoundingClientRect().bottom];
    const borda = Math.min(90, (baixo - cima) / 5);
    const passo = Math.max(-18, Math.min(18, y < cima + borda ? (y - cima - borda) / 6 : y > baixo - borda ? (y - baixo + borda) / 6 : 0));
    if (passo) { const antes = rola.scrollTop; rola.scrollTop = antes + passo; if (rola.scrollTop !== antes) colocar(); }
    quadro = requestAnimationFrame(rolar);
  };
  const levantar = () => {
    copia = mostra.cloneNode(true);
    copia.classList.add('na-mao');
    copia.setAttribute('aria-hidden', 'true');
    for (const a of ['role', 'tabindex', 'aria-label', 'data-bloco', 'data-id']) copia.removeAttribute(a);
    Object.assign(copia.style, { width: `${de.width}px`, height: `${de.height}px` });
    (caixa.closest('dialog') ?? document.body).append(copia);
    peca?.classList.add('vaga');
    document.body.classList.add('arrastando');
    quadro = requestAnimationFrame(rolar);
  };
  const mexer = (e) => {
    if (e.pointerId !== ev.pointerId) return;
    [x, y] = [e.clientX, e.clientY];
    if (!copia) { if (Math.hypot(x - x0, y - y0) < 5) return; levantar(); }
    copia.style.transform = `translate(${de.left + x - x0}px, ${de.top + y - y0}px)`;
    colocar();
  };
  const engolir = (e) => { e.stopPropagation(); e.preventDefault(); }; // soltar não pode contar como clique
  const acabar = (valeu) => {
    cancelAnimationFrame(quadro);
    for (const [e, f] of ouvidos) removeEventListener(e, f, true);
    if (!copia) return; // não andou: foi só um clique
    addEventListener('click', engolir, true);
    setTimeout(() => removeEventListener('click', engolir, true));
    document.body.classList.remove('arrastando');
    if (!valeu && peca) deslizar(caixa, () => { if (nova) peca.remove(); else caixa.insertBefore(peca, seguinte); }, peca);
    const ficou = peca?.parentNode === caixa;
    const pousar = () => { copia.remove(); peca?.classList.remove('vaga'); };
    if (ficou && !calmo.matches) {
      const r = peca.getBoundingClientRect();
      copia.animate([{}, { transform: `translate(${r.left}px, ${r.top}px)`, width: `${r.width}px`, height: `${r.height}px` }], { duration: 170, easing: SUAVE, fill: 'forwards' }).onfinish = pousar;
    } else pousar();
    aoFim(ficou && valeu);
  };
  const ouvidos = [['pointermove', mexer], ['pointerup', (e) => { if (e.pointerId === ev.pointerId) acabar(true); }], ['pointercancel', (e) => { if (e.pointerId === ev.pointerId) acabar(false); }],
    ['keydown', (e) => { if (e.key === 'Escape' && copia) { engolir(e); acabar(false); } }]];
  for (const [e, f] of ouvidos) addEventListener(e, f, true);
}
