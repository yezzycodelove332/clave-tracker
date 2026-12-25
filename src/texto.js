// Comparar textos sem ligar para acento, maiúscula, espaço ou símbolo, e escrever dinheiro.
export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const normal = (t) => semAcento(t).replace(/[^a-z0-9]/g, '');
// "OrderPaidByPix" e "ORDER_PAID" viram palavras soltas: "order paid by pix"
export const palavras = (t) => semAcento(String(t ?? '').replace(/([a-z])([A-Z])/g, '$1 $2')).replace(/[^a-z0-9]+/g, ' ').trim();
export const contem = (texto, termo) => semAcento(texto).includes(semAcento(termo).trim());
export const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
// Escrito à mão: a biblioteca de idiomas leva quase 20 ms para ligar, e no plano grátis o aviso de venda inteiro tem 10.
const SINAIS = { BRL: 'R$', USD: 'US$', EUR: '€', GBP: '£', MXN: 'MX$' };
export function emDinheiro(centavos, moeda = 'BRL') {
  const valor = Math.round(Math.abs(centavos));
  const inteiro = String(Math.floor(valor / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${centavos < 0 && valor ? '-' : ''}${SINAIS[moeda] ?? moeda} ${inteiro},${String(valor % 100).padStart(2, '0')}`;
}
