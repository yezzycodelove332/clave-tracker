// O total já faturado, em todas as ofertas, a caminho de R$ 1 milhão. É lido ao abrir o painel e quando você clica em Atualizar.
import { $, api, dica, el, icone, pct, reais } from './base.js';

const ALVO = 1e8; // em centavos
const [valor, parte, cheio] = [el('b', {}, '–'), el('em', {}), el('i', { style: { width: '0%' } })];
const trilho = el('div', { class: 'trilho', role: 'progressbar', 'aria-label': 'Caminho até R$ 1 milhão', 'aria-valuemin': 0, 'aria-valuemax': 100 }, cheio);
$('premio').append(icone('premio'), el('p', {}, valor, el('span', { class: 'fraco' }, '/ R$ 1 milhão'), parte,
  dica('Tudo o que você já faturou, líquido, somando todas as ofertas, as que já acabaram e o que veio de antes da Clave Tracker. Reembolso não entra.')), trilho);

export async function lerPremio() {
  const { total } = await api('faturado');
  const feito = Math.max(0, Math.min(1, total / ALVO));
  valor.textContent = reais(total);
  parte.textContent = pct(Math.floor(total / ALVO * 1000) / 1000); // para baixo: 100% só quando chegar lá
  trilho.setAttribute('aria-valuenow', String(Math.floor(feito * 100)));
  cheio.style.width = `${feito * 100}%`;
  $('premio').classList.toggle('batida', total >= ALVO);
}
